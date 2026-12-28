import Link from 'next/link'
import { useContext, useRef, useState } from 'react'
import { Button } from 'baseui/button'
import { eventPath, myEvents } from './event-client'
import { InstallContext } from './install-provider'
import { displayZone } from './event-dates'
import Icon from './ui-icon'
import styles from './home.module.css'

function firstDate(start: number, zone: string) {
  const timeZone = displayZone(zone)
  const date = new Date(start).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone })
  return timeZone === zone ? date : date + ' UTC'
}

function MyEvents() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [events, setEvents] = useState<Awaited<ReturnType<typeof myEvents>>>()
  const [error, setError] = useState('')
  const request = useRef(0)

  async function load() {
    const current = ++request.current
    setError('')
    setEvents(undefined)
    try {
      const result = await myEvents()
      if (request.current === current) setEvents(result)
    } catch (err) {
      if (request.current === current) setError((err as Error).message)
    }
  }

  return (
    <>
      <button
        className={styles.events}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal()
          void load()
        }}
      >
        <Icon name="clock" /> My events
      </button>
      <dialog className={styles.dialog} ref={dialog} aria-labelledby="events-heading">
        <div className={styles.heading}>
          <h2 id="events-heading">My events</h2>
          <form method="dialog">
            <button aria-label="Close">
              <Icon name="close" />
            </button>
          </form>
        </div>
        <p>Events you created or responded to in this browser.</p>
        {error ? (
          <div className={styles.status}>
            <p role="alert">{error}</p>
            <Button kind="secondary" onClick={load}>
              Try again
            </Button>
          </div>
        ) : !events ? (
          <p className={styles.status} role="status">
            Loading events…
          </p>
        ) : !events.length ? (
          <p className={styles.status} role="status">
            No events here yet. Create one or save your availability from a shared link.
          </p>
        ) : (
          <>
            <ul className={styles.list}>
              {events.map(({ id, title, start, timeZone, isAuthor }) => (
                <li key={id}>
                  <Link href={eventPath(id)}>
                    <div>
                      <strong>{title}</strong>
                      <span>
                        {firstDate(start, timeZone)} · {isAuthor ? 'Created' : 'Responded'}
                      </span>
                    </div>
                    <Icon name="right" />
                  </Link>
                </li>
              ))}
            </ul>
            {events.length === 20 && <p>Showing up to 20 events with the latest end dates.</p>}
          </>
        )}
      </dialog>
    </>
  )
}

function Install() {
  const help = useRef<HTMLDialogElement>(null)
  const { installed, show } = useContext(InstallContext)!
  async function install() {
    if (!(await show())) help.current?.showModal()
  }

  if (installed) return null
  return (
    <>
      <button className={styles.install} aria-label="Install app" title="Install app" onClick={install}>
        <Icon name="install" size={20} /> <span>Install app</span>
      </button>
      <dialog className={styles.dialog} ref={help} aria-labelledby="install-heading">
        <h2 id="install-heading">Add to Home Screen</h2>
        <h3>iPhone or iPad</h3>
        <p>In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown and tap Add.</p>
        <h3>Android</h3>
        <p>Open the Chrome menu and choose Add to Home screen, then Install or Create shortcut.</p>
        <h3>Desktop</h3>
        <p>Look for the install button in your browser’s address bar or menu.</p>
        <p className={styles.status}>
          You can always open a shared link in your browser. Keep using the same browser to retain edit
          access.
        </p>
        <form method="dialog">
          <Button type="submit">Got it</Button>
        </form>
      </dialog>
    </>
  )
}

export default function HomeActions() {
  return (
    <div className={styles.actions}>
      <Install />
      <MyEvents />
    </div>
  )
}
