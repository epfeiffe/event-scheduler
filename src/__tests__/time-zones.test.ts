// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { filterTimeZones, selectedTimeZone, timeZoneOptions } from '@/app/time-zones'

const zones = timeZoneOptions('America/New_York', 'America/Detroit', [
  'America/New_York',
  'America/Detroit',
  'America/Los_Angeles',
  'America/Lima',
  'Europe/London',
  'Europe/Oslo',
  'Europe/Paris',
  'Asia/Kolkata',
])
const search = (query: string) => filterTimeZones(zones, query)

describe('searchable time zones', () => {
  it('shows a short common list first and retains a current zone outside that list', () => {
    const common = search('')
    expect(common.length).toBeLessThanOrEqual(16)
    expect(common.map(({ id }) => id)).toContain('America/New_York')
    expect(selectedTimeZone(zones, 'Europe/Paris')).toMatchObject([{ id: 'Europe/Paris' }])
  })

  it('finds a zone by its full IANA name, friendly city name, or normalized spelling', () => {
    for (const query of ['America/New_York', 'New York', 'new_york']) {
      expect(search(query).map(({ id }) => id)).toContain('America/New_York')
    }
  })

  it.each(['EST', 'EDT'])('shows multiple matching choices for the ambiguous %s abbreviation', (query) => {
    const matches = search(query).map(({ id }) => id)
    expect(matches).toContain('America/New_York')
    expect(matches).toContain('America/Detroit')
    expect(matches.length).toBeGreaterThan(1)
  })

  it.each(['Lima', 'Oslo'])('finds short city names such as %s', (query) => {
    const city = query === 'Lima' ? 'America/Lima' : 'Europe/Oslo'
    expect(search(query).map(({ id }) => id)).toContain(city)
  })

  it('reports no match without selecting a timezone', () => {
    expect(search('not a real timezone')).toEqual([])
    expect(selectedTimeZone(zones, '')).toEqual([])
  })

  it('falls back to a recognizable IANA label when the phone does not know a current zone', () => {
    const unsupported = timeZoneOptions('Mars/Olympus', 'America/Detroit', [
      'America/New_York',
      'America/Detroit',
    ])
    expect(unsupported.find(({ id }) => id === 'Mars/Olympus')).toMatchObject({
      label: 'Olympus · Mars/Olympus',
      popular: false,
    })
  })
})
