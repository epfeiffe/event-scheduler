import { useRef, useState } from 'react'
import { Button } from 'baseui/button'
import { rangesFor, shareText, slotMs } from './availability'
import Icon from './ui-icon'
import styles from './page.module.css'

function ShareTimes({ text, disabled }: { text: string; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const message = useRef<HTMLTextAreaElement>(null)
  const [status, setStatus] = useState('')

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    setStatus('')
    dialog.current?.showModal()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copied to clipboard')
    } catch {
      message.current?.select()
      setStatus('Copy the selected text to share it.')
    }
  }

  return (
    <>
      <Button onClick={share} disabled={disabled} startEnhancer={<Icon name="share" />}>
        Share times
      </Button>
      <dialog ref={dialog} aria-labelledby="share-title">
        <div className={styles.row}>
          <h2 id="share-title">Share your times</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <textarea aria-label="Availability message" ref={message} value={text} readOnly />
        <div role="status">{status}</div>
        <Button onClick={copy} startEnhancer={<Icon name="copy" />}>
          Copy times
        </Button>
      </dialog>
    </>
  )
}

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
        <ShareTimes disabled={empty} text={shareText(ranges)} />
      </div>
    </aside>
  )
}
