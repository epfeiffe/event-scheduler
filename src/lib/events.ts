import { z } from 'zod'
import type { Prisma, PrismaClient } from '@/generated/prisma/client'
import { parse } from './event-api'
import { EventError, fullDayDatesFor, scheduleFor } from './schedule'

export const includeDetails = {
  windows: { orderBy: { startMs: 'asc' } },
  responses: { orderBy: { id: 'asc' } },
} as const

export type EventDetails = Prisma.ScheduledEventGetPayload<{ include: typeof includeDetails }>

// Pick public fields explicitly. Neither stored hashes nor private credentials leave the server.
export function publicEvent(event: EventDetails, owner: string | null) {
  const isAuthor = event.authorHash === owner
  return {
    id: event.id,
    title: event.title,
    timeZone: event.timeZone,
    fullDay: event.fullDay,
    revision: event.revision,
    isAuthor,
    ...(isAuthor && {
      editSchedule: event.fullDay
        ? { dates: fullDayDatesFor(event.windows, event.timeZone) }
        : scheduleFor(event.windows, event.timeZone),
    }),
    windows: event.windows.map(({ startMs, endMs }) => ({ start: Number(startMs), end: Number(endMs) })),
    responses: event.responses.map(({ id, ownerHash, name, slotsMs, availableDates }) => ({
      id,
      name,
      mine: ownerHash === owner,
      slots: slotsMs.map(Number),
      dates: availableDates,
    })),
  }
}

export function liveEvent(key: unknown) {
  return { id: parse(z.uuidv4(), key), expiresAtMs: { gt: BigInt(Date.now()) } }
}

export function requireEvent<T>(event: T | null): T {
  if (!event) throw new EventError(404, 'Event missing or expired.')
  return event
}

// A response must be validated against the very same schedule it is saved to.
export function changeEvent(
  db: PrismaClient,
  key: unknown,
  revision: number,
  change: (tx: Prisma.TransactionClient, event: Omit<EventDetails, 'responses'>) => Promise<unknown>,
) {
  return db.$transaction(
    async (tx) => {
      // An individual save should not read or conflict with every other participant's response.
      const event = requireEvent(
        await tx.scheduledEvent.findUnique({
          where: liveEvent(key),
          include: { windows: includeDetails.windows },
        }),
      )
      if (event.revision !== revision) throw new EventError(409, 'Schedule changed. Reload to continue.')
      return change(tx, event)
    },
    { isolationLevel: 'Serializable' },
  )
}
