import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from 'baseui/button'
import { eventPath, eventRequest, type SharedEvent } from './event-client'
import { dateKey } from './event-dates'
import EventHeader from './event-header'
import ShareButton from './share-button'
import Icon from './ui-icon'
import styles from './event.module.css'
import layout from './page.module.css'
import grid from './responses.module.css'

type Props = { event: SharedEvent; edit: () => void; onSaved: (updated: SharedEvent) => void }
type Responses = SharedEvent['responses']

const dateLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

function GroupDetails({ people, date }: { people: Responses; date: string }) {
  const count = people.filter((person) => person.dates.includes(date)).length
  return (
    <aside className={grid.panel} aria-label="Who’s available">
      {people.length === 0 ? (
        <>
          <h2>No responses yet</h2>
          <p>Share the link to collect availability.</p>
        </>
      ) : (
        <>
          <div aria-live="polite">
            <h2>
              {count} of {people.length} available
            </h2>
            <p>{dateLabel(date)}</p>
          </div>
          <ul>
            {people.map((person) => {
              const available = person.dates.includes(date)
              return (
                <li key={person.id} data-available={available}>
                  <span>
                    {person.name}
                    {person.mine && ' (you)'}
                  </span>
                  <span>{available ? 'Available' : 'Unavailable'}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </aside>
  )
}

export default function FullDayResponses({ event, edit, onSaved }: Props) {
  const people = event.responses
  const mine = people.find((person) => person.mine)
  const dates = useMemo(
    () => event.windows.map(({ start }) => dateKey(start, event.timeZone)),
    [event.windows, event.timeZone],
  )
  const [name, setName] = useState(mine?.name ?? '')
  const [selected, setSelected] = useState(() => new Set(mine?.dates ?? []))
  const [group, setGroup] = useState(false)
  const [highlight, setHighlight] = useState('')
  const [inspected, setInspected] = useState(dates[0] ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const visible = useMemo(
    () => (highlight ? people.filter((person) => person.id === highlight) : people),
    [highlight, people],
  )
  const dirty =
    name.trim() !== (mine?.name ?? '') ||
    selected.size !== (mine?.dates.length ?? 0) ||
    !!mine?.dates.some((date) => !selected.has(date))

  useEffect(() => {
    if (!dirty) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Enter your name to save.')
    const answer = { name: name.trim(), dates: [...selected].sort(), revision: event.revision }
    setError('')
    setSaving(true)
    try {
      const { id } = await eventRequest(event.id, 'PUT', answer)
      const saved = { id, mine: true, name: answer.name, slots: [], dates: answer.dates }
      const responses = mine ? people.map((person) => (person.mine ? saved : person)) : [...people, saved]
      onSaved({ ...event, responses })
      setName(answer.name)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const today = dateKey(Date.now(), event.timeZone)
  const activeDate = dates.includes(inspected) ? inspected : dates[0]
  const groupCounts = new Map(dates.map((date) => [date, visible.filter((person) => person.dates.includes(date)).length]))

  return (
    <>
      <EventHeader dirty={dirty} />
      <main className={grid.main}>
        <div className={styles.overview}>
          <h1>{event.title}</h1>
          <div className={styles.links}>
            {event.isAuthor && (
              <button
                disabled={saving}
                onClick={() => {
                  if (!dirty || window.confirm('Discard your unsaved availability and edit the event?')) edit()
                }}
              >
                <Icon name="edit" /> Edit event
              </button>
            )}
            <ShareButton text={window.location.origin + eventPath(event.id)} eventTitle={event.title} />
          </div>
        </div>
        <div className={grid.controls}>
          <div className={grid.tabs} role="group" aria-label="Availability view">
            <button aria-pressed={!group} onClick={() => setGroup(false)}>
              My availability{dirty && <span aria-label="Unsaved changes"> •</span>}
            </button>
            <button aria-pressed={group} onClick={() => setGroup(true)}>
              <Icon name="people" /> Group ({people.length})
            </button>
          </div>
          <div className={grid.zone}>
            <Icon name="globe" size={16} />
            Whole-day dates · {event.timeZone.replaceAll('_', ' ')}
          </div>
        </div>
        <div className={grid.workspace}>
          <section className={layout.calendar} aria-label="Event dates">
            <div className={layout.toolbar}>
              <h2>Possible dates</h2>
            </div>
            {group ? (
              <div className={grid.legend}>
                <span>Fewer <i /> More</span>
                <select
                  aria-label="Show availability for"
                  value={highlight}
                  onChange={(event) => setHighlight(event.target.value)}
                >
                  <option value="">Everyone</option>
                  {people.map((person, index) => (
                    <option key={person.id} value={person.id}>
                      {index + 1}. {person.name}
                      {person.mine && ' (you)'}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className={grid.hint}>Tap a date to mark yourself available for the whole day.</p>
            )}
            <div className={grid.dayGrid} role="group" aria-label={group ? 'Group availability by date' : 'Your dates'}>
              {dates.map((date) => {
                const label = dateLabel(date)
                const available = selected.has(date)
                const count = groupCounts.get(date) ?? 0
                const level = Math.ceil((4 * count) / Math.max(1, visible.length))
                return (
                  <button
                    type="button"
                    key={date}
                    aria-label={group ? `${label}, ${count} of ${visible.length} available` : `${label}, ${available ? 'Available' : 'Unavailable'}`}
                    aria-pressed={group ? undefined : available}
                    aria-current={date === today ? 'date' : undefined}
                    data-level={group ? level : undefined}
                    data-active={group && date === activeDate ? true : undefined}
                    onClick={() => {
                      if (group) setInspected(date)
                      else {
                        setSelected((current) => {
                          const next = new Set(current)
                          if (next.has(date)) next.delete(date)
                          else next.add(date)
                          return next
                        })
                      }
                    }}
                  >
                    <span>{label}</span>
                    {group ? <strong>{count}</strong> : <small>{available ? 'Available' : 'Unavailable'}</small>}
                  </button>
                )
              })}
            </div>
          </section>
          {group ? (
            <GroupDetails people={visible} date={activeDate} />
          ) : (
            <form className={grid.panel} onSubmit={save} aria-label="Your response">
              <div className={grid.summary}>
                <h2>
                  {selected.size} of {dates.length} dates available
                </h2>
                {selected.size > 0 && (
                  <button type="button" onClick={() => setSelected(new Set())}>
                    Clear all
                  </button>
                )}
              </div>
              <div className={grid.entry}>
                <input
                  aria-label="Your name"
                  placeholder="Your name"
                  value={name}
                  autoComplete="given-name"
                  maxLength={100}
                  disabled={saving}
                  onChange={(event) => {
                    setName(event.target.value)
                    setError('')
                  }}
                />
                <Button type="submit" disabled={saving || (!dirty && !!mine)} isLoading={saving}>
                  Save availability
                </Button>
              </div>
              {error && <p role="alert">{error}</p>}
              <div className={grid.status} role="status">
                {dirty
                  ? 'Unsaved changes'
                  : mine
                    ? 'Availability saved'
                    : 'Anyone with the link can see your name and dates.'}
              </div>
            </form>
          )}
        </div>
        <p className={grid.reload}>Reload to see new responses.</p>
      </main>
    </>
  )
}
