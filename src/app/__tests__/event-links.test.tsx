import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clear, get } from 'idb-keyval'
import Home from '../page'
import EventPage from '../e/[id]/page'
import Providers from '../providers'
import { eventRequest, type SharedEvent } from '../event-client'

const { push, id } = vi.hoisted(() => ({ push: vi.fn(), id: '8c174e84-6656-42bc-83e1-479683570875' }))
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push }),
  useParams: () => ({ id }),
}))
const event: SharedEvent = {
  id,
  title: 'Dinner',
  timeZone: 'America/New_York',
  isAuthor: true,
  editSchedule: { dates: ['2027-01-05'], start: '17:00', end: '21:00' },
  revision: 1,
  windows: [{ start: Date.parse('2027-01-05T22:00Z'), end: Date.parse('2027-01-06T02:00Z') }],
  responses: [],
}
const fetcher = vi.fn()
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const mount = (ui: React.ReactNode) => render(<Providers>{ui}</Providers>)
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const body = (n: number) => JSON.parse(fetcher.mock.calls[n][1].body)
beforeEach(async () => {
  await clear()
  vi.setSystemTime(new Date('2026-12-12T14:00Z'))
  vi.stubGlobal('fetch', fetcher.mockReset())
  push.mockReset()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('validates a draft, supports disjoint dates across months and routes to only the public ID', async () => {
  fetcher.mockResolvedValueOnce(response(event, 201))
  mount(<Home />)
  expect(screen.getByRole('link', { name: 'Share my times' }).getAttribute('href')).toBe('/availability')
  click('Create event')
  expect(screen.getByRole('alert').textContent).toContain('title')
  set('Event title', ' Dinner ')
  click('Create event')
  expect(screen.getByRole('alert').textContent).toContain('date')
  click('Thursday, December 31, 2026')
  click('Thursday, December 31, 2026')
  click('Tuesday, December 1, 2026')
  click('Next month')
  expect(button('Friday, January 1, 2027').hasAttribute('disabled')).toBe(true)
  click('Clear dates')
  click('Tuesday, January 5, 2027')
  click('Previous month')
  click('Thursday, December 31, 2026')
  set('Start time', '17:00')
  click('Create event')
  expect(screen.getByRole('alert').textContent).toContain('later')
  expect(fetcher).not.toHaveBeenCalled()
  set('End time', '21:00')
  set('Event time zone', event.timeZone)
  click('Create event')
  await waitFor(() => expect(push).toHaveBeenCalledWith('/e/' + id))
  expect(fetcher.mock.calls[0][0]).toBe('/api/events')
  expect(body(0)).toEqual({
    title: 'Dinner',
    timeZone: event.timeZone,
    schedule: {
      dates: ['2026-12-31', '2027-01-05'],
      start: '17:00',
      end: '21:00',
    },
  })
  const device = await get<string>('scheduler-device')
  expect(device).toMatch(/^[a-f0-9-]{36}$/)
  expect(fetcher.mock.calls[0][1].headers['X-Scheduler-Device']).toEqual(device)
})

it('retains the latest saved response through cancel and a zone-only edit with the calendar open', async () => {
  const pacific = {
    ...event,
    timeZone: 'America/Los_Angeles',
    editSchedule: { dates: ['2027-01-05'], start: '14:00', end: '18:00' },
    revision: 2,
    responses: [{ id: 'me', name: 'June', slots: [event.windows[0].start], mine: true }],
  }
  fetcher
    .mockResolvedValueOnce(response(event))
    .mockResolvedValueOnce(response({ id: 'me' }))
    .mockResolvedValueOnce(response(pacific))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  set('Your name', 'June')
  click('Tue, Jan 5, 5 PM to 5:30 PM')
  click('Save availability')
  await screen.findByText('Availability saved')
  click('Edit event')
  click('Cancel')
  expect(screen.getByText('Availability saved')).toBeTruthy()
  expect(button('Tue, Jan 5, 5 PM to 5:30 PM').getAttribute('aria-pressed')).toBe('true')
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or hours'))
  set('Event time zone', 'America/Los_Angeles')
  click('Save changes')
  await screen.findByText('Dinner')
  expect(body(2)).not.toHaveProperty('schedule')
  expect(button('Tue, Jan 5, 2 PM to 2:30 PM').getAttribute('aria-pressed')).toBe('true')
})

it('shares a clean URL through the native sheet and a copyable link, and hides edits from guests', async () => {
  fetcher.mockResolvedValueOnce(response({ ...event, isAuthor: false }))
  const share = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { share })
  mount(<EventPage />)
  await screen.findByRole('heading', { name: 'Dinner' })
  expect(screen.queryByRole('button', { name: 'Edit event' })).toBeNull()
  const url = location.origin + '/e/' + id
  click('Share link')
  expect(share).toHaveBeenCalledWith({ url, title: 'Dinner' })
  vi.stubGlobal('navigator', {})
  click('Share link')
  expect((screen.getByLabelText('Event link') as HTMLTextAreaElement).value).toBe(url)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('lets the author cancel, change the zone without rebuilding windows, or explicitly replace hours', async () => {
  fetcher
    .mockResolvedValueOnce(response(event))
    .mockResolvedValueOnce(
      response({
        ...event,
        timeZone: 'America/Los_Angeles',
        editSchedule: { dates: ['2027-01-05'], start: '14:00', end: '18:00' },
        revision: 2,
      }),
    )
    .mockResolvedValueOnce(response({ error: 'Schedule changed.' }, 409))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  click('Edit event')
  click('Cancel')
  click('Edit event')
  set('Event time zone', 'America/Los_Angeles')
  click('Save changes')
  await screen.findByText('Dinner')
  expect(body(1)).toEqual({ title: 'Dinner', timeZone: 'America/Los_Angeles', revision: 1 })
  expect(fetcher.mock.calls[1][1].method).toBe('PATCH')
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or hours'))
  set('End time', '19:30')
  click('Save changes')
  expect((await screen.findByRole('alert')).textContent).toBe('Schedule changed.')
  expect(body(2).schedule).toEqual({ dates: ['2027-01-05'], start: '14:00', end: '19:30' })
  expect(fetcher.mock.calls[0][1].headers).toEqual(fetcher.mock.calls[2][1].headers)
})

it('retries an unavailable event and handles an offline connection or non-JSON error', async () => {
  fetcher
    .mockResolvedValueOnce(response({}, 503))
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce(new Response('invalid'))
    .mockResolvedValueOnce(response(event))
  mount(<EventPage />)
  expect(screen.getByRole('status').textContent).toContain('Loading')
  await screen.findByText(/unavailable on this deployment/)
  click('Try again')
  await screen.findByText(/Check your connection/)
  click('Try again')
  await screen.findByText(/Something went wrong/)
  click('Try again')
  await screen.findByText('Dinner')
})

it('uses a cookie if IndexedDB is blocked, and explains when the server needs storage', async () => {
  vi.stubGlobal('crypto', {
    randomUUID: () => {
      throw new Error('blocked')
    },
  })
  fetcher.mockResolvedValueOnce(response(event)).mockResolvedValueOnce(response({}, 401))
  expect(await eventRequest(id, 'GET')).toEqual(event)
  expect(fetcher.mock.calls[0][1].headers).not.toHaveProperty('X-Scheduler-Device')
  await expect(eventRequest(id, 'PATCH')).rejects.toThrow('Allow site storage')
})

it('explains when a converted schedule requires explicit replacement', async () => {
  fetcher.mockResolvedValueOnce(response({ ...event, editSchedule: null }))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or hours'))
  expect(screen.getByText(/Choose all dates and hours/)).toBeTruthy()
  click('Save changes')
  expect(screen.getByRole('alert').textContent).toContain('date')
  expect(fetcher).toHaveBeenCalledOnce()
})

it('loads private events on demand and links to the public URL with no credential in it', async () => {
  const item = {
    id,
    start: Date.parse('2027-01-02T01:00Z'),
    title: 'Dinner',
    isAuthor: true,
    timeZone: event.timeZone,
  }
  fetcher.mockResolvedValueOnce(
    response([item, { ...item, title: 'Lunch', id: 'other', isAuthor: false, timeZone: 'Unsupported/Zone' }]),
  )
  mount(<Home />)
  expect(fetcher).not.toHaveBeenCalled()
  click('My events')
  expect(screen.getByRole('status').textContent).toContain('Loading')
  const dinner = await screen.findByRole('link', { name: /Dinner/ })
  expect(dinner.getAttribute('href')).toBe('/e/' + id)
  expect(dinner.textContent).toContain('Jan 1, 2027 · Created')
  expect(screen.getByRole('link', { name: /Lunch/ }).textContent).toContain('Jan 2, 2027 UTC · Responded')
  expect(fetcher).toHaveBeenCalledOnce()
  expect(fetcher.mock.calls[0][0]).toBe('/api/my-events')
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    cache: 'no-store',
    mode: 'same-origin',
    headers: { 'X-Scheduler-Device': expect.any(String), 'Content-Type': 'application/json' },
  })
})

it('offers a manual retry and explains when a browser has no saved events', async () => {
  fetcher.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response([]))
  mount(<Home />)
  click('My events')
  expect((await screen.findByRole('alert')).textContent).toContain('Check your connection')
  click('Try again')
  expect(await screen.findByText(/No events here yet/)).toBeTruthy()
})

