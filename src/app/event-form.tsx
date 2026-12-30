import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from 'baseui/button'
import { Modal, ModalBody, ModalFooter, ModalHeader } from 'baseui/modal'
import { Select } from 'baseui/select'
import { eventRequest, type SharedEvent } from './event-client'
import { addDays, dateKey, datesBetween } from './event-dates'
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
  const [fullDay, setFullDay] = useState(existing?.fullDay ?? false)
  const [dates, setDates] = useState(initial?.dates ?? [])
  const [start, setStart] = useState(initial && 'start' in initial ? initial.start : '09:00')
  const [end, setEnd] = useState(initial && 'end' in initial ? initial.end : '17:00')
  const [dateMode, setDateMode] = useState<'individual' | 'range'>('individual')
  const [rangeStart, setRangeStart] = useState('')
  const [rangeEnd, setRangeEnd] = useState('')
  const [pendingMode, setPendingMode] = useState<'individual' | 'range' | null>(null)
  const [pendingFullDay, setPendingFullDay] = useState<boolean | null>(null)
  const [replace, setReplace] = useState(!existing)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function requestDateMode(next: 'individual' | 'range') {
    if (next === dateMode) return
    const hasSelection = dateMode === 'individual' ? dates.length > 0 : Boolean(rangeStart || rangeEnd)
    if (hasSelection) {
      setPendingMode(next)
      return
    }
    setDateMode(next)
  }

  function requestAvailabilityMode(next: boolean) {
    if (next === fullDay) return
    if (existing) {
      setPendingFullDay(next)
      return
    }
    setFullDay(next)
  }

  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone
    const current = existing?.timeZone ?? local
    setLocalZone(local)
    setZone(current)
  }, [existing])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const selectedDates = dateMode === 'range' ? datesBetween(rangeStart, rangeEnd) : dates
    if (!title.trim()) return setError('Enter an event title.')
    if (replace && dateMode === 'range' && (!rangeStart || !rangeEnd)) {
      return setError('Choose a start and end date for the range.')
    }
    if (replace && !selectedDates.length) return setError('Choose at least one date.')
    if (replace && !fullDay && start >= end) return setError('The end must be later than the start.')
    setSaving(true)
    setError('')
    const details = { title: title.trim(), timeZone: zone, fullDay }
    const schedule = fullDay ? { dates: selectedDates } : { dates: selectedDates, start, end }
    // Merely opening the date picker must not reinterpret wall times in a new zone.
    const changed =
      fullDay !== existing?.fullDay ||
      !initial ||
      ('start' in initial && (initial.start !== start || initial.end !== end)) ||
      initial.dates.join() !== selectedDates.join()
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
                Change dates or availability type
              </label>
              {replace && !initial && (
                <p>
                  The current times don’t fit one daily window in this time zone. Choose all dates and hours
                  again to replace them.
                </p>
              )}
              <p>
                {replace
                  ? fullDay
                    ? 'Responses for removed dates will be dropped. Changing availability type clears all responses.'
                    : 'Times outside the new schedule will be removed from responses. Changing availability type clears all responses.'
                  : fullDay
                    ? 'Changing only the time zone keeps the same dates as whole days in the new zone.'
                    : 'Changing only the time zone keeps the same moments for everyone.'}
              </p>
            </div>
          )}
          {replace && (
            <fieldset className={styles.dateModes}>
              <legend>Availability type</legend>
              <label>
                <input
                  type="radio"
                  name="availability-type"
                  value="times"
                  checked={!fullDay}
                  onChange={() => requestAvailabilityMode(false)}
                />
                Daily time window
              </label>
              <label>
                <input
                  type="radio"
                  name="availability-type"
                  value="full-day"
                  checked={fullDay}
                  onChange={() => requestAvailabilityMode(true)}
                />
                Whole day
              </label>
              {fullDay && (
                <p className={styles.modeHint}>Participants choose available or unavailable once for each date.</p>
              )}
            </fieldset>
          )}
          {replace && zone && (
            <>
              <fieldset className={styles.dateModes}>
                <legend>How do you want to choose dates?</legend>
                <label>
                  <input
                    type="radio"
                    name="date-mode"
                    value="individual"
                    checked={dateMode === 'individual'}
                    onChange={() => requestDateMode('individual')}
                  />
                  Pick individual dates
                </label>
                <label>
                  <input
                    type="radio"
                    name="date-mode"
                    value="range"
                    checked={dateMode === 'range'}
                    onChange={() => requestDateMode('range')}
                  />
                  Pick a continuous range
                </label>
              </fieldset>
              {dateMode === 'individual' ? (
                <EventCalendar dates={dates} today={dateKey(Date.now(), zone)} onChange={setDates} />
              ) : (
                <div className={styles.dateRange}>
                  <p>Choose a start date and an end date, up to 31 days apart.</p>
                  <label>
                    Start date
                    <input
                      type="date"
                      value={rangeStart}
                      onChange={(event) => {
                        const next = event.target.value
                        setRangeStart(next)
                        if (
                          rangeEnd &&
                          (rangeEnd < next || Date.parse(rangeEnd) - Date.parse(next) > 30 * 86_400_000)
                        ) {
                          setRangeEnd('')
                        }
                      }}
                    />
                  </label>
                  <label>
                    End date
                    <input
                      type="date"
                      value={rangeEnd}
                      min={rangeStart || undefined}
                      max={rangeStart ? addDays(rangeStart, 30) : undefined}
                      disabled={!rangeStart}
                      onChange={(event) => setRangeEnd(event.target.value)}
                    />
                  </label>
                  {rangeStart && rangeEnd && (
                    <p aria-live="polite">{datesBetween(rangeStart, rangeEnd).length} dates selected</p>
                  )}
                </div>
              )}
            </>
          )}
          {replace && !fullDay && (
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
      <Modal
        isOpen={Boolean(pendingMode)}
        role="alertdialog"
        onClose={() => setPendingMode(null)}
        closeable
      >
        <ModalHeader>Replace selected dates?</ModalHeader>
        <ModalBody>
          Switching date modes clears your current date selection. You can choose new dates after switching.
        </ModalBody>
        <ModalFooter>
          <Button kind="tertiary" onClick={() => setPendingMode(null)}>
            Keep current dates
          </Button>
          <Button
            onClick={() => {
              if (pendingMode) setDateMode(pendingMode)
              setDates([])
              setRangeStart('')
              setRangeEnd('')
              setPendingMode(null)
            }}
          >
            Switch date mode
          </Button>
        </ModalFooter>
      </Modal>
      <Modal
        isOpen={pendingFullDay !== null}
        role="alertdialog"
        onClose={() => setPendingFullDay(null)}
        closeable
      >
        <ModalHeader>Change availability type?</ModalHeader>
        <ModalBody>
          Saving this change clears all participant responses. Everyone will need to respond again.
        </ModalBody>
        <ModalFooter>
          <Button kind="tertiary" onClick={() => setPendingFullDay(null)}>
            Keep current type
          </Button>
          <Button
            onClick={() => {
              if (pendingFullDay !== null) setFullDay(pendingFullDay)
              setPendingFullDay(null)
            }}
          >
            Change type
          </Button>
        </ModalFooter>
      </Modal>
    </main>
  )
}
