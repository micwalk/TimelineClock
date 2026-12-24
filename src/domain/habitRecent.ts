// What a habit's averages are taken from (owner 2026-12-23: tracked once 3 months ago, then again
// lately, the old one skewed every average): the entries since its last long break, and lengths
// without the odd ones (a stopwatch left running overnight). Counts, totals, records (longest, low,
// high) and the charts keep everything. Pure.
import { DAY } from './time.ts'

/** A gap is a break when it is this many times the usual gap (and at least `breakDays`). */
const BREAK_TIMES = 5
/** Averages are taken from at least this many entries: with fewer since the break, those before it count too (never the break itself). */
const MIN_ENTRIES = 3
/** This many gaps since the break say what is usual now; with fewer, all of them do. */
const LOCAL_GAPS = 4
/** Lengths this many times the median, or this small a part of it, are odd (with MIN_FOR_ODD of them). */
const ODD_TIMES = 5
const MIN_FOR_ODD = 5

export const DEFAULT_BREAK_DAYS = 14

export interface Recent<T> {
  /** What averages are from, oldest first. */
  entries: T[]
  /** The gaps between them (ms), breaks left out. */
  gaps: number[]
  /** When it was taken up again: the first entry since the last break (undefined with none). */
  since?: number
  /** Entries before that, in no average. */
  left: number
}

const middle = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[(xs.length - 1) >> 1]

/**
 * The entries (oldest first) since the last break. A break is a gap both `breakDays` long and 5 times
 * the usual one, so a weekly habit's weeks, or a monthly one's months, are never breaks.
 */
export function recentEntries<T extends { ts: number }>(entries: readonly T[], breakDays = DEFAULT_BREAK_DAYS): Recent<T> {
  const n = entries.length
  if (n === 0) return { entries: [], gaps: [], left: 0 }
  const all = entries.slice(1).map((e, k) => e.ts - entries[k].ts)
  const gaps: number[] = []
  /** The gaps since the last break found: what is usual as it was then. */
  let run: number[] = []
  let since: number | undefined
  let from = n - 1
  for (let k = n - 1; k > 0; k--) {
    const gap = all[k - 1]
    const usual = middle(run.length >= LOCAL_GAPS ? run : all)
    if (gap > Math.max(breakDays * DAY, BREAK_TIMES * usual)) {
      since ??= entries[k].ts
      if (n - k >= MIN_ENTRIES) break
      run = []
    } else {
      run.push(gap)
      gaps.unshift(gap)
    }
    from = k - 1
  }
  return { entries: entries.slice(from), gaps, since: since ?? entries[0].ts, left: from }
}

/** Lengths without the odd ones: far longer or shorter than the median, once there are enough to tell. */
export function withoutOdd(xs: readonly number[]): number[] {
  if (xs.length < MIN_FOR_ODD) return [...xs]
  const m = middle(xs)
  return xs.filter(x => x <= m * ODD_TIMES && x * ODD_TIMES >= m)
}

/**
 * The average of `values` a period, over the whole ones (`bs`, oldest first; the one still going
 * says too little): from the one it was taken up again in (`since`), or, all of them being before
 * that, from the first with any. Undefined with no whole period to say.
 */
export function avgPerPeriod(values: readonly number[], bs: readonly { start: number; end: number }[], now: number, since?: number): number | undefined {
  const whole = bs.filter(b => b.end <= now).length
  let from = since === undefined ? -1 : bs.findIndex(b => b.end > since)
  if (from < 0) from = values.findIndex(v => v > 0)
  if (from < 0 || from >= whole) return undefined
  return values.slice(from, whole).reduce((a, b) => a + b, 0) / (whole - from)
}
