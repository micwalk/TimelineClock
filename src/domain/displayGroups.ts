// Visibility by zoom (#10). Pure. One rule for every instant on the timeline: as you zoom out it
// is a Label (its chip) out to one zoom, a Mark (a short line from the axis, no chip) out to a
// wider one, then Hidden; zooming back in brings it back. "Zoom" is how much time is on screen.
// A tagged instant's is its habit's (habitKey; else what it gets by itself); an instant's own
// visibility (its eye) wins otherwise; else its group's (a repeat's occurrences, the computed sun
// times: set in the Groups tab); else what it gets by itself (domain/reach), which keeps its Label
// close to Now for the zoom (nearNow). What you are working with (selected, focused, ringing...) keeps its label.
// A threshold is one of the ladder's stops or, with snapping off, any time on screen (ms).
import type { InstantRecord } from './entities.ts'
import { formatDurationShort } from './format.ts'
import type { Repeat } from './series.ts'
import { DAY, HOUR, MINUTE, smoothstep } from './time.ts'

export type ZoomStop = 'hour' | '6h' | 'day' | '3d' | 'week' | 'month' | 'quarter' | 'year' | 'decade' | 'century' | 'always'
/** A threshold: a stop on the ladder, or any time on screen in ms (snapping off). */
export type ZoomValue = ZoomStop | number

/** The zoom ladder, closest first: how much time is on screen. The widest zoom shows 150 years. */
export const ZOOM_STOPS: readonly { stop: ZoomStop; ms: number; label: string; words: string }[] = [
  { stop: 'hour', ms: HOUR, label: '1h', words: 'an hour' },
  { stop: '6h', ms: 6 * HOUR, label: '6h', words: '6 hours' },
  { stop: 'day', ms: DAY, label: '1d', words: 'a day' },
  { stop: '3d', ms: 3 * DAY, label: '3d', words: '3 days' },
  { stop: 'week', ms: 7 * DAY, label: '1w', words: 'a week' },
  { stop: 'month', ms: 30 * DAY, label: '1mo', words: 'a month' },
  { stop: 'quarter', ms: 91 * DAY, label: '3mo', words: '3 months' },
  { stop: 'year', ms: 365 * DAY, label: '1y', words: 'a year' },
  { stop: 'decade', ms: 10 * 365 * DAY, label: '10y', words: '10 years' },
  { stop: 'century', ms: 100 * 365 * DAY, label: '100y', words: '100 years' },
  { stop: 'always', ms: Infinity, label: '∞', words: 'any zoom' },
]

const index = (s: ZoomStop) => ZOOM_STOPS.findIndex(z => z.stop === s)
const at = (i: number) => ZOOM_STOPS[Math.max(0, Math.min(ZOOM_STOPS.length - 1, i))].stop
/** The last finite stop's index (the one before ∞). */
const LAST_FINITE = ZOOM_STOPS.length - 2

/** A threshold's time on screen, ms (∞ for 'always'). */
export const msOf = (v: ZoomValue): number => (typeof v === 'number' ? v : ZOOM_STOPS[index(v)].ms)

/** How something shows by zoom: a Label up to `label` on screen, a Mark up to `mark`, Hidden beyond. */
export interface Visibility {
  label: ZoomValue
  mark: ZoomValue
}

/** Label (the chip), Mark (a line from the axis), or Hidden. */
export type Stage = 'label' | 'mark' | 'hidden'

/** The computed sunrises and sunsets. */
export const SUN_GROUP = 'sun'

/** How far apart a repeat's occurrences are, on average (ms): every 20 minutes, 20 minutes; weekdays, 1.4 days. */
export function repeatPeriodMs(r: Repeat): number {
  switch (r.kind) {
    case 'minutes': return r.every * MINUTE
    case 'interval': return r.every * DAY
    case 'weekly': return (7 * DAY * (r.every ?? 1)) / Math.max(1, r.days.length)
    case 'monthly': return 30 * DAY * (r.every ?? 1)
    case 'yearly': return 365 * DAY * (r.every ?? 1)
  }
}

