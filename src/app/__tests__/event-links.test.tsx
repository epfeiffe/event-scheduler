import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  fullDay: false,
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
const chooseZone = (query: string, option: RegExp) => {
  const input = screen.getByLabelText('Event time zone')
  fireEvent.click(input)
  fireEvent.change(input, { target: { value: query } })
  fireEvent.click(screen.getByRole('option', { name: option }))
}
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
  chooseZone('New York', /New York/)
  click('Create event')
  await waitFor(() => expect(push).toHaveBeenCalledWith('/e/' + id))
  expect(fetcher.mock.calls[0][0]).toBe('/api/events')
  expect(body(0)).toEqual({
    title: 'Dinner',
    timeZone: event.timeZone,
    fullDay: false,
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
  fireEvent.click(screen.getByLabelText('Change dates or availability type'))
  chooseZone('Los Angeles', /Los Angeles/)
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
  chooseZone('Los Angeles', /Los Angeles/)
  click('Save changes')
  await screen.findByText('Dinner')
  expect(body(1)).toEqual({ title: 'Dinner', timeZone: 'America/Los_Angeles', fullDay: false, revision: 1 })
  expect(fetcher.mock.calls[1][1].method).toBe('PATCH')
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or availability type'))
  set('End time', '19:30')
  click('Save changes')
  expect((await screen.findByRole('alert')).textContent).toBe('Schedule changed.')
  expect(body(2).schedule).toEqual({ dates: ['2027-01-05'], start: '14:00', end: '19:30' })
  expect(fetcher.mock.calls[0][1].headers).toEqual(fetcher.mock.calls[2][1].headers)
})

it('keeps ambiguous abbreviation results visible until the user chooses a zone', async () => {
  mount(<Home />)
  const input = screen.getByLabelText('Event time zone') as HTMLInputElement
  fireEvent.click(input)
  fireEvent.change(input, { target: { value: 'EST' } })
  const choices = screen.getAllByRole('option')
  expect(choices.some((choice) => choice.textContent?.includes('New York'))).toBe(true)
  expect(choices.some((choice) => choice.textContent?.includes('Detroit'))).toBe(true)
  expect(input.value).not.toContain('New York')
  fireEvent.change(input, { target: { value: 'EDT' } })
  expect(screen.getAllByRole('option').some((choice) => choice.textContent?.includes('New York'))).toBe(true)
  fireEvent.change(input, { target: { value: 'America/New_York' } })
  fireEvent.click(screen.getByRole('option', { name: /New York/ }))
  await waitFor(() => expect(screen.getByText(/New York · Eastern Time/)).toBeTruthy())
})

it('confirms replacing individual dates with a continuous range and submits each date in it', async () => {
  fetcher.mockResolvedValueOnce(response(event, 201))
  mount(<Home />)
  set('Event title', 'Range meeting')
  click('Next month')
  click('Tuesday, January 5, 2027')
  click('Thursday, January 7, 2027')

  fireEvent.click(screen.getByLabelText('Pick a continuous range'))
  expect(screen.getByRole('alertdialog')).toBeTruthy()
  click('Keep current dates')
  expect((screen.getByLabelText('Pick individual dates') as HTMLInputElement).checked).toBe(true)
  expect(button('Tuesday, January 5, 2027').getAttribute('aria-pressed')).toBe('true')

  fireEvent.click(screen.getByLabelText('Pick a continuous range'))
  click('Switch date mode')
  expect((screen.getByLabelText('Pick a continuous range') as HTMLInputElement).checked).toBe(true)
  set('Start date', '2027-01-01')
  set('End date', '2027-01-31')
  set('Start date', '2027-02-02')
  expect((screen.getByLabelText('End date') as HTMLInputElement).value).toBe('')
  set('End date', '2027-02-04')
  fireEvent.click(screen.getByLabelText('Pick individual dates'))
  expect(screen.getByRole('alertdialog')).toBeTruthy()
  click('Keep current dates')
  expect((screen.getByLabelText('Pick a continuous range') as HTMLInputElement).checked).toBe(true)
  click('Create event')

  await waitFor(() => expect(push).toHaveBeenCalledWith('/e/' + id))
  expect(body(0).schedule.dates).toEqual(['2027-02-02', '2027-02-03', '2027-02-04'])
})

it('requires both endpoints before saving a continuous date range', () => {
  mount(<Home />)
  set('Event title', 'Range meeting')
  fireEvent.click(screen.getByLabelText('Pick a continuous range'))
  set('Start date', '2027-01-05')
  click('Create event')
  expect(screen.getByRole('alert').textContent).toContain('start and end date')
  expect(fetcher).not.toHaveBeenCalled()
})

