import { describe, expect, it } from 'vitest'
import { RELATIVE, arrive, placeForZone, placeLocation, placeName, sanitizePlaces, sanitizeZones, withZoneLocation, zoneShort } from './places.ts'
import { formatZoneClock } from './format.ts'
import { relativeTickLabel, zoneTickLabel } from './ticks.ts'
import { DAY, HOUR, MINUTE } from './time.ts'

const LA = 'America/Los_Angeles'
const NY = 'America/New_York'
const IST = 'Asia/Kolkata'
let n = 0
const id = () => `p${++n}`

describe('places', () => {
  it('keeps well-formed places, one per zone', () => {
    const out = sanitizePlaces([
      { id: 'a', name: 'Los Angeles', zone: LA, lat: 34.0522, lon: -118.2437 },
      { id: 'b', name: 'Also LA', zone: LA },
      { id: 'c', zone: NY },
      { id: 'd', name: 'Nowhere', zone: 'Mars/Base' },
      'junk',
    ])
    expect(out).toEqual([
      { id: 'a', name: 'Los Angeles', short: 'LA', zone: LA, lat: 34.05, lon: -118.24 },
      { id: 'c', name: 'New York', short: 'NY', zone: NY },
    ])
  })

  it('sets a zone’s location, making its place when missing', () => {
    const places = withZoneLocation([], NY, { lat: 40.71, lon: -74.01, name: 'New York, New York, US' }, id)
    expect(places).toEqual([{ id: expect.any(String), name: 'New York', short: 'NY', zone: NY, lat: 40.71, lon: -74.01 }])
    expect(placeLocation(placeForZone(places, NY))).toEqual({ lat: 40.71, lon: -74.01, name: 'New York' })
    expect(withZoneLocation(places, NY, null)[0]).not.toHaveProperty('lat')
    expect(withZoneLocation([], NY, null)).toEqual([])
  })

  it('names a place from a location, or for its zone', () => {
    expect(placeName('Brooklyn, New York, US', NY)).toBe('Brooklyn')
    expect(placeName('My location', NY)).toBe('New York')
    expect(placeName('40.71°N, 74.01°W', NY)).toBe('New York')
  })

  it('calls a zone by its place’s short name, else its city’s', () => {
    expect(zoneShort([{ id: 'a', name: 'Home', short: 'HOME', zone: LA }], LA)).toBe('HOME')
    expect(zoneShort([], NY)).toBe('NY')
  })
})

describe('arriving', () => {
  it('makes the new zone primary and the one left the second labels', () => {
    expect(arrive({ primary: LA, secondary: null }, NY)).toEqual({ primary: NY, secondary: LA })
    expect(arrive({ primary: NY, secondary: RELATIVE }, LA)).toEqual({ primary: LA, secondary: NY })
    const same = { primary: LA, secondary: NY }
    expect(arrive(same, LA)).toBe(same)
  })

  it('reads stored zones, starting from the phone’s', () => {
    expect(sanitizeZones(undefined, LA)).toEqual({ primary: LA, secondary: null })
    expect(sanitizeZones({ primary: NY, secondary: RELATIVE }, LA)).toEqual({ primary: NY, secondary: RELATIVE })
    expect(sanitizeZones({ primary: 'x', secondary: 'y' }, LA)).toEqual({ primary: LA, secondary: null })
  })
})

describe('second labels', () => {
  // Sat Dec 5 2026, 7:00p EST = 4:00p PST = Sun 5:30a IST.
  const t = Date.UTC(2026, 11, 6, 0, 0)

  it('says another zone’s time at a tick, read as the tick is', () => {
    expect(zoneTickLabel(t, { ms: HOUR }, LA, '7PM')).toBe('4PM')
    expect(zoneTickLabel(t, { ms: HOUR }, IST, '7PM')).toBe('5:30AM')
    expect(zoneTickLabel(t + 15 * MINUTE, { ms: 15 * MINUTE }, LA, '07:15')).toBe('04:15')
  })

  it('names the day where that zone’s starts, and leaves out what the primary says', () => {
    // 3:00a EST is midnight in LA: Sunday begins there.
    expect(zoneTickLabel(Date.UTC(2026, 11, 6, 8), { ms: HOUR }, LA, '3AM')).toBe('Sun')
    // A day tick (the primary's midnight) gets the other zone's hour.
    expect(zoneTickLabel(Date.UTC(2026, 11, 6, 5), { ms: DAY, calendar: 'day' }, LA, 'Sun Dec 6')).toBe('9PM')
    expect(zoneTickLabel(Date.UTC(2026, 11, 6, 5), { ms: 30 * DAY, calendar: 'month' }, LA, 'Dec 2026')).toBeNull()
    expect(zoneTickLabel(t, { ms: HOUR }, NY, '7PM')).toBeNull()
  })

  it('says a tick’s distance to Now', () => {
    expect(relativeTickLabel(t, t - (2 * HOUR + 47 * MINUTE), { ms: HOUR })).toBe('+2h 47m')
    expect(relativeTickLabel(t, t + 15 * MINUTE, { ms: HOUR })).toBe('−15m')
    expect(relativeTickLabel(t, t + 20_000, { ms: HOUR })).toBe('Now')
  })

  it('gives the tags the other zone’s time, with its day when it differs', () => {
    expect(formatZoneClock(t, LA, 'LA')).toMatch(/^4:00p( Sat)? LA$/)
    expect(formatZoneClock(t, IST, 'IST')).toMatch(/^5:30a( Sun)? IST$/)
  })
})
