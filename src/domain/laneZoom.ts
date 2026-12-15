// A favorite's lane by zoom: the zoom range (time on screen) its span to Now shows in. A Christmas
// countdown can show only zoomed out to a week or more, so a day's view isn't crossed by it. No range
// stored is Auto (owner 2026-12-14): the lane shows while where it starts is within a few screens of
// Now (`autoLaneShown`, the `countdownScreens` tunable), and always while it is running (a stopwatch,
// a todo counting, a countdown with its alarm still to ring: the caller says). Any zoom is stored as
// ANY_ZOOM. Pure. The same zoom ladder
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

/** Any zoom: stored as such (no range stored is Auto). */
export const ANY_ZOOM: LaneZoom = { from: FIRST, to: 'always' }

/** The least time on screen it shows at (0: any zoom in). */
const lowMs = (z: LaneZoom) => (z.from === FIRST ? 0 : msOf(z.from))

/** Whether a lane with range `z` shows with `visibleMs` on screen; absent (Auto): `auto`, default shown. */
export function laneShownAt(z: LaneZoom | undefined, visibleMs: number, auto = true): boolean {
  if (!z) return auto
  return visibleMs >= lowMs(z) && visibleMs <= msOf(z.to)
}

/** Auto: a lane from `startTs` to Now shows while its start is within `screens` screens of Now. */
export const autoLaneShown = (startTs: number, now: number, visibleMs: number, screens: number): boolean =>
  screens <= 0 || Math.abs(startTs - now) <= screens * visibleMs

/** Whether a range is every zoom. */
export const isAnyZoom = (z: LaneZoom | undefined): boolean => !!z && z.from === FIRST && z.to === 'always'

/** Moves one end, keeping from ≤ to (the other gives way). */
export function setLaneEnd(z: LaneZoom, which: 'from' | 'to', v: ZoomValue): LaneZoom {
  if (which === 'from') return { from: v, to: msOf(z.to) < msOf(v) ? v : z.to }
  return { from: msOf(z.from) > msOf(v) ? v : z.from, to: v }
}

/** "Auto", "At any zoom", "Zoomed out to a week or more", "Up to a day on screen", "From a week to 3 months on screen". */
export function describeLaneZoom(z: LaneZoom | undefined): string {
  if (!z) return 'Auto: while it starts near Now, or runs'
  if (isAnyZoom(z)) return 'At any zoom'
  const lo = z!.from !== FIRST
  const hi = z!.to !== 'always'
  if (lo && !hi) return `Zoomed out to ${valueWords(z!.from)} or more`
  if (!lo && hi) return `Up to ${valueWords(z!.to)} on screen`
  return `From ${valueWords(z!.from)} to ${valueWords(z!.to)} on screen`
}

const isValue = (v: unknown): v is ZoomValue =>
  (typeof v === 'string' && ZOOM_STOPS.some(z => z.stop === v)) || (typeof v === 'number' && Number.isFinite(v) && v > 0)

/** A lane's range from untrusted JSON (ends swapped into order), or undefined (Auto). */
export function sanitizeLaneZoom(raw: unknown): LaneZoom | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (!isValue(r.from) || !isValue(r.to)) return undefined
  const z: LaneZoom = msOf(r.from) <= msOf(r.to) ? { from: r.from, to: r.to } : { from: r.to, to: r.from }
  return z
}
