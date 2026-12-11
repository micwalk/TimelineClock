import { afterEach, describe, expect, it } from 'vitest'
import { DAY, HOUR, MINUTE, SECOND } from './time.ts'
import { TICK_UNITS, pickTickTiers } from './ticks.ts'
import { setViewZone } from './zones.ts'
import { generateOffsetTicks, nearestOffsetTick, offsetTickAt, offsetTickLabel } from './offsetTicks.ts'

const unit = (cal: string) => TICK_UNITS.find(u => u.calendar === cal)!
const ms = (n: number) => TICK_UNITS.find(u => !u.calendar && u.ms === n)!
const NOW = Date.UTC(2026, 11, 10, 17, 7, 23, 456)

afterEach(() => setViewZone(null))

describe('offsetTickLabel', () => {
  it('reads Now, and signed offsets at the unit grain', () => {
    expect(offsetTickLabel(ms(30 * MINUTE), 0)).toBe('Now')
    expect(offsetTickLabel(ms(30 * MINUTE), 1)).toBe('+30m')
    expect(offsetTickLabel(ms(30 * MINUTE), -3)).toBe('−1h 30m')
    expect(offsetTickLabel(ms(HOUR), -2)).toBe('−2h')
    expect(offsetTickLabel(ms(6 * HOUR), 5)).toBe('+1d 6h')
    expect(offsetTickLabel(ms(15 * SECOND), 5)).toBe('+1m 15s')
    expect(offsetTickLabel(ms(250), 5)).toBe('+1.25s')
  })
  it('reads days, weeks, months and years', () => {
    expect(offsetTickLabel(unit('day'), 3)).toBe('+3d')
    expect(offsetTickLabel(unit('week'), -2)).toBe('−2w')
    expect(offsetTickLabel(unit('month'), 6)).toBe('+6mo')
    expect(offsetTickLabel(unit('quarter'), 5)).toBe('+1y 3mo')
    expect(offsetTickLabel(unit('month'), -12)).toBe('−1y')
    expect(offsetTickLabel(unit('decade'), 1)).toBe('+10y')
  })
})

describe('offsetTickAt: calendar steps from Now', () => {
  it('steps months by the calendar, clamped to short months', () => {
    // On UTC's clock: no clock change between these dates (the next test covers those).
    setViewZone('UTC')
    const jan31 = Date.UTC(2026, 0, 31, 9, 30)
    expect(offsetTickAt(unit('month'), jan31, 1)).toBe(Date.UTC(2026, 1, 28, 9, 30))
    expect(offsetTickAt(unit('month'), jan31, 2)).toBe(Date.UTC(2026, 2, 31, 9, 30))
    expect(offsetTickAt(unit('year'), jan31, -1)).toBe(Date.UTC(2025, 0, 31, 9, 30))
    expect(offsetTickAt(unit('quarter'), jan31, 1)).toBe(Date.UTC(2026, 3, 30, 9, 30))
  })
  it('keeps the clock time across a clock change (a day is 25 hours then)', () => {
    setViewZone('America/Los_Angeles')
    const sat = Date.UTC(2026, 9, 31, 19) // Sat Oct 31 2026, 12:00 PDT; clocks go back Nov 1
    expect(offsetTickAt(unit('day'), sat, 1) - sat).toBe(25 * HOUR)
    expect(offsetTickAt(unit('week'), sat, 1) - sat).toBe(7 * DAY + HOUR)
  })
})

describe('generateOffsetTicks', () => {
  it('puts ticks at whole offsets from Now, with Now itself a tick', () => {
    const pxPerMs = 200 / HOUR
    const ticks = generateOffsetTicks(NOW - 3 * HOUR, NOW + 3 * HOUR, NOW, pxPerMs)
    const [fine] = pickTickTiers(pxPerMs)
    for (const t of ticks) expect(Math.abs((t.t - Math.round(NOW)) % fine.ms)).toBe(0)
    expect(ticks.find(t => t.t === NOW)?.label).toBe('Now')
    expect(ticks.filter(t => t.label).map(t => t.label)).toContain('−2h')
  })
  it('stays put relative to Now as Now moves (offset labels don’t change)', () => {
    const pxPerMs = 200 / HOUR
    const labels = (now: number) => generateOffsetTicks(now - 2 * HOUR, now + 2 * HOUR, now, pxPerMs).map(t => [t.t - now, t.label])
    expect(labels(NOW + 17 * MINUTE + 3 * SECOND)).toEqual(labels(NOW))
  })
  it('nests months into quarters and years: tiers merge, no near-duplicate ticks', () => {
    const pxPerMs = 120 / (91 * DAY)
    const ticks = generateOffsetTicks(NOW - 3 * 365 * DAY, NOW + 3 * 365 * DAY, NOW, pxPerMs)
    for (let i = 1; i < ticks.length; i++) expect(ticks[i].t - ticks[i - 1].t).toBeGreaterThan(20 * DAY)
    const yearOn = ticks.find(t => t.t === offsetTickAt(unit('year'), NOW, 1))
    expect(yearOn?.label).toBe('+1y')
  })
  it('labels day ticks by calendar days from Now', () => {
    const pxPerMs = 150 / DAY
    const ticks = generateOffsetTicks(NOW - 5 * DAY, NOW + 5 * DAY, NOW, pxPerMs)
    expect(ticks.find(t => t.t === offsetTickAt(unit('day'), NOW, 3))?.label).toBe('+3d')
  })
})

describe('nearestOffsetTick', () => {
  it('snaps to the finest offset tick', () => {
    const pxPerMs = 200 / HOUR
    const step = pickTickTiers(pxPerMs)[0].ms
    expect(nearestOffsetTick(NOW + step + 1000, NOW, pxPerMs)).toBe(NOW + step)
    expect(nearestOffsetTick(NOW - step * 0.6, NOW, pxPerMs)).toBe(NOW - step)
  })
  it('snaps to calendar days when days are the finest tier', () => {
    const pxPerMs = 40 / DAY
    expect(pickTickTiers(pxPerMs)[0].calendar).toBe('day')
    expect(nearestOffsetTick(NOW + 2 * DAY + HOUR, NOW, pxPerMs)).toBe(offsetTickAt(unit('day'), NOW, 2))
  })
})
