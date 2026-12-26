// The Zoom button's slider (owner 2026-12-03): how much time is on screen, on the visibility
// strips' ladder (domain/displayGroups ZOOM_STOPS) with two finer stops before it, so the slider
// reaches a few minutes as well as a century. Pure. Positions are ladder steps (0 = 1 minute),
// log scale between stops.
import { ZOOM_STOPS } from './displayGroups.ts'
import { MINUTE, clampTimeWidth } from './time.ts'

/** `minor`: an in-between stop, whose label a narrow slider leaves out. */
const MINOR = new Set(['10m', '6h', '3d', '3mo', '10y'])

export const ZOOM_SLIDER_STOPS: readonly { ms: number; label: string; minor: boolean }[] = [
  { ms: MINUTE, label: '1m' },
  { ms: 10 * MINUTE, label: '10m' },
  ...ZOOM_STOPS.filter(z => Number.isFinite(z.ms)).map(z => ({ ms: z.ms, label: z.label })),
].map(s => ({ ...s, minor: MINOR.has(s.label) }))

/** The last position (the widest stop). */
export const ZOOM_SLIDER_LAST = ZOOM_SLIDER_STOPS.length - 1

/** Where `ms` on screen sits on the slider (clamped to its ends). */
export function zoomSliderPosition(ms: number): number {
  const stops = ZOOM_SLIDER_STOPS
  if (!(ms > stops[0].ms)) return 0
  for (let k = 0; k < ZOOM_SLIDER_LAST; k++) {
    const a = stops[k].ms
    const b = stops[k + 1].ms
    if (ms <= b) return k + Math.log(ms / a) / Math.log(b / a)
  }
  return ZOOM_SLIDER_LAST
}

/** The time on screen at a slider position (between stops, on the log scale). */
export function zoomSliderWidth(p: number): number {
  const q = Math.max(0, Math.min(ZOOM_SLIDER_LAST, p))
  const k = Math.min(ZOOM_SLIDER_LAST - 1, Math.floor(q))
  const a = ZOOM_SLIDER_STOPS[k].ms
  const b = ZOOM_SLIDER_STOPS[k + 1].ms
  return clampTimeWidth(a * Math.pow(b / a, q - k))
}

/** The stop one step from `p` (arrow keys): the next one up or down, never past the ends. */
export function zoomSliderStep(p: number, dir: 1 | -1): number {
  const near = Math.round(p)
  const next = Math.abs(p - near) < 0.05 ? near + dir : dir > 0 ? Math.ceil(p) : Math.floor(p)
  return Math.max(0, Math.min(ZOOM_SLIDER_LAST, next))
}

/**
 * Hold and slide (the Zoom button's long-press): where the slider goes for a finger `dx` px from
 * where it was held, as if it had taken hold of the handle at `from`. The handle moves as far as
 * the finger; only where the screen's edge is too near to reach the end of the slider that way
 * (`room` px each side; the button is in the phone's corner) does it go faster, just enough.
 */
export function quickZoomPosition(from: number, dx: number, trackPx: number, room: { left: number; right: number }): number {
  const steps = dx < 0 ? from : ZOOM_SLIDER_LAST - from
  const reach = Math.max(1, dx < 0 ? room.left : room.right)
  const perPx = Math.max(ZOOM_SLIDER_LAST / Math.max(1, trackPx), steps / reach)
  return Math.max(0, Math.min(ZOOM_SLIDER_LAST, from + dx * perPx))
}
