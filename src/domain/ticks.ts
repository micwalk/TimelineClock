// Tick generation for the timeline axis. Pure: given a visible range and scale,
// returns the ticks to show with their size and label opacity.
import { DAY, HOUR, MINUTE, SECOND, lerp, smoothstep } from './time.ts'
import type { Orientation } from './layoutMode.ts'
import { wallParts, zoneFmt } from './zones.ts'
import { formatDurationShort } from './format.ts'

export type CalendarUnit = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'year5' | 'decade' | 'year50' | 'century'

export interface TickUnit {
  ms: number
  calendar?: CalendarUnit
}

export type TickTier = 0 | 1 | 2 // 0 = minor, 1 = labeled, 2 = major

export interface TickStyle {
  halfHeight: number
  labelAlpha: number
  fontSizePx: number
  bold: boolean
}

export interface Tick {
  t: number
  tier: TickTier
  style: TickStyle
  label: string | null
  /** The unit whose text `label` is (the coarsest tier showing one), for a second zone's label. */
  labelUnit?: TickUnit
}

export const TICK_UNITS: TickUnit[] = [
  { ms: 250 },
  { ms: SECOND },
  { ms: 5 * SECOND },
  { ms: 15 * SECOND },
  { ms: MINUTE },
  { ms: 5 * MINUTE },
  { ms: 15 * MINUTE },
  { ms: 30 * MINUTE },
  { ms: HOUR },
  { ms: 6 * HOUR },
  { ms: DAY, calendar: 'day' },
  { ms: 7 * DAY, calendar: 'week' },
  { ms: 30 * DAY, calendar: 'month' },
  { ms: 91 * DAY, calendar: 'quarter' },
  { ms: 365 * DAY, calendar: 'year' },
  { ms: 5 * 365 * DAY, calendar: 'year5' },
  { ms: 10 * 365 * DAY, calendar: 'decade' },
  { ms: 50 * 365 * DAY, calendar: 'year50' },
  { ms: 100 * 365 * DAY, calendar: 'century' },
]

const HORIZONTAL_LABEL_SPACING_PX = 100
const VERTICAL_LABEL_SPACING_PX = 48

/**
 * Least spacing between labeled ticks. Horizontal labels sit side by side and need
 * ~100px; vertical labels stack down the screen and fit at ~48px. Every caller that
 * picks tiers (drawing, tick snapping, the seconds rule) must pass the same value.
 */
export function labelSpacingPx(orientation: Orientation): number {
  return orientation === 'vertical' ? VERTICAL_LABEL_SPACING_PX : HORIZONTAL_LABEL_SPACING_PX
}

/**
 * How much closer than `minLabelSpacingPx` a unit's labels may sit. Hour labels are short
 * ("8PM", "12AM"), so every hour is labeled down to about half the usual spacing, instead of
 * dropping to 6-hourly labels (6AM, 12PM) while there is still room for each hour.
 */
export function labelSpacingFactor(unit: TickUnit): number {
  return unit.ms === HOUR ? 0.45 : 1
}

/** Picks three consecutive units: the first one spaced at least its label spacing is the middle tier. */
export function pickTickTiers(pxPerMs: number, minLabelSpacingPx = HORIZONTAL_LABEL_SPACING_PX): [TickUnit, TickUnit, TickUnit] {
  let mid = TICK_UNITS.length - 1
  for (let i = 0; i < TICK_UNITS.length; i++) {
    if (TICK_UNITS[i].ms * pxPerMs >= minLabelSpacingPx * labelSpacingFactor(TICK_UNITS[i])) { mid = i; break }
  }
  const lo = Math.max(0, mid - 1)
  const hi = Math.min(TICK_UNITS.length - 1, mid + 1)
  return [TICK_UNITS[lo], TICK_UNITS[mid], TICK_UNITS[hi]]
}

/**
 * Tick size and label fade as a smooth function of on-screen spacing. The label
 * thresholds scale with `minLabelSpacingPx` (as given to pickTickTiers), so labels are
 * fully visible once the spacing reaches it, in either orientation.
 */
export function computeTickStyle(tier: TickTier, spacingPx: number, minLabelSpacingPx = HORIZONTAL_LABEL_SPACING_PX): TickStyle {
  const k = minLabelSpacingPx / HORIZONTAL_LABEL_SPACING_PX
  if (tier === 0) {
    return { halfHeight: lerp(2, 6, smoothstep(8, 40, spacingPx)), labelAlpha: 0, fontSizePx: 10, bold: false }
  }
  if (tier === 1) {
    return {
      halfHeight: lerp(5, 10, smoothstep(40, 160, spacingPx)),
      labelAlpha: smoothstep(90 * k, 140 * k, spacingPx),
      fontSizePx: lerp(10, 12, smoothstep(100 * k, 180 * k, spacingPx)),
      bold: false,
    }
  }
  return {
    halfHeight: lerp(10, 20, smoothstep(120, 260, spacingPx)),
    labelAlpha: smoothstep(160 * k, 220 * k, spacingPx),
    fontSizePx: lerp(12, 14, smoothstep(160 * k, 240 * k, spacingPx)),
    bold: true,
  }
}

