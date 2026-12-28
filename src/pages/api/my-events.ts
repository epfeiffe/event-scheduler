import { eventApi } from '@/lib/event-api'
import { EventError } from '@/lib/schedule'

export type MyEvent = {
  id: string
  title: string
  timeZone: string
  start: number
  isAuthor: boolean
}

export default eventApi({
  async GET({ db, req, ownerHash }): Promise<MyEvent[]> {
    // Require the app's same-origin JSON request, including when using only a cookie.
    const site = req.headers['sec-fetch-site']
    if ((site && site !== 'same-origin') || req.headers['content-type'] !== 'application/json') {
      throw new EventError(403, 'Open My events in Event Scheduler.')
    }
    if (!ownerHash) throw new EventError(401, 'A private device ID is required.')
    const events = await db.scheduledEvent.findMany({
      where: {
        expiresAtMs: { gt: BigInt(Date.now()) },
        OR: [{ authorHash: ownerHash }, { responses: { some: { ownerHash } } }],
      },
      orderBy: [{ expiresAtMs: 'desc' }, { id: 'desc' }],
      take: 20,
      select: {
        id: true,
        title: true,
        timeZone: true,
        authorHash: true,
        windows: { orderBy: { startMs: 'asc' }, take: 1, select: { startMs: true } },
      },
    })
    return events.map(({ id, title, timeZone, windows, authorHash }) => ({
      id,
      title,
      timeZone,
      start: Number(windows[0].startMs),
      isAuthor: authorHash === ownerHash,
    }))
  },
})
