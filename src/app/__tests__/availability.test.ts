import { afterEach, expect, it, vi } from 'vitest'
import { rangesFor, slotMs, weekFor } from '../availability'

afterEach(() => vi.unstubAllEnvs())

it.each([
  [2, 7, 23],
  [9, 31, 25],
])('keeps local hours across a %i/%i clock change', (month, day, elapsedHours) => {
  vi.stubEnv('TZ', 'America/Detroit')
  const week = weekFor(new Date(2026, month, day), 0)
  const [before, after] = week
  expect(after.slots[0] - before.slots[0]).toBe(elapsedHours * 3600000)
  for (const { slots } of week) {
    expect(new Date(slots[0]).getHours()).toBe(8)
    expect(new Date(slots[23] + slotMs).getHours()).toBe(20)
  }
})

it('combines adjacent slots without merging across gaps or dates', () => {
  const [first, second] = weekFor(new Date(2026, 11, 31), 0)
  const ranges = rangesFor(new Set([second.slots[0], first.slots[5], first.slots[2], first.slots[1]]))
  expect(ranges.map(({ date, times }) => [date, times])).toEqual([
    ['Thu, Dec 31', '8:30 AM – 9:30 AM'],
    ['Thu, Dec 31', '10:30 AM – 11 AM'],
    ['Fri, Jan 1', '8 AM – 8:30 AM'],
  ])
})
