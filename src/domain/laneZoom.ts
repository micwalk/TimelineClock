// A favorite's lane by zoom: the zoom range (time on screen) its span to Now shows in. A Christmas
// countdown can show only zoomed out to a week or more, so a day's view isn't crossed by it; a
// running stopwatch shows at any zoom (the default: no range stored). Pure. The same zoom ladder
// as instants' visibility (domain/displayGroups), read the other way round: an instant goes as you
// zoom out, a lane may also go as you zoom in.
// Only functions of displayGroups are used here, never at load: entities (which displayGroups
// reaches) imports this module, so displayGroups may not be loaded yet when this one is.
import type { ZoomStop, ZoomValue } from './displayGroups.ts'
import { ZOOM_STOPS, msOf, valueWords } from './displayGroups.ts'

/** Shown from `from` on screen up to `to`; `from` at the ladder's first stop (an hour) means from any zoom in. */
export interface LaneZoom {
  from: ZoomValue
  to: ZoomValue
}

/** The ladder's first stop (displayGroups ZOOM_STOPS[0]). */
const FIRST: ZoomStop = 'hour'

/** Any zoom: what a lane with no range gets. */
export const ANY_ZOOM: LaneZoom = { from: FIRST, to: 'always' }

/** The least time on screen it shows at (0: any zoom in). */
const lowMs = (z: LaneZoom) => (z.from === FIRST ? 0 : msOf(z.from))

/** Whether a lane with range `z` (absent: any zoom) shows with `visibleMs` on screen. */
export function laneShownAt(z: LaneZoom | undefined, visibleMs: number): boolean {
  if (!z) return true
  return visibleMs >= lowMs(z) && visibleMs <= msOf(z.to)
}

/** Whether a range is every zoom (stored as none). */
export const isAnyZoom = (z: LaneZoom | undefined): boolean => !z || (z.from === FIRST && z.to === 'always')

/** Moves one end, keeping from ≤ to (the other gives way). */
export function setLaneEnd(z: LaneZoom, which: 'from' | 'to', v: ZoomValue): LaneZoom {
  if (which === 'from') return { from: v, to: msOf(z.to) < msOf(v) ? v : z.to }
  return { from: msOf(z.from) > msOf(v) ? v : z.from, to: v }
}

/** "At any zoom", "Zoomed out to a week or more", "Up to a day on screen", "From a week to 3 months on screen". */
export function describeLaneZoom(z: LaneZoom | undefined): string {
  if (isAnyZoom(z)) return 'At any zoom'
  const lo = z!.from !== FIRST
  const hi = z!.to !== 'always'
  if (lo && !hi) return `Zoomed out to ${valueWords(z!.from)} or more`
  if (!lo && hi) return `Up to ${valueWords(z!.to)} on screen`
  return `From ${valueWords(z!.from)} to ${valueWords(z!.to)} on screen`
}

const isValue = (v: unknown): v is ZoomValue =>
  (typeof v === 'string' && ZOOM_STOPS.some(z => z.stop === v)) || (typeof v === 'number' && Number.isFinite(v) && v > 0)

/** A lane's range from untrusted JSON (ends swapped into order), or undefined (any zoom). */
export function sanitizeLaneZoom(raw: unknown): LaneZoom | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (!isValue(r.from) || !isValue(r.to)) return undefined
  const z: LaneZoom = msOf(r.from) <= msOf(r.to) ? { from: r.from, to: r.to } : { from: r.to, to: r.from }
  return isAnyZoom(z) ? undefined : z
}
