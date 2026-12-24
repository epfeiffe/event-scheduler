import { eventApi, parse } from '@/lib/event-api'
import { includeDetails, publicEvent } from '@/lib/events'
import { createInput, expiryFor, windowsFor } from '@/lib/schedule'

export default eventApi({
  async POST({ db, req, ownerHash }) {
    const { title, timeZone, schedule } = parse(createInput, req.body)
    const windows = windowsFor(schedule, timeZone)
    const event = await db.scheduledEvent.create({
      data: {
        title,
        timeZone,
        authorHash: ownerHash!,
        expiresAtMs: expiryFor(windows, timeZone),
        windows: { create: windows },
      },
      include: includeDetails,
    })
    return publicEvent(event, ownerHash)
  },
})
