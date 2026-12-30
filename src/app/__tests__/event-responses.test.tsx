import 'fake-indexeddb/auto'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import EventResponses from '../event-responses'
import Providers from '../providers'
import type { SharedEvent } from '../event-client'
import { eventPages } from '../event-pages'
import { slotMs } from '../availability'

const navigate = vi.fn()
vi.mock('next/link', () => ({
  default: ({
    onNavigate,
    children,
  }: {
    onNavigate: (e: { preventDefault: () => void }) => void
    children: React.ReactNode
  }) => (
    <a
      href="#test"
      onClick={(e) => {
        e.preventDefault()
        const preventDefault = vi.fn()
        onNavigate({ preventDefault })
        if (!preventDefault.mock.calls.length) navigate()
      }}
    >
      {children}
    </a>
  ),
}))

const local = new Intl.DateTimeFormat().resolvedOptions().timeZone
const timeZone = local === 'America/New_York' ? 'America/Detroit' : 'America/New_York'
const start = Date.parse('2027-01-05T22:00Z')
const windows = Array.from({ length: 6 }, (_, d) => {
  const date = start + 86_400_000 * d
  return { start: date, end: date + 2 * slotMs }
})
const shared: SharedEvent = {
  id: 'public',
  title: 'Dinner',
  timeZone,
  fullDay: false,
  revision: 2,
  isAuthor: true,
  windows,
  responses: [],
}
const fullDays: SharedEvent = {
  ...shared,
  fullDay: true,
  windows: [
    { start: Date.parse('2027-01-05T05:00Z'), end: Date.parse('2027-01-06T05:00Z') },
    { start: Date.parse('2027-01-07T05:00Z'), end: Date.parse('2027-01-08T05:00Z') },
  ],
}
const original = { id: 'a', name: 'Sam', mine: true, slots: [start, start + slotMs], dates: [] }
const other = { id: 'b', name: 'Sam', mine: false, slots: [start], dates: [] }
const fetcher = vi.fn()
const edit = vi.fn()
function mount(responses: SharedEvent['responses'] = [], zone = timeZone) {
  function Screen() {
    const [event, setEvent] = useState({ ...shared, responses, timeZone: zone })
    return <EventResponses event={event} edit={edit} onSaved={setEvent} />
  }
  render(
    <Providers>
      <Screen />
    </Providers>,
  )
}
function mountFullDay(responses: SharedEvent['responses'] = [], isAuthor = true) {
  function Screen() {
    const [event, setEvent] = useState({ ...fullDays, responses, isAuthor })
    return <EventResponses event={event} edit={edit} onSaved={setEvent} />
  }
  render(
    <Providers>
      <Screen />
    </Providers>,
  )
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => fireEvent.click(button(name))
const cells = () => within(screen.getByRole('table')).getAllByRole('button')
function name(value: string) {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value } })
}
const answer = (i = 0) => JSON.parse(fetcher.mock.calls[i][1].body)

beforeEach(() => {
  vi.stubGlobal('fetch', fetcher.mockReset())
  edit.mockClear()
})
afterEach(cleanup)

it('starts unavailable and saves only on explicit submission across multiple date pages', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ id: 'new' }))
  mount()
  expect(cells().every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true)
  click('Save availability')
  expect(screen.getByRole('alert').textContent).toMatch(/name/)
  name(' Alex ')
  fireEvent.click(cells()[0])
  expect(screen.getByText('Unsaved changes')).toBeTruthy()
  expect(screen.getByText('30 min selected')).toBeTruthy()
  expect(fireEvent(window, new Event('beforeunload', { cancelable: true }))).toBe(false)
  click('Next dates')
  expect(cells()).toHaveLength(2)
  fireEvent.click(cells()[1])
  click('Previous dates')
  expect(cells()[0].getAttribute('aria-pressed')).toBe('true')
  expect(fetcher).not.toHaveBeenCalled()
  click('Save availability')
  await screen.findByText('Availability saved')
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][0]).toBe('/api/events/public/response')
  expect(fetcher.mock.calls[0][1].method).toBe('PUT')
  expect(answer()).toEqual({ name: 'Alex', revision: 2, slots: [start, windows[5].start + slotMs] })
  expect(button('Save availability').hasAttribute('disabled')).toBe(true)
  expect(fireEvent(window, new Event('beforeunload', { cancelable: true }))).toBe(true)
  click('Group (1)')
  expect(screen.getByText('Alex (you)')).toBeTruthy()
  expect(screen.getByText('1 of 1 available')).toBeTruthy()
})

