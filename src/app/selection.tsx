import { useState } from 'react'
import { rangesFor, shareText, slotMs } from './availability'
import Icon from './ui-icon'
import ShareButton from './share-button'
import styles from './page.module.css'

type Props = { selected: Set<number>; onChange: (next: Set<number>) => void }

export default function Selection({ selected, onChange }: Props) {
  const [expanded, setExpanded] = useState(false)
  const ranges = rangesFor(selected)
  const empty = !selected.size
  const open = expanded && !empty
  const duration = selected.size === 1 ? '30 min' : `${selected.size / 2} hr`

  function remove(start: number, end: number) {
    const next = new Set(selected)
    for (let slot = start; slot < end; slot += slotMs) next.delete(slot)
    if (!next.size) setExpanded(false)
    onChange(next)
  }

  return (
    <aside aria-label="Selected times" className={styles.summary} data-expanded={open}>
      <div id="selection" className={styles.details}>
        <div className={styles.row}>
          <h2>
            <Icon name="clock" size={20} />
            Selected times
          </h2>
          {!empty && (
            <button
              onClick={() => {
                onChange(new Set())
                setExpanded(false)
              }}
            >
              Clear all
            </button>
          )}
        </div>
        {empty ? (
          <div className={styles.empty}>
            <h3>No times selected</h3>
            <p>Choose 30-minute slots on the calendar to see them here.</p>
          </div>
        ) : (
          <ul className={styles.ranges}>
            {ranges.map(({ start, end, date, times }) => (
              <li key={start}>
                <div>
                  <strong>{date}</strong>
                  <span>{times}</span>
                </div>
                <button aria-label={`Remove ${date}, ${times}`} onClick={() => remove(start, end)}>
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.actions}>
        <button
          className={styles.expand}
          aria-controls="selection"
          aria-expanded={open}
          disabled={empty}
          onClick={() => setExpanded(!open)}
        >
          <span aria-live="polite">{empty ? 'No times selected' : `${duration} selected`}</span>
          {!empty && <Icon name="up" size={16} />}
        </button>
        <ShareButton disabled={empty} text={shareText(ranges)} />
      </div>
    </aside>
  )
}
