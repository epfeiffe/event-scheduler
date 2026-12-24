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
          select: { id: true, slots: true },
        })
        for (const response of responses) {
          const slots = response.slots.filter((slot) => allowed.has(slot.getTime()))
          if (slots.length !== response.slots.length) {
            updates.push({ where: { id: response.id }, data: { slots } })
          }
        }
      }

      const updated = await tx.scheduledEvent.update({
        where: { id: event.id },
        data: {
          title,
          timeZone,
          expiresAt: expiryFor(windows, zone),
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
