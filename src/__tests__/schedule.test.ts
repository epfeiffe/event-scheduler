// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { allowedSlots, expiryFor, scheduleFor, windowsFor } from '@/lib/schedule'

const zone = 'America/New_York'
const hours = { start: '00:00', end: '04:00' }
const make = (...dates: string[]) => windowsFor({ dates, ...hours }, zone)

beforeEach(() => vi.setSystemTime(new Date('2026-01-01T12:00Z')))
afterEach(() => vi.useRealTimers())

it('accepts a nonconsecutive 31-day span across the year boundary, measured by calendar date', () => {
  expect(make('2027-01-29', '2026-12-30')).toHaveLength(2)
  expect(() => make('2027-01-30', '2026-12-30')).toThrow('31 calendar days')
  expect(() => make('2026-11-01', '2026-11-01')).toThrow('distinct dates')
  expect(() => windowsFor({ dates: ['2026-11-01'], ...hours, end: '00:00' }, zone)).toThrow('end time')
})

it('skips the spring gap and rejects a nonexistent boundary', () => {
  expect(allowedSlots(make('2026-03-08')).size).toBe(6)
  for (const change of [{ start: '02:00' }, { end: '02:30' }]) {
    expect(() => windowsFor({ dates: ['2026-03-08'], ...hours, ...change }, zone)).toThrow('does not exist')
  }
})

it('preserves each instance of a repeated half hour across fall back', () => {
  expect(allowedSlots(make('2026-11-01')).size).toBe(10)
  const repeated = windowsFor({ dates: ['2026-11-01'], start: '01:00', end: '01:30' }, zone)
  expect([...allowedSlots(repeated)]).toEqual([
    Date.parse('2026-11-01T01:00-04:00'),
    Date.parse('2026-11-01T01:30-04:00'),
    Date.parse('2026-11-01T01:00-05:00'),
  ])
})

it('counts 90 full local days after the last date, even across daylight saving and midnight', () => {
  const dates = ['2027-01-05']
  const day = windowsFor({ dates, ...hours, end: '24:00' }, zone)
  expect(expiryFor(day, zone)).toBe(BigInt(Date.parse('2027-04-06T04:00Z')))
  expect(expiryFor(day, 'Asia/Tokyo')).toBe(BigInt(Date.parse('2027-04-06T15:00Z')))
  vi.setSystemTime(new Date('2027-04-06T04:00Z'))
  expect(() => expiryFor(day, zone)).toThrow('expired')
})

it('only reconstructs an edit if every window round-trips, including midnight and both 1 AMs', () => {
  const oneDay = (date: string, start: string, end: string) => ({ dates: [date], start, end })
  const midnight = oneDay('2027-01-05', '15:00', '24:00')
  const day = windowsFor(midnight, zone)
  expect(scheduleFor(day, zone)).toEqual(midnight)
  expect(scheduleFor(day, 'America/Halifax')).toBeNull()
  expect(scheduleFor(day, 'Asia/Kathmandu')).toBeNull()
  const full = oneDay('2027-11-07', '01:00', '02:00')
  expect(scheduleFor(windowsFor(full, zone), zone)).toEqual(full)
  const second = windowsFor(oneDay('2027-11-07', '06:00', '07:00'), 'UTC')
  expect(scheduleFor(second, zone)).toBeNull()
})
