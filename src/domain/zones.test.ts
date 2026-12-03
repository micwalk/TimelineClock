import { describe, expect, it } from 'vitest'
import { isValidZone, offsetMin, shortPlaceName, wallParts, wallToEpoch, zoneCity } from './zones.ts'

const LA = 'America/Los_Angeles'
const NY = 'America/New_York'
const IST = 'Asia/Kolkata'

describe('offsets and wall parts', () => {
  it('reads standard and daylight offsets', () => {
    expect(offsetMin(Date.UTC(2026, 11, 5, 12), LA)).toBe(-480)
    expect(offsetMin(Date.UTC(2026, 6, 5, 12), LA)).toBe(-420)
    expect(offsetMin(Date.UTC(2026, 11, 5, 12), NY)).toBe(-300)
    expect(offsetMin(Date.UTC(2026, 11, 5, 12), IST)).toBe(330)
  })

  it('gives the wall clock in a zone', () => {
    const t = Date.UTC(2026, 11, 6, 3, 15) // Sat Dec 5, 7:15p PST = 10:15p EST
    expect(wallParts(t, LA)).toMatchObject({ year: 2026, month: 12, day: 5, hour: 19, minute: 15, weekday: 6 })
    expect(wallParts(t, NY)).toMatchObject({ year: 2026, month: 12, day: 5, hour: 22, minute: 15 })
    expect(wallParts(t, IST)).toMatchObject({ day: 6, hour: 8, minute: 45, weekday: 0 })
  })
})

describe('wallToEpoch', () => {
  it('finds the moment of a wall time', () => {
    expect(wallToEpoch(2026, 12, 5, 19, 0, 0, 0, NY)).toBe(Date.UTC(2026, 11, 6, 0, 0))
    expect(wallToEpoch(2026, 12, 5, 19, 0, 0, 0, LA)).toBe(Date.UTC(2026, 11, 6, 3, 0))
  })

  it('round-trips through wallParts', () => {
    for (const zone of [LA, NY, IST]) {
      const t = wallToEpoch(2026, 7, 14, 6, 45, 0, 0, zone)
      expect(wallParts(t, zone)).toMatchObject({ month: 7, day: 14, hour: 6, minute: 45 })
    }
  })

  it('lands a skipped time an hour later, as Date does', () => {
    // LA springs forward Mar 8 2026 at 2:00 → 3:00.
    const t = wallToEpoch(2026, 3, 8, 2, 30, 0, 0, LA)
    expect(wallParts(t, LA)).toMatchObject({ hour: 3, minute: 30 })
  })

  it('takes the first of a repeated time', () => {
    // LA falls back Nov 1 2026 at 2:00 → 1:00: 1:30 happens twice; the first is PDT.
    expect(wallToEpoch(2026, 11, 1, 1, 30, 0, 0, LA)).toBe(Date.UTC(2026, 10, 1, 8, 30))
  })

  it('lets fields overflow', () => {
    expect(wallToEpoch(2026, 12, 32, 7, 0, 0, 0, NY)).toBe(wallToEpoch(2027, 1, 1, 7, 0, 0, 0, NY))
  })
})

describe('names', () => {
  it('names a zone for its city', () => {
    expect(zoneCity(NY)).toBe('New York')
    expect(zoneCity('America/Argentina/Buenos_Aires')).toBe('Buenos Aires')
    expect(zoneCity('UTC')).toBe('UTC')
  })

  it('shortens place names', () => {
    expect(shortPlaceName('Los Angeles')).toBe('LA')
    expect(shortPlaceName('New York')).toBe('NY')
    expect(shortPlaceName('Chicago')).toBe('Chi')
    expect(shortPlaceName('NYC')).toBe('NYC')
  })

  it('knows real zones', () => {
    expect(isValidZone(NY)).toBe(true)
    expect(isValidZone('Mars/Olympus')).toBe(false)
    expect(isValidZone('')).toBe(false)
  })
})
