import { eventApi, parse } from '@/lib/event-api'
import { changeEvent } from '@/lib/events'
import { allowedSlots, EventError, responseInput } from '@/lib/schedule'

export default eventApi({
  async PUT({ db, req, ownerHash }) {
    const { name, slots, revision } = parse(responseInput, req.body)
    return changeEvent(db, req.query.id, revision, async (tx, event) => {
      const allowed = allowedSlots(event.windows)
      if (slots.some((slot) => !allowed.has(slot))) {
        throw new EventError(400, 'Select only half hours in the current schedule.')
      }
      const key = { eventId: event.id, ownerHash: ownerHash! }
      const data = {
        name,
        slots: [...new Set(slots)].sort((a, b) => a - b).map((slot) => new Date(slot)),
      }
      // The browser credential identifies the response, never a name or a public response ID.
      return tx.eventResponse.upsert({
        where: { eventId_ownerHash: key },
        create: { ...key, ...data },
        update: data,
        select: { id: true },
      })
    })
  },
})
