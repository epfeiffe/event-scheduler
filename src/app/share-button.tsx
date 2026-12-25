import { useRef, useState } from 'react'
import { Button } from 'baseui/button'
import Icon from './ui-icon'
import styles from './page.module.css'

type Props = { text: string; disabled?: boolean; eventTitle?: string }

export default function ShareButton({ text, disabled, eventTitle }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const message = useRef<HTMLTextAreaElement>(null)
  const [status, setStatus] = useState('')

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share(eventTitle ? { title: eventTitle, url: text } : { text })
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
        {eventTitle ? 'Share link' : 'Share times'}
      </Button>
      <dialog ref={dialog} aria-labelledby="share-title">
        <div className={styles.row}>
          <h2 id="share-title">{eventTitle ? 'Share event' : 'Share your times'}</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <textarea
          aria-label={eventTitle ? 'Event link' : 'Availability message'}
          ref={message}
          value={text}
          readOnly
        />
        <div role="status">{status}</div>
        <Button onClick={copy} startEnhancer={<Icon name="copy" />}>
          {eventTitle ? 'Copy link' : 'Copy times'}
        </Button>
      </dialog>
    </>
  )
}
