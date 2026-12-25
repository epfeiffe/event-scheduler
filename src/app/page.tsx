'use client'

import { useRouter } from 'next/navigation'
import EventHeader from './event-header'
import EventForm from './event-form'
import { eventPath } from './event-client'

export default function Home() {
  const router = useRouter()
  return (
    <>
      <EventHeader home />
      <EventForm onSaved={(event) => router.push(eventPath(event.id))} />
    </>
  )
}
