import Link from 'next/link'
import styles from './page.module.css'
import events from './event.module.css'

export default function EventHeader({ home = false }: { home?: boolean }) {
  return (
    <header className={styles.header}>
      <div className={styles.wrap}>
        <Link href="/" className={styles.brand}>
          Event Scheduler
        </Link>
        <Link className={events.nav} href={home ? '/availability' : '/'}>
          {home ? 'Share my times' : 'New event'}
        </Link>
      </div>
    </header>
  )
}