it('saves one availability choice per full day and shows each person in the group date view', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ id: 'new-day-response' }))
  mountFullDay()
  const firstDate = button(/Tue, Jan 5/)
  expect(firstDate.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(firstDate)
  name('Alex')
  expect(screen.getByText('1 of 2 dates available')).toBeTruthy()
  click('Save availability')
  await screen.findByText('Availability saved')
  expect(answer()).toEqual({ name: 'Alex', dates: ['2027-01-05'], revision: 2 })
  click('Group (1)')
  expect(screen.getByText('1 of 1 available')).toBeTruthy()
  expect(screen.getByText('Alex (you)')).toBeTruthy()
  expect(screen.getByText('Available')).toBeTruthy()
  expect(button(/Thu, Jan 7, 0 of 1 available/).getAttribute('data-level')).toBe('0')
})

it('keeps unsaved full-day choices through validation and a failed save, then retries', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({ error: 'Storage unavailable.' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ id: 'new-day-response' }))
  mountFullDay()
  fireEvent.click(button(/Tue, Jan 5/))
  expect(fireEvent(window, new Event('beforeunload', { cancelable: true }))).toBe(false)
  click('Save availability')
  expect(screen.getByRole('alert').textContent).toContain('name')
  name('Alex')
  click('Save availability')
  expect((await screen.findByRole('alert')).textContent).toContain('unavailable')
  expect(button(/Tue, Jan 5/).getAttribute('aria-pressed')).toBe('true')
  click('Save availability')
  await screen.findByText('Availability saved')
})

it('filters date-level group availability and shows the selected date for every participant', () => {
  mountFullDay([
    { id: 'a', name: 'Sam', mine: true, slots: [], dates: ['2027-01-05'] },
    { id: 'b', name: 'Sam', mine: false, slots: [], dates: ['2027-01-07'] },
  ])
  click('Group (2)')
  expect(screen.getByText('1 of 2 available')).toBeTruthy()
  expect(screen.getByText('Sam (you)')).toBeTruthy()
  expect(screen.getByText('Unavailable')).toBeTruthy()
  fireEvent.click(button(/Thu, Jan 7, 1 of 2 available/))
  expect(screen.getAllByText('Thu, Jan 7').length).toBeGreaterThan(0)
  const filter = screen.getByLabelText('Show availability for')
  fireEvent.change(filter, { target: { value: 'a' } })
  expect(screen.getByText('0 of 1 available')).toBeTruthy()
  fireEvent.click(button(/Tue, Jan 5, 1 of 1 available/))
  expect(screen.getByText('1 of 1 available')).toBeTruthy()
  fireEvent.click(button(/My availability/))
  click('Clear all')
  expect(screen.getByText('0 of 2 dates available')).toBeTruthy()
})

it('shows an empty group state and hides event editing from non-authors', () => {
  mountFullDay([], false)
  click('Group (0)')
  expect(screen.getByText('No responses yet')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Edit event' })).toBeNull()
})

it('confirms navigation away from unsaved full-day availability for the author', () => {
  mountFullDay()
  name('Alex')
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true))
  click('Edit event')
  expect(edit).not.toHaveBeenCalled()
  click('Edit event')
  expect(edit).toHaveBeenCalledOnce()
})

it('keeps unsaved selections separate from the group and retains a rejected change for retry', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({ error: 'Schedule changed.' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ id: 'a' }))
  mount([original, other])
  expect((screen.getByLabelText('Your name') as HTMLInputElement).value).toBe('Sam')
  click('Clear all')
  click('Group (2)')
  expect(screen.getByText('2 of 2 available')).toBeTruthy()
  click(/My availability/)
  click('Save availability')
  expect((await screen.findByRole('alert')).textContent).toBe('Schedule changed.')
  expect(screen.getByText('No times selected')).toBeTruthy()
  click('Save availability')
  await screen.findByText('Availability saved')
  expect(answer(1)).toEqual({ revision: 2, name: 'Sam', slots: [] })
  click('Group (2)')
  expect(screen.getByText('1 of 2 available')).toBeTruthy()
  expect(screen.getByText('Sam (you)')).toBeTruthy()
  expect(screen.getByText('Sam')).toBeTruthy()
})

