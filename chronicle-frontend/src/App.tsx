import { useState } from 'react'
import './index.css'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const PLACES = ['Agra', 'Delhi', 'Surat', 'Panipat', 'Kannauj', 'Pune']

type Screen = 'setup' | 'diary'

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
}

const DEMO_NEXT: Entry[] = [
  {
    event_title: 'Akbar takes charge of the empire',
    new_date: '1560-03-15',
    narrative:
      'The court has changed hands, and the bazaar speaks of nothing else. Merchants like me are watching closely, for a new ruler means new taxes or new opportunities.',
  },
  {
    event_title: 'Fall of Chittor',
    new_date: '1568-02-23',
    narrative:
      'News of the siege has reached Agra. Some call it glory, others call it tragedy. I pray that my trade routes stay safe in these uncertain times.',
  },
]

function App() {
  const [screen, setScreen] = useState<Screen>('setup')
  const [place, setPlace] = useState('Agra')
  const [year, setYear] = useState('1556')
  const [role, setRole] = useState('Merchant')

  const [character, setCharacter] = useState<Character | null>(null)
  const [playthroughId, setPlaythroughId] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [finished, setFinished] = useState(false)

  const demo = playthroughId === 'demo'

  const currentDate =
    entries.length > 0
      ? entries[entries.length - 1].new_date
      : `${year}-01-01`

  const dateLabel = (date: string) => {
    const parsed = new Date(`${date}T00:00:00`)
    if (Number.isNaN(parsed.getTime())) return date

    return parsed.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  }

  async function startJourney() {
    if (!place.trim() || !year.trim() || !role.trim()) {
      setError('Please complete all three fields.')
      return
    }

    if (!Number.isInteger(Number(year))) {
      setError('Enter a valid historical year.')
      return
    }

    setLoading(true)
    setError('')

    try {
      const res = await fetch(`${API}/playthroughs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          place,
          year: Number(year),
          role,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.detail || `Server error ${res.status}`)
      }

      const data = await res.json()

      setCharacter(data.character_state)
      setPlaythroughId(String(data.playthrough_id))
      setEntries([])
      setFinished(false)
      setScreen('diary')
    } catch (err) {
      console.error(err)
      setError(
        err instanceof Error
          ? err.message
          : 'Could not create your character. Is the backend running?',
      )
    } finally {
      setLoading(false)
    }
  }

  function startDemo() {
    setCharacter({
      name: 'Rustam Khan',
      age: 34,
      occupation: 'Merchant',
      location: 'Agra',
      personality_traits: ['Cautious', 'Curious', 'Ambitious'],
    })

    setPlace('Agra')
    setYear('1556')
    setRole('Merchant')
    setPlaythroughId('demo')
    setFinished(false)

    setEntries([
      {
        event_title: 'Second Battle of Panipat',
        new_date: '1556-11-05',
        narrative:
          'The winds carried the sound of drums from the north. Word has come that the young emperor has won at Panipat. The bazaar is restless, and I have decided to keep my silk safe until the dust settles.',
      },
    ])

    setError('')
    setScreen('diary')
  }

  function addDemoEntry() {
    // demo starts with 1 entry; DEMO_NEXT supplies the following ones
    const next = DEMO_NEXT[entries.length - 1]
    if (!next) {
      setFinished(true)
      return
    }
    setEntries((previous) => [...previous, next])
  }

  async function nextEvent() {
    if (loading || finished) return

    setError('')
    setLoading(true)

    try {
      if (demo) {
        addDemoEntry()
        return
      }

      const res = await fetch(`${API}/playthroughs/${playthroughId}/advance`, {
        method: 'POST',
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.detail || `Server error ${res.status}`)
      }

      const data = await res.json()

      if (data.finished) {
        setFinished(true)
        return
      }

      if (!data.narrative || !data.new_date) {
        throw new Error('The server did not return a diary entry.')
      }

      setEntries((previous) => [
        ...previous,
        {
          event_title: data.event_title || 'A turning point',
          narrative: data.narrative,
          new_date: data.new_date,
        },
      ])
    } catch (err) {
      console.error(err)
      setError(
        err instanceof Error ? err.message : 'Could not load the next event.',
      )
    } finally {
      setLoading(false)
    }
  }

  function newJourney() {
    setCharacter(null)
    setEntries([])
    setPlaythroughId('')
    setFinished(false)
    setError('')
    setScreen('setup')
  }

  if (screen === 'setup') {
    return (
      <main className="landing">
        <div className="landing-grain" />

        <nav className="landing-nav">
          <div className="brand">
            <span className="brand-symbol">✦</span>
            CHRONICLE
          </div>
          <span className="nav-caption">A LIFE THROUGH HISTORY</span>
        </nav>

        <section className="landing-content">
          <div className="landing-copy">
            <span className="eyebrow">
              <span className="gold-line" />
              YOUR STORY BEGINS HERE
            </span>

            <h1>
              History is written
              <br />
              by those who <em>live it.</em>
            </h1>

            <p>
              Step into another era. Build a life, make decisions,
              witness historical events and leave your mark on time.
            </p>

            <div className="landing-details">
              <div>
                <span className="detail-icon">⌛</span>
                <span>Choose your era</span>
              </div>
              <div>
                <span className="detail-icon">♜</span>
                <span>Create your identity</span>
              </div>
              <div>
                <span className="detail-icon">✎</span>
                <span>Write your history</span>
              </div>
            </div>
          </div>

          <div className="creation-card">
            <div className="card-topline">
              <span>THE BEGINNING</span>
              <span>01 / 01</span>
            </div>

            <div className="creation-heading">
              <span className="small-gold">✧ ESTABLISH YOUR LEGACY ✧</span>
              <h2>Create your character</h2>
              <p>Every great story begins somewhere.</p>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault()
                startJourney()
              }}
              className="creation-form"
            >
              <label>
                <span>YOUR HOMELAND</span>
                <select
                  value={place}
                  onChange={(event) => setPlace(event.target.value)}
                >
                  {PLACES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>THE YEAR</span>
                <input
                  type="number"
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                  placeholder="e.g. 1556"
                />
              </label>

              <label>
                <span>YOUR OCCUPATION</span>
                <input
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  placeholder="e.g. Merchant, Soldier, Scholar"
                />
              </label>

              {error && <p className="error-message">{error}</p>}

              <button
                className="gold-button"
                type="submit"
                disabled={loading}
              >
                {loading ? 'Creating your character...' : 'Begin your journey'}
                <span>→</span>
              </button>
            </form>

            <div className="demo-divider">
              <span />
              OR
              <span />
            </div>

            <button className="demo-button" onClick={startDemo}>
              Explore a sample journey ↗
            </button>
          </div>
        </section>

        <footer className="landing-footer">
          <span>CHRONICLE © 2026</span>
          <span>EVERY LIFE HAS A STORY</span>
        </footer>
      </main>
    )
  }

  if (!character) return null

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand sidebar-brand">
          <span className="brand-symbol">✦</span>
          CHRONICLE
        </div>

        <div className="sidebar-section-label">YOUR WORLD</div>

        <button className="nav-item active">
          <span>▤</span> The Journal
        </button>

        <div className="sidebar-section-label second-label">YOUR IDENTITY</div>

        <div className="sidebar-profile">
          <div className="avatar">{character.name.charAt(0)}</div>
          <div>
            <strong>{character.name}</strong>
            <small>{character.occupation}</small>
          </div>
        </div>

        <div className="sidebar-bottom">
          <span>✧</span>
          <p>Every moment shapes the story yet to come.</p>
          <button onClick={newJourney}>＋ New journey</button>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div>
            <span className="breadcrumb">YOUR WORLD / </span>
            <span className="breadcrumb-current">THE JOURNAL</span>
          </div>

          <div className="topbar-right">
            <span className={`status-dot ${demo ? 'demo-dot' : ''}`} />
            <span>{demo ? 'DEMO MODE' : 'JOURNEY ACTIVE'}</span>
          </div>
        </header>

        <div className="dashboard-content">
          <section className="welcome-section">
            <div>
              <span className="eyebrow">
                <span className="gold-line" />
                {dateLabel(currentDate).toUpperCase()}
              </span>

              <h1>
                The life of <em>{character.name}</em>
              </h1>

              <p>{`${character.occupation} · ${character.location}`}</p>
            </div>

            <div className="date-seal">
              <span>THE YEAR</span>
              <strong>{currentDate.slice(0, 4)}</strong>
              <small>YOUR ERA</small>
            </div>
          </section>

          {error && (
            <div className="error-message dashboard-error">{error}</div>
          )}

          <section className="overview-grid">
            <article className="overview-card">
              <span className="overview-icon">⌖</span>
              <div>
                <small>YOUR LOCATION</small>
                <strong>{character.location}</strong>
              </div>
            </article>

            <article className="overview-card">
              <span className="overview-icon">♜</span>
              <div>
                <small>YOUR OCCUPATION</small>
                <strong>{character.occupation}</strong>
              </div>
            </article>

            <article className="overview-card">
              <span className="overview-icon">✧</span>
              <div>
                <small>PERSONALITY</small>
                <strong>{character.personality_traits.length} traits</strong>
              </div>
            </article>

            <article className="overview-card">
              <span className="overview-icon">▤</span>
              <div>
                <small>EVENTS WITNESSED</small>
                <strong>{entries.length}</strong>
              </div>
            </article>
          </section>

          <section className="workspace-grid">
            <div className="journal-column">
              <div className="section-heading">
                <div>
                  <span className="small-gold">YOUR PERSONAL RECORD</span>
                  <h2>The Journal</h2>
                </div>

                <span className="entry-count">{entries.length} ENTRIES</span>
              </div>

              <div className="journal-list">
                {loading && (
                  <div className="empty-journal">
                    <span>⌛</span>
                    <h3>Searching the pages of history...</h3>
                    <p>This can take up to 30 seconds.</p>
                  </div>
                )}

                {!loading && entries.length === 0 && (
                  <div className="empty-journal">
                    <span>✎</span>
                    <h3>Your story awaits.</h3>
                    <p>
                      Press "Next event" to witness the first great moment of
                      your era.
                    </p>
                  </div>
                )}

                {[...entries].reverse().map((entry, index) => (
                  <article
                    className="journal-entry"
                    key={`${entry.new_date}-${index}`}
                  >
                    <div className="entry-date">
                      <span>CHAPTER {entries.length - index}</span>
                      <time>{dateLabel(entry.new_date)}</time>
                    </div>
                    <span className="small-gold">{entry.event_title}</span>
                    <div className="entry-decoration">“</div>
                    <p>{entry.narrative}</p>
                    <div className="entry-footer">
                      <span>PERSONAL CHRONICLE</span>
                      <span>✧</span>
                    </div>
                  </article>
                ))}
              </div>
            </div>

            <aside className="right-column">
              <section className="control-card">
                <span className="small-gold">MOVE THROUGH HISTORY</span>
                <h2>Journey through time</h2>
                <p>Skip ahead to the next major event in Indian history.</p>

                <button
                  className="gold-button"
                  disabled={loading || finished}
                  onClick={nextEvent}
                >
                  {finished
                    ? 'No more events'
                    : loading
                      ? 'Writing...'
                      : 'Next event →'}
                </button>

                {finished && (
                  <p className="control-note">
                    ✧ You have lived through every event this era has to offer.
                  </p>
                )}
              </section>

              <section className="traits-card">
                <span className="small-gold">WHO YOU ARE</span>
                <h2>Personality</h2>
                <div className="trait-list">
                  {character.personality_traits.map((trait) => (
                    <span key={trait}>{trait}</span>
                  ))}
                </div>
              </section>
            </aside>
          </section>

          <footer className="dashboard-footer">
            <span>CHRONICLE © 2026</span>
            <span>YOUR LIFE. YOUR HISTORY. YOUR LEGACY.</span>
          </footer>
        </div>
      </section>
    </main>
  )
}

export default App