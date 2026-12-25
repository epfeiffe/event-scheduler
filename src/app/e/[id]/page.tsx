'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { Button } from 'baseui/button'
import { eventPath, eventRequest, type SharedEvent } from '../../event-client'
import EventHeader from '../../event-header'
import EventForm from '../../event-form'
import ShareButton from '../../share-button'
import Icon from '../../ui-icon'
import styles from '../../event.module.css'

function EventOverview({ event, edit }: { event: SharedEvent; edit: () => void }) {
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone: event.timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return (
    <main className={styles.container}>
      <div className={styles.overview}>
        <h1>{event.title}</h1>
        <div className={styles.links}>
          {event.isAuthor && (
            <button onClick={edit}>
              <Icon name="edit" /> Edit event
            </button>
          )}
          <ShareButton text={window.location.origin + eventPath(event.id)} eventTitle={event.title} />
        </div>
      </div>
      <section className={styles.schedule}>
        <h2>Possible times</h2>
        <p>
          <Icon name="globe" /> {event.timeZone.replaceAll('_', ' ')}
        </p>
        <ul>
          {event.windows.map(({ start, end }) => (
            <li key={start}>{date.formatRange(start, end)}</li>
          ))}
        </ul>
        <p>Anyone with this link can see names and availability.</p>
      </section>
    </main>
  )
}

function EventScreen({ id }: { id: string }) {
  const [event, setEvent] = useState<SharedEvent>()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    eventRequest(id, 'GET').then(
      (data) => {
        if (active) setEvent(data)
      },
      (err) => {
        if (active) setError(err.message)
      },
    )
    return () => {
      active = false
    }
  }, [id, attempt])
  if (error)
    return (
      <main className={styles.container}>
        <p role="alert">{error}</p>
        <Button
          onClick={() => {
            setError('')
            setAttempt((a) => a + 1)
          }}
        >
          Try again
        </Button>
      </main>
    )
  if (!event)
    return (
      <main className={styles.container}>
        <p role="status">Loading event…</p>
      </main>
    )
  if (editing)
    return (
      <EventForm
        existing={event}
        onCancel={() => setEditing(false)}
        onSaved={(saved) => {
          setEvent(saved)
          setEditing(false)
        }}
      />
    )
  return <EventOverview event={event} edit={() => setEditing(true)} />
}

export default function EventPage() {
  const { id } = useParams<{ id: string }>()!
  return (
    <>
      <EventHeader />
      <EventScreen key={id} id={id} />
    </>
  )
}
