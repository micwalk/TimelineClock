import { describe, expect, it } from 'vitest'
import { computedSunFor, isAtSun, parseSunVirtualId, sanitizeSunAnchor, sunVirtualId, virtualSunEvents } from './sunEvents.ts'
import { nextSunEvent, sunEventOnDay, sunRowTimes } from './sun.ts'
import { nextOccurrence, occurrenceTs, occursOn, planOccurrences, ruleFromOccurrence, sanitizeGroups, seriesFromInstant, virtualOccurrences } from './series.ts'
import type { SeriesRecord } from './series.ts'
import { DAY, HOUR, MINUTE } from './time.ts'
import { sunPlaceShort } from './places.ts'
import { setViewZone, wallParts } from './zones.ts'

const SF = { lat: 37.77, lon: -122.42 }
const TROMSO = { lat: 69.65, lon: 18.96 }
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime()

describe('sunEventOnDay / nextSunEvent', () => {
  it('gives a time on the minute, and null where the sun never sets', () => {
    const t = sunEventOnDay(day(2026, 10, 15), SF, 'sunset')!
    expect(t % MINUTE).toBe(0)
    expect(sunEventOnDay(day(2026, 6, 21), TROMSO, 'sunset')).toBeNull()
  })
  it('finds the next one after now', () => {
    const today = sunEventOnDay(day(2026, 10, 15), SF, 'sunset')!
    expect(nextSunEvent(today - HOUR, SF, 'sunset')).toBe(today)
    expect(nextSunEvent(today + MINUTE, SF, 'sunset')).toBe(sunEventOnDay(day(2026, 10, 16), SF, 'sunset'))
  })
})

describe('virtualSunEvents', () => {
  const from = day(2026, 10, 15) - 12 * HOUR
  const to = from + 2 * DAY
  it('gives a sunrise and a sunset each day, in order, named and anchored (whatever the device\'s timezone)', () => {
    const list = virtualSunEvents(SF, [], from, to)
    expect(list.filter(i => i.ownName === 'Sunrise')).toHaveLength(2)
    expect(list.filter(i => i.ownName === 'Sunset')).toHaveLength(2)
    for (let k = 1; k < list.length; k++) {
      expect(list[k].tsEpochMs).toBeGreaterThan(list[k - 1].tsEpochMs)
      expect(list[k].ownName).not.toBe(list[k - 1].ownName)
    }
    expect(list.every(i => i.virtual && i.sun && isAtSun(i))).toBe(true)
    const sunset = list.find(i => i.ownName === 'Sunset')!
    expect(parseSunVirtualId(sunset.id)).toEqual({ event: 'sunset', ts: sunset.tsEpochMs })
  })
  it('leaves out one an instant already stands for', () => {
    const sunset = virtualSunEvents(SF, [], from, to).find(i => i.ownName === 'Sunset')!
    const stored = { id: 'a', tsEpochMs: sunset.tsEpochMs, ownName: 'Beach', sun: { event: 'sunset' as const, ...SF } }
    expect(virtualSunEvents(SF, [stored], from, to).map(i => i.id)).not.toContain(sunset.id)
  })
})

describe('isAtSun', () => {
  it('holds only while the instant stays on its sunset', () => {
    const ts = sunEventOnDay(day(2026, 10, 15), SF, 'sunset')!
    const sun = { event: 'sunset' as const, ...SF }
    expect(isAtSun({ tsEpochMs: ts, sun })).toBe(true)
    expect(isAtSun({ tsEpochMs: ts + 10 * MINUTE, sun })).toBe(false)
    expect(isAtSun({ tsEpochMs: ts })).toBe(false)
  })
})

