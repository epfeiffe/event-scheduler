// @vitest-environment node
import type { NextApiRequest, NextApiResponse } from 'next'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import expireEvents from '@/pages/api/cron/expire-events'

const db = vi.hoisted(() => ({ scheduledEvent: { deleteMany: vi.fn() } }))
vi.mock('@/lib/prisma', () => ({ default: db }))

async function request(authorization?: string, method = 'GET') {
  const req = { method, headers: { authorization } } as NextApiRequest
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn(), end: vi.fn() }
  await expireEvents(req, res as unknown as NextApiResponse)
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store')
  return res
}

const remove = db.scheduledEvent.deleteMany
beforeEach(() => {
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('CRON_SECRET', 'test-secret')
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

it('limits the batch, includes the instant of expiration and accepts empty retries', async () => {
  vi.useFakeTimers()
  remove.mockResolvedValueOnce({ count: 500 }).mockResolvedValueOnce({ count: 0 })
  for (const deleted of [500, 0]) {
    const res = await request('Bearer test-secret')
    expect(remove).toHaveBeenLastCalledWith({
      where: { expiresAtMs: { lte: BigInt(Date.now()) } },
      limit: 500,
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ deleted })
  }
  expect(remove).toHaveBeenCalledTimes(2)
})

it('returns a failure without exposing storage errors', async () => {
  remove.mockRejectedValue(new Error('private connection details'))
  const res = await request('Bearer test-secret')
  expect(res.status).toHaveBeenCalledWith(500)
  expect(res.end).toHaveBeenCalledWith()
  expect(res.json).not.toHaveBeenCalled()
})
