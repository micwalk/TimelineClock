// Counting taps into double-taps ourselves, for browsers that never send a dblclick for touch
// (iOS Safari under `touch-action: none`/`manipulation`, which the timeline uses): hooks/touchDoubleClick.

/** A tap and how many taps in a row it ends (1 a single, 2 the second of a double). */
export interface Tap { t: number; x: number; y: number; count: number }

/** The tap at time `t` (ms) and point (x, y): it continues `prev` when within `maxMs` and `maxPx` of it. */
export function nextTap(prev: Tap | null, t: number, x: number, y: number, maxMs: number, maxPx: number): Tap {
  const near = prev !== null && t - prev.t >= 0 && t - prev.t <= maxMs && Math.hypot(x - prev.x, y - prev.y) <= maxPx
  return { t, x, y, count: near ? prev.count + 1 : 1 }
}