it('creates a full-day event with one date-level availability response per date', async () => {
  const fullDayEvent: SharedEvent = {
    ...event,
    fullDay: true,
    editSchedule: { dates: ['2027-01-05'] },
    windows: [{ start: Date.parse('2027-01-05T05:00Z'), end: Date.parse('2027-01-06T05:00Z') }],
  }
  fetcher.mockResolvedValueOnce(response(fullDayEvent, 201))
  mount(<Home />)
  set('Event title', 'Whole day meetup')
  fireEvent.click(screen.getByLabelText('Whole day'))
  click('Next month')
  click('Tuesday, January 5, 2027')
  expect(screen.queryByLabelText('Start time')).toBeNull()
  click('Create event')
  await waitFor(() => expect(push).toHaveBeenCalledWith('/e/' + id))
  expect(body(0)).toEqual({
    title: 'Whole day meetup',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    fullDay: true,
    schedule: { dates: ['2027-01-05'] },
  })
})

it('confirms a saved-response reset before switching an existing event type', async () => {
  const fullDayEvent: SharedEvent = {
    ...event,
    fullDay: true,
    editSchedule: { dates: ['2027-01-05'] },
    windows: [{ start: Date.parse('2027-01-05T05:00Z'), end: Date.parse('2027-01-06T05:00Z') }],
    revision: 2,
  }
  fetcher
    .mockResolvedValueOnce(response(event))
    .mockResolvedValueOnce(response(fullDayEvent))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or availability type'))
  fireEvent.click(screen.getByLabelText('Whole day'))
  expect(screen.getByRole('alertdialog').textContent).toContain('Everyone will need to respond again')
  click('Keep current type')
  expect((screen.getByLabelText('Daily time window') as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByLabelText('Whole day'))
  click('Change type')
  expect((screen.getByLabelText('Whole day') as HTMLInputElement).checked).toBe(true)
  click('Save changes')
  await screen.findByText('Dinner')
  expect(body(1)).toEqual({
    title: 'Dinner',
    timeZone: event.timeZone,
    fullDay: true,
    revision: event.revision,
    schedule: { dates: ['2027-01-05'] },
  })
})

it('keeps full-day dates as whole days in a new event timezone without sending a date edit', async () => {
  const fullDayEvent: SharedEvent = {
    ...event,
    fullDay: true,
    editSchedule: { dates: ['2027-01-05'] },
    windows: [{ start: Date.parse('2027-01-05T05:00Z'), end: Date.parse('2027-01-06T05:00Z') }],
  }
  const pacific = {
    ...fullDayEvent,
    timeZone: 'America/Los_Angeles',
    windows: [{ start: Date.parse('2027-01-05T08:00Z'), end: Date.parse('2027-01-06T08:00Z') }],
    revision: 2,
  }
  fetcher.mockResolvedValueOnce(response(fullDayEvent)).mockResolvedValueOnce(response(pacific))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  click('Edit event')
  expect(screen.getByText(/same dates as whole days in the new zone/)).toBeTruthy()
  chooseZone('Los Angeles', /Los Angeles/)
  click('Save changes')
  await screen.findByText(/Whole-day dates · America\/Los Angeles/)
  expect(body(1)).toEqual({
    title: 'Dinner',
    timeZone: 'America/Los_Angeles',
    fullDay: true,
    revision: event.revision,
  })
})

it('lets the author switch a full-day event back to timed availability after confirming the response reset', async () => {
  const fullDayEvent: SharedEvent = {
    ...event,
    fullDay: true,
    editSchedule: { dates: ['2027-01-05'] },
    windows: [{ start: Date.parse('2027-01-05T05:00Z'), end: Date.parse('2027-01-06T05:00Z') }],
  }
  const timedEvent = { ...event, revision: 2 }
  fetcher.mockResolvedValueOnce(response(fullDayEvent)).mockResolvedValueOnce(response(timedEvent))
  mount(<EventPage />)
  await screen.findByText('Dinner')
  click('Edit event')
  fireEvent.click(screen.getByLabelText('Change dates or availability type'))
  fireEvent.click(screen.getByLabelText('Daily time window'))
  expect(screen.getByRole('alertdialog').textContent).toContain('Everyone will need to respond again')
  click('Change type')
  expect((screen.getByLabelText('Daily time window') as HTMLInputElement).checked).toBe(true)
  set('Start time', '09:00')
  set('End time', '17:00')
  click('Save changes')
  await screen.findByText('Dinner')
  expect(body(1)).toEqual({
    title: 'Dinner',
    timeZone: event.timeZone,
    fullDay: false,
    revision: fullDayEvent.revision,
    schedule: { dates: ['2027-01-05'], start: '09:00', end: '17:00' },
  })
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
  fireEvent.click(screen.getByLabelText('Change dates or availability type'))
  expect(screen.getByText(/Choose all dates and hours/)).toBeTruthy()
  click('Save changes')
  expect(screen.getByRole('alert').textContent).toContain('date')
  expect(fetcher).toHaveBeenCalledOnce()
})