it('inspects overlap by touch, mouse and keyboard, and filters duplicate names by response ID', () => {
  mount([original, other])
  click('Group (2)')
  const [first, second] = cells()
  expect(first.textContent).toBe('2')
  expect(first.getAttribute('data-level')).toBe('4')
  expect(first.getAttribute('aria-label')).toContain('2 of 2 available')
  fireEvent.touchStart(second, { touches: [{}] })
  fireEvent.click(second)
  expect(screen.getByText('0 of 2 available')).toBeTruthy()
  fireEvent.mouseDown(first, { button: 0 })
  fireEvent.mouseEnter(second, { buttons: 1 })
  fireEvent.click(first)
  fireEvent.keyDown(first, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(cells()[5])
  expect(screen.getByText('1 of 2 available')).toBeTruthy()
  expect(screen.getByText('Unavailable')).toBeTruthy()
  const filter = screen.getByLabelText('Show availability for')
  fireEvent.change(filter, { target: { value: 'b' } })
  expect(screen.getByText('0 of 1 available')).toBeTruthy()
  fireEvent.change(filter, { target: { value: 'a' } })
  expect(screen.getByText('1 of 1 available')).toBeTruthy()
  click('My availability')
  expect(cells()[0].getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText('Unsaved changes')).toBeNull()
})

it('switches the viewing zone without editing the event, moving a selection, or polling', () => {
  mount([original])
  const select = screen.getByLabelText('Display time zone')
  fireEvent.change(select, { target: { value: local } })
  expect(cells()[0].getAttribute('aria-pressed')).toBe('true')
  expect(fetcher).not.toHaveBeenCalled()
  cleanup()
  mount([], local)
  expect(screen.queryByLabelText('Display time zone')).toBeNull()
  click('Group (0)')
  expect(screen.getByText('No responses yet')).toBeTruthy()
})

it('confirms before discarding a dirty response to edit the event', async () => {
  mount()
  name('Sam')
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true))
  click('Edit event')
  expect(edit).not.toHaveBeenCalled()
  click('Edit event')
  await waitFor(() => expect(edit).toHaveBeenCalledOnce())
})

it('shows local midnight, missing hours and both occurrences of a repeated hour on separate clock scales', () => {
  const late = [{ start: Date.parse('2027-01-01T07:30Z'), end: Date.parse('2027-01-01T08:30Z') }]
  const [dec, jan] = eventPages(late, 'America/Los_Angeles')
  expect(dec.title).toBe('Dec 31, 2026')
  expect(jan.title).toBe('Jan 1, 2027')
  expect(dec.labels).toEqual(['11:30 PM', '12 AM'])
  expect(jan.week[0].slots).toEqual([late[0].start + slotMs])
  const [spring, fall] = eventPages(
    [
      { start: Date.parse('2027-03-14T06:30Z'), end: Date.parse('2027-03-14T08:00Z') },
      { start: Date.parse('2027-11-07T05:00Z'), end: Date.parse('2027-11-07T07:00Z') },
    ],
    'America/New_York',
  )
  expect(spring.labels.slice(0, 2)).toEqual(['1:30 AM EST', '3 AM EDT'])
  expect(fall.labels).toEqual(['1 AM EDT', '1:30 AM EDT', '1 AM EST', '1:30 AM EST', '2 AM EST'])
})

it('guards both header links until availability is saved or discarded', async () => {
  const confirm = vi.fn().mockReturnValue(false)
  vi.stubGlobal('confirm', confirm)
  fetcher.mockResolvedValueOnce(Response.json({ id: 'new' }))
  mount()
  name('Alex')
  const home = screen.getByRole('link', { name: 'Event Scheduler' })
  const create = screen.getByRole('link', { name: 'New event' })
  fireEvent.click(home)
  fireEvent.click(create)
  expect(navigate).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledTimes(2)
  confirm.mockReturnValueOnce(true)
  fireEvent.click(create)
  expect(navigate).toHaveBeenCalledOnce()
  click('Save availability')
  await screen.findByText('Availability saved')
  fireEvent.click(home)
  expect(navigate).toHaveBeenCalledTimes(2)
  expect(confirm).toHaveBeenCalledTimes(3)
})
