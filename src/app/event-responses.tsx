import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from 'baseui/button'
import { eventPath, eventRequest, type SharedEvent } from './event-client'
import { displayZone } from './event-dates'
import { eventPages, overlap } from './event-pages'
import AvailabilityGrid from './availability-grid'
import EventHeader from './event-header'
import ShareButton from './share-button'
import Icon from './ui-icon'
import styles from './event.module.css'
import layout from './page.module.css'
import grid from './responses.module.css'

type Responses = SharedEvent['responses']

function duration(count: number) {
  if (!count) return 'No times selected'
  const hours = Math.floor(count / 2)
  return [hours && `${hours} hr`, count % 2 && '30 min', 'selected'].filter(Boolean).join(' ')
}

function GroupDetails({
  people,
  slot,
  description,
}: {
  people: Responses
  slot: number
  description: string
}) {
  const count = people.filter((p) => p.slots.includes(slot)).length
  return (
    <aside className={grid.panel} aria-label="Who’s free">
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
            <p>{description}</p>
          </div>
          <ul>
            {people.map((person) => {
              const available = person.slots.includes(slot)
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

type Props = {
  event: SharedEvent
  edit: () => void
  onSaved: (updated: SharedEvent) => void
}

export default function EventResponses({ event, edit, onSaved }: Props) {
  const people = event.responses
  const mine = people.find((p) => p.mine)
  const [name, setName] = useState(mine?.name ?? '')
  const [selected, setSelected] = useState(() => new Set(mine?.slots))
  const [group, setGroup] = useState(false)
  const [highlight, setHighlight] = useState('')
  const eventZone = useMemo(() => displayZone(event.timeZone), [event.timeZone])
  const [zone, setZone] = useState(eventZone)
  const [index, setIndex] = useState(0)
  const [inspected, setInspected] = useState<number>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const local = Intl.DateTimeFormat().resolvedOptions().timeZone
  const pages = useMemo(() => eventPages(event.windows, zone), [event.windows, zone])
  const { week, labels, title } = pages[index]
  const visible = useMemo(
    () => (highlight ? people.filter((p) => p.id === highlight) : people),
    [highlight, people],
  )
  const counts = useMemo(() => overlap(visible), [visible])
  const active = inspected ?? week[0].slots[0]
  const day = week.find((day) => day.slots.includes(active))!
  const row = day.slots.indexOf(active)
  const dirty =
    name.trim() !== (mine?.name ?? '') ||
    selected.size !== (mine?.slots.length ?? 0) ||
    !!mine?.slots.some((s) => !selected.has(s))

  useEffect(() => {
    if (!dirty) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function navigate(page: number) {
    setIndex(page)
    setInspected(undefined)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Enter your name to save.')
    const answer = { name: name.trim(), slots: [...selected].sort((a, b) => a - b), revision: event.revision }
    setError('')
    setSaving(true)
    try {
      const { id } = await eventRequest(event.id, 'PUT', answer)
      const saved = { id, mine: true, name: answer.name, slots: answer.slots }
      // Reflect only the explicit save. Refresh other responses on the next page load.
      const responses = mine ? people.map((person) => (person.mine ? saved : person)) : [...people, saved]
      onSaved({ ...event, responses })
      setName(answer.name)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const content = (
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
            <Icon name="people" />
            Group ({people.length})
          </button>
        </div>
        <div className={grid.zone}>
          <Icon name="globe" size={16} />
          {eventZone === local ? (
            eventZone.replaceAll('_', ' ')
          ) : (
            <select
              aria-label="Display time zone"
              value={zone}
              onChange={(e) => {
                setZone(e.target.value)
                navigate(0)
              }}
            >
              <option value={eventZone}>
                {eventZone === event.timeZone
                  ? eventZone.replaceAll('_', ' ') + ' (event)'
                  : 'UTC (fallback)'}
              </option>
              <option value={local}>{local.replaceAll('_', ' ')} (you)</option>
            </select>
          )}
        </div>
      </div>
      <div className={grid.workspace}>
        <section className={layout.calendar} aria-label="Event times">
          <div className={layout.toolbar}>
            <h2 aria-live="polite">{title}</h2>
            {pages.length > 1 && (
              <div className={grid.pager}>
                <button
                  aria-label="Previous dates"
                  disabled={index === 0}
                  onClick={() => navigate(index - 1)}
                >
                  <Icon name="left" />
                </button>
                <span>
                  {index + 1}/{pages.length}
                </span>
                <button
                  aria-label="Next dates"
                  disabled={index === pages.length - 1}
                  onClick={() => navigate(index + 1)}
                >
                  <Icon name="right" />
                </button>
              </div>
            )}
          </div>
          {group ? (
            <div className={grid.legend}>
              <span>
                Fewer <i /> More
              </span>
              <select
                aria-label="Show availability for"
                value={highlight}
                onChange={(e) => setHighlight(e.target.value)}
              >
                <option value="">Everyone</option>
                {people.map((person, i) => (
                  <option key={person.id} value={person.id}>
                    {i + 1}. {person.name}
                    {person.mine && ' (you)'}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className={grid.hint}>Tap or hold and drag to mark when you’re free.</p>
          )}
          <div className={grid.table} data-transition={labels[0].split(' ').length > 2}>
            <AvailabilityGrid
              key={`${zone}-${index}-${group}`}
              week={week}
              labels={labels}
              startsToday={false}
              selected={selected}
              onChange={setSelected}
              group={group ? { counts, total: visible.length, active, inspect: setInspected } : undefined}
            />
          </div>
        </section>
        {group ? (
          <GroupDetails
            people={visible}
            slot={active}
            description={`${day.label} · ${labels[row]} – ${labels[row + 1]}`}
          />
        ) : (
          <form className={grid.panel} onSubmit={save} aria-label="Your response">
            <div className={grid.summary}>
              <h2>{duration(selected.size)}</h2>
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
                onChange={(e) => {
                  setName(e.target.value)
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
                  : 'Anyone with the link can see your name and times.'}
            </div>
          </form>
        )}
      </div>
      <p className={grid.reload}>Reload to see new responses.</p>
    </main>
  )
  return (
    <>
      <EventHeader dirty={dirty} />
      {content}
    </>
  )
}
