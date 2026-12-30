import { useEffect, useRef, useState } from 'react'
import { dateGrid, datesBetween, fitsSpan, moveMonth } from './event-dates'
import Icon from './ui-icon'
import styles from './event.module.css'

type Props = { dates: string[]; today: string; onChange: (dates: string[]) => void }
type Drag = { start: string; initial: string[]; moved: boolean }

export default function EventCalendar({ dates, today, onChange }: Props) {
  const [month, setMonth] = useState((dates[0] ?? today).slice(0, 7))
  const drag = useRef<Drag | null>(null)
  const cancelTouch = useRef<(() => void) | null>(null)

  useEffect(() => () => cancelTouch.current?.(), [])

  function paint(anchor: Drag, day: string) {
    const next = new Set(anchor.initial)
    const erase = next.has(anchor.start)
    const range = datesBetween(
      anchor.start < day ? anchor.start : day,
      anchor.start > day ? anchor.start : day,
    )
    for (const date of range) {
      if (erase) next.delete(date)
      else if (fitsSpan([...next].sort(), date)) next.add(date)
    }
    onChange([...next].sort())
  }

  function startTouch(target: HTMLButtonElement, day: string) {
    const anchor = { start: day, initial: dates, moved: false }
    const controller = new AbortController()
    const { signal } = controller
    let active = false
    let last: Element = target
    const timer = window.setTimeout(() => {
      active = true
      paint(anchor, day)
    }, 300)

    function cancel() {
      window.clearTimeout(timer)
      controller.abort()
      cancelTouch.current = null
    }
    cancelTouch.current = cancel

    // Keep ordinary swipes scrollable; only a deliberate hold enables painting.
    target.addEventListener(
      'touchmove',
      (event) => {
        if (!active || event.touches.length !== 1) return cancel()
        event.preventDefault()
        const { clientX, clientY } = event.touches[0]
        const cell = document.elementFromPoint(clientX, clientY)
        if (cell === last || !(cell instanceof HTMLButtonElement) || !cell.dataset.date) return
        last = cell
        anchor.moved = true
        paint(anchor, cell.dataset.date)
      },
      { passive: false, signal },
    )
    target.addEventListener(
      'touchend',
      (event) => {
        if (active) event.preventDefault()
        cancel()
      },
      { passive: false, signal },
    )
    target.addEventListener('touchcancel', cancel, { signal })
  }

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
      <div
        className={styles.month}
        onMouseLeave={() => {
          drag.current = null
        }}
      >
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
              data-date={key}
              disabled={!fitsSpan(dates, key)}
              onTouchStart={(event) => {
                cancelTouch.current?.()
                if (event.touches.length === 1) startTouch(event.currentTarget, key)
              }}
              onMouseDown={(event) => {
                if (event.button === 0) drag.current = { start: key, initial: dates, moved: false }
              }}
              onMouseEnter={(event) => {
                if (event.buttons === 1 && drag.current) {
                  drag.current.moved = true
                  paint(drag.current, key)
                }
              }}
              onClick={(event) => {
                if (!event.detail || !drag.current?.moved) {
                  paint({ start: key, initial: dates, moved: false }, key)
                }
                drag.current = null
              }}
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