/** Years in each multi-year tick unit. */
const YEARS_PER: Partial<Record<CalendarUnit, number>> = { year5: 5, decade: 10, year50: 50, century: 100 }

export function firstCalendarBoundaryAtOrBefore(ts: number, unit: CalendarUnit): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  if (unit === 'week') d.setDate(d.getDate() - d.getDay()) // Sunday
  else if (unit === 'month') d.setDate(1)
  else if (unit === 'quarter') d.setMonth(Math.floor(d.getMonth() / 3) * 3, 1)
  else if (unit === 'year') d.setMonth(0, 1)
  else if (unit === 'year5' || unit === 'decade' || unit === 'year50' || unit === 'century') {
    const span = YEARS_PER[unit] ?? 1
    d.setFullYear(Math.floor(d.getFullYear() / span) * span, 0, 1)
  }
  return d.getTime()
}

export function addCalendar(ts: number, unit: CalendarUnit, amount: number): number {
  const d = new Date(ts)
  if (unit === 'day') d.setDate(d.getDate() + amount)
  else if (unit === 'week') d.setDate(d.getDate() + 7 * amount)
  else if (unit === 'month') d.setMonth(d.getMonth() + amount, 1)
  else if (unit === 'quarter') d.setMonth(d.getMonth() + 3 * amount, 1)
  else d.setFullYear(d.getFullYear() + amount * (YEARS_PER[unit] ?? 1), 0, 1)
  return d.getTime()
}

/** Local-time aligned boundary for sub-day units (6h aligns to 00/06/12/18 local). */
export function firstDurationBoundaryAtOrBefore(ts: number, unitMs: number): number {
  if (unitMs === 6 * HOUR) {
    const d = new Date(ts)
    d.setMinutes(0, 0, 0)
    d.setHours(Math.floor(d.getHours() / 6) * 6)
    return d.getTime()
  }
  return Math.floor(ts / unitMs) * unitMs
}

function firstUnitTimeAtOrBefore(ts: number, unit: TickUnit): number {
  return unit.calendar ? firstCalendarBoundaryAtOrBefore(ts, unit.calendar) : firstDurationBoundaryAtOrBefore(ts, unit.ms)
}

/** The next tick of `unit` after `t`, which must be on one of its boundaries. */
function nextUnitTime(t: number, unit: TickUnit): number {
  if (unit.calendar) return addCalendar(t, unit.calendar, 1)
  if (unit.ms === 6 * HOUR) {
    // Step by wall-clock hours so DST shifts keep the 00/06/12/18 alignment.
    const d = new Date(t)
    d.setHours(d.getHours() + 6)
    return d.getTime()
  }
  return t + unit.ms
}

function* unitTimes(unit: TickUnit, start: number, end: number, maxCount: number): Generator<number> {
  let count = 0
  for (let t = firstUnitTimeAtOrBefore(start, unit); t <= end && count < maxCount; t = nextUnitTime(t, unit), count++) {
    yield t
  }
}

const monthFmt = (zone?: string) => zoneFmt('ticks.month', { month: 'short' }, zone)
const weekdayFmt = (zone?: string) => zoneFmt('ticks.weekday', { weekday: 'short' }, zone)
const pad2 = (n: number) => n.toString().padStart(2, '0')

/** A tick's label in the phone's zone, or in `zone` (a second zone's labels, #9). */
export function formatTickLabel(t: number, unit: TickUnit, zone?: string): string {
  const d = wallParts(t, zone)
  if (unit.ms < SECOND) return `${pad2(d.minute)}:${pad2(d.second)}.${pad2(Math.floor(d.ms / 10))}`
  if (unit.ms < MINUTE) return `${pad2(d.minute)}:${pad2(d.second)}`
  if (unit.ms < HOUR) {
    const h = d.hour
    return `${pad2(h === 0 ? 12 : h > 12 ? h - 12 : h)}:${pad2(d.minute)}`
  }
  if (unit.ms < DAY) {
    const h = d.hour
    // A zone a half hour off reads its minutes on the primary's hours ("9:30PM").
    return `${h === 0 ? 12 : h > 12 ? h - 12 : h}${d.minute ? `:${pad2(d.minute)}` : ''}${h >= 12 ? 'PM' : 'AM'}`
  }
  // A day says which day of the week it is ("Thu Oct 15"), as the day ticks do among hours too.
  if (unit.calendar === 'day' || unit.calendar === 'week') return `${weekdayFmt(zone).format(t)} ${monthFmt(zone).format(t)} ${d.day}`
  if (unit.calendar === 'month') return `${monthFmt(zone).format(t)} ${d.year}`
  if (unit.calendar === 'quarter') return `Q${Math.floor((d.month - 1) / 3) + 1} ${d.year}`
  return `${d.year}`
}

