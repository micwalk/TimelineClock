import { describe, expect, it } from 'vitest'
import { avgPerPeriod, recentEntries, withoutOdd } from './habitRecent.ts'
import { durationStats, frequencyStats, numberStats, usualSpent } from './habits.ts'
import { frequencyText, habitLines, usualText } from './habitLines.ts'

const DAY = 86_400_000
const MIN = 60_000
const now = new Date(2026, 11, 23, 12).getTime()
/** Entries `days` ago (oldest first). */
const ago = (...days: number[]) => days.map((d, k) => ({ id: `e${k}`, ts: now - d * DAY, label: '' }))
const left = (...days: number[]) => { const r = recentEntries(ago(...days)); return [r.left, r.gaps.length] }

describe('what averages are from', () => {
  it('tracked once 3 months ago, then daily: the old one is in none', () => {
    const e = ago(90, 4, 3, 2, 1)
    expect(recentEntries(e)).toMatchObject({ left: 1, since: e[1].ts, gaps: [DAY, DAY, DAY] })
    expect(frequencyStats(e, now)).toMatchObject({ count: 5, avgGapMs: DAY, longestGapMs: DAY })
    expect(frequencyText(e, now)).toBe('daily')
  })
  it('just taken up again: the earlier ones still say how often, never the break', () => {
    expect(left(95, 94, 93, 92, 0)).toEqual([0, 3])
    expect(frequencyText(ago(90, 1, 0), now)).toBe('daily')
  })
  it('a rare habit’s usual gaps are no breaks; nor is a week off a daily one', () => {
    expect(left(120, 90, 60, 30, 0)).toEqual([0, 4])
    expect(left(700, 365, 0)).toEqual([0, 2])
    expect(left(12, 11, 10, 2, 1, 0)).toEqual([0, 5])
    // Monthly, two close together lately.
    expect(left(120, 90, 60, 30, 1, 0)).toEqual([0, 5])
  })
  it('monthly for long, then daily: how it is now', () => {
    expect(left(200, 170, 140, 110, 80, 50, 4, 3, 2, 1, 0)).toEqual([6, 4])
  })
  it('none and one', () => {
    expect(recentEntries([])).toEqual({ entries: [], gaps: [], left: 0 })
    expect(recentEntries(ago(3))).toMatchObject({ left: 0, gaps: [] })
  })
})

describe('odd lengths', () => {
  it('a stopwatch left running overnight is out of the average, not the records', () => {
    const e = ago(6, 5, 4, 3, 2, 1).map((x, k) => ({ ...x, durationMs: k === 2 ? 14 * 60 * MIN : 60 * MIN }))
    expect(durationStats(e)).toMatchObject({ count: 6, avgMs: 60 * MIN, medianMs: 60 * MIN, longestMs: 14 * 60 * MIN, totalMs: 19 * 60 * MIN, odd: 1, usual: [60 * MIN, 60 * MIN] })
    // In the average a period and the trend it is a typical one.
    expect(usualSpent([{ durations: [60 * MIN] }, { durations: [14 * 60 * MIN, 60 * MIN] }], durationStats(e)!)).toEqual([60 * MIN, 120 * MIN])
    expect(withoutOdd([1, 100])).toEqual([1, 100])
  })
  it('an old session before a break is out of it too', () => {
    const e = ago(100, 3, 2, 1).map((x, k) => ({ ...x, durationMs: k === 0 ? 5 * MIN : 30 * MIN }))
    expect(durationStats(e)).toMatchObject({ avgMs: 30 * MIN, count: 4, shortestMs: 5 * MIN, odd: 0, since: e[1].ts })
  })
})

it('numbers average since the break; low and high keep all', () => {
  const e = ago(200, 3, 2, 1).map((x, k) => ({ ...x, value: [200, 180, 181, 182][k] }))
  expect(numberStats(e, now)).toMatchObject({ avg: 181, max: 200, change: 2 })
})

it('usual times are of late, and one stray time is not a usual one', () => {
  const t = (minute: number, count: number) => ({ minute, count, spreadMin: 0, earliest: minute, latest: minute })
  expect(usualText([t(480, 20), t(900, 1)])).toBe('usually 8:00a')
  expect(usualText([t(480, 20), t(1200, 15)])).toBe('usually 8:00a and 8:00p')
  const e = [{ id: 'o', ts: new Date(2026, 8, 1, 3).getTime(), label: '' }, ...[4, 3, 2, 1].map(d => ({ id: `${d}`, ts: new Date(2026, 11, 23 - d, 8).getTime(), label: '' }))]
  expect(habitLines({ actuals: e, now, gapH: 3 }).line1).toBe('daily · usually 8:00a')
})

describe('the average a period', () => {
  const bs = Array.from({ length: 5 }, (_, k) => ({ start: now - (5 - k) * DAY + DAY / 2, end: now - (4 - k) * DAY + DAY / 2 }))
  it('is over whole periods since it was taken up, not the one still going', () => {
    expect(avgPerPeriod([9, 0, 2, 4, 1], bs, now, bs[2].start + 1)).toBe(3)
    // Going on since before those shown: empty ones count.
    expect(avgPerPeriod([0, 0, 2, 4, 1], bs, now, bs[0].start - DAY)).toBe(1.5)
    // Scrolled to before the break: from the first with any.
    expect(avgPerPeriod([0, 0, 2, 4], bs.slice(0, 4), now, now)).toBe(3)
    expect(avgPerPeriod([0, 0, 0, 0, 1], bs, now, bs[4].start)).toBeUndefined()
  })
})
