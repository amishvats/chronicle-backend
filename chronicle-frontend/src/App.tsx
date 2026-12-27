import { useCallback, useEffect, useMemo, useState } from 'react'
import MapView, { type MapEvent } from './MapView'
import { MAX_YEAR, MIN_YEAR, START_YEARS, locate, pick } from './geo'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/** Another place an event reached, and what happened to the people there. */
interface Elsewhere {
  place: string
  text: string
  lat?: number | null
  lng?: number | null
}

interface Entry {
  event_title: string
  new_date: string
  event_place?: string | null
  event_lat?: number | null
  event_lng?: number | null
  /** What it meant for the people there: the big line on the card. */
  headline?: string | null
  narrative: string
  /** One line an ordinary person there might have said, and who they were. */
  voice?: string | null
  voice_who?: string | null
  elsewhere?: Elsewhere[]
}

const DEMO_START = 1556

const DEMO_ENTRIES: Entry[] = [
  {
    event_title: 'Second Battle of Panipat',
    new_date: '1556-11-05',
    event_place: 'Panipat',
    headline: "Panipat's villages were stripped bare",
    narrative:
      'Two great armies camped around Panipat for days before the battle, and both had to be fed. Soldiers took grain, cattle and fodder from the villages, and farmers watched their winter stores disappear. After Hemu fell and his army broke, the fields were left trampled, and many families went to relatives in other villages until spring.',
    voice: 'One army took my bullocks and the other took my brother. Who will plough these fields now?',
    voice_who: 'a farmer near Panipat',
    elsewhere: [
      { place: 'Delhi', text: 'The city opened its gates to Akbar, and traders who had paid taxes to Hemu waited to see what the new rulers would demand.' },
    ],
  },
  {
    event_title: 'Fall of Chittor',
    new_date: '1568-02-23',
    event_place: 'Chittor',
    headline: 'Thousands of ordinary people died inside the fort',
    narrative:
      "Thousands of villagers from the countryside had taken shelter inside Chittor's fort when Akbar's army arrived. After a siege of four months the walls were breached; the women of the fort performed jauhar, and the men went out to fight to the end. Angered by the long resistance, Akbar ordered a massacre in which many thousands of ordinary people died, and the fort city was left almost empty.",
    voice: 'My mother sent me down the hill with the goats the night before. I did not understand why she was crying.',
    voice_who: 'a herder boy from a village below the fort',
    elsewhere: [
      { place: 'Udaipur', text: 'Rana Udai Singh, who had left before the siege, built up his new capital in the hills, and families who escaped Chittor settled there.' },
    ],
  },
  {
    event_title: 'Battle of Haldighati',
    new_date: '1576-06-18',
    event_place: 'Haldighati',
    event_lat: 24.89,
    event_lng: 73.7,
    headline: 'Hill villages hid their grain and their sons',
    narrative:
      "The battle was fought in a narrow pass near the village of Haldighati, and for years afterwards Mughal armies hunted Maharana Pratap through the Aravalli hills. Villagers were caught in between: Mughal patrols demanded food, while Pratap's men asked them to leave their fields unsown rather than feed the enemy. Many families moved deeper into the forests and lived on what they could gather.",
    voice: 'If we feed the soldiers, the Rana calls us traitors. If we refuse, the soldiers take it anyway.',
    voice_who: 'a Bhil farmer in the Aravallis',
    elsewhere: [
      { place: 'Agra', text: "Man Singh returned to Akbar's court with news of a victory, but Pratap had escaped, and the war in Mewar went on." },
    ],
  },
  {
    event_title: 'Shivaji raids Surat',
    new_date: '1664-01-05',
    event_place: 'Surat',
    headline: "Surat's markets stood empty for weeks",
    narrative:
      "For four days Shivaji's men plundered Surat while the Mughal governor stayed shut inside the fort. Rich merchants lost their warehouses and many fled to the countryside with whatever they could carry. Weavers and dyers lost their cloth and their work, and boatmen stopped coming to the river ghats. When the raiders left, grain was scarce, and many poorer families had nothing to go back to.",
    voice: 'They took the cloth I had dyed for a month. The merchant who owed me money has run away. What do I feed my children?',
    voice_who: 'a dyer in Surat',
    elsewhere: [
      { place: 'Delhi', text: "Aurangzeb was furious at the loss of his richest port's wealth and soon sent a large army against Shivaji." },
    ],
  },
  {
    event_title: 'Battle of Plassey',
    new_date: '1757-06-23',
    event_place: 'Plassey',
    event_lat: 23.8,
    event_lng: 88.25,
    headline: "Bengal's weavers got a new master",
    narrative:
      "The battle itself was short, and most villagers around Plassey only heard about it afterwards. But its effects reached homes all over Bengal. With Mir Jafar on the throne as the Company's ally, Company agents began forcing weavers to sell their cloth to them alone, at prices the Company set. Traders who had once sold freely to Dutch, French and Indian buyers watched their business close.",
    voice: 'The gomastha came with a list. He wrote down how much cloth I must give him, and what he would pay. He did not ask me.',
    voice_who: 'a weaver near Murshidabad',
    elsewhere: [
      { place: 'Murshidabad', text: "The Nawab's treasury was handed over to the Company and its officers, and the court's craftsmen and servants lost their patrons." },
      { place: 'Calcutta', text: "The Company's town grew rich and crowded as money from all over Bengal flowed in." },
    ],
  },
  {
    event_title: 'Battle of Buxar',
    new_date: '1764-10-22',
    event_place: 'Buxar',
    event_lat: 25.56,
    event_lng: 83.98,
    headline: 'Farmers now paid their taxes to the Company',
    narrative:
      "The defeat at Buxar led to the Company being granted the right to collect land revenue across Bengal, Bihar and Orissa. For farmers, the tax collector now answered to a trading company that wanted as much as it could get, as fast as it could. When the rains failed a few years later, these harsh demands helped turn a drought into the Bengal famine of 1770, in which millions died.",
    voice: 'In a bad year the old zamindar would wait. The new collector does not wait.',
    voice_who: 'a rice farmer in Bihar',
    elsewhere: [
      { place: 'Allahabad', text: 'The defeated emperor Shah Alam II stayed under Company protection here, and signed away the revenues of Bengal the next year.' },
    ],
  },
]

