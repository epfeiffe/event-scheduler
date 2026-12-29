import { describe, expect, it } from 'vitest'
import { addDays, datesBetween, fitsSpan } from '../event-dates'

describe('date range helpers', () => {
  it('includes both endpoints and handles month and year boundaries', () => {
    expect(datesBetween('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('allows a 31-day inclusive range and rejects larger or reversed ranges', () => {
    expect(datesBetween('2027-01-01', '2027-01-31')).toHaveLength(31)
    expect(datesBetween('2027-01-01', '2027-02-01')).toEqual([])
    expect(datesBetween('2027-01-02', '2027-01-01')).toEqual([])
  })

  it('rejects incomplete ranges and keeps the same 31-day span limit as manual dates', () => {
    expect(datesBetween('', '2027-01-02')).toEqual([])
    expect(datesBetween('2027-01-01', '')).toEqual([])
    expect(fitsSpan(['2027-01-01'], '2027-01-31')).toBe(true)
    expect(fitsSpan(['2027-01-01'], '2027-02-01')).toBe(false)
  })
})
