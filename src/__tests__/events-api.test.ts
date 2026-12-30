// @vitest-environment node
import { createHash } from 'node:crypto'
import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import create from '@/pages/api/events'
import details from '@/pages/api/events/[id]'
import respond from '@/pages/api/events/[id]/response'
import type { EventDetails } from '@/lib/events'
import { expiryFor, fullDayWindowsFor } from '@/lib/schedule'

const db = vi.hoisted(() => ({
  scheduledEvent: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  eventResponse: { upsert: vi.fn(), findMany: vi.fn() },
  $transaction: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ default: db }))

const id = '38078d7b-6779-435a-87fb-2d203b82bdb1'
const author = '3986bf1b-610d-4886-87f9-ad7deafe8e19'
const guest = 'fa03fb68-8556-46a9-89e8-84a1fc14911a'
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const title = 'Dinner'
const timeZone = 'America/New_York'
const schedule = { dates: ['2027-01-05', '2027-01-03'], start: '09:00', end: '17:00' }
const input = { title, timeZone, schedule }
const windows = [3, 5].map((day) => ({
  eventId: id,
  startMs: BigInt(Date.UTC(2027, 0, day, 14)),
  endMs: BigInt(Date.UTC(2027, 0, day, 22)),
}))
const first = Number(windows[0].startMs)
const next = first + 1_800_000
const last = Number(windows[1].startMs)
const event: EventDetails = {
  id,
  title,
  timeZone,
  fullDay: false,
  revision: 1,
  authorHash: hash(author),
  windows,
  expiresAtMs: BigInt(Date.parse('2027-04-06T04:00:00Z')),
  responses: [
    {
      id: 'one',
      eventId: id,
      name: 'Sam',
      ownerHash: hash(author),
      slotsMs: [BigInt(next)],
      availableDates: [],
    },
    {
      id: 'two',
      eventId: id,
      name: 'Sam',
      ownerHash: hash(guest),
      slotsMs: [first, next, last].map(BigInt),
      availableDates: [],
    },
  ],
}

type Options = {
  cookie?: string
  device?: string
  key?: string
  headers?: Record<string, string>
}

async function request(
  handler: NextApiHandler,
  method: string,
  body?: unknown,
  { cookie, device, key = id, headers }: Options = {},
) {
  const req = {
    method,
    body,
    query: { id: key },
    cookies: { '__Host-scheduler': cookie },
    headers: { 'content-type': 'application/json; charset=utf-8', 'x-scheduler-device': device, ...headers },
  } as unknown as NextApiRequest
  const res = {
    status: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
    end: vi.fn(),
    json: vi.fn(),
  }
  await handler(req, res as unknown as NextApiResponse)
  return { status: res.status.mock.calls[0][0], data: res.json.mock.calls[0]?.[0], header: res.setHeader }
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-30T12:00Z'))
  vi.resetAllMocks()
  db.$transaction.mockImplementation((work) => work(db))
  db.scheduledEvent.findUnique.mockResolvedValue(event)
})
afterEach(() => vi.useRealTimers())

