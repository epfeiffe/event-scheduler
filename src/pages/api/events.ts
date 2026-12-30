import { eventApi, parse } from '@/lib/event-api'
import { includeDetails, publicEvent } from '@/lib/events'
import { createInput, expiryFor, fullDayWindowsFor, windowsFor } from '@/lib/schedule'

export default eventApi({
  async POST({ db, req, ownerHash }) {
    const { title, timeZone, fullDay, schedule } = parse(createInput, req.body)
    const windows = 'start' in schedule ? windowsFor(schedule, timeZone) : fullDayWindowsFor(schedule.dates, timeZone)
    const event = await db.scheduledEvent.create({
      data: {
        title,
        timeZone,
        fullDay,
        authorHash: ownerHash!,
        expiresAtMs: expiryFor(windows, timeZone),
        windows: { create: windows },
      },
      include: includeDetails,
    })
    return publicEvent(event, ownerHash)
  },
})
