// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))

const connect = vi.hoisted(() => vi.fn())
vi.mock('@/generated/prisma/client', () => ({
  PrismaClient: class {
    constructor(options: unknown) {
      connect(options)
    }
  },
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  connect.mockClear()
  vi.mocked(execFileSync).mockClear()
})

it.each(['preview', 'production', undefined])('gates build migrations for %s', async (environment) => {
  vi.stubEnv('VERCEL_ENV', environment)
  await import('../../scripts/migrate-production.mjs')
  expect(execFileSync).toHaveBeenCalledTimes(environment === 'production' ? 1 : 0)
})

it.each([
  ['preview', 'postgresql://preview'],
  ['production', 'postgresql://standard'],
  [undefined, 'postgresql://standard'],
])('selects the correct database for %s', async (environment, url) => {
  vi.stubEnv('VERCEL_ENV', environment)
  vi.stubEnv('DATABASE_URL', 'postgresql://standard')
  vi.stubEnv('PREVIEW_DATABASE_URL', 'postgresql://preview')
  await import('@/lib/prisma')
  expect(connect).toHaveBeenCalledWith({ datasourceUrl: url })
})

it('disables storage in unconfigured previews even if DATABASE_URL is present', async () => {
  vi.stubEnv('VERCEL_ENV', 'preview')
  vi.stubEnv('DATABASE_URL', 'postgresql://standard')
  vi.stubEnv('PREVIEW_DATABASE_URL', undefined)
  const { default: handler } = await import('@/pages/api/events')
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
  await handler({ method: 'POST' } as never, res as never)
  expect(res.status).toHaveBeenCalledWith(503)
  expect(connect).not.toHaveBeenCalled()
})