/** Occurrences a repeat's default Label shows on screen at most (a daily one: Label up to 3 days). */
export const LABEL_OCCURRENCES = 3
/** Occurrences a repeat's default Mark shows on screen at most (a daily one: Mark up to a year). */
export const MARK_OCCURRENCES = 300

/** The ladder stop nearest `ms` on the log scale (between 1h and ∞'s last finite stop). */
function nearestStop(ms: number): ZoomStop {
  let best = ZOOM_STOPS[0]
  for (const z of ZOOM_STOPS) {
    if (!Number.isFinite(z.ms)) break
    if (Math.abs(Math.log(z.ms / ms)) < Math.abs(Math.log(best.ms / ms))) best = z
  }
  return best.stop
}

/**
 * What each kind of group starts with. A repeat's occurrences follow how often it repeats (owner
 * 2026-12-10): a Label while about 3 of them are on screen, a Mark while about 300 are, each the
 * nearest stop on the ladder (daily: Label up to 3 days, Mark up to a year; every 20 minutes:
 * Label up to an hour, Mark up to 3 days; weekly: a month and 10 years). Without its rule (an old
 * caller), a daily one's. Sunrises and sunsets Label up to 3 days, Mark up to a week (the sky
 * shows them beyond).
 */
export function defaultVisibility(key: string, repeat?: Repeat): Visibility {
  if (key === SUN_GROUP) return { label: '3d', mark: 'week' }
  const period = repeat ? repeatPeriodMs(repeat) : DAY
  return { label: nearestStop(period * LABEL_OCCURRENCES), mark: nearestStop(period * MARK_OCCURRENCES) }
}

/** A group's visibility: what was set for it, else its default (a repeat's from its rule, `repeat`). */
export const groupVisibility = (key: string, prefs: Readonly<Record<string, Visibility>>, repeat?: Repeat): Visibility => prefs[key] ?? defaultVisibility(key, repeat)

/**
 * A habit's visibility, keyed by its emoji (owner 2026-12-14): every instant tagged with it (a
 * tagged series' occurrences too) shows by this one setting, never one of its own.
 */
export const habitKey = (tag: string): string => `tag:${tag}`

/**
 * Close to Now for this zoom (owner 2026-12-14): within `ahead` of a screen after Now or `behind`
 * of a screen before it. What shows by itself keeps its Label there, so the stretch around Now is
 * always in detail while further out steps down; it only ever adds Labels. 0 turns a side off.
 */
export function nearNow(ts: number, now: number, visibleMs: number, ahead: number, behind: number): boolean {
  const d = ts - now
  return d >= 0 ? ahead > 0 && d <= ahead * visibleMs : behind > 0 && -d <= behind * visibleMs
}

/** The stage at `visibleMs` of time on screen. */
export function stageAt(v: Visibility, visibleMs: number): Stage {
  if (visibleMs <= msOf(v.label)) return 'label'
  if (visibleMs <= msOf(v.mark)) return 'mark'
  return 'hidden'
}

/**
 * A time with an icon of its own (a sunrise or sunset, `sunIcon`): Label → Icon → Mark → Hidden.
 * Its visibility's Mark band is its icon (as a habit's emoji is), then it is a Mark out to
 * `markReach` times as far before it is Hidden. `iconUpTo`: the most time on screen its icon shows at.
 */
export function iconTiers(v: Visibility, markReach: number): { v: Visibility; iconUpTo: number } {
  const icon = msOf(v.mark)
  return { v: Number.isFinite(icon) ? { label: v.label, mark: icon * Math.max(1, markReach) } : v, iconUpTo: icon }
}

/** A mark fades out over the last stretch before it is hidden: its opacity (1 when never hidden). */
export function markFade(v: Visibility, visibleMs: number): number {
  const hide = msOf(v.mark)
  return Number.isFinite(hide) ? 1 - smoothstep(hide / 1.6, hide, visibleMs) : 1
}

/**
 * The recurring group an instant belongs to (its series, or the computed sun times), or null:
 * its visibility is always the group's, never its own.
 */
