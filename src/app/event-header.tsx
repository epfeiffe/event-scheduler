import Link from 'next/link'
import styles from './page.module.css'
import events from './event.module.css'

export default function EventHeader({ home = false, dirty = false }: { home?: boolean; dirty?: boolean }) {
  function leave(event: { preventDefault: () => void }) {
    if (dirty && !window.confirm('Discard your unsaved availability?')) event.preventDefault()
  }
  return (
    <header className={styles.header}>
      <div className={styles.wrap}>
        <Link onNavigate={leave} href="/" className={styles.brand}>
          Event Scheduler
        </Link>
        <Link onNavigate={leave} className={events.nav} href={home ? '/availability' : '/'}>
          {home ? 'Share my times' : 'New event'}
        </Link>
      </div>
    </header>
  )
}
