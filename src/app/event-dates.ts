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

export function addDays(day: string, amount: number) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function datesBetween(start: string, end: string) {
  if (!start || !end || start > end || Date.parse(end) - Date.parse(start) > 30 * 86_400_000) return []
  const dates: string[] = []
  for (let day = start; day <= end; day = addDays(day, 1)) dates.push(day)
  return dates
}