export function recurringGroupOf(i: InstantRecord): string | null {
  if (i.seriesId) return i.seriesId
  if (i.virtual && i.sun) return SUN_GROUP
  return null
}

// --- The ladder as a scale (the strips) -----------------------------------------------------

/** The ladder position of `visibleMs` (0 = an hour, 5 = a month, 7 = a year; fractional between stops, log scale). */
export function zoomPosition(visibleMs: number): number {
  if (visibleMs <= ZOOM_STOPS[0].ms) return 0
  for (let k = 0; k < LAST_FINITE; k++) {
    const a = ZOOM_STOPS[k].ms
    const b = ZOOM_STOPS[k + 1].ms
    if (visibleMs <= b) return k + Math.log(visibleMs / a) / Math.log(b / a)
  }
  return Number.isFinite(visibleMs) ? LAST_FINITE : LAST_FINITE + 1
}

/** A threshold's position on the ladder (∞ at the end). */
export const valuePosition = (v: ZoomValue) => (v === 'always' ? LAST_FINITE + 1 : zoomPosition(msOf(v)))

/**
 * The threshold at a ladder position: the nearest stop when snapping, else the time on screen
 * there (between stops, on the log scale); past half the last gap, ∞.
 */
export function valueAtPosition(p: number, snap: boolean): ZoomValue {
  const q = Math.max(0, Math.min(LAST_FINITE + 1, p))
  if (snap || q > LAST_FINITE + 0.5) return at(Math.round(q))
  if (q >= LAST_FINITE) return ZOOM_STOPS[LAST_FINITE].ms
  const k = Math.floor(q)
  const a = ZOOM_STOPS[k].ms
  const b = ZOOM_STOPS[k + 1].ms
  return Math.round(a * Math.pow(b / a, q - k))
}

/** Moves one threshold, keeping label ≤ mark (the other one gives way). */
export function setThreshold(v: Visibility, which: 'label' | 'mark', to: ZoomValue): Visibility {
  if (which === 'label') return { label: to, mark: msOf(v.mark) < msOf(to) ? to : v.mark }
  return { label: msOf(v.label) > msOf(to) ? to : v.label, mark: to }
}

/** "a day", "3 days", or a free value's length ("5d 3h"); a free value right on a stop reads as the stop. */
export function valueWords(v: ZoomValue): string {
  if (typeof v !== 'number') return ZOOM_STOPS[index(v)].words
  return ZOOM_STOPS.find(z => z.ms === v)?.words ?? formatDurationShort(v)
}

/** "Label up to a day, Mark up to a week, Hidden beyond" (the same words for instants and groups). */
export function describeVisibility(v: Visibility): string {
  if (v.label === 'always') return 'Label at any zoom'
  if (msOf(v.label) >= msOf(v.mark)) return `Label up to ${valueWords(v.label)}, Hidden beyond`
  return `Label up to ${valueWords(v.label)}, ${v.mark === 'always' ? 'Mark beyond, never Hidden' : `Mark up to ${valueWords(v.mark)}, Hidden beyond`}`
}

const STOPS: readonly string[] = ZOOM_STOPS.map(z => z.stop)
const isValue = (v: unknown): v is ZoomValue =>
  (typeof v === 'string' && STOPS.includes(v)) || (typeof v === 'number' && Number.isFinite(v) && v > 0)

/** One visibility from untrusted JSON (label past mark is pulled back to it), or null. Reads the old { full, mini } too. */
export function sanitizeVisibility(raw: unknown): Visibility | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const label = r.label ?? r.full
  const mark = r.mark ?? r.mini
  if (!isValue(label) || !isValue(mark)) return null
  return msOf(label) <= msOf(mark) ? { label, mark } : { label: mark, mark }
}

/** The groups' visibility settings in untrusted JSON, junk dropped. */
export function sanitizeGroupVisibility(raw: unknown): Record<string, Visibility> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, Visibility> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === 'unnamed') continue // Unnamed was a group before 0.5.0 shipped; its reach is a tunable now
    const d = sanitizeVisibility(v)
    if (d) out[k] = d
  }
  return out
}
