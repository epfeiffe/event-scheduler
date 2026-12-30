import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'

export class EventError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const title = z.string().trim().min(1).max(200)
const timeZone = z
  .string()
  .max(100)
  .regex(/^[A-Za-z][A-Za-z0-9_+./-]*$/)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone })
      return true
    } catch {
      return false
    }
  })
const halfHour = z.string().regex(/^([01]\d|2[0-3]):(00|30)$/)
const dates = z.array(z.iso.date()).min(1).max(31)
const timeSchedule = z.strictObject({
  dates,
  start: halfHour,
  end: z.union([halfHour, z.literal('24:00')]),
})
const fullDaySchedule = z.strictObject({ dates })
const schedule = z.union([timeSchedule, fullDaySchedule])
const revision = z.int().positive()

export const createInput = z
  .strictObject({ title, timeZone, fullDay: z.boolean().default(false), schedule })
  .superRefine(({ fullDay, schedule }, ctx) => {
    if (fullDay === ('start' in schedule)) {
      ctx.addIssue({ code: 'custom', path: ['schedule'], message: 'Schedule does not match availability type.' })
    }
  })
export const editInput = z
  .strictObject({
    title: title.optional(),
    timeZone: timeZone.optional(),
    fullDay: z.boolean().optional(),
    schedule: schedule.optional(),
    revision,
  })
  .refine(({ title, timeZone, fullDay, schedule }) =>
    title !== undefined || timeZone !== undefined || fullDay !== undefined || schedule !== undefined,
  )
  .superRefine(({ fullDay, schedule }, ctx) => {
    if (schedule && fullDay !== undefined && fullDay === ('start' in schedule)) {
      ctx.addIssue({ code: 'custom', path: ['schedule'], message: 'Schedule does not match availability type.' })
    }
  })
export const responseInput = z.union([
  z.strictObject({
    name: z.string().trim().min(1).max(100),
    revision,
    slots: z.array(z.int()).max(31 * 50),
  }),
  z.strictObject({
    name: z.string().trim().min(1).max(100),
    revision,
    dates: z.array(z.iso.date()).max(31),
  }),
])

type Window = { startMs: bigint; endMs: bigint }

function boundary(date: Temporal.PlainDate, time: string, zone: string, end: boolean) {
  const local = time === '24:00' ? date.add({ days: 1 }).toPlainDateTime() : date.toPlainDateTime(time)
  // Span both instances of a repeated hour. Never silently move a missing boundary.
  const instant = local.toZonedDateTime(zone, { disambiguation: end ? 'later' : 'earlier' })
  if (!instant.toPlainDateTime().equals(local)) {
    throw new EventError(400, `${time} does not exist on ${date} in ${zone}.`)
  }
  return BigInt(instant.epochMilliseconds)
}

function distinctDates(values: string[]) {
  if (!values.length) throw new EventError(400, 'Choose at least one date.')
  const days = [...new Set(values)].sort().map((day) => Temporal.PlainDate.from(day))
  if (days.length !== values.length || days[0].until(days.at(-1)!).days >= 31) {
    throw new EventError(400, 'Choose distinct dates within 31 calendar days.')
  }
  return days
}

export function windowsFor(input: z.infer<typeof timeSchedule>, zone: string): Window[] {
  const { dates, start, end } = input
  const days = distinctDates(dates)
  if (start >= end) throw new EventError(400, 'Choose an end time after the start time.')
  return days.map((day) => ({
    startMs: boundary(day, start, zone, false),
    endMs: boundary(day, end, zone, true),
  }))
}

export function fullDayWindowsFor(values: string[], zone: string): Window[] {
  return distinctDates(values).map((day) => {
    const start = day.toZonedDateTime(zone)
    const next = day.add({ days: 1 }).toZonedDateTime(zone)
    if (!start.toPlainDate().equals(day) || next.epochMilliseconds <= start.epochMilliseconds) {
      throw new EventError(400, `${day} does not exist in ${zone}.`)
    }
    return { startMs: BigInt(start.epochMilliseconds), endMs: BigInt(next.epochMilliseconds) }
  })
}

export function fullDayDatesFor(windows: Window[], zone: string) {
  return windows.map(({ startMs }) =>
    Temporal.Instant.fromEpochMilliseconds(Number(startMs)).toZonedDateTimeISO(zone).toPlainDate().toString(),
  )
}

// Only prefill fields that round-trip through the same DST rules as a schedule edit.
// A converted time can refer to just the second occurrence of a repeated hour.
export function scheduleFor(windows: Window[], zone: string) {
  const local = (ms: bigint) => Temporal.Instant.fromEpochMilliseconds(Number(ms)).toZonedDateTimeISO(zone)
  const clock = (ms: bigint) => local(ms).toPlainTime().toString({ smallestUnit: 'minute' })
  const end = clock(windows[0].endMs)
  const result = timeSchedule.safeParse({
    dates: windows.map(({ startMs }) => local(startMs).toPlainDate().toString()),
    start: clock(windows[0].startMs),
    end: end === '00:00' ? '24:00' : end,
  })
  if (!result.success) return null
  try {
    const rebuilt = windowsFor(result.data, zone)
    return rebuilt.every(
      ({ startMs, endMs }, i) => startMs === windows[i].startMs && endMs === windows[i].endMs,
    )
      ? result.data
      : null
  } catch (error) {
    if (error instanceof EventError) return null
    throw error
  }
}

export function expiryFor(windows: Window[], zone: string) {
  // The end is exclusive. Midnight belongs to the day that just finished.
  const last = Temporal.Instant.fromEpochMilliseconds(Number(windows.at(-1)!.endMs) - 1)
  const finalDate = last.toZonedDateTimeISO(zone).toPlainDate()
  const expiry = finalDate.add({ days: 91 }).toZonedDateTime(zone)
  if (expiry.epochMilliseconds <= Date.now()) {
    throw new EventError(400, 'Choose dates for an event that has not expired.')
  }
  return BigInt(expiry.epochMilliseconds)
}

export function allowedSlots(windows: Window[]) {
  const slots = new Set<number>()
  for (const { startMs, endMs } of windows) {
    for (let time = Number(startMs); time < Number(endMs); time += 30 * 60_000) slots.add(time)
  }
  return slots
}
