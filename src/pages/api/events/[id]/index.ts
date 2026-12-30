import { eventApi, parse } from '@/lib/event-api'
import { changeEvent, includeDetails, liveEvent, publicEvent, requireEvent } from '@/lib/events'
import {
  allowedSlots,
  editInput,
  EventError,
  expiryFor,
  fullDayDatesFor,
  fullDayWindowsFor,
  windowsFor,
} from '@/lib/schedule'

export default eventApi({
  async GET({ db, req, ownerHash }) {
    const event = await db.$transaction(
      (tx) => tx.scheduledEvent.findUnique({ where: liveEvent(req.query.id), include: includeDetails }),
      { isolationLevel: 'RepeatableRead' },
    )
    return publicEvent(requireEvent(event), ownerHash)
  },

  async PATCH({ db, req, ownerHash }) {
    const { title, timeZone, fullDay, schedule, revision } = parse(editInput, req.body)
    return changeEvent(db, req.query.id, revision, async (tx, event) => {
      if (event.authorHash !== ownerHash) throw new EventError(403, 'Only the author can edit this event.')

      const zone = timeZone ?? event.timeZone
      const nextFullDay = fullDay ?? event.fullDay
      const modeChanged = nextFullDay !== event.fullDay
      if (modeChanged && !schedule) {
        throw new EventError(400, 'Choose the schedule when changing availability type.')
      }
      if (schedule && nextFullDay === ('start' in schedule)) {
        throw new EventError(400, 'Schedule does not match availability type.')
      }

      const windows = schedule
        ? 'start' in schedule
          ? windowsFor(schedule, zone)
          : fullDayWindowsFor(schedule.dates, zone)
        : event.fullDay && zone !== event.timeZone
          ? fullDayWindowsFor(fullDayDatesFor(event.windows, event.timeZone), zone)
          : event.windows
      const rewriteWindows = Boolean(schedule || (event.fullDay && zone !== event.timeZone))
      const updates: { where: { id: string }; data: { slotsMs?: bigint[]; availableDates?: string[] } }[] = []
      if (schedule && !modeChanged) {
        if (nextFullDay) {
          const allowedDates = new Set(fullDayDatesFor(windows, zone))
          const responses = await tx.eventResponse.findMany({
            where: { eventId: event.id },
            select: { id: true, availableDates: true },
          })
          for (const response of responses) {
            const availableDates = response.availableDates.filter((date) => allowedDates.has(date))
            if (availableDates.length !== response.availableDates.length) {
              updates.push({ where: { id: response.id }, data: { availableDates } })
            }
          }
        } else {
          const allowed = allowedSlots(windows)
          const responses = await tx.eventResponse.findMany({
            where: { eventId: event.id },
            select: { id: true, slotsMs: true },
          })
          for (const response of responses) {
            const slotsMs = response.slotsMs.filter((slot) => {
              if (allowed.has(Number(slot))) return true
              // Some zones shift the grid by 15 minutes. Never round or erase an in-range answer.
              if (windows.some(({ startMs, endMs }) => startMs <= slot && slot < endMs)) {
                throw new EventError(
                  400,
                  'Saved times fall between these half hours. Edit the hours in the original time zone first.',
                )
              }
              return false
            })
            if (slotsMs.length !== response.slotsMs.length) {
              updates.push({ where: { id: response.id }, data: { slotsMs } })
            }
          }
        }
      }

      const updated = await tx.scheduledEvent.update({
        where: { id: event.id },
        data: {
          title,
          timeZone,
          fullDay: modeChanged ? nextFullDay : fullDay,
          expiresAtMs: expiryFor(windows, zone),
          revision: { increment: 1 },
          windows: rewriteWindows ? { deleteMany: {}, create: windows } : undefined,
          responses: modeChanged ? { deleteMany: {} } : updates.length ? { update: updates } : undefined,
        },
        include: includeDetails,
      })
      return publicEvent(updated, ownerHash)
    })
  },
})
