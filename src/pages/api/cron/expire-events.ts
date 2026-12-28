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
    // Bound each invocation. Foreign keys cascade the deletion to windows and responses.
    const { count } = await prisma.scheduledEvent.deleteMany({
      where: { expiresAtMs: { lte: BigInt(Date.now()) } },
      limit: 500,
    })
    return res.status(200).json({ deleted: count })
  } catch {
    return res.status(500).end()
  }
}

export default expireEvents