describe('Event links and ownership', () => {
  it('creates sorted epoch windows and returns a public ID and a secure browser cookie', async () => {
    db.scheduledEvent.create.mockResolvedValue({ ...event, responses: [] })
    const result = await request(create, 'POST', { ...input, title: ' Dinner  ' }, { device: author })
    expect(result.status).toBe(201)
    expect(db.scheduledEvent.create.mock.calls[0][0].data).toEqual({
      title,
      timeZone,
      fullDay: false,
      authorHash: hash(author),
      expiresAtMs: event.expiresAtMs,
      windows: { create: windows.map(({ startMs, endMs }) => ({ startMs, endMs })) },
    })
    expect(result.data).toEqual({
      title,
      timeZone,
      fullDay: false,
      id,
      revision: 1,
      isAuthor: true,
      editSchedule: { ...schedule, dates: ['2027-01-03', '2027-01-05'] },
      responses: [],
      windows: windows.map(({ startMs, endMs }) => ({ start: Number(startMs), end: Number(endMs) })),
    })
    expect(result.header).toHaveBeenCalledWith(
      'Set-Cookie',
      `__Host-scheduler=${author}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
    )
  })

  it('creates full-day windows at local midnight without changing the date-level input', async () => {
    const dates = ['2027-03-14', '2027-03-15']
    const fullEvent: EventDetails = {
      ...event,
      fullDay: true,
      windows: fullDayWindowsFor(dates, timeZone).map((window) => ({ eventId: id, ...window })),
      responses: [],
    }
    db.scheduledEvent.create.mockResolvedValue(fullEvent)
    const result = await request(
      create,
      'POST',
      { title, timeZone, fullDay: true, schedule: { dates } },
      { device: author },
    )
    expect(result.status).toBe(201)
    expect(db.scheduledEvent.create.mock.calls[0][0].data).toEqual({
      title,
      timeZone,
      fullDay: true,
      authorHash: hash(author),
      expiresAtMs: expiryFor(fullEvent.windows, timeZone),
      windows: { create: fullEvent.windows.map(({ startMs, endMs }) => ({ startMs, endMs })) },
    })
    expect(result.data.editSchedule).toEqual({ dates })
    expect(result.data.fullDay).toBe(true)
  })

  it('keeps duplicate names and individual availability visible without leaking edit credentials', async () => {
    const result = await request(details, 'GET')
    expect(result.status).toBe(200)
    expect(result.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store')
    expect(result.data.isAuthor).toBe(false)
    expect(result.data.responses).toEqual([
      { id: 'one', name: 'Sam', mine: false, slots: [next], dates: [] },
      { id: 'two', name: 'Sam', mine: false, slots: [first, next, last], dates: [] },
    ])
    expect(JSON.stringify(result.data)).not.toMatch(/hash|owner|cookie/i)
    const own = await request(details, 'GET', undefined, { device: guest })
    expect(own.data.responses[1].mine).toBe(true)
  })

  it('looks up only unexpired events, and treats expired and unknown IDs alike', async () => {
    db.scheduledEvent.findUnique.mockResolvedValue(null)
    expect((await request(details, 'GET')).status).toBe(404)
    expect(db.scheduledEvent.findUnique.mock.calls[0][0].where).toEqual({
      id,
      expiresAtMs: { gt: BigInt(Date.now()) },
    })
    expect((await request(details, 'GET', undefined, { key: 'bad' })).status).toBe(400)
    expect(db.scheduledEvent.findUnique).toHaveBeenCalledTimes(1)
  })

  it('rejects edits made from another browser or with a stale schedule', async () => {
    const edit = { title: 'Brunch', revision: 1 }
    expect((await request(details, 'PATCH', edit, { device: guest })).status).toBe(403)
    expect((await request(details, 'PATCH', { ...edit, revision: 2 }, { cookie: author })).status).toBe(409)
    expect(db.scheduledEvent.update).not.toHaveBeenCalled()
  })

  it('uses the original cookie in an installed app and shifts 9–5 Eastern to 6–2 Pacific without dropping slots', async () => {
    const zone = 'America/Los_Angeles'
    db.scheduledEvent.update.mockResolvedValue({ ...event, timeZone: zone, revision: 2 })
    const result = await request(
      details,
      'PATCH',
      { timeZone: zone, revision: 1 },
      { cookie: author, device: guest },
    )
    expect(db.scheduledEvent.update.mock.calls[0][0].data).toStrictEqual({
      title: undefined,
      timeZone: zone,
      fullDay: undefined,
      expiresAtMs: BigInt(Date.parse('2027-04-06T07:00Z')),
      revision: { increment: 1 },
      windows: undefined,
      responses: undefined,
    })
    const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: result.data.timeZone })
    expect(clock.format(result.data.windows[0].start)).toBe('6 AM')
    expect(clock.format(result.data.windows[0].end)).toBe('2 PM')
    expect(result.data.responses[1].slots).toEqual([first, next, last])
    expect(result.header).not.toHaveBeenCalledWith('Set-Cookie', expect.anything())
  })

  it('refuses to erase in-window answers when an edit shifts the grid by 15 minutes', async () => {
    const zone = 'Asia/Kathmandu'
    db.scheduledEvent.findUnique.mockResolvedValue({ ...event, timeZone: zone })
    db.eventResponse.findMany.mockResolvedValue(event.responses)
    const edited = { dates: ['2027-01-03'], start: '19:30', end: '21:00' }
    const result = await request(details, 'PATCH', { revision: 1, schedule: edited }, { device: author })
    expect(result.status).toBe(400)
    expect(result.data.error).toContain('original time zone')
    expect(db.scheduledEvent.update).not.toHaveBeenCalled()
  })

  it('trims only out-of-window selections in the same transaction as the edit', async () => {
    db.eventResponse.findMany.mockResolvedValue(event.responses)
    db.scheduledEvent.update.mockResolvedValue(event)
    const edited = { ...schedule, dates: ['2027-01-03'], start: '09:30' }
    await request(details, 'PATCH', { revision: 1, schedule: edited }, { device: author })
    const { data } = db.scheduledEvent.update.mock.calls[0][0]
    expect(data.windows).toEqual({
      deleteMany: {},
      create: [{ startMs: BigInt(next), endMs: windows[0].endMs }],
    })
    expect(data.responses.update).toEqual([{ where: { id: 'two' }, data: { slotsMs: [BigInt(next)] } }])
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' })
  })

  it('clears every response when the author changes between timed and full-day modes', async () => {
    db.scheduledEvent.update.mockResolvedValue({ ...event, fullDay: true })
    await request(
      details,
      'PATCH',
      { revision: 1, fullDay: true, schedule: { dates: ['2027-01-03'] } },
      { device: author },
    )
    const { data } = db.scheduledEvent.update.mock.calls[0][0]
    expect(data.fullDay).toBe(true)
    expect(data.responses).toEqual({ deleteMany: {} })
    expect(data.windows.create).toEqual(fullDayWindowsFor(['2027-01-03'], timeZone))
    expect(db.eventResponse.findMany).not.toHaveBeenCalled()
  })

  it('keeps full-day dates across a timezone change and drops only dates removed from the schedule', async () => {
    const dates = ['2027-01-03', '2027-01-05']
    const fullEvent: EventDetails = {
      ...event,
      fullDay: true,
      windows: fullDayWindowsFor(dates, timeZone).map((window) => ({ eventId: id, ...window })),
      responses: [],
    }
    db.scheduledEvent.findUnique.mockResolvedValue(fullEvent)
    db.eventResponse.findMany.mockResolvedValue([
      { id: 'one', availableDates: dates },
      { id: 'two', availableDates: ['2027-01-05'] },
    ])
    db.scheduledEvent.update.mockResolvedValue({ ...fullEvent, timeZone: 'America/Los_Angeles' })
    await request(
      details,
      'PATCH',
      { revision: 1, fullDay: true, timeZone: 'America/Los_Angeles', schedule: { dates: ['2027-01-05'] } },
      { device: author },
    )
    const { data } = db.scheduledEvent.update.mock.calls[0][0]
    expect(data.windows.create).toEqual(fullDayWindowsFor(['2027-01-05'], 'America/Los_Angeles'))
    expect(data.responses.update).toEqual([{ where: { id: 'one' }, data: { availableDates: ['2027-01-05'] } }])
  })

  it('shifts full-day boundaries to the new timezone while keeping selected dates', async () => {
    const dates = ['2027-01-03']
    const fullEvent: EventDetails = {
      ...event,
      fullDay: true,
      windows: fullDayWindowsFor(dates, timeZone).map((window) => ({ eventId: id, ...window })),
      responses: [],
    }
    db.scheduledEvent.findUnique.mockResolvedValue(fullEvent)
    db.scheduledEvent.update.mockResolvedValue({ ...fullEvent, timeZone: 'America/Los_Angeles' })
    await request(
      details,
      'PATCH',
      { revision: 1, fullDay: true, timeZone: 'America/Los_Angeles' },
      { device: author },
    )
    const { data } = db.scheduledEvent.update.mock.calls[0][0]
    expect(data.windows).toEqual({ deleteMany: {}, create: fullDayWindowsFor(dates, 'America/Los_Angeles') })
    expect(data.responses).toBeUndefined()
  })
})

describe('Saving a response', () => {
  const answer = { revision: 1, name: ' Sam ', slots: [last, first, first] }

  it('upserts by event and owner, sorts and deduplicates selections, and permits clearing them', async () => {
    db.eventResponse.upsert.mockResolvedValue({ id: 'two' })
    const result = await request(respond, 'PUT', answer, { device: guest })
    expect(result.data).toEqual({ id: 'two' })
    const key = { eventId: id, ownerHash: hash(guest) }
    const data = { name: 'Sam', slotsMs: [BigInt(first), BigInt(last)], availableDates: [] }
    expect(db.eventResponse.upsert).toHaveBeenCalledWith({
      where: { eventId_ownerHash: key },
      create: { ...key, ...data },
      update: data,
      select: { id: true },
    })
    await request(respond, 'PUT', { ...answer, slots: [] }, { cookie: guest })
    expect(db.eventResponse.upsert.mock.calls[1][0].update.slotsMs).toEqual([])
  })

  it.each([{ id: 'one' }, { name: ' ' }, { slots: [next + 1] }, { slots: [Number(windows[0].endMs)] }])(
    'refuses invalid selections or attempts to target another participant %j',
    async (bad) => {
      expect((await request(respond, 'PUT', { ...answer, ...bad }, { cookie: guest })).status).toBe(400)
      expect(db.eventResponse.upsert).not.toHaveBeenCalled()
    },
  )

  it('saves date-level full-day responses and rejects dates outside the event', async () => {
    const dates = ['2027-01-03', '2027-01-05']
    db.scheduledEvent.findUnique.mockResolvedValue({
      ...event,
      fullDay: true,
      windows: fullDayWindowsFor(dates, timeZone).map((window) => ({ eventId: id, ...window })),
    })
    db.eventResponse.upsert.mockResolvedValue({ id: 'two' })
    const result = await request(
      respond,
      'PUT',
      { revision: 1, name: ' Sam ', dates: ['2027-01-05', '2027-01-03', '2027-01-05'] },
      { device: guest },
    )
    expect(result.status).toBe(200)
    expect(db.eventResponse.upsert.mock.calls[0][0].create).toEqual({
      eventId: id,
      ownerHash: hash(guest),
      name: 'Sam',
      slotsMs: [],
      availableDates: dates,
    })
    const invalid = await request(
      respond,
      'PUT',
      { revision: 1, name: 'Sam', dates: ['2027-01-04'] },
      { device: guest },
    )
    expect(invalid.status).toBe(400)
    const wrongShape = await request(respond, 'PUT', { revision: 1, name: 'Sam', slots: [] }, { device: guest })
    expect(wrongShape.status).toBe(400)
    expect(db.eventResponse.upsert).toHaveBeenCalledTimes(1)
  })
})

describe('Invalid requests and storage failures', () => {
  it('limits methods and rejects unrecognized credentials, cross-site writes and form requests', async () => {
    const get = await request(create, 'GET')
    expect(get.status).toBe(405)
    expect(get.header).toHaveBeenCalledWith('Allow', ['POST'])
    expect((await request(create, 'POST', input, { device: 'invalid' })).status).toBe(401)
    expect(
      (await request(create, 'POST', input, { headers: { 'sec-fetch-site': 'cross-site' } })).status,
    ).toBe(403)
    expect((await request(create, 'POST', input, { headers: { 'content-type': 'text/plain' } })).status).toBe(
      415,
    )
    expect(db.scheduledEvent.create).not.toHaveBeenCalled()
  })

  it.each([
    { title: '  ' },
    { timeZone: 'Unknown/Zone' },
    { timeZone: '-05:00' },
    { schedule: { ...schedule, dates: ['2027-02-29'] } },
    { schedule: { ...schedule, dates: [] } },
    { schedule: { ...schedule, end: '09:15' } },
    { fullDay: true, schedule },
    { fullDay: false, schedule: { dates: ['2027-01-05'] } },
    { authorHash: hash(guest) },
  ])('rejects invalid event fields %j', async (bad) => {
    expect((await request(create, 'POST', { ...input, ...bad }, { device: author })).status).toBe(400)
    expect(db.scheduledEvent.create).not.toHaveBeenCalled()
  })

  it('returns a conflict for transaction races and hides internal database errors', async () => {
    db.$transaction.mockRejectedValueOnce(Object.assign(new Error('race'), { code: 'P2034' }))
    expect((await request(details, 'PATCH', { title, revision: 1 }, { cookie: author })).status).toBe(409)
    db.scheduledEvent.create.mockRejectedValue(new Error('Private database URL'))
    const result = await request(create, 'POST', input, { device: guest })
    expect(result.status).toBe(500)
    expect(result.data.error).not.toContain('Private')
  })
})