const HOUR_UNIT: TickUnit = { ms: HOUR }

/**
 * A second zone's label for a tick (#9): that zone's time at the primary's tick, read as the
 * tick's own label is ("4PM" beside "7PM", "10:45" beside "1:45"; minutes where the zone is off by
 * a half hour, "9:30PM"). Where that zone's day starts, its weekday ("Sat"). A day tick (the
 * primary's midnight) gets that zone's hour; coarser ticks none (both zones say the same month or
 * year). None when it would say what the primary says.
 */
export function zoneTickLabel(t: number, labelUnit: TickUnit, zone: string, primaryLabel: string | null): string | null {
  if (labelUnit.ms > DAY) return null
  const d = wallParts(t, zone)
  let text: string
  if (labelUnit.ms >= HOUR && d.hour === 0 && d.minute === 0) text = weekdayFmt(zone).format(t)
  else text = formatTickLabel(t, labelUnit.ms >= DAY ? HOUR_UNIT : labelUnit, zone)
  return text === primaryLabel ? null : text
}

/**
 * All ticks in [start, end]. When tiers coincide on the same timestamp they merge
 * into one tick: the tallest mark wins, the label shows as strongly as the strongest tier's,
 * and its text and weight come from the coarsest tier showing one, so an hour among half hours
 * reads "8PM", not "08:00", and midnight among hours reads "Oct 15". Output is sorted by time.
 */
export function generateTicks(start: number, end: number, pxPerMs: number, maxPerTier = 600, minLabelSpacingPx = HORIZONTAL_LABEL_SPACING_PX): Tick[] {
  const tiers = pickTickTiers(pxPerMs, minLabelSpacingPx)
  const byTime = new Map<number, Tick>()
  tiers.forEach((unit, i) => {
    const tier = i as TickTier
    const style = computeTickStyle(tier, unit.ms * pxPerMs, minLabelSpacingPx * labelSpacingFactor(unit))
    for (const t of unitTimes(unit, start, end, maxPerTier)) {
      const label = style.labelAlpha > 0 ? formatTickLabel(t, unit) : null
      const prev = byTime.get(t)
      if (!prev) {
        byTime.set(t, { t, tier, style, label, labelUnit: unit })
        continue
      }
      // Tiers come finest first, so this one is the coarser.
      const textFromNew = style.labelAlpha > 0 || prev.style.labelAlpha === 0
      byTime.set(t, {
        t,
        tier: Math.max(prev.tier, tier) as TickTier,
        style: {
          halfHeight: Math.max(prev.style.halfHeight, style.halfHeight),
          labelAlpha: Math.max(prev.style.labelAlpha, style.labelAlpha),
          fontSizePx: Math.max(prev.style.fontSizePx, style.fontSizePx),
          bold: textFromNew ? style.bold : prev.style.bold,
        },
        label: textFromNew ? label : prev.label,
        labelUnit: textFromNew ? unit : prev.labelUnit,
      })
    }
  })
  return [...byTime.values()].sort((a, b) => a.t - b.t)
}

/**
 * The tick of the finest tier drawn at this zoom that is nearest to `t` (ties go
 * earlier). Uses the same boundaries as generateTicks, so it lands on a drawn tick.
 */
export function nearestFinestTick(t: number, pxPerMs: number, minLabelSpacingPx = HORIZONTAL_LABEL_SPACING_PX): number {
  const unit = pickTickTiers(pxPerMs, minLabelSpacingPx)[0]
  const before = firstUnitTimeAtOrBefore(t, unit)
  const after = nextUnitTime(before, unit)
  return t - before <= after - t ? before : after
}

/**
 * A tick's distance to Now, as a second label (#9, "relative"): "+2h 47m", "−15m", to the minute
 * (to the second when ticks are finer than a minute); "Now" within half of that.
 */
export function relativeTickLabel(t: number, now: number, labelUnit: TickUnit): string {
  const step = labelUnit.ms < MINUTE ? SECOND : MINUTE
  const d = Math.round((t - now) / step) * step
  if (d === 0) return 'Now'
  return `${d > 0 ? '+' : '−'}${formatDurationShort(d)}`
}

/** How often relative labels change: they are painted again when Now crosses this step. */
export const relativeLabelStep = (labelUnit: TickUnit | undefined): number => (labelUnit && labelUnit.ms < MINUTE ? SECOND : MINUTE)
