import { useEffect, useMemo, useRef, useState } from 'react'
import { CITIES, LABELS, MAJOR, MAP_H, MAP_W, placesIn, project, type LatLng, type Point } from './geo'
import { LAND, RIVERS } from './outline'

export interface MapEvent {
  id: string
  place: string
  coord: LatLng | null
}

interface Props {
  home: string | null
  /** Year shown: only towns that existed then are drawn. */
  year: number
  /** Setup mode: home cities can be clicked. */
  picking: boolean
  onPick: (city: string) => void
  events: MapEvent[]
  /** Called once the camera has reached the newest event (or straight away if it has no location). */
  onLanded: (index: number) => void
}

interface ViewBox { x: number; y: number; w: number; h: number }
type Phase = 'flying' | 'landed' | 'route'

const FULL: ViewBox = { x: 0, y: 0, w: MAP_W, h: MAP_H }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Next frame, with a timer fallback so animations still finish in background tabs. */
function tick(f: (now: number) => void) {
  let ran = false
  const go = () => { if (!ran) { ran = true; f(performance.now()) } }
  requestAnimationFrame(go)
  setTimeout(go, 34)
}

const frameAt = ([cx, cy]: Point, w: number): ViewBox => {
  const h = (w * MAP_H) / MAP_W
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

function fit(points: Point[], pad: number): ViewBox {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const w = Math.max(
    Math.max(...xs) - Math.min(...xs) + pad * 2,
    ((Math.max(...ys) - Math.min(...ys) + pad * 2) * MAP_W) / MAP_H,
    220,
  )
  return frameAt([(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2], w)
}

function curve([ex, ey]: Point, [hx, hy]: Point) {
  const mx = (ex + hx) / 2 - (hy - ey) * 0.25
  const my = (ey + hy) / 2 + (hx - ex) * 0.25
  return `M${ex},${ey} Q${mx},${my} ${hx},${hy}`
}

export default function MapView({ home, year, picking, onPick, events, onLanded }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const vb = useRef<ViewBox>(FULL)
  const landedRef = useRef(onLanded)
  landedRef.current = onLanded
  const [stage, setStage] = useState<{ index: number; phase: Phase }>({ index: -1, phase: 'route' })

  // k = how zoomed in we are; marks and labels are multiplied by it so they keep their on-screen size.
  const k = vb.current.w / MAP_W

  /** Apply a viewBox directly to the DOM (60fps, no React render) and counter-scale marks and labels. */
  function apply(v: ViewBox) {
    vb.current = v
    const svg = svgRef.current
    if (!svg) return
    svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`)
    const s = v.w / MAP_W
    svg.querySelectorAll<SVGElement>('[data-r]').forEach((c) => c.setAttribute('r', String(+c.dataset.r! * s)))
    svg.querySelectorAll<SVGElement>('[data-sw]').forEach((c) => c.setAttribute('stroke-width', String(+c.dataset.sw! * s)))
    svg.querySelectorAll<SVGTextElement>('text[data-fs]').forEach((t) => {
      t.style.fontSize = `${+t.dataset.fs! * s}px`
      t.setAttribute('x', String(+t.dataset.cx! + +t.dataset.dx! * s))
      t.setAttribute('y', String(+t.dataset.cy! + +t.dataset.dy! * s))
    })
  }

  function tween(to: ViewBox, ms: number, live: () => boolean) {
    return new Promise<void>((done) => {
      const from = { ...vb.current }
      const t0 = performance.now()
      const step = (now: number) => {
        if (!live()) return done()
        const p = Math.min(1, (now - t0) / ms)
        const e = ease(p)
        apply({
          x: from.x + (to.x - from.x) * e,
          y: from.y + (to.y - from.y) * e,
          w: from.w + (to.w - from.w) * e,
          h: from.h + (to.h - from.h) * e,
        })
        if (p < 1) tick(step)
        else done()
      }
      tick(step)
    })
  }

  const homePoint = home ? project(CITIES[home]) : null
  const latest = events.length - 1
  const latestEvent = events[latest]

  // Camera sequence for each new event: fly to it, ripple, then pull back to show the route home.
  useEffect(() => {
    let alive = true
    const live = () => alive
    const stop = () => { alive = false }

    if (latest < 0) {
      setStage({ index: -1, phase: 'route' })
      tween(FULL, 900, live)
      return stop
    }

    const coord = latestEvent?.coord
    if (!coord || !homePoint) {
      setStage({ index: latest, phase: 'route' })
      landedRef.current(latest)
      return stop
    }

    const ep = project(coord)
    ;(async () => {
      setStage({ index: latest, phase: 'flying' })
      await tween(frameAt(ep, 200), 1100, live)
      if (!alive) return
      setStage({ index: latest, phase: 'landed' })
      landedRef.current(latest)
      await wait(900)
      if (!alive) return
      setStage({ index: latest, phase: 'route' })
      await tween(fit([ep, homePoint], 70), 1300, live)
    })()

    return stop
    // homePoint is derived from home; latestEvent.id identifies the event
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest, latestEvent?.id, home, picking])

  // Cities: the reference set plus any event places the backend located elsewhere.
  const cities = useMemo(() => {
    const all: Record<string, LatLng> = Object.fromEntries(placesIn(year).map((p) => [p.name, p.coord]))
    if (home && CITIES[home]) all[home] = CITIES[home]
    for (const e of events) if (e.coord && !all[e.place]) all[e.place] = e.coord
    return Object.entries(all)
  }, [events, year, home])
  const eventPlaces = useMemo(() => new Set(events.map((e) => e.place)), [events])

  const grid = useMemo(() => {
    const dots = []
    for (let x = 10; x < MAP_W; x += 14) for (let y = 10; y < MAP_H; y += 14) dots.push(<circle key={`${x}-${y}`} cx={x} cy={y} r={1} />)
    return dots
  }, [])

  const showCurrent = stage.index === latest && latest >= 0 && stage.phase !== 'flying'
  const currentPoint = latestEvent?.coord ? project(latestEvent.coord) : null

  return (
    <svg ref={svgRef} className="map" viewBox={`${vb.current.x} ${vb.current.y} ${vb.current.w} ${vb.current.h}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <clipPath id="land-clip">{LAND.map((d, i) => <path key={i} d={d} />)}</clipPath>
      </defs>
      <g className="land">{LAND.map((d, i) => <path key={i} d={d} vectorEffect="non-scaling-stroke" />)}</g>
      <g className="grid" clipPath="url(#land-clip)">{grid}</g>
      <g className="rivers">{RIVERS.map((r, i) => <path key={i} d={r.d} vectorEffect="non-scaling-stroke"><title>{r.name}</title></path>)}</g>

      {/* route from the newest event back home, revealed by an animated mask */}
      {showCurrent && stage.phase === 'route' && currentPoint && homePoint && (
        <g key={`route-${latestEvent.id}`}>
          <defs>
            {/* explicit region: the default is relative to the zoomed viewport and would clip the route */}
            <mask id={`reveal-${latestEvent.id}`} maskUnits="userSpaceOnUse" x={-50} y={-50} width={MAP_W + 100} height={MAP_H + 100}>
              <path className="route-reveal" d={curve(currentPoint, homePoint)} pathLength={1} stroke="#fff" fill="none" strokeWidth={14 * k} data-sw={14} />
            </mask>
          </defs>
          <path className="route" d={curve(currentPoint, homePoint)} mask={`url(#reveal-${latestEvent.id})`} vectorEffect="non-scaling-stroke" />
        </g>
      )}

      <g>
        {cities.map(([name, coord]) => {
          const [x, y] = project(coord)
          const isHome = name === home
          const pickable = picking && !!CITIES[name]
          const labelled = isHome || MAJOR.has(name) || eventPlaces.has(name)
          const [dx, dy, anchor, short] = LABELS[name] ?? [8, 3, 'start']
          const pr = isHome ? 5.5 : pickable ? 3 : 2.4
          const fs = isHome ? 13 : pickable && labelled ? 11 : 9
          return (
            <g
              key={name}
              className={`city${isHome ? ' home' : ''}${pickable ? ' pickable' : ''}${labelled ? '' : ' minor'}`}
              onClick={pickable ? () => onPick(name) : undefined}
            >
              {isHome && (
                <>
                  <circle className="home-halo" cx={x} cy={y} r={14 * k} data-r={14} vectorEffect="non-scaling-stroke" />
                  <circle className="home-halo" cx={x} cy={y} r={26 * k} data-r={26} vectorEffect="non-scaling-stroke" />
                </>
              )}
              {pickable && <circle className="hit" cx={x} cy={y} r={9 * k} data-r={9}><title>{name}</title></circle>}
              <circle className="pt" cx={x} cy={y} r={pr * k} data-r={pr} />
              <text
                x={x + dx * k} y={y + dy * k} textAnchor={anchor} style={{ fontSize: `${fs * k}px` }}
                data-cx={x} data-cy={y} data-dx={dx} data-dy={dy} data-fs={fs}
              >
                {short ?? name}
              </text>
            </g>
          )
        })}
      </g>

      <g>
        {events.map((e, i) => {
          if (!e.coord || (i === latest && stage.index === latest)) return null
          const [x, y] = project(e.coord)
          return <circle key={e.id} className="past-pt" cx={x} cy={y} r={5 * k} data-r={5} />
        })}
        {showCurrent && currentPoint && (
          <g key={`now-${latestEvent.id}`}>
            {[0, 1, 2].map((j) => (
              <circle
                key={j} className="ripple" cx={currentPoint[0]} cy={currentPoint[1]} r={(60 + j * 30) * k}
                style={{ animationDelay: `${j * 0.3}s` }} vectorEffect="non-scaling-stroke"
              />
            ))}
            <circle className="ev-pt" cx={currentPoint[0]} cy={currentPoint[1]} r={5 * k} data-r={5} />
          </g>
        )}
      </g>
    </svg>
  )
}
