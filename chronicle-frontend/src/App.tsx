import { useCallback, useEffect, useMemo, useState } from 'react'
import MapView, { type MapEvent } from './MapView'
import { CITIES, MAX_YEAR, MIN_YEAR, ROLES, START_YEARS, distanceKm, findPlace, locate, newsDays, pick, placesIn } from './geo'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

interface Character {
  name: string
  age: number
  occupation: string
  location: string
  personality_traits: string[]
}

interface Entry {
  event_title: string
  narrative: string
  new_date: string
  event_place?: string | null
  event_lat?: number | null
  event_lng?: number | null
}

const DEMO_CHARACTER: Character = {
  name: 'Rustam Khan',
  age: 34,
  occupation: 'Merchant',
  location: 'Agra',
  personality_traits: ['Cautious', 'Curious', 'Ambitious'],
}

const DEMO_ENTRIES: Entry[] = [
  {
    event_title: 'Second Battle of Panipat',
    new_date: '1556-11-05',
    event_place: 'Panipat',
    narrative:
      'The winds carried the sound of drums from the north for days before any rider came. Now it is certain: the young emperor has won. I am keeping my silk locked away until the dust settles.',
  },
  {
    event_title: 'Akbar takes charge of the empire',
    new_date: '1560-03-15',
    event_place: 'Delhi',
    narrative:
      'The court has changed hands, and the bazaar speaks of nothing else. A new ruler means new taxes or new opportunities. I have sent my nephew to Delhi to listen.',
  },
  {
    event_title: 'Fall of Chittor',
    new_date: '1568-02-23',
    event_place: 'Chittor',
    narrative:
      'It took the news nearly two weeks to cross Rajputana. Some call it glory, others weep openly in the lanes. I pray my caravans stay clear.',
  },
  {
    event_title: 'Fatehpur Sikri begins to rise',
    new_date: '1571-06-01',
    event_place: 'Fatehpur Sikri',
    narrative:
      'This news I did not need a rider for. Masons pass my shop each morning, red dust on their feet. Stone is suddenly worth more than silk.',
  },
  {
    event_title: 'Surat surrenders to Akbar',
    new_date: '1573-02-26',
    event_place: 'Surat',
    narrative:
      'The port has opened its gates after a long siege. If the sea road to Surat is now the emperor\'s, my cloth can reach the ships without paying three different lords on the way. I have written to my agent to buy pepper.',
  },
  {
    event_title: 'Battle of Haldighati',
    new_date: '1576-06-18',
    event_place: 'Haldighati',
    event_lat: 24.89,
    event_lng: 73.7,
    narrative:
      'A rider says the imperial army met the Rana of Mewar in a narrow pass in the hills. The field was won, but the Rana escaped into the forest. Nobody in the bazaar believes this war is over.',
  },
]

const toDate = (iso: string) => new Date(`${iso}T00:00:00`)
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

async function post(path: string, body?: unknown) {
  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error(`Can't reach the backend at ${API}. Is it running?`)
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const detail = Array.isArray(data?.detail) ? data.detail[0]?.msg : data?.detail
    throw new Error(detail || `Server error ${res.status}`)
  }
  return res.json()
}

/** A random starting life: a year, a town that existed then, and a trade. */
function randomLife() {
  const year = pick(START_YEARS)
  return { year: String(year), home: pick(placesIn(year)).name, role: pick(ROLES) }
}

