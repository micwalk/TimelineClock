// A span read as a percent (#27): how much of it remains, or has gone by, for spans better read as a
// share than a length (a memento mori span from birth to life expectancy, zoomed out over a life).
import type { TimeMode } from './spanReading.ts'
import { SECOND } from './time.ts'

/** The most decimals a percent shows (0.0001% of 80 years is about 40 minutes). */
export const PERCENT_MAX_DECIMALS = 4

/**
 * About how wide the timeline is, in px, for choosing decimals: the reading's last digit should
 * step at least once across what is on screen, so a long span visibly ticks at the zoom you read it.
 */
export const PERCENT_SCREEN_PX = 1000

/** The share of [start, end] gone by at `now`, 0–100: 0 before it starts, 100 once it ends. */
export function percentElapsed(start: number, end: number, now: number): number {
  if (now >= end) return 100
  if (now <= start) return 0
  return ((now - start) / (end - start)) * 100
}

/**
 * How many decimals: the fewest (0 to PERCENT_MAX_DECIMALS) whose last digit stands for no more
 * time than is on screen. A 1h span at an hour's zoom: whole percent; 80 years at a day's: 3.
 */
export function percentDecimals(lenMs: number, msPerPx: number): number {
  const screenMs = PERCENT_SCREEN_PX * msPerPx
  for (let d = 0; d < PERCENT_MAX_DECIMALS; d++) {
    if (lenMs / 10 ** (2 + d) <= screenMs) return d
  }
  return PERCENT_MAX_DECIMALS
}

/** How long one step of the reading's last digit takes (under a second: the reading wants every frame). */
export function percentStepMs(lenMs: number, msPerPx: number): number {
  return lenMs / 10 ** (2 + percentDecimals(lenMs, msPerPx))
}

/**
 * The reading: "62%", "0.034%". Elapsed is rounded down and what remains is the rest, so the two
 * always add up to 100; while it runs neither reads 0% or 100% (never "0%" with time still to go).
 */
export function formatPercent(start: number, end: number, now: number, msPerPx: number, mode: TimeMode): string {
  const p = percentElapsed(start, end, now)
  const over = p <= 0 || p >= 100
  const d = over ? 0 : percentDecimals(end - start, msPerPx)
  const k = 10 ** d
  // In steps of the last digit; the nudge keeps an exact 40% from flooring to 39.
  const steps = over ? p : Math.min(100 * k - 1, Math.max(1, Math.floor(p * k + 1e-6)))
  return `${((mode === 'elapsed' ? steps : 100 * k - steps) / k).toFixed(d)}%`
}

/** Whether the reading changes within a second while it runs. */
export function percentTicksFast(start: number, end: number, now: number, msPerPx: number): boolean {
  return now > start && now < end && percentStepMs(end - start, msPerPx) < SECOND
}
