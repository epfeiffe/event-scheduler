import { timingSafeEqual } from 'node:crypto'
import type { NextApiHandler } from 'next'
import prisma from '@/lib/prisma'

const expireEvents: NextApiHandler = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  const secret = process.env.CRON_SECRET
  if (process.env.VERCEL_ENV !== 'production' || !secret?.trim() || !prisma) {
    return res.status(503).end()
  }
  const actual = Buffer.from(req.headers.authorization ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return res.status(401).end()
  }

  try {
    const expiresAtMs = { lte: BigInt(Date.now()) }
    const candidates = await prisma.scheduledEvent.findMany({
      where: { expiresAtMs },
      select: { id: true },
      orderBy: { expiresAtMs: 'asc' },
      take: 500,
    })
    if (!candidates.length) return res.status(200).json({ deleted: 0 })

    // Recheck the cutoff on the actual DELETE after any concurrent edit releases its lock.
    // A Prisma deleteMany limit would put the cutoff only inside the ID subquery.
    const { count } = await prisma.scheduledEvent.deleteMany({
      where: { expiresAtMs, id: { in: candidates.map(({ id }) => id) } },
    })
    return res.status(200).json({ deleted: count })
  } catch {
    return res.status(500).end()
  }
}

export default expireEvents