it('shows manual install steps when the native prompt is unavailable', async () => {
  mount(<Home />)
  click('Install app')
  expect(await screen.findByRole('dialog', { name: 'Add to Home Screen' })).toBeTruthy()
  expect(screen.getByText(/Safari/)).toBeTruthy()
  expect(screen.getByText(/Chrome menu/)).toBeTruthy()
})

function offer(prompt: () => Promise<unknown>) {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })
  expect(fireEvent(window, event)).toBe(false)
}

it('uses a native install offer only once and hides the button when installed', async () => {
  const prompt = vi.fn().mockResolvedValue({ outcome: 'dismissed' })
  mount(<Home />)
  offer(prompt)
  await act(async () => {
    click('Install app')
  })
  expect(prompt).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).toBeNull()
  click('Install app')
  expect(await screen.findByRole('dialog')).toBeTruthy()
  expect(prompt).toHaveBeenCalledOnce()
  fireEvent(window, new Event('appinstalled'))
  expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull()
})

it('hides the install action on acceptance and recovers from a revoked offer', async () => {
  mount(<Home />)
  offer(vi.fn().mockRejectedValue(new Error('revoked')))
  click('Install app')
  expect(await screen.findByRole('dialog')).toBeTruthy()
  cleanup()
  mount(<Home />)
  offer(vi.fn().mockResolvedValue({ outcome: 'accepted' }))
  click('Install app')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull())
})

