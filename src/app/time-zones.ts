import type { Option, Value } from 'baseui/select'

export type TimeZoneOption = Option & {
  id: string
  label: string
  searchTerms: string
  abbreviations: string[]
  popular: boolean
}

const popularZones = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Vancouver',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
]

const winter = new Date('2026-01-15T12:00:00Z')
const summer = new Date('2026-07-15T12:00:00Z')

function normalize(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replaceAll('_', ' ')
    .trim()
}

function cityName(id: string) {
  const city = id.split('/').at(-1)?.replaceAll('_', ' ') ?? id
  return city === 'UTC' || id === 'UTC' ? 'UTC' : city
}

function zoneNames(id: string) {
  const city = cityName(id)
  if (id === 'UTC') return { label: 'UTC', terms: 'utc coordinated universal time', abbreviations: ['UTC'] }

  try {
    const generic = new Intl.DateTimeFormat('en-US', {
      timeZone: id,
      timeZoneName: 'longGeneric',
    }).formatToParts(winter).find((part) => part.type === 'timeZoneName')?.value
    const short = new Intl.DateTimeFormat('en-US', {
      timeZone: id,
      timeZoneName: 'short',
    })
    const abbreviations = [winter, summer].map((date) =>
      short.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value,
    ).filter((value): value is string => Boolean(value))
    return {
      label: generic ? `${city} · ${generic}` : `${city} · ${id}`,
      terms: [id, city, generic].filter(Boolean).join(' '),
      abbreviations,
    }
  } catch {
    return { label: `${city} · ${id}`, terms: `${id} ${city}`, abbreviations: [] }
  }
}

export function timeZoneOptions(
  current: string,
  local: string,
  supported: string[] = typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : popularZones,
): TimeZoneOption[] {
  const zones = [...new Set(['UTC', current, local, ...popularZones, ...supported].filter(Boolean))]
  return zones.map((id) => {
    const { label, terms, abbreviations } = zoneNames(id)
    return {
      id,
      label,
      searchTerms: normalize(terms),
      abbreviations: abbreviations.map(normalize),
      popular: popularZones.includes(id),
    }
  })
}

export function filterTimeZones(options: Value, query: string): TimeZoneOption[] {
  const normalized = normalize(query)
  const zones = options as TimeZoneOption[]
  if (!normalized) return zones.filter((zone) => zone.popular)
  if (/^[a-z]{2,5}$/i.test(query.trim())) {
    return zones.filter(
      (zone) => zone.abbreviations.includes(normalized) || zone.searchTerms.includes(normalized),
    )
  }
  return zones.filter((zone) => zone.searchTerms.includes(normalized))
}

export function selectedTimeZone(options: TimeZoneOption[], id: string): TimeZoneOption[] {
  const selected = options.find((zone) => zone.id === id)
  return selected ? [selected] : []
}
