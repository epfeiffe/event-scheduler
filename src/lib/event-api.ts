import { createHash } from 'node:crypto'
import type { NextApiHandler, NextApiRequest } from 'next'
import { z } from 'zod'
import type { PrismaClient } from '@/generated/prisma/client'
import prisma from './prisma'
import { EventError } from './schedule'

const cookieName = '__Host-scheduler'
const uuid = z.uuidv4()

type Context = {
  db: PrismaClient
  req: NextApiRequest
  ownerHash: string | null
}

type Action = (context: Context) => Promise<unknown>

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) {
    const field = result.error.issues[0].path.join('.') || 'request'
    throw new EventError(400, `Invalid ${field}.`)
  }
  return result.data
}

export function eventApi(actions: Partial<Record<'GET' | 'POST' | 'PATCH' | 'PUT', Action>>): NextApiHandler {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    const method = req.method as keyof typeof actions
    const action = actions[method]
    if (!action || !Object.hasOwn(actions, method)) {
      res.setHeader('Allow', Object.keys(actions))
      return res.status(405).end()
    }
    if (!prisma) return res.status(503).json({ error: 'Event storage is not configured.' })

    try {
      // An installed app may inherit the browser cookie without its IndexedDB.
      const cookie = uuid.safeParse(req.cookies[cookieName]).data
      const device = cookie ?? uuid.safeParse(req.headers['x-scheduler-device']).data
      if (method !== 'GET') {
        const site = req.headers['sec-fetch-site']
        if (site && site !== 'same-origin') throw new EventError(403, 'Use the event site to save.')
        if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
          throw new EventError(415, 'Send JSON to save changes.')
        }
        if (!device) throw new EventError(401, 'A private device ID is required.')
      }
      const ownerHash = device ? createHash('sha256').update(device).digest('hex') : null
      const data = await action({ db: prisma, req, ownerHash })
      if (!cookie && device && method !== 'GET') {
        res.setHeader(
          'Set-Cookie',
          `${cookieName}=${device}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
        )
      }
      return res.status(method === 'POST' ? 201 : 200).json(data)
    } catch (error) {
      if (error instanceof EventError) return res.status(error.status).json({ error: error.message })
      if (error instanceof Error && 'code' in error && error.code === 'P2034') {
        return res.status(409).json({ error: 'Concurrent change. Reload and try again.' })
      }
      return res.status(500).json({ error: 'Could not access the event. Try again.' })
    }
  }
}
