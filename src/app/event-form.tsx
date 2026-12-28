import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from 'baseui/button'
import { Select } from 'baseui/select'
import { eventRequest, type SharedEvent } from './event-client'
import { dateKey } from './event-dates'
import EventCalendar from './event-calendar'
import Icon from './ui-icon'
import { filterTimeZones, selectedTimeZone, timeZoneOptions } from './time-zones'
import styles from './event.module.css'

const times = Array.from({ length: 49 }, (_, i) => {
  const hour = Math.floor(i / 2)
  const minutes = i % 2 ? '30' : '00'
  return {
    value: `${String(hour).padStart(2, '0')}:${minutes}`,
    label: hour === 24 ? 'Midnight' : `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`,
  }
})

type Props = {
  existing?: SharedEvent
  onSaved: (event: SharedEvent) => void
  onCancel?: () => void
}

export default function EventForm({ existing, onSaved, onCancel }: Props) {
  const [title, setTitle] = useState(existing?.title ?? '')
  const [zone, setZone] = useState(existing?.timeZone ?? '')
  const [localZone, setLocalZone] = useState('')
  const zones = useMemo(() => timeZoneOptions(zone, localZone), [zone, localZone])
  const selectedZone = useMemo(() => selectedTimeZone(zones, zone), [zones, zone])
  const initial = existing?.editSchedule
  const [dates, setDates] = useState(initial?.dates ?? [])
  const [start, setStart] = useState(initial?.start ?? '09:00')
  const [end, setEnd] = useState(initial?.end ?? '17:00')
  const [replace, setReplace] = useState(!existing)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone
    const current = existing?.timeZone ?? local
    setLocalZone(local)
    setZone(current)
  }, [existing])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Enter an event title.')
    if (replace && !dates.length) return setError('Choose at least one date.')
    if (replace && start >= end) return setError('The end must be later than the start.')
    setSaving(true)
    setError('')
    const details = { title: title.trim(), timeZone: zone }
    const schedule = { dates, start, end }
    // Merely opening the date picker must not reinterpret wall times in a new zone.
    const changed =
      !initial || initial.start !== start || initial.end !== end || initial.dates.join() !== dates.join()
    try {
      const saved = existing
        ? await eventRequest(existing.id, 'PATCH', {
            ...details,
            revision: existing.revision,
            ...(replace && changed && { schedule }),
          })
        : await eventRequest('', 'POST', { ...details, schedule })
      onSaved(saved)
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <main className={styles.container}>
      <div className={styles.intro}>
        <h1>{existing ? 'Edit event' : 'Create an event'}</h1>
        <p>
          {existing
            ? 'Only this browser can edit the event settings.'
            : 'Pick a few dates and share a link to find a time together.'}
        </p>
      </div>
      <form onSubmit={submit} aria-label="Event settings">
        <fieldset disabled={saving} className={styles.form}>
          <label className={styles.title}>
            Event title
            <input
              placeholder="Friday dinner"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              autoComplete="off"
            />
          </label>
          {existing && (
            <div className={styles.change}>
              <label>
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />{' '}
                Change dates or hours
              </label>
              {replace && !initial && (
                <p>
                  The current times don’t fit one daily window in this time zone. Choose all dates and hours
                  again to replace them.
                </p>
              )}
              <p>
                {replace
                  ? 'Times outside the new schedule will be removed from all responses.'
                  : 'Changing only the time zone keeps the same moments for everyone.'}
              </p>
            </div>
          )}
          {replace && zone && (
            <EventCalendar dates={dates} today={dateKey(Date.now(), zone)} onChange={setDates} />
          )}
          {replace && (
            <div className={styles.hours}>
              <label>
                Start time
                <select value={start} onChange={(e) => setStart(e.target.value)}>
                  {times.slice(0, -1).map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                End time
                <select value={end} onChange={(e) => setEnd(e.target.value)}>
                  {times.slice(1).map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className={styles.zone}>
            <label id="event-time-zone-label" htmlFor="event-time-zone">
              Event time zone
            </label>
            <Select
              id="event-time-zone"
              aria-labelledby="event-time-zone-label"
              type="search"
              searchable
              clearable={false}
              maxDropdownHeight="320px"
              options={zones}
              value={selectedZone}
              valueKey="id"
              labelKey="label"
              placeholder="Search city, time zone, or abbreviation"
              noResultsMsg="No matching time zones"
              filterOptions={filterTimeZones}
              onChange={({ value }) => {
                if (value[0]?.id) setZone(String(value[0].id))
              }}
            />
            <span className={styles.zoneHint}>Search by city, time zone name, or abbreviation.</span>
          </div>
          <div className={styles.submit}>
            {error && <p role="alert">{error}</p>}
            <Button
              type="submit"
              disabled={!zone || saving}
              isLoading={saving}
              endEnhancer={<Icon name="arrow" />}
            >
              {existing ? 'Save changes' : 'Create event'}
            </Button>
            {existing ? (
              <button type="button" onClick={onCancel}>
                Cancel
              </button>
            ) : (
              <p>No account needed. Edit from this browser.</p>
            )}
          </div>
        </fieldset>
      </form>
    </main>
  )
}
