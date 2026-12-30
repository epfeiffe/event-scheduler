// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  allowedSlots,
  expiryFor,
  fullDayDatesFor,
  fullDayWindowsFor,
  scheduleFor,
  windowsFor,
} from '@/lib/schedule'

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

it('creates whole local days across daylight saving and keeps their calendar dates across zone changes', () => {
  const spring = fullDayWindowsFor(['2027-03-14'], zone)[0]
  const fall = fullDayWindowsFor(['2027-11-07'], zone)[0]
  expect(Number(spring.endMs - spring.startMs)).toBe(23 * 60 * 60 * 1000)
  expect(Number(fall.endMs - fall.startMs)).toBe(25 * 60 * 60 * 1000)

  const dates = ['2027-01-05', '2027-01-07']
  const eastern = fullDayWindowsFor(dates, zone)
  const pacific = fullDayWindowsFor(dates, 'America/Los_Angeles')
  expect(fullDayDatesFor(eastern, zone)).toEqual(dates)
  expect(fullDayDatesFor(pacific, 'America/Los_Angeles')).toEqual(dates)
  expect(pacific[0].startMs - eastern[0].startMs).toBe(BigInt(3 * 60 * 60 * 1000))
})

it('rejects invalid full-day dates, duplicate dates and skipped local dates', () => {
  expect(() => fullDayWindowsFor(['2027-02-29'], zone)).toThrow()
  expect(() => fullDayWindowsFor(['2027-01-05', '2027-01-05'], zone)).toThrow('distinct dates')
  expect(() => fullDayWindowsFor(['2011-12-30'], 'Pacific/Apia')).toThrow('does not exist')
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
