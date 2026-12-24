import type { EventDraft, SharedEvent } from './event-client'

export function dateKey(time: number, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(time)
}

export function dateGrid(month: string) {
  const first = new Date(month + '-01T00:00Z')
  const last = new Date(first)
  last.setUTCMonth(first.getUTCMonth() + 1, 0)
  return Array.from({ length: last.getUTCDate() }, (_, index) => {
    const date = new Date(first)
    date.setUTCDate(index + 1)
    return {
      key: date.toISOString().slice(0, 10),
      column: date.getUTCDay() + 1,
      number: index + 1,
      label: date.toLocaleDateString('en-US', { dateStyle: 'full', timeZone: 'UTC' }),
    }
  })
}

export function moveMonth(month: string, step: number) {
  const date = new Date(month + '-01T00:00Z')
  date.setUTCMonth(date.getUTCMonth() + step)
  return date.toISOString().slice(0, 7)
}

export function fitsSpan(dates: string[], day: string) {
  if (!dates.length) return true
  const limit = 30 * 86_400_000
  return (
    Math.abs(Date.parse(dates[0]) - Date.parse(day)) <= limit &&
    Math.abs(Date.parse(dates.at(-1)!) - Date.parse(day)) <= limit
  )
}

export function scheduleFor(event: SharedEvent): EventDraft['schedule'] | null {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: event.timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const dates: string[] = []
  const [first] = event.windows
  const start = clock.format(first.start)
  const end = clock.format(first.end) === '00:00' ? '24:00' : clock.format(first.end)
  // A zone change can move a window across midnight or change its local hours on only some dates.
  // Never offer an inaccurate reconstruction for a subsequent schedule edit.
  for (const window of event.windows) {
    const date = dateKey(window.start, event.timeZone)
    if (
      dateKey(window.end - 1, event.timeZone) !== date ||
      clock.format(window.start) !== start ||
      clock.format(window.end) !== clock.format(first.end) ||
      !fitsSpan(dates, date) ||
      ![start, end].every((t) => /:(00|30)$/.test(t)) ||
      start >= end
    )
      return null
    dates.push(date)
  }
  return { dates, start, end }
}