describe('series at sunset', () => {
  const s: SeriesRecord = { id: 'g1', kind: 'series', ownName: 'Beach', time: '18:30', repeat: { kind: 'interval', every: 1 }, alarms: [30 * MINUTE], from: '2026-10-15', sun: { event: 'sunset', ...SF } }

  it('runs at each day\'s sunset, which moves day to day', () => {
    const a = occurrenceTs(s, '2026-10-15')
    const b = occurrenceTs(s, '2026-10-16')
    expect(a).toBe(sunEventOnDay(day(2026, 10, 15), SF, 'sunset'))
    expect(b - a).not.toBe(DAY) // the sun sets a little earlier each day in October
    expect(Math.abs(b - a - DAY)).toBeLessThan(3 * MINUTE)
  })

  it('makes occurrences (stored and computed) that carry the anchor, with the alarms before sunset', () => {
    let n = 0
    const now = day(2026, 10, 15) - 6 * HOUR
    const made = planOccurrences([s], [], now, now + 3 * DAY, { instant: () => `i${n++}`, alarm: () => `a${n++}` })
    expect(made).toHaveLength(3)
    expect(made.every(i => i.sun?.event === 'sunset' && isAtSun(i))).toBe(true)
    expect(made[0].alarms).toEqual([{ id: expect.any(String), offsetMs: 30 * MINUTE }])
    const far = virtualOccurrences([s], made, now, now + 3 * DAY, now + 5 * DAY)
    expect(far.every(i => i.sun && isAtSun(i))).toBe(true)
    expect(nextOccurrence(s, now)?.ts).toBe(made[0].tsEpochMs)
  })

  it('skips days the sun doesn\'t set (polar day)', () => {
    const polar: SeriesRecord = { ...s, from: '2026-06-01', sun: { event: 'sunset', ...TROMSO } }
    expect(occursOn(polar, '2026-06-21')).toBe(false)
    expect(occursOn(polar, '2026-10-15')).toBe(true)
  })

  it('a sun instant repeated becomes a sun series; moved off it, its rule is the clock time', () => {
    const ts = sunEventOnDay(day(2026, 10, 15), SF, 'sunset')!
    const inst = { id: 'x', tsEpochMs: ts, ownName: 'Sunset', sun: { event: 'sunset' as const, ...SF } }
    expect(seriesFromInstant(inst, { kind: 'interval', every: 1 }).sun).toEqual(inst.sun)
    expect(ruleFromOccurrence({ ...inst, tsEpochMs: ts + 20 * MINUTE }).sun).toBeUndefined()
  })

  it('keeps the anchor through storage and drops a broken one', () => {
    expect(sanitizeGroups([s])[0].sun).toEqual(s.sun)
    expect(sanitizeGroups([{ ...s, sun: { event: 'noon', lat: 1, lon: 2 } }])[0].sun).toBeUndefined()
    expect(sanitizeSunAnchor({ event: 'sunrise', lat: 100, lon: 0 })).toBeUndefined()
  })
})

it('sunVirtualId round-trips', () => {
  expect(parseSunVirtualId(sunVirtualId('sunrise', 123))).toEqual({ event: 'sunrise', ts: 123 })
  expect(parseSunVirtualId('v:g@2026-10-15')).toBeNull()
})

describe('sunRowTimes', () => {
  it('shows the part of the day you are in: since its start, until its end', () => {
    const rise = sunEventOnDay(day(2026, 10, 15), SF, 'sunrise')!
    const set = sunEventOnDay(day(2026, 10, 15), SF, 'sunset')!
    const noon = (rise + set) / 2
    expect(sunRowTimes(noon, SF)).toEqual({ sunrise: rise, sunset: set })
    // Night: the sunset that began it, the sunrise that ends it.
    const night = set + 3 * HOUR
    const t = sunRowTimes(night, SF)
    expect(t.sunset).toBe(set)
    expect(t.sunrise).toBe(nextSunEvent(night, SF, 'sunrise'))
    expect(t.sunrise! > night).toBe(true)
  })
})

describe('whose sun it is', () => {
  it('remembers the place a computed sunrise or sunset is for, and says it on its chip', () => {
    const [sunset] = virtualSunEvents({ ...SF, name: 'San Francisco' }, [], day(2026, 10, 15), day(2026, 10, 16), ['sunset'])
    expect(sunset.sun).toMatchObject({ event: 'sunset', place: 'San Francisco' })
    expect(sanitizeSunAnchor(sunset.sun)).toEqual(sunset.sun)
    // A saved place at those coordinates gives its short name; else the name it was made with.
    expect(sunPlaceShort(sunset.sun!, [{ id: 'p', name: 'Home', short: 'HOME', zone: 'America/Los_Angeles', lat: SF.lat, lon: SF.lon }])).toBe('HOME')
    expect(sunPlaceShort(sunset.sun!, [])).toBe('SF')
    expect(sunPlaceShort({ lat: 1, lon: 2 }, [])).toBeNull()
  })

  it('finds a repeat’s sun on its own zone’s date, whatever zone the app is in', () => {
    // Kolkata's sunrise on Dec 5 (about 6:10a IST), read with the app on Los Angeles' clock.
    setViewZone('America/Los_Angeles')
    try {
      const t = occurrenceTs({ time: '06:00', zone: 'Asia/Kolkata', sun: { event: 'sunrise', lat: 22.57, lon: 88.36 } }, '2026-12-05')
      const p = wallParts(t, 'Asia/Kolkata')
      expect([p.month, p.day, p.hour]).toEqual([12, 5, 6])
    } finally { setViewZone(null) }
  })
})

describe('computedSunFor', () => {
  it('finds the computed sun a saved one stands in for, at the sky’s place only', () => {
    const LA = { lat: 34.05, lon: -118.24, name: 'Los Angeles' }
    const NY = { lat: 40.71, lon: -74.01, name: 'New York' }
    const ts = nextSunEvent(Date.UTC(2026, 11, 5), LA, 'sunset')!
    const saved = { id: sunVirtualId('sunset', ts), tsEpochMs: ts, ownName: 'Beach', sun: { event: 'sunset' as const, lat: LA.lat, lon: LA.lon } }
    expect(computedSunFor(saved, LA, [saved])).toMatchObject({ id: saved.id, tsEpochMs: ts, ownName: 'Sunset', virtual: true })
    expect(computedSunFor(saved, NY, [saved])).toBeNull()
    expect(computedSunFor(saved, null, [saved])).toBeNull()
  })
})
