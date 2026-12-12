import { describe, expect, it } from 'vitest'
import { formatPercentLeft, percentDecimals, percentLeft, percentTicksFast, PERCENT_MAX_DECIMALS } from './spanPercent.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const YEAR = 365.25 * DAY
/** msPerPx for a zoom with `screen` ms across the ~1000px timeline. */
const zoom = (screen: number) => screen / 1000

describe('percentLeft', () => {
  it('is 100 before, 0 after, the share left between', () => {
    expect(percentLeft(0, 100, -5)).toBe(100)
    expect(percentLeft(0, 100, 0)).toBe(100)
    expect(percentLeft(0, 100, 38)).toBeCloseTo(62)
    expect(percentLeft(0, 100, 100)).toBe(0)
    expect(percentLeft(0, 100, 200)).toBe(0)
  })
  it('handles an empty span', () => {
    expect(percentLeft(10, 10, 5)).toBe(100)
    expect(percentLeft(10, 10, 10)).toBe(0)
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

describe('formatPercentLeft', () => {
  it('reads 100% before it starts and 0% once it ends', () => {
    expect(formatPercentLeft(0, HOUR, -1, zoom(HOUR))).toBe('100% left')
    expect(formatPercentLeft(0, HOUR, HOUR, zoom(HOUR))).toBe('0% left')
  })
  it('rounds down while it runs, never to 0 or 100', () => {
    expect(formatPercentLeft(0, HOUR, 0.38 * HOUR, zoom(HOUR))).toBe('62% left')
    expect(formatPercentLeft(0, HOUR, HOUR - 1, zoom(HOUR))).toBe('1% left')
    expect(formatPercentLeft(0, HOUR, 1, zoom(HOUR))).toBe('99% left')
  })
  it('a lifetime ticks at a day zoom', () => {
    const len = 80 * YEAR
    const now = 0.4 * len
    const a = formatPercentLeft(0, len, now, zoom(DAY))
    const b = formatPercentLeft(0, len, now + DAY, zoom(DAY))
    expect(a).toBe('60.000% left')
    expect(b).not.toBe(a)
  })
})

describe('percentTicksFast', () => {
  it('only a short span read finely wants every frame', () => {
    expect(percentTicksFast(0, 30_000, 10_000, zoom(30_000))).toBe(true)
    expect(percentTicksFast(0, HOUR, MIN, zoom(HOUR))).toBe(false)
    expect(percentTicksFast(0, 30_000, 40_000, zoom(30_000))).toBe(false)
  })
})
