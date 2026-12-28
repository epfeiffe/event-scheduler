'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import HomeActions from './home-actions'
import styles from './home.module.css'
import EventHeader from './event-header'
import EventForm from './event-form'
import { eventPath } from './event-client'

export default function Home() {
  const router = useRouter()
  return (
    <>
      <EventHeader actions={<HomeActions />} />
      <EventForm onSaved={(event) => router.push(eventPath(event.id))} />
      <footer className={styles.footer}>
        No event yet? <Link href="/availability">Share my times</Link>
      </footer>
    </>
  )
}
