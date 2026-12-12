
import { useEffect, useMemo, useState } from 'react'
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
  narrative: string
  new_date: string
}

interface Event {
  id: number | string
  title: string
  region: string
  start_date: string
}

function App() {
  const [screen, setScreen] = useState<Screen>('setup')
  const [place, setPlace] = useState('Agra')
  const [year, setYear] = useState('1556')
  const [role, setRole] = useState('Merchant')

  const [character, setCharacter] = useState<Character | null>(null)
  const [playthroughId, setPlaythroughId] = useState('')
  const [region, setRegion] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [events, setEvents] = useState<Event[]>([])

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [skipAmount, setSkipAmount] = useState('1')
  const [skipUnit, setSkipUnit] = useState('m')
  const [activeTab, setActiveTab] = useState('diary')

  const demo = playthroughId === 'demo'

  useEffect(() => {
    const controller = new AbortController()

    async function loadEvents() {
      try {
        const res = await fetch(`${API}/events`, {
          signal: controller.signal,
        })
        if (!res.ok) return
        const data = await res.json()
        if (Array.isArray(data)) setEvents(data)
      } catch (err) {
        if (err instanceof Error && err.name !== 'AbortError') {
          console.warn('Events could not be loaded:', err)
        }
      }
    }

    loadEvents()
    return () => controller.abort()
  }, [])

  const currentDate =
    entries.length > 0
      ? entries[entries.length - 1].new_date
      : `${year}-01-01`

  const regionEvents = useMemo(
    () =>
      events
        .filter((event) => !region || event.region === region)
        .sort((a, b) => a.start_date.localeCompare(b.start_date)),
    [events, region],
  )

  const passedEvents = regionEvents.filter(
    (event) => event.start_date <= currentDate,
  )

  const upcomingEvents = regionEvents.filter(
    (event) => event.start_date > currentDate,
  )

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

      if (!res.ok) throw new Error(`Server error ${res.status}`)

      const data = await res.json()

      setCharacter(data.character_state)
      setPlaythroughId(String(data.playthrough_id))
      setRegion(data.region || '')
      setEntries([])
      setScreen('diary')
      setActiveTab('diary')
    } catch (err) {
      console.error(err)
      setError('Could not create your character. Is the backend running?')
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
    setRegion('North India')

    setEntries([
      {
        new_date: '1556-02-01',
        narrative:
          'The winter winds have finally begun to soften. The bazaar is alive with merchants arriving from distant lands. I spent the morning inspecting my silk inventory and negotiating with a trader from Kabul. There is much opportunity in the city, but one must be careful whom to trust.',
      },
      {
        new_date: '1556-03-01',
        narrative:
          'Strange rumours have arrived from the north. Travellers speak of uncertainty in the royal court. Business continues, yet the atmosphere in Agra feels different. I have decided to keep a close eye on the changing political situation.',
      },
    ])

    setError('')
    setScreen('diary')
    setActiveTab('diary')
  }

  function addDemoEntry(skip: string) {
    const date = new Date(`${currentDate}T12:00:00`)
    const amount = Number.parseInt(skip, 10)
    const unit = skip.slice(-1)

    if (unit === 'd') date.setDate(date.getDate() + amount)
    if (unit === 'w') date.setDate(date.getDate() + amount * 7)
    if (unit === 'm') date.setMonth(date.getMonth() + amount)
    if (unit === 'y') date.setFullYear(date.getFullYear() + amount)

    const newDate = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-')

    setEntries((previous) => [
      ...previous,
      {
        new_date: newDate,
        narrative:
          'Time has passed in Agra. The city continues to change, and so does the rhythm of everyday life. New visitors have arrived at the bazaar, fresh opportunities have emerged, and the decisions I make today may shape my future.',
      },
    ])
  }

  async function advanceTime(skip: string) {
    if (loading) return

    setError('')
    setLoading(true)

    try {
      if (demo) {
        addDemoEntry(skip)
        setActiveTab('diary')
        return
      }

      const res = await fetch(
        `${API}/playthroughs/${playthroughId}/advance`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skip }),
        },
      )

      if (!res.ok) throw new Error(`Server error ${res.status}`)

      const data = await res.json()

      const newEntries: Entry[] =
        data.entries ||
        (data.narrative && data.new_date
          ? [{ narrative: data.narrative, new_date: data.new_date }]
          : [])

      if (newEntries.length === 0) {
        throw new Error('The server did not return a diary entry.')
      }

      setEntries((previous) => [...previous, ...newEntries])

      if (data.character_state) {
        setCharacter(data.character_state)
      }

      setActiveTab('diary')
    } catch (err) {
      console.error(err)
      setError(
        err instanceof Error ? err.message : 'Could not advance time.',
      )
    } finally {
      setLoading(false)
    }
  }

  function handleCustomSkip() {
    const amount = Number(skipAmount)

    if (!Number.isInteger(amount) || amount < 1) {
      setError('Enter a valid number greater than zero.')
      return
    }

    advanceTime(`${amount}${skipUnit}`)
  }

  function newJourney() {
    setCharacter(null)
    setEntries([])
    setPlaythroughId('')
    setRegion('')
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

        <button
          className={`nav-item ${activeTab === 'diary' ? 'active' : ''}`}
          onClick={() => setActiveTab('diary')}
        >
          <span>▤</span> The Journal
        </button>

        <button
          className={`nav-item ${activeTab === 'timeline' ? 'active' : ''}`}
          onClick={() => setActiveTab('timeline')}
        >
          <span>◷</span> Timeline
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
            <span className="breadcrumb-current">
              {activeTab === 'diary' ? 'THE JOURNAL' : 'TIMELINE'}
            </span>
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

              <p>
                {character.occupation} · {character.location} ·
                {character.age} years old
              </p>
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
                <strong>
                  {character.personality_traits.length} traits
                </strong>
              </div>
            </article>

            <article className="overview-card">
              <span className="overview-icon">▤</span>
              <div>
                <small>JOURNAL ENTRIES</small>
                <strong>{entries.length}</strong>
              </div>
            </article>
          </section>

          <section className="workspace-grid">
            <div className="journal-column">
              <div className="section-heading">
                <div>
                  <span className="small-gold">YOUR PERSONAL RECORD</span>
                  <h2>
                    {activeTab === 'diary' ? 'The Journal' : 'The Timeline'}
                  </h2>
                </div>

                <span className="entry-count">
                  {activeTab === 'diary' ? `${entries.length} ENTRIES` : `${regionEvents.length} EVENTS`}
                </span>
              </div>

              {activeTab === 'diary' ? (
                <div className="journal-list">
                  {entries.length === 0 && (
                    <div className="empty-journal">
                      <span>✎</span>
                      <h3>Your story awaits.</h3>
                      <p>
                        Time has not yet passed. Advance your journey
                        to write the first chapter of your life.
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
                      <div className="entry-decoration">“</div>
                      <p>{entry.narrative}</p>
                      <div className="entry-footer">
                        <span>PERSONAL CHRONICLE</span>
                        <span>✧</span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="timeline-list">
                  {regionEvents.length === 0 && (
                    <div className="empty-journal">
                      <span>◷</span>
                      <h3>No historical events found.</h3>
                      <p>Events will appear here when available from your backend.</p>
                    </div>
                  )}

                  {regionEvents.map((event) => (
                    <article className="timeline-event" key={event.id}>
                      <span className={`timeline-marker ${event.start_date <= currentDate ? 'passed' : ''}`} />
                      <div>
                        <small>{dateLabel(event.start_date)}</small>
                        <strong>{event.title}</strong>
                        <span>{event.start_date <= currentDate ? 'EVENT HAS PASSED' : 'UPCOMING EVENT'}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <aside className="right-column">
              <section className="control-card">
                <span className="small-gold">CONTROL THE FLOW OF TIME</span>
                <h2>Journey through time</h2>
                <p>Choose how far into the future your story travels.</p>

                <div className="quick-controls">
                  <button disabled={loading} onClick={() => advanceTime('1d')}>
                    <strong>+1</strong><span>DAY</span>
                  </button>
                  <button disabled={loading} onClick={() => advanceTime('1w')}>
                    <strong>+1</strong><span>WEEK</span>
                  </button>
                  <button disabled={loading} onClick={() => advanceTime('1m')}>
                    <strong>+1</strong><span>MONTH</span>
                  </button>
                </div>

                <div className="custom-skip">
                  <label>Custom time jump</label>
                  <div className="skip-inputs">
                    <input
                      type="number"
                      min="1"
                      value={skipAmount}
                      onChange={(event) => setSkipAmount(event.target.value)}
                    />
                    <select
                      value={skipUnit}
                      onChange={(event) => setSkipUnit(event.target.value)}
                    >
                      <option value="d">Days</option>
                      <option value="w">Weeks</option>
                      <option value="m">Months</option>
                      <option value="y">Years</option>
                    </select>
                  </div>
                  <button
                    className="gold-button"
                    disabled={loading}
                    onClick={handleCustomSkip}
                  >
                    {loading ? 'Writing...' : 'Advance time →'}
                  </button>
                </div>

                <p className="control-note">
                  ✧ The passage of time may change everything.
                </p>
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

              <section className="event-summary">
                <span className="small-gold">THE WORLD AROUND YOU</span>
                <h2>Historical events</h2>
                <div className="event-summary-row">
                  <strong>{passedEvents.length}</strong>
                  <span>Past events</span>
                </div>
                <div className="event-summary-row">
                  <strong>{upcomingEvents.length}</strong>
                  <span>Upcoming events</span>
                </div>
                <button onClick={() => setActiveTab('timeline')}>
                  Explore timeline →
                </button>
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
