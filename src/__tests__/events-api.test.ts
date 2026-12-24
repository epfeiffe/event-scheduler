// @vitest-environment node
import type { NextApiRequest, NextApiResponse } from 'next'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import handler from '@/pages/api/events'

const create = vi.hoisted(() => vi.fn())
vi.mock('@/generated/prisma/client', () => ({
  PrismaClient: class {
    event = { create }
  },
}))

async function handle(method: string) {
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    setHeader: vi.fn(),
    end: vi.fn(),
  }
  await handler({ method } as NextApiRequest, response as unknown as NextApiResponse)
  return response
}

describe('/api/events', () => {
  beforeEach(() => {
    create.mockReset()
  })

  it('returns the event that PostgreSQL assigned an ID to', async () => {
    create.mockResolvedValue({ id: 17 })
    const response = await handle('POST')
    expect(create).toHaveBeenCalledTimes(1)
    expect(response.status).toHaveBeenCalledWith(200)
    expect(response.json).toHaveBeenCalledWith({ id: 17 })
  })

  it('reports failed writes as server errors', async () => {
    create.mockRejectedValue(new Error('Write failed'))
    const response = await handle('POST')
    expect(response.status).toHaveBeenCalledWith(500)
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.anything() }))
  })

  it('advertises supported methods without writing for a GET request', async () => {
    const response = await handle('GET')
    expect(response.status).toHaveBeenCalledWith(405)
    expect(response.setHeader).toHaveBeenCalledWith('Allow', ['POST'])
    expect(response.end).toHaveBeenCalledWith('Method GET Not Allowed')
    expect(create).not.toHaveBeenCalled()
  })
})
