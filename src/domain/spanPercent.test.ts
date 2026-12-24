import { describe, expect, it } from 'vitest'
import { formatPercent, percentDecimals, percentElapsed, percentTicksFast, PERCENT_MAX_DECIMALS } from './spanPercent.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const YEAR = 365.25 * DAY
/** msPerPx for a zoom with `screen` ms across the ~1000px timeline. */
const zoom = (screen: number) => screen / 1000

describe('percentElapsed', () => {
  it('is 0 before, 100 after, the share gone by between', () => {
    expect([-5, 0, 38, 100, 200].map(now => percentElapsed(0, 100, now))).toEqual([0, 0, 38, 100, 100])
  })
  it('handles an empty span', () => {
    expect(percentElapsed(10, 10, 5)).toBe(0)
    expect(percentElapsed(10, 10, 10)).toBe(100)
  })
})

describe('percentDecimals', () => {
  it('whole percent for a span about the size of the screen', () => {
    expect(percentDecimals(HOUR, zoom(HOUR))).toBe(0)
    expect(percentDecimals(DAY, zoom(HOUR))).toBe(0)
  })
  it('more decimals for a long span read zoomed in', () => {
    // 80 years: 1% ≈ 292 days, 0.1% ≈ 29 days, 0.01% ≈ 2.9 days, 0.001% ≈ 7 hours.
    expect(percentDecimals(80 * YEAR, zoom(80 * YEAR))).toBe(0)
    expect(percentDecimals(80 * YEAR, zoom(YEAR))).toBe(0)
    expect(percentDecimals(80 * YEAR, zoom(YEAR / 4))).toBe(1)
    expect(percentDecimals(80 * YEAR, zoom(7 * DAY))).toBe(2)
    expect(percentDecimals(80 * YEAR, zoom(DAY))).toBe(3)
    expect(percentDecimals(80 * YEAR, zoom(MIN))).toBe(PERCENT_MAX_DECIMALS)
  })
})

describe('formatPercent', () => {
  const both = (len: number, now: number, z: number) => [formatPercent(0, len, now, z, 'remain'), formatPercent(0, len, now, z, 'elapsed')]
  it('reads 100% and 0% only before it starts and once it ends', () => {
    expect(both(HOUR, -1, zoom(HOUR))).toEqual(['100%', '0%'])
    expect(both(HOUR, HOUR, zoom(HOUR))).toEqual(['0%', '100%'])
    expect(both(HOUR, 1, zoom(HOUR))).toEqual(['99%', '1%'])
    expect(both(HOUR, HOUR - 1, zoom(HOUR))).toEqual(['1%', '99%'])
  })
  it('remaining and elapsed add up to 100', () => {
    expect(both(HOUR, 0.38 * HOUR, zoom(HOUR))).toEqual(['62%', '38%'])
    for (let k = 1; k < 200; k++) {
      const [r, e] = both(80 * YEAR, (k / 200) * 80 * YEAR + 12_345, zoom(7 * DAY))
      expect(parseFloat(r) + parseFloat(e)).toBeCloseTo(100, 6)
    }
  })
  it('a lifetime ticks at a day zoom', () => {
    const len = 80 * YEAR
    expect(both(len, 0.4 * len, zoom(DAY))).toEqual(['60.000%', '40.000%'])
    expect(formatPercent(0, len, 0.4 * len + DAY, zoom(DAY), 'remain')).not.toBe('60.000%')
  })
})

describe('percentTicksFast', () => {
  it('only a short span read finely wants every frame', () => {
    expect(percentTicksFast(0, 30_000, 10_000, zoom(30_000))).toBe(true)
    expect(percentTicksFast(0, HOUR, MIN, zoom(HOUR))).toBe(false)
    expect(percentTicksFast(0, 30_000, 40_000, zoom(30_000))).toBe(false)
  })
})