const toDate = (iso: string) => new Date(`${iso}T00:00:00`)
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

export default function App() {
  const [year, setYear] = useState(() => String(pick(START_YEARS)))
  const [startYear, setStartYear] = useState<number | null>(null)
  const [chronicleId, setChronicleId] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [shown, setShown] = useState(-1) // index of the entry on the card; set when the map lands
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [endMessage, setEndMessage] = useState('')
  const [error, setError] = useState('')

  const demo = chronicleId === 'demo'
  const playing = chronicleId !== ''
  const yearNum = Number(year)
  const yearOk = /^\d{4}$/.test(year.trim()) && yearNum >= MIN_YEAR && yearNum <= MAX_YEAR

  const mapEvents: MapEvent[] = useMemo(
    () =>
      entries.map((e, i) => ({
        id: `${i}-${e.new_date}`,
        place: e.event_place || e.event_title,
        coord: locate(e.event_place, e.event_lat, e.event_lng),
        spread: (e.elsewhere ?? []).map((s) => ({ place: s.place, coord: locate(s.place, s.lat, s.lng) })),
      })),
    [entries],
  )

  const onLanded = useCallback((i: number) => setShown(i), [])

  function reset(id: string, first: Entry[], from: number | null) {
    setChronicleId(id)
    setStartYear(from)
    setEntries(first)
    setShown(-1)
    setFinished(false)
    setEndMessage('')
    setError('')
  }

  async function start() {
    if (!yearOk) return setError(`Pick a year between ${MIN_YEAR} and ${MAX_YEAR}.`)
    setError('')
    setLoading(true)
    try {
      const data = await post('/playthroughs', { year: yearNum })
      reset(String(data.playthrough_id), [], yearNum)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start. Is the backend running?')
    } finally {
      setLoading(false)
    }
  }

  function startDemo() {
    reset('demo', [DEMO_ENTRIES[0]], DEMO_START)
  }

  async function next() {
    if (loading || finished || !playing || shown < entries.length - 1) return
    setError('')
    setLoading(true)
    try {
      if (demo) {
        await new Promise((r) => setTimeout(r, 700))
        const nextEntry = DEMO_ENTRIES[entries.length]
        if (nextEntry) setEntries((prev) => [...prev, nextEntry])
        if (!DEMO_ENTRIES[entries.length + 1]) {
          setEndMessage('That is the end of the sample. Start your own from any year.')
          setFinished(true)
        }
        return
      }
      const data = await post(`/playthroughs/${chronicleId}/advance`)
      if (data.finished) {
        setEndMessage(data.message || '')
        return setFinished(true)
      }
      if (!data.narrative || !data.new_date) throw new Error('The server did not return an entry.')
      setEntries((prev) => [
        ...prev,
        {
          event_title: data.event_title || 'A turning point',
          new_date: data.new_date,
          event_place: data.event_place,
          event_lat: data.event_lat,
          event_lng: data.event_lng,
          headline: data.headline,
          narrative: data.narrative,
          voice: data.voice,
          voice_who: data.voice_who,
          elsewhere: data.elsewhere ?? [],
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

  function startOver() {
    reset('', [], null)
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
  const animating = shown < entries.length - 1
  const mapYear = current ? Number(current.new_date.slice(0, 4)) : startYear ?? (yearOk ? yearNum : 1600)

  return (
    <main className="layout">
      <section className="map-col">
        <div className="brand">Chronicle</div>
        <MapView year={mapYear} events={mapEvents} onLanded={onLanded} />
        <div className="legend mono">
          <span><i className="swatch event" />where it happened</span>
          <span><i className="swatch home" />where else it reached</span>
        </div>
      </section>

      {!playing ? (
        <section className="panel setup">
          <div className="panel-top mono"><span>A PEOPLE'S HISTORY OF INDIA</span></div>
          <h1>What did history do to ordinary people?</h1>
          <p className="lede">
            Travel from any year to independence in 1947. At every turning point, see what happened to the people
            who lived where it happened.
          </p>

          <form onSubmit={(e) => { e.preventDefault(); start() }}>
            <label className="field">
              <span className="field-head mono">
                START IN · {MIN_YEAR}–{MAX_YEAR}
                <button type="button" className="link mono" onClick={() => { setYear(String(pick(START_YEARS))); setError('') }}>
                  RANDOM YEAR
                </button>
              </span>
              <input value={year} onChange={(e) => setYear(e.target.value)} inputMode="numeric" maxLength={4} />
            </label>

            {error && (
              <div className="error-box" role="alert">
                <span>{error}</span>
              </div>
            )}

            <button className="btn" type="submit" disabled={loading}>
              {loading ? 'Starting…' : 'Begin'} <span>→</span>
            </button>
          </form>

          <div className="or mono"><span>OR</span></div>
          <button type="button" className="sample" onClick={startDemo}>
            Try a sample <span className="sample-arrow" aria-hidden="true">→</span>
          </button>
        </section>
      ) : (
        <section className="panel">
          <div className="panel-top mono">
            <span>
              FROM <b>{startYear}</b> TO <b>1947</b>
            </span>
            <span className="panel-actions">
              {demo && <span className="tag">SAMPLE</span>}
              <button className="link mono" onClick={startOver}>START OVER</button>
            </span>
          </div>

          {current ? (
            <article className="card" key={shown}>
              <div className="when mono">
                {shortDate(toDate(current.new_date))}
                {current.event_place ? ` · ${current.event_place.toUpperCase()}` : ''}
              </div>
              <div className="event-name">{current.event_title}</div>
              <h1>{current.headline || current.event_title}</h1>
              <p className="narr">{current.narrative}</p>

              {current.voice && (
                <blockquote className="voice">
                  <p>“{current.voice}”</p>
                  {current.voice_who && <span className="mono">{current.voice_who.toUpperCase()}</span>}
                </blockquote>
              )}

              {!!current.elsewhere?.length && (
                <div className="elsewhere">
                  <span className="mono">ELSEWHERE</span>
                  {current.elsewhere.map((e) => (
                    <p key={e.place}>
                      <b>{e.place}</b> {e.text}
                    </p>
                  ))}
                </div>
              )}
            </article>
          ) : (
            !loading && entries.length === 0 && (
              <article className="card empty">
                <h1>It is {startYear}.</h1>
                <p className="lede">Go to the first turning point and see who it touched.</p>
              </article>
            )
          )}

          {loading && (
            <div className="waiting">
              <span className="pulse" /> Travelling to the next turning point… this can take up to a minute when the free AI models are busy.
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
                return (
                  <div className={`log-row${i === shown ? ' active' : ''}`} key={mapEvents[i].id}>
                    <span className="mono">{e.new_date.slice(0, 4)}</span>
                    <span>{e.event_title}</span>
                    <span className="d">{e.event_place ?? ''}</span>
                  </div>
                )
              })}
            </div>
          )}

          {finished && <p className="end">{endMessage || 'No further events. The chronicle ends here.'}</p>}

          {finished ? (
            <button className="btn" onClick={startOver} disabled={animating}>
              Start again <span>→</span>
            </button>
          ) : (
            <button className="btn" onClick={next} disabled={loading || animating}>
              {loading ? 'Travelling…' : entries.length ? 'Next turning point' : 'First turning point'}
              <span className="kbd mono">SPACE</span>
            </button>
          )}
        </section>
      )}
    </main>
  )
}
