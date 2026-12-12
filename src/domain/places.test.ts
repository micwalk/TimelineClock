import { describe, expect, it } from 'vitest'
import { RELATIVE, addPlace, arrive, chooseTimelineZone, pickPlace, placeForZone, placeLocation, placeName, placesInZone, sanitizePlaces, sanitizeZones, readsRelative, setPlaceLocation, swapZones, timelineReading, viewZoneOf, timelineZone, removePlace, withZoneLocation, zoneChoices, zoneDefaultLocation, zoneShort, zoneSkyLocation } from './places.ts'
import type { Place } from './places.ts'
import { formatZoneClock } from './format.ts'
import { relativeTickLabel, zoneTickLabels } from './ticks.ts'
import { DAY, HOUR, MINUTE } from './time.ts'

const LA = 'America/Los_Angeles'
const NY = 'America/New_York'
const IST = 'Asia/Kolkata'
let n = 0
const id = () => `p${++n}`

describe('places', () => {
  it('keeps well-formed places, several to a zone', () => {
    const out = sanitizePlaces([
      { id: 'a', name: 'Los Angeles', zone: LA, lat: 34.0522, lon: -118.2437, addedAt: 5 },
      { id: 'b', name: 'Seattle', zone: LA, usedAt: 9, addedAt: 'x' },
      { id: 'a', name: 'Dup', zone: LA },
      { id: 'c', zone: NY },
      { id: 'd', name: 'Nowhere', zone: 'Mars/Base' },
      'junk',
    ])
    expect(out).toEqual([
      { id: 'a', name: 'Los Angeles', short: 'LA', zone: LA, lat: 34.05, lon: -118.24, addedAt: 5 },
      { id: 'b', name: 'Seattle', short: 'Sea', zone: LA, usedAt: 9 },
      { id: 'c', name: 'New York', short: 'NY', zone: NY },
    ])
  })

  it('takes the place used last in a zone, else the one added last', () => {
    const places: Place[] = [
      { id: 'la', name: 'Los Angeles', short: 'LA', zone: LA, addedAt: 1 },
      { id: 'sea', name: 'Seattle', short: 'Sea', zone: LA, addedAt: 2 },
    ]
    expect(placeForZone(places, LA)?.id).toBe('sea')
    expect(placeForZone(pickPlace(places, 'la', 3), LA)?.id).toBe('la')
    const added = addPlace(pickPlace(places, 'la', 3), LA, { lat: 37.77, lon: -122.42, name: 'San Francisco, California, US' }, 4, id)
    expect(placeForZone(added, LA)?.name).toBe('San Francisco')
    expect(placesInZone(added, LA)).toHaveLength(3)
    expect(placeLocation(placeForZone(setPlaceLocation(places, 'sea', { lat: 47.61, lon: -122.33, name: 'x' }), LA))).toEqual({ lat: 47.61, lon: -122.33, name: 'Seattle' })
  })

  it('knows where a zone’s city is, under old names too', () => {
    expect(zoneDefaultLocation(NY)).toEqual({ lat: 40.71, lon: -74.01, name: 'New York' })
    expect(zoneDefaultLocation('Asia/Calcutta')).toEqual({ lat: 22.53, lon: 88.37, name: 'Kolkata' })
    expect(zoneDefaultLocation('UTC')).toBeNull()
    expect(zoneSkyLocation([], LA)?.name).toBe('Los Angeles')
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
    expect(zoneTickLabels(t, { ms: HOUR }, LA)).toEqual(['4PM'])
    expect(zoneTickLabels(t, { ms: HOUR }, IST)).toEqual(['5:30AM'])
    expect(zoneTickLabels(t + 15 * MINUTE, { ms: 15 * MINUTE }, LA)).toEqual(['04:15'])
    expect(zoneTickLabels(t, { ms: HOUR }, NY)).toEqual(['7PM'])
  })

  it('names the day where that zone’s starts, and keeps the tick’s grain', () => {
    // 3:00a EST is midnight in LA: Sunday begins there.
    expect(zoneTickLabels(Date.UTC(2026, 11, 6, 8), { ms: HOUR }, LA)).toEqual(['Sun'])
    // A day tick (New York's midnight) says LA's date then: still Saturday evening.
    expect(zoneTickLabels(Date.UTC(2026, 11, 6, 5), { ms: DAY, calendar: 'day' }, LA)).toEqual(['Sat Dec 5', 'Sat 5', 'Sat'])
    expect(zoneTickLabels(Date.UTC(2026, 11, 1, 5), { ms: 30 * DAY, calendar: 'month' }, LA)).toEqual(['Nov 2026', 'Nov'])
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

describe('picking the zone the timeline reads in', () => {
  it('trades places with the second labels, and follows the phone again when picked back', () => {
    const z = { primary: LA, secondary: NY }
    const swapped = swapZones(z)
    expect(swapped).toEqual({ primary: LA, secondary: LA, view: NY })
    expect(timelineZone(swapped)).toBe(NY)
    expect(swapZones(swapped)).toEqual({ primary: LA, secondary: NY })
    expect(swapZones({ primary: LA, secondary: RELATIVE })).toEqual({ primary: LA, secondary: LA, view: RELATIVE }) // #50: relative swaps like a zone
    expect(chooseTimelineZone({ primary: LA, secondary: null }, IST)).toEqual({ primary: LA, secondary: null, view: IST })
  })

  it('lets a picked zone go on arrival: the phone’s new zone is read in, the one read in beside it', () => {
    expect(arrive({ primary: LA, secondary: LA, view: NY }, 'Europe/London')).toEqual({ primary: 'Europe/London', secondary: NY })
    expect(arrive({ primary: LA, secondary: LA, view: NY }, NY)).toEqual({ primary: NY, secondary: LA })
  })

  it('reads a picked zone back, dropping one that is the phone’s', () => {
    expect(sanitizeZones({ primary: LA, secondary: null, view: NY }, LA)).toEqual({ primary: LA, secondary: null, view: NY })
    expect(sanitizeZones({ primary: LA, secondary: null, view: LA }, LA)).toEqual({ primary: LA, secondary: null })
  })
})

describe('zoneChoices', () => {
  it('offers the timeline zone first, then the second labels, the phone and the places, once each', () => {
    const places = [
      { id: 'a', name: 'Los Angeles', short: 'LA', zone: 'America/Los_Angeles' },
      { id: 'b', name: 'Seattle', short: 'SEA', zone: 'America/Los_Angeles' },
      { id: 'c', name: 'London', short: 'LDN', zone: 'Europe/London' },
    ]
    expect(zoneChoices({ primary: 'America/New_York', secondary: 'America/Los_Angeles' }, places))
      .toEqual(['America/New_York', 'America/Los_Angeles', 'Europe/London'])
    expect(zoneChoices({ primary: 'America/New_York', secondary: RELATIVE, view: 'Europe/London' }, places))
      .toEqual(['Europe/London', 'America/New_York', 'America/Los_Angeles'])
    expect(zoneChoices({ primary: 'America/New_York', secondary: null }, [])).toEqual(['America/New_York'])
  })
})

describe('removePlace', () => {
  const LA = 'America/Los_Angeles'
  const NY = 'America/New_York'
  const places = [
    { id: 'la', name: 'Los Angeles', short: 'LA', zone: LA },
    { id: 'sea', name: 'Seattle', short: 'SEA', zone: LA },
    { id: 'ny', name: 'New York', short: 'NY', zone: NY },
  ]
  it('the last place of the zone the timeline reads in: back to the phone’s zone', () => {
    const r = removePlace(places, { primary: LA, secondary: LA, view: NY }, 'ny')
    expect(r.places.map(p => p.id)).toEqual(['la', 'sea'])
    // The second labels were the phone's zone, now the timeline's: none.
    expect(r.zones).toEqual({ primary: LA, secondary: null })
    expect(removePlace(places, { primary: LA, secondary: 'Europe/London', view: NY }, 'ny').zones).toEqual({ primary: LA, secondary: 'Europe/London' })
  })
  it('the last place of the second labels’ zone: no second labels', () => {
    expect(removePlace(places, { primary: LA, secondary: NY }, 'ny').zones).toEqual({ primary: LA, secondary: null })
  })
  it('a zone with another place left, or the phone’s zone, stays', () => {
    expect(removePlace(places, { primary: NY, secondary: LA }, 'sea').zones).toEqual({ primary: NY, secondary: LA })
    expect(removePlace(places, { primary: NY, secondary: LA }, 'ny').zones).toEqual({ primary: NY, secondary: LA })
  })
})

describe('reading relative to Now (#50)', () => {
  const LA = 'America/Los_Angeles', NY = 'America/New_York', LON = 'Europe/London'
  it('is a reading like a zone: picked, swapped, kept through sanitizing', () => {
    const base = { primary: LA, secondary: NY }
    const rel = chooseTimelineZone(base, RELATIVE)
    expect(rel).toEqual({ primary: LA, secondary: NY, view: RELATIVE })
    expect(readsRelative(rel)).toBe(true)
    expect(timelineReading(rel)).toBe(RELATIVE)
    expect(timelineZone(rel)).toBe(LA)
    expect(sanitizeZones(rel, LA)).toEqual(rel)
    // ⇄ trades it with the second labels like any pair.
    const swapped = swapZones(rel)
    expect(swapped).toEqual({ primary: LA, secondary: RELATIVE, view: NY })
    expect(swapZones(swapped)).toEqual({ primary: LA, secondary: NY, view: RELATIVE, under: NY })
  })
  it('keeps the zone read before underneath, for the clock, and puts the clock beside it', () => {
    const rel = chooseTimelineZone({ primary: LA, secondary: null, view: NY }, RELATIVE)
    expect(rel).toEqual({ primary: LA, secondary: NY, view: RELATIVE, under: NY })
    expect(timelineZone(rel)).toBe(NY)
    expect(viewZoneOf(rel)).toBe(NY)
    expect(viewZoneOf(chooseTimelineZone({ primary: LA, secondary: null }, RELATIVE))).toBeNull()
    // Picking a zone reads the clock again.
    expect(chooseTimelineZone(rel, LA)).toEqual({ primary: LA, secondary: NY })
  })
  it('goes on reading relative after arriving somewhere new, over the new zone', () => {
    const next = arrive({ primary: LA, secondary: null, view: RELATIVE }, LON)
    expect(next).toEqual({ primary: LON, secondary: LA, view: RELATIVE })
    expect(timelineZone(next)).toBe(LON)
  })
  it('drops a bad zone underneath', () => {
    expect(sanitizeZones({ primary: LA, secondary: null, view: RELATIVE, under: 'Mars/Base' }, LA)).toEqual({ primary: LA, secondary: null, view: RELATIVE })
  })
})
