import { eventApi, parse } from '@/lib/event-api'
import { changeEvent, includeDetails, liveEvent, publicEvent, requireEvent } from '@/lib/events'
import { allowedSlots, editInput, EventError, expiryFor, windowsFor } from '@/lib/schedule'

export default eventApi({
  async GET({ db, req, ownerHash }) {
    const event = await db.$transaction(
      (tx) => tx.scheduledEvent.findUnique({ where: liveEvent(req.query.id), include: includeDetails }),
      { isolationLevel: 'RepeatableRead' },
    )
    return publicEvent(requireEvent(event), ownerHash)
  },

  async PATCH({ db, req, ownerHash }) {
    const { title, timeZone, schedule, revision } = parse(editInput, req.body)
    return changeEvent(db, req.query.id, revision, async (tx, event) => {
      if (event.authorHash !== ownerHash) throw new EventError(403, 'Only the author can edit this event.')

      const zone = timeZone ?? event.timeZone
      // A zone-only edit changes the display. The UTC windows and responses stay untouched.
      const windows = schedule ? windowsFor(schedule, zone) : event.windows
      const updates = []
      if (schedule) {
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

      const updated = await tx.scheduledEvent.update({
        where: { id: event.id },
        data: {
          title,
          timeZone,
          expiresAtMs: expiryFor(windows, zone),
          revision: { increment: 1 },
          windows: schedule ? { deleteMany: {}, create: windows } : undefined,
          responses: updates.length ? { update: updates } : undefined,
        },
        include: includeDetails,
      })
      return publicEvent(updated, ownerHash)
    })
  },
})
