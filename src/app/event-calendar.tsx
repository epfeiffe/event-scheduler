import { useState } from 'react'
import { dateGrid, fitsSpan, moveMonth } from './event-dates'
import Icon from './ui-icon'
import styles from './event.module.css'

type Props = { dates: string[]; today: string; onChange: (dates: string[]) => void }

export default function EventCalendar({ dates, today, onChange }: Props) {
  const [month, setMonth] = useState((dates[0] ?? today).slice(0, 7))
  const title = new Date(month + '-01T00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
  return (
    <section className={styles.picker} aria-label="Possible dates">
      <div className={styles.between}>
        <h2 aria-live="polite">{title}</h2>
        <div className={styles.monthControls}>
          <button type="button" aria-label="Previous month" onClick={() => setMonth(moveMonth(month, -1))}>
            <Icon name="left" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => setMonth(moveMonth(month, 1))}>
            <Icon name="right" />
          </button>
        </div>
      </div>
      <div className={styles.month}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <span key={day}>{day}</span>
        ))}
        {dateGrid(month).map(({ key, number, label, column }) => {
          const chosen = dates.includes(key)
          return (
            <button
              type="button"
              key={key}
              style={{ gridColumn: column }}
              aria-label={label}
              aria-current={key === today ? 'date' : undefined}
              aria-pressed={chosen}
              disabled={!fitsSpan(dates, key)}
              onClick={() => onChange(chosen ? dates.filter((d) => d !== key) : [...dates, key].sort())}
            >
              {number}
            </button>
          )
        })}
      </div>
      <div className={styles.count}>
        <span aria-live="polite">
          {dates.length
            ? `${dates.length} date${dates.length === 1 ? '' : 's'} selected`
            : 'Pick dates within a 31-day span'}
        </span>
        {dates.length > 0 && (
          <button type="button" onClick={() => onChange([])}>
            Clear dates
          </button>
        )}
      </div>
    </section>
  )
}