it('preserves a one-shot install offer and accepted state across client navigation', async () => {
  const prompt = vi.fn().mockResolvedValue({ outcome: 'accepted' })
  const { rerender } = mount(<div>Shared event</div>)
  offer(prompt)
  rerender(
    <Providers>
      <Home />
    </Providers>,
  )
  rerender(
    <Providers>
      <div>Shared event</div>
    </Providers>,
  )
  rerender(
    <Providers>
      <Home />
    </Providers>,
  )
  await act(async () => {
    click('Install app')
  })
  expect(prompt).toHaveBeenCalledOnce()
  rerender(
    <Providers>
      <div>Shared event</div>
    </Providers>,
  )
  rerender(
    <Providers>
      <Home />
    </Providers>,
  )
  expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull()
})

it('keeps an unfamiliar event zone intact while rendering a usable UTC grid', async () => {
  const timeZone = 'Unsupported/Zone'
  fetcher
    .mockResolvedValueOnce(response({ ...event, timeZone }))
    .mockResolvedValueOnce(response({ ...event, timeZone, revision: 2 }))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  expect(button('Tue, Jan 5, 10 PM to 10:30 PM')).toBeTruthy()
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or hours'))
  set('Event title', 'Updated')
  click('Save changes')
  await screen.findByText('Dinner')
  expect(body(1)).toEqual({ title: 'Updated', timeZone, revision: 1 })
})
