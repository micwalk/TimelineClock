// What the Habits tab's charts share (a habit's page, the Time overview): their SVG's size and
// padding, which columns show while they scroll (useChartPan), a column's x, a bar's shape and a
// period's label. Pure.
import type { HabitPeriod } from '../../domain/habits.ts'
import { zoneFmt } from '../../domain/zones.ts'

/** A period's column: what the charts need of a bucket. */
export interface Period { start: number; end: number }

export const W = 320
export const H = 120
export const PAD = { l: 22, r: 4, t: 10, b: 18 }
/** The share of a chart's width its columns take, about (the rest is its axis): a drag's columns per pixel. */
export const PLOT_SHARE = (W - PAD.l - 10 - PAD.r) / W
/** Over how far (SVG units) a riding period label fades out as it reaches the axis or leaves the right edge. */
export const LABEL_FADE = 14

/**
 * Which columns a chart shows: `bs` holds a screen's worth either side of them (so a drag has
 * columns to bring in), `first` is the first shown, `n` how many, `shift` how far they are dragged
 * (in columns, right = older) and `back` how many periods behind the latest the last one shown is.
 */
export interface Win { first: number; n: number; shift: number; back: number }

/** The visible part of a chart's buckets (for its scale and its readout). */
export const shownRange = (win: Win): number[] => Array.from({ length: win.n }, (_, k) => win.first + k)

/** The column read out: the one tapped while it is in view, else `fallback`. */
export function readIndex(bs: readonly Period[], win: Win, hit: number | null, fallback: number): number {
  const i = hit === null ? -1 : bs.findIndex(b => b.start === hit)
  return i >= win.first && i < win.first + win.n ? i : fallback
}

/** The x of a period's column, shared by the charts: `win.first` at the left edge, moved by its drag. */
export function columns(win: Win, left = PAD.l) {
  const step = (W - left - PAD.r) / win.n
  const x0 = (i: number) => left + step * (i - win.first + win.shift)
  return { step, x0, cx: (i: number) => x0(i) + step / 2 }
}

/** A bar with its top corners rounded (4px), anchored square on the baseline. */
export function barPath(x: number, top: number, w: number, h: number): string {
  const r = Math.max(0, Math.min(4, w / 2, h))
  return `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + h}Z`
}

/** A bucket's label: "Mon 14", "Dec 8", "Dec". */
export function bucketLabel(b: Period, period: HabitPeriod): string {
  if (period === 'month') return zoneFmt('habit-month', { month: 'short' }).format(b.start)
  if (period === 'week') return zoneFmt('habit-week', { month: 'short', day: 'numeric' }).format(b.start)
  return zoneFmt('habit-day', { weekday: 'short', day: 'numeric' }).format(b.start)
}
