export const slotMs = 30 * 60 * 1000
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const dayLabel = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' })

export const timeLabel = (time: number) => clock.format(time).replace(':00', '')

// Step by calendar day so the 8 AM start stays local across clock changes.
export function weekFor(today: Date, offset: number) {
  return Array.from({ length: 7 }, (_, day) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset * 7 + day, 8)
    return {
      date,
      dayNumber: date.getDate(),
      label: dayLabel.format(date),
      weekday: weekday.format(date),
      slots: Array.from({ length: 24 }, (_, slot) => date.getTime() + slot * slotMs),
    }
  })
}

export type Week = ReturnType<typeof weekFor>

export function weekLabel(week: Week) {
  return dateLabel.formatRange(week[0].date, week[6].date)
}

export function rangesFor(selection: Set<number>) {
  const ranges: { start: number; end: number }[] = []
  for (const start of [...selection].sort((a, b) => a - b)) {
    const last = ranges.at(-1)
    if (last?.end === start) last.end += slotMs
    else ranges.push({ start, end: start + slotMs })
  }
  return ranges.map(({ start, end }) => ({
    start,
    end,
    date: dayLabel.format(start),
    times: `${timeLabel(start)} – ${timeLabel(end)}`,
  }))
}

export function shareText(ranges: ReturnType<typeof rangesFor>) {
  const zone = clock.resolvedOptions().timeZone
  const lines = ranges.map(({ start, times }) => `${dateLabel.format(start)}: ${times}`)
  return [`I'm free at these times (${zone}):`, ...lines].join('\n')
}
