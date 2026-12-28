// @vitest-environment node
import type { NextApiRequest, NextApiResponse } from 'next'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import expireEvents from '@/pages/api/cron/expire-events'

const db = vi.hoisted(() => ({ scheduledEvent: { findMany: vi.fn(), deleteMany: vi.fn() } }))
vi.mock('@/lib/prisma', () => ({ default: db }))

async function request(authorization?: string, method = 'GET') {
  const req = { method, headers: { authorization } } as NextApiRequest
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn(), end: vi.fn() }
  await expireEvents(req, res as unknown as NextApiResponse)
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store')
  return res
}

const find = db.scheduledEvent.findMany
const remove = db.scheduledEvent.deleteMany
beforeEach(() => {
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('CRON_SECRET', 'test-secret')
  find.mockReset().mockResolvedValue([{ id: 'old' }])
  remove.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

it('only accepts the cron GET', async () => {
  const res = await request('Bearer test-secret', 'POST')
  expect(res.status).toHaveBeenCalledWith(405)
  expect(res.setHeader).toHaveBeenCalledWith('Allow', 'GET')
  expect(remove).not.toHaveBeenCalled()
})

it.each([undefined, 'preview', 'development'])('disables cleanup in %s', async (env) => {
  vi.stubEnv('VERCEL_ENV', env)
  expect((await request('Bearer test-secret')).status).toHaveBeenCalledWith(503)
  expect(remove).not.toHaveBeenCalled()
})

it.each([undefined, '', ' '])('fails closed for a missing or blank secret %j', async (secret) => {
  vi.stubEnv('CRON_SECRET', secret)
  expect((await request(`Bearer ${secret}`)).status).toHaveBeenCalledWith(503)
  expect(remove).not.toHaveBeenCalled()
})

it.each([undefined, 'test-secret', 'Bearer test-secreT'])('rejects invalid credentials %j', async (auth) => {
  expect((await request(auth)).status).toHaveBeenCalledWith(401)
  expect(remove).not.toHaveBeenCalled()
})

it('bounds the batch and rechecks expiry when an author extended a candidate', async () => {
  vi.useFakeTimers()
  const expiresAtMs = { lte: BigInt(Date.now()) }
  find.mockResolvedValueOnce([{ id: 'old' }, { id: 'extended' }])
  remove.mockResolvedValueOnce({ count: 1 })
  const res = await request('Bearer test-secret')
  expect(find).toHaveBeenCalledWith({
    where: { expiresAtMs },
    select: { id: true },
    orderBy: { expiresAtMs: 'asc' },
    take: 500,
  })
  expect(remove).toHaveBeenCalledWith({
    where: { expiresAtMs, id: { in: ['old', 'extended'] } },
  })
  expect(res.status).toHaveBeenCalledWith(200)
  expect(res.json).toHaveBeenCalledWith({ deleted: 1 })
})

it('accepts empty retries without a write', async () => {
  find.mockResolvedValueOnce([])
  const res = await request('Bearer test-secret')
  expect(remove).not.toHaveBeenCalled()
  expect(res.json).toHaveBeenCalledWith({ deleted: 0 })
})

it('returns a failure without exposing storage errors', async () => {
  remove.mockRejectedValue(new Error('private connection details'))
  const res = await request('Bearer test-secret')
  expect(res.status).toHaveBeenCalledWith(500)
  expect(res.end).toHaveBeenCalledWith()
  expect(res.json).not.toHaveBeenCalled()
})
