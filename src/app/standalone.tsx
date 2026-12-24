'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from 'baseui/button'
import Link from 'next/link'
import { weekFor, weekLabel } from './availability'
import AvailabilityGrid from './availability-grid'
import Selection from './selection'
import Icon from './ui-icon'
import styles from './page.module.css'

function Header() {
  const help = useRef<HTMLDialogElement>(null)
  return (
    <header className={styles.header}>
      <div className={styles.wrap}>
        <Link href="/" className={styles.brand}>
          Event Scheduler
        </Link>
        <button className={styles.help} onClick={() => help.current?.showModal()}>
          <Icon name="help" /> How it works
        </button>
        <dialog ref={help} aria-labelledby="help-title">
          <h2 id="help-title">How it works</h2>
          <h3>Mark your free time</h3>
          <p>
            Tap a half hour to select it or tap again to remove it. Hold and drag to select a range. With a
            keyboard, use the arrow keys and Space.
          </p>
          <h3>Share your times</h3>
          <p>
            Share a list of your times and time zone as a message. Your selections stay on this page until you
            reload or close it.
          </p>
          <h3>Add to your home screen</h3>
          <p>
            On iPhone, open Safari’s Share menu and choose Add to Home Screen. On Android, choose Install app
            or Add to Home screen in your browser menu.
          </p>
          <form method="dialog">
            <Button type="submit">Got it</Button>
          </form>
        </dialog>
      </div>
    </header>
  )
}

export default function Home() {
  const [today, setToday] = useState<Date | null>(null)
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(new Set<number>())

  // Local calendar dates and time zone are only known in the browser.
  useEffect(() => setToday(new Date()), [])
  const week = useMemo(() => today && weekFor(today, offset), [today, offset])
  const zone = useMemo(
    () =>
      today &&
      new Intl.DateTimeFormat('en-US', { timeZoneName: 'longGeneric' })
        .formatToParts(today)
        .find((part) => part.type === 'timeZoneName')?.value,
    [today],
  )

  return (
    <>
      <Header />
      <main className={styles.wrap}>
        <div className={styles.intro}>
          <div>
            <h1>Your availability</h1>
            <p>
              Tap a slot or hold and drag to mark when you’re free. <Link href="/">Create an event</Link>
            </p>
          </div>
          <span className={styles.zone}>
            <Icon name="globe" size={17} />
            {zone}
          </span>
        </div>
        <div className={styles.workspace}>
          <section aria-label="Weekly calendar" className={styles.calendar}>
            <div className={styles.toolbar}>
              <h2 aria-live="polite">{week && weekLabel(week)}</h2>
              <div className={styles.navigation}>
                <Button
                  size="compact"
                  kind="secondary"
                  onClick={() => {
                    setToday(new Date())
                    setOffset(0)
                  }}
                >
                  Today
                </Button>
                <button aria-label="Previous week" onClick={() => setOffset(offset - 1)}>
                  <Icon name="left" />
                </button>
                <button aria-label="Next week" onClick={() => setOffset(offset + 1)}>
                  <Icon name="right" />
                </button>
              </div>
            </div>
            {week && (
              <AvailabilityGrid
                key={offset}
                week={week}
                startsToday={offset === 0}
                selected={selected}
                onChange={setSelected}
              />
            )}
          </section>
          <Selection selected={selected} onChange={setSelected} />
        </div>
      </main>
    </>
  )
}
