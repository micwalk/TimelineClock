// Offset ticks (#50, prototype): the timeline reads relative to Now. Ticks sit at offsets from
// Now ("Now", "+30m", "−2h", "+3d", "+6mo"), so while following Now they stand still and instants
// and clock times flow past them. Pure; the same tiers, styles and merging as the clock ticks
// (domain/ticks mergeTiers), only the times and labels differ.
//
// Under a day an offset is a length (Now + k·unit). From a day on it is a calendar step from Now's
// date on the timeline zone's clock (domain/dst addCalendarDays / addCalendarMonths): "+1d" is the
// same clock time tomorrow (23 or 25 hours across a clock change), "+1mo" the same day next month
// (the month's last day when it has no such day), "+1y" the same date next year. Every coarser
// tier's steps are steps of the finer one (a week is 7 days, a quarter 3 months, a year 12), so
// tiers that meet merge into one tick.
import { DAY, MINUTE, SECOND, HOUR } from './time.ts'
import { addCalendarDays, addCalendarMonths } from './dst.ts'
import { mergeTiers, pickTickTiers } from './ticks.ts'
import type { Tick, TickUnit } from './ticks.ts'

const MONTHS: Record<string, number> = { month: 1, quarter: 3, year: 12, year5: 60, decade: 120, year50: 600, century: 1200 }
const AVG_MONTH = 30.4375 * DAY

/** A step of `unit`: months for month-like units, days for days and weeks, else null (a length). */
function calendarStep(unit: TickUnit): { months: number } | { days: number } | null {
  if (unit.calendar === 'day') return { days: 1 }
  if (unit.calendar === 'week') return { days: 7 }
  if (unit.calendar) return { months: MONTHS[unit.calendar] ?? 12 }
  return null
}

/** The `k`th offset tick of `unit` from `now` (k may be negative). */
export function offsetTickAt(unit: TickUnit, now: number, k: number): number {
  const c = calendarStep(unit)
  if (!c) return now + k * unit.ms
  return 'days' in c ? addCalendarDays(now, k * c.days) : addCalendarMonths(now, k * c.months)
}

/** About how long one step of `unit` is, for a first guess at k. */
const approxMs = (unit: TickUnit): number => {
  const c = calendarStep(unit)
  return !c ? unit.ms : 'days' in c ? c.days * DAY : c.months * AVG_MONTH
}

/** The largest k whose tick is at or before `t`. */
export function offsetIndexAtOrBefore(unit: TickUnit, now: number, t: number): number {
  let k = Math.floor((t - now) / approxMs(unit))
  while (offsetTickAt(unit, now, k + 1) <= t) k++
  while (offsetTickAt(unit, now, k) > t) k--
  return k
}

const parts = (n: number, units: [number, string][]): string => {
  const out: string[] = []
  let rest = n
  for (const [ms, name] of units) {
    const q = Math.floor(rest / ms + 1e-9)
    if (q > 0) { out.push(`${q}${name}`); rest -= q * ms }
  }
  return out.join(' ')
}

/**
 * The `k`th offset tick's label, at its unit's grain: "Now", "+30m", "−1h 30m", "+45s", "+0.25s",
 * "+3d", "+2w", "+6mo", "+1y 3mo", "+10y".
 */
export function offsetTickLabel(unit: TickUnit, k: number): string {
  if (k === 0) return 'Now'
  const sign = k > 0 ? '+' : '−'
  const n = Math.abs(k)
  const c = calendarStep(unit)
  let body: string
  if (c && 'months' in c) {
    const months = n * c.months
    const y = Math.floor(months / 12)
    const mo = months % 12
    body = [y ? `${y}y` : '', mo ? `${mo}mo` : ''].filter(Boolean).join(' ')
  } else if (c) {
    body = c.days === 7 ? `${n}w` : `${n}d`
  } else if (unit.ms < SECOND) {
    body = `${(n * unit.ms / SECOND).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}s`
  } else {
    body = parts(n * unit.ms, [[DAY, 'd'], [HOUR, 'h'], [MINUTE, 'm'], [SECOND, 's']])
  }
  return `${sign}${body}`
}

/**
 * All offset ticks in [start, end] for Now at `now`: each tick's `t` is an absolute time, so
 * callers place them as they place clock ticks.
 */
export function generateOffsetTicks(start: number, end: number, now: number, pxPerMs: number, maxPerTier = 600, minLabelSpacingPx = 100): Tick[] {
  const origin = Math.round(now)
  const labels = new Map<TickUnit, Map<number, string>>()
  function* timesOf(unit: TickUnit): Generator<number> {
    const byT = new Map<number, string>()
    labels.set(unit, byT)
    let k = offsetIndexAtOrBefore(unit, origin, start)
    for (let n = 0; n < maxPerTier; n++, k++) {
      const t = offsetTickAt(unit, origin, k)
      if (t > end) return
      byT.set(t, offsetTickLabel(unit, k))
      yield t
    }
  }
  return mergeTiers(pxPerMs, minLabelSpacingPx, timesOf, (t, unit) => labels.get(unit)?.get(t) ?? '')
}

/** The offset tick of the finest tier drawn at this zoom nearest `t` (ties go earlier), for snapping. */
export function nearestOffsetTick(t: number, now: number, pxPerMs: number, minLabelSpacingPx = 100): number {
  const unit = pickTickTiers(pxPerMs, minLabelSpacingPx)[0]
  const origin = Math.round(now)
  const k = offsetIndexAtOrBefore(unit, origin, t)
  const before = offsetTickAt(unit, origin, k)
  const after = offsetTickAt(unit, origin, k + 1)
  return t - before <= after - t ? before : after
}
