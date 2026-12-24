import type { SharedEvent } from './event-client'
import { slotMs, type Week } from './availability'

type GridPage = { week: Week; labels: string[]; title: string }

export function eventPages(windows: SharedEvent['windows'], timeZone: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      ...options,
    })
  const heading = format({ year: 'numeric', month: 'short', day: 'numeric' })
  const dayLabel = format({ weekday: 'short', month: 'short', day: 'numeric' })
  const weekday = format({ weekday: 'short' })
  const dayNumber = format({ day: 'numeric' })
  const offset = format({ timeZoneName: 'shortOffset' })
  const offsetAt = (time: number) =>
    offset.formatToParts(time).find((part) => part.type === 'timeZoneName')!.value
  const clock = format({ hour: 'numeric', minute: '2-digit' })
  const zonedClock = format({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

  // Split at local midnight and at gaps. Never invent a selectable half hour between windows.
  const days: Week = []
  for (const { start, end } of windows) {
    for (let time = start; time < end; time += slotMs) {
      const label = dayLabel.format(time)
      const last = days.at(-1)
      if (last?.label === label && last.slots.at(-1)! + slotMs === time) {
        last.slots.push(time)
      } else {
        days.push({
          date: new Date(time),
          label,
          weekday: weekday.format(time),
          dayNumber: Number(dayNumber.format(time)),
          slots: [time],
        })
      }
    }
  }

  // All columns on one page share a clock scale. Label offsets explicitly on a DST transition.
  const pages: GridPage[] = []
  for (const day of days) {
    const end = day.slots.at(-1)! + slotMs
    const tick = offsetAt(day.slots[0]) === offsetAt(end) ? clock : zonedClock
    const labels = [...day.slots, end].map((t) => tick.format(t).replace(':00', ''))
    const page = pages.at(-1)
    if (
      page &&
      page.week.length < 5 &&
      page.labels.length === labels.length &&
      page.labels.every((value, index) => value === labels[index])
    ) {
      page.week.push(day)
      page.title = heading.formatRange(page.week[0].date, day.date)
    } else {
      pages.push({ week: [day], labels, title: heading.format(day.date) })
    }
  }
  return pages
}

export function overlap(responses: SharedEvent['responses']) {
  const counts = new Map<number, number>()
  for (const person of responses) {
    for (const slot of person.slots) counts.set(slot, (counts.get(slot) ?? 0) + 1)
  }
  return counts
}
