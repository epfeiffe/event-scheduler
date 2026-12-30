import { eventApi, parse } from '@/lib/event-api'
import { changeEvent } from '@/lib/events'
import { allowedSlots, EventError, fullDayDatesFor, responseInput } from '@/lib/schedule'

export default eventApi({
  async PUT({ db, req, ownerHash }) {
    const input = parse(responseInput, req.body)
    const { name, revision } = input
    return changeEvent(db, req.query.id, revision, async (tx, event) => {
      let data: { name: string; slotsMs: bigint[]; availableDates: string[] }
      if (event.fullDay) {
        if (!('dates' in input)) throw new EventError(400, 'Select dates for this full-day event.')
        const allowed = new Set(fullDayDatesFor(event.windows, event.timeZone))
        if (input.dates.some((date) => !allowed.has(date))) {
          throw new EventError(400, 'Select only dates in the current schedule.')
        }
        data = { name, slotsMs: [], availableDates: [...new Set(input.dates)].sort() }
      } else {
        if (!('slots' in input)) throw new EventError(400, 'Select half hours for this event.')
        const allowed = allowedSlots(event.windows)
        if (input.slots.some((slot) => !allowed.has(slot))) {
          throw new EventError(400, 'Select only half hours in the current schedule.')
        }
        data = {
          name,
          slotsMs: [...new Set(input.slots)].sort((a, b) => a - b).map(BigInt),
          availableDates: [],
        }
      }
      const key = { eventId: event.id, ownerHash: ownerHash! }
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
