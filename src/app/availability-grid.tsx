import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { slotMs, timeLabel, type Week } from './availability'
import styles from './page.module.css'

type Position = { day: number; row: number }
type Anchor = Position & { initial: Set<number> }
type Props = {
  week: Week
  startsToday: boolean
  selected: Set<number>
  onChange: (selection: Set<number>) => void
  labels?: string[]
  group?: {
    counts: Map<number, number>
    total: number
    active: number
    inspect: (slot: number) => void
  }
}

export default function AvailabilityGrid({ week, startsToday, selected, onChange, labels, group }: Props) {
  const drag = useRef<(Anchor & { moved: boolean }) | null>(null)
  const cancelTouch = useRef<(() => void) | null>(null)
  const [focus, setFocus] = useState<Position>({ day: 0, row: 0 })

  useEffect(() => () => cancelTouch.current?.(), [])

  // Rebuild from the original selection so dragging back shrinks the rectangle.
  function paint(start: Anchor, day: number, row: number) {
    const next = new Set(start.initial)
    const erase = next.has(week[start.day].slots[start.row])
    for (let d = Math.min(start.day, day); d <= Math.max(start.day, day); d++) {
      for (let r = Math.min(start.row, row); r <= Math.max(start.row, row); r++) {
        const time = week[d].slots[r]
        if (erase) next.delete(time)
        else next.add(time)
      }
    }
    onChange(next)
  }

  // Immediate swipes scroll normally. Only a deliberate hold starts painting.
  function startTouch(target: HTMLButtonElement, day: number, row: number) {
    const anchor = { day, row, initial: selected }
    const controller = new AbortController()
    const { signal } = controller
    let active = false
    let last = target
    const timer = window.setTimeout(() => {
      active = true
      paint(anchor, day, row)
    }, 300)

    function cancel() {
      window.clearTimeout(timer)
      controller.abort()
      cancelTouch.current = null
    }
    cancelTouch.current = cancel

    // React delegates touch events passively. Attach cancellable listeners
    // only for this gesture to prevent scrolling and the synthetic click.
    target.addEventListener(
      'touchmove',
      (event) => {
        if (!active || event.touches.length !== 1) return cancel()
        event.preventDefault()
        const { clientX, clientY } = event.touches[0]
        const cell = document.elementFromPoint(clientX, clientY)
        if (cell === last || !(cell instanceof HTMLButtonElement) || !cell.dataset.cell) return
        last = cell
        const [d, r] = cell.dataset.cell.split('-').map(Number)
        paint(anchor, d, r)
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

  function move(event: KeyboardEvent<HTMLButtonElement>, day: number, row: number) {
    switch (event.key) {
      case 'ArrowLeft':
        day--
        break
      case 'ArrowRight':
        day++
        break
      case 'ArrowUp':
        row--
        break
      case 'ArrowDown':
        row++
        break
      default:
        return
    }
    event.preventDefault()
    event.currentTarget
      .closest('table')
      ?.querySelector<HTMLButtonElement>(`[data-cell="${day}-${row}"]`)
      ?.focus()
  }

  return (
    <table
      className={styles.grid}
      aria-label={group ? 'Group availability' : 'Availability in 30-minute slots'}
      onMouseLeave={() => {
        drag.current = null
      }}
    >
      <thead>
        <tr>
          <th scope="col">
            <span className={styles.hidden}>Time</span>
          </th>
          {week.map(({ date, weekday, dayNumber }, i) => (
            <th scope="col" key={date.getTime()} aria-current={startsToday && i === 0 ? 'date' : undefined}>
              {weekday}
              <span>{dayNumber}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {week[0].slots.map((time, row) => {
          const start = labels?.[row] ?? timeLabel(time)
          const end = labels?.[row + 1] ?? timeLabel(time + slotMs)
          return (
            <tr key={row}>
              <th scope="row">
                <span>{start}</span>
              </th>
              {week.map(({ label, slots }, day) => {
                const slot = slots[row]
                const description = `${label}, ${start} to ${end}`
                const count = group?.counts.get(slot) ?? 0
                const level = group && Math.ceil((4 * count) / Math.max(1, group.total))
                return (
                  <td key={slot}>
                    <button
                      aria-label={
                        group ? `${description}, ${count} of ${group.total} available` : description
                      }
                      aria-pressed={group ? undefined : selected.has(slot)}
                      data-level={level}
                      data-active={group?.active === slot || undefined}
                      title={`${start} – ${end}`}
                      data-cell={`${day}-${row}`}
                      tabIndex={focus.day === day && focus.row === row ? 0 : -1}
                      onFocus={() => {
                        setFocus({ day, row })
                        group?.inspect(slot)
                      }}
                      onKeyDown={(event) => move(event, day, row)}
                      onTouchStart={(event) => {
                        if (group) return
                        cancelTouch.current?.()
                        if (event.touches.length === 1) startTouch(event.currentTarget, day, row)
                      }}
                      onMouseDown={(event) => {
                        if (!group && event.button === 0)
                          drag.current = { day, row, initial: selected, moved: false }
                      }}
                      onMouseEnter={(event) => {
                        if (group) return
                        if (event.buttons === 1 && drag.current) {
                          drag.current.moved = true
                          paint(drag.current, day, row)
                        }
                      }}
                      onClick={(event) => {
                        if (group) return group.inspect(slot)
                        if (!event.detail || !drag.current?.moved) {
                          paint({ day, row, initial: selected }, day, row)
                        }
                        drag.current = null
                      }}
                    >
                      {group && count > 0 ? count : null}
                    </button>
                  </td>
                )
              })}
            </tr>
          )
        })}
      </tbody>
      <tfoot aria-hidden="true">
        <tr>
          <th>{labels?.at(-1) ?? timeLabel(week[0].slots.at(-1)! + slotMs)}</th>
          <td colSpan={week.length} />
        </tr>
      </tfoot>
    </table>
  )
}
