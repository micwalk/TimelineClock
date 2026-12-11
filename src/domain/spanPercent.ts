// A span read as a percent (#27): how much of it is left ("62% left"), for spans better read as a
// share than a length (a memento mori span from birth to life expectancy, zoomed out over a life).
import { SPAN_NAMES } from '../config/labels.ts'
import { SECOND } from './time.ts'

/** The most decimals a percent shows (0.0001% of 80 years is about 40 minutes). */
export const PERCENT_MAX_DECIMALS = 4

/**
 * About how wide the timeline is, in px, for choosing decimals: the reading's last digit should
 * step at least once across what is on screen, so a long span visibly ticks at the zoom you read it.
 */
export const PERCENT_SCREEN_PX = 1000

/** The share of [start, end] still ahead of `now`, 0–100: 100 before it starts, 0 once it ends. */
export function percentLeft(start: number, end: number, now: number): number {
  const len = end - start
  if (len <= 0) return now < start ? 100 : 0
  if (now <= start) return 100
  if (now >= end) return 0
  return ((end - now) / len) * 100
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
 * The reading: "62% left", "0.034% left". Rounded down while it runs, so it reads 100% only before
 * it starts and 0% only once it has ended (never "0% left" with time still to go).
 */
export function formatPercentLeft(start: number, end: number, now: number, msPerPx: number): string {
  const p = percentLeft(start, end, now)
  if (p >= 100 || p <= 0) return SPAN_NAMES.percentLeft(p >= 100 ? '100' : '0')
  const d = percentDecimals(end - start, msPerPx)
  const k = 10 ** d
  // At least one step above 0 and below 100 while it runs.
  const floored = Math.min(100 * k - 1, Math.max(1, Math.floor(p * k))) / k
  return SPAN_NAMES.percentLeft(floored.toFixed(d))
}

/** Whether the reading changes within a second while it runs. */
export function percentTicksFast(start: number, end: number, now: number, msPerPx: number): boolean {
  return now > start && now < end && percentStepMs(end - start, msPerPx) < SECOND
}
