'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { Button } from 'baseui/button'
import { eventRequest, type SharedEvent } from '../../event-client'
import EventHeader from '../../event-header'
import EventForm from '../../event-form'
import EventResponses from '../../event-responses'
import styles from '../../event.module.css'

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
  return <EventResponses event={event} edit={() => setEditing(true)} onSaved={setEvent} />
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