export default function App() {
  const [first] = useState(randomLife)
  const [name, setName] = useState('')
  const [home, setHome] = useState<string | null>(first.home)
  const [homeQuery, setHomeQuery] = useState(first.home)
  const [year, setYear] = useState(first.year)
  const [role, setRole] = useState(first.role)
  const [editing, setEditing] = useState(false)

  const [character, setCharacter] = useState<Character | null>(null)
  const [playthroughId, setPlaythroughId] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [shown, setShown] = useState(-1) // index of the entry on the card; set when the map lands
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [endMessage, setEndMessage] = useState('')
  const [error, setError] = useState('')

  const demo = playthroughId === 'demo'
  const playing = character !== null
  const homeCoord = home ? CITIES[home] : null

  const mapEvents: MapEvent[] = useMemo(
    () =>
      entries.map((e, i) => ({
        id: `${i}-${e.new_date}`,
        place: e.event_place || e.event_title,
        coord: locate(e.event_place, e.event_lat, e.event_lng),
      })),
    [entries],
  )

  const onLanded = useCallback((i: number) => setShown(i), [])

  const yearNum = Number(year)
  const yearOk = /^\d{4}$/.test(year.trim()) && yearNum >= MIN_YEAR && yearNum <= MAX_YEAR
  const towns = useMemo(() => placesIn(yearOk ? yearNum : 1600), [yearOk, yearNum])

  function chooseHome(city: string) {
    setHome(city)
    setHomeQuery(city)
    setError('')
  }

  function onHomeQuery(q: string) {
    setHomeQuery(q)
    const p = findPlace(q)
    setHome(p && towns.includes(p) ? p.name : null)
  }

  function onYear(y: string) {
    setYear(y)
    const n = Number(y)
    // If home did not exist in the new year, pick another town that did
    if (/^\d{4}$/.test(y) && n >= MIN_YEAR && n <= MAX_YEAR && home) {
      const p = findPlace(home)
      if (p && !placesIn(n).includes(p)) chooseHome(pick(placesIn(n)).name)
    }
  }

  function shuffle() {
    const life = randomLife()
    setYear(life.year)
    setRole(life.role)
    chooseHome(life.home)
  }

  async function start() {
    if (!name.trim()) return setError('Write your name first.')
    if (!yearOk) return setError(`Pick a year between ${MIN_YEAR} and ${MAX_YEAR}.`)
    if (!home) {
      const p = findPlace(homeQuery)
      setEditing(true)
      return setError(p ? `${p.name} did not exist yet in ${year}${p.from ? ` (founded ${p.from})` : ''}.` : 'Pick a town from the list, or click one on the map.')
    }
    if (!role.trim()) return setError('Enter an occupation.')
    setError('')
    setLoading(true)
    try {
      const data = await post('/playthroughs', { name: name.trim(), place: home, year: yearNum, role: role.trim() })
      setCharacter(data.character_state)
      setPlaythroughId(String(data.playthrough_id))
      setEntries([])
      setShown(-1)
      setFinished(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your character. Is the backend running?')
    } finally {
      setLoading(false)
    }
  }

  function startDemo() {
    chooseHome('Agra')
    setYear('1556')
    setRole('Merchant')
    setCharacter(DEMO_CHARACTER)
    setPlaythroughId('demo')
    setEntries([DEMO_ENTRIES[0]])
    setShown(-1)
    setFinished(false)
    setError('')
  }

  async function next() {
    if (loading || finished || !playing || shown < entries.length - 1) return
    setError('')
    setLoading(true)
    try {
      if (demo) {
        await new Promise((r) => setTimeout(r, 700))
        const nextEntry = DEMO_ENTRIES[entries.length]
        if (!nextEntry) setFinished(true)
        else setEntries((prev) => [...prev, nextEntry])
        return
      }
      const data = await post(`/playthroughs/${playthroughId}/advance`)
      if (data.finished) {
        setEndMessage(data.message || '')
        return setFinished(true)
      }
      if (!data.narrative || !data.new_date) throw new Error('The server did not return a diary entry.')
      setEntries((prev) => [
        ...prev,
        {
          event_title: data.event_title || 'A turning point',
          narrative: data.narrative,
          new_date: data.new_date,
          event_place: data.event_place,
          event_lat: data.event_lat,
          event_lng: data.event_lng,
        },
      ])
      if (data.final) {
        setEndMessage(data.message || '')
        setFinished(true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the next event.')
    } finally {
      setLoading(false)
    }
  }

  function newLife() {
    setCharacter(null)
    setPlaythroughId('')
    setEntries([])
    setShown(-1)
    setFinished(false)
    setError('')
  }

  // Space advances, unless you are typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (e.code === 'Space' && playing && tag !== 'INPUT' && tag !== 'SELECT') {
        e.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const current = shown >= 0 ? entries[shown] : null
  const currentCoord = shown >= 0 ? mapEvents[shown]?.coord : null
  const km = current && currentCoord && homeCoord ? distanceKm(currentCoord, homeCoord) : null
  const days = km != null ? newsDays(km) : null
  const animating = shown < entries.length - 1

  return (
    <main className="layout">
      <section className="map-col">
        <div className="brand">Chronicle</div>
        <MapView
          home={home}
          year={current ? Number(current.new_date.slice(0, 4)) : yearOk ? yearNum : 1600}
          picking={!playing}
          onPick={chooseHome}
          events={mapEvents}
          onLanded={onLanded}
        />
        <div className="legend mono">
          <span><i className="swatch home" />where you live</span>
          <span><i className="swatch event" />where it happened</span>
        </div>
      </section>

      {!character ? (
        <section className="panel setup">
          <div className="panel-top mono"><span>NEW LIFE</span></div>
          <h1>What's your name?</h1>
          <p className="lede">History happens somewhere else. You only hear about it when the news travels to you.</p>

          <form onSubmit={(e) => { e.preventDefault(); start() }}>
            <label className="field">
              <span className="mono">YOUR NAME</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Type your name" autoFocus maxLength={60} />
            </label>

            <div className="life mono">
              <span>
                {home ?? homeQuery ?? '—'} · {year} · {role}
              </span>
              <span className="life-actions">
                <button type="button" className="link mono" onClick={shuffle}>SHUFFLE</button>
                <button type="button" className="link mono" onClick={() => setEditing((v) => !v)}>{editing ? 'DONE' : 'CHANGE'}</button>
              </span>
            </div>

            {editing && (
              <div className="life-edit">
                <label className="field">
                  <span className="mono">HOME · search, or click a town on the map</span>
                  <input value={homeQuery} onChange={(e) => onHomeQuery(e.target.value)} list="towns" placeholder="Agra, Madurai, Dhaka…" />
                  <datalist id="towns">{towns.map((t) => <option key={t.name} value={t.name} />)}</datalist>
                </label>
                <label className="field">
                  <span className="mono">YEAR · {MIN_YEAR}–{MAX_YEAR}</span>
                  <input value={year} onChange={(e) => onYear(e.target.value)} inputMode="numeric" maxLength={4} />
                </label>
                <label className="field">
                  <span className="mono">OCCUPATION</span>
                  <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Merchant, soldier, scholar…" />
                </label>
              </div>
            )}

            {error && (
              <div className="error-box" role="alert">
                <span>{error}</span>
              </div>
            )}

            <button className="btn" type="submit" disabled={loading}>
              {loading ? 'Creating your life…' : 'Begin'} <span>→</span>
            </button>
          </form>
          <div className="or mono"><span>OR</span></div>
          <button type="button" className="sample" onClick={startDemo}>
            Try a sample life <span className="sample-arrow" aria-hidden="true">→</span>
          </button>
        </section>
      ) : (
        <section className="panel">
          <div className="panel-top mono">
            <span>
              <b>{character.name.toUpperCase()}</b> · {character.occupation.toUpperCase()}
            </span>
            <span className="panel-actions">
              {demo && <span className="tag">SAMPLE</span>}
              {home?.toUpperCase()}
              <button className="link mono" onClick={newLife}>NEW LIFE</button>
            </span>
          </div>
          <p className="traits">{character.personality_traits.join(' · ')}</p>

          {current ? (
            <article className="card" key={shown}>
              {days != null ? (
                <div className="lag">
                  <span className="n">{days}</span>
                  <span className="l">
                    day{days > 1 ? 's' : ''} for the news to reach {home}
                    {current.event_place ? ` from ${current.event_place}` : ''}
                  </span>
                </div>
              ) : (
                <div className="lag"><span className="n">{current.new_date.slice(0, 4)}</span></div>
              )}
              <div className="when mono">
                HAPPENED <b>{shortDate(toDate(current.new_date))}</b>
                {days != null && km != null && (
                  <>
                    {' '}· YOU HEARD{' '}
                    <b>{shortDate(addDays(toDate(current.new_date), days))}</b>
                    {' '}· {Math.round(km)} KM
                  </>
                )}
              </div>
              <h1>{current.event_title}</h1>
              <p className="narr">{current.narrative}</p>
            </article>
          ) : (
            !loading && entries.length === 0 && (
              <article className="card empty">
                <h1>Nothing has happened yet.</h1>
                <p className="lede">Wait for the first news to reach {home}.</p>
              </article>
            )
          )}

          {loading && (
            <div className="waiting">
              <span className="pulse" /> Waiting for news to arrive… this can take up to a minute when the free AI models are busy.
            </div>
          )}
          {error && !loading && (
            <div className="error-box" role="alert">
              <span>{error}</span>
              <button className="link" onClick={next}>Try again</button>
            </div>
          )}

          {entries.length > 0 && (
            <div className="log">
              {[...entries].reverse().map((e, ri) => {
                const i = entries.length - 1 - ri
                const c = mapEvents[i]?.coord
                const d = c && homeCoord ? newsDays(distanceKm(c, homeCoord)) : null
                return (
                  <div className={`log-row${i === shown ? ' active' : ''}`} key={mapEvents[i].id}>
                    <span className="mono">{e.new_date.slice(0, 4)}</span>
                    <span>{e.event_title}</span>
                    <span className="d">{d != null ? `+${d}d` : ''}</span>
                  </div>
                )
              })}
            </div>
          )}

          {finished && <p className="end">{endMessage || 'No further events. Your story ends here.'}</p>}

          {finished ? (
            <button className="btn" onClick={newLife} disabled={animating}>
              Start a new life <span>→</span>
            </button>
          ) : (
            <button className="btn" onClick={next} disabled={loading || finished || animating}>
              {loading ? 'Waiting…' : entries.length ? 'Wait for the next news' : 'Wait for the first news'}
              <span className="kbd mono">SPACE</span>
            </button>
          )}
        </section>
      )}
    </main>
  )
}
