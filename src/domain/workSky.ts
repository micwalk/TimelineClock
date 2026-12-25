// The week's sky (docs/prd_week.md): work drains the colour out of time. Whatever has an emoji with
// a sky colour (`TagRecord.sky`: 💼) colours the sky from the sunset before it (Sunday scaries) to the
// sunset after it, so neighbouring work days run into each other, weekday evenings and all, and
// what is left alone is the weekend. Zoomed out until the days blur, the sky gives way to flat
// colours, work and free, and free time too short to see closes up. Pure.
import type { GeoPoint, SkyKey, SkyStop } from './sun.ts'
import { sunEventOnDay } from './sun.ts'
import { DAY, HOUR, MINUTE, smoothstep } from './time.ts'
import { dispDayStart, dispParts, dispTime, sameDispDay } from './zones.ts'

/** The colour work has until another is picked: rust (owner 2026-12-25). */
export const WORK_COLOR = '#a4623a'
/** Colours offered; any other can be picked too. */
export const SKY_COLORS: readonly { name: string; hex: string }[] = [
  { name: 'Rust', hex: WORK_COLOR }, { name: 'Slate', hex: '#7d879b' }, { name: 'Plum', hex: '#7d55b0' }, { name: 'Magenta', hex: '#c23a86' }, { name: 'Moss', hex: '#6f7d3a' },
]

export interface TimeStretch { start: number; end: number }
/** A stretch of coloured sky: it creeps in from `start`, is all there from `full` to `end`, and has lifted by `lift`. */
export interface SkyRun extends TimeStretch { full: number; lift: number; color: string }

/** How long the colour takes to creep in from the sunset before (or until the first block starts, when sooner). */
const CREEP_MS = 4 * HOUR
/** How long it takes to lift after the last sunset. */
const LIFT_MS = 30 * MINUTE
/** Sunset where the sun doesn't set, or nobody said where it is: the fixed sky's 6p. */
const FIXED_SUNSET_H = 18

/** The sunset of the day `ts` falls on. */
export function sunsetOn(ts: number, loc: GeoPoint | null): number {
  const sun = loc ? sunEventOnDay(ts, loc, 'sunset') : null
  if (sun !== null) return sun
  const d = dispParts(ts)
  return dispTime(d.year, d.month, d.day, FIXED_SUNSET_H)
}

/** The last sunset at or before `ts`: that day's, else the day before's. */
export function sunsetBefore(ts: number, loc: GeoPoint | null): number {
  const today = sunsetOn(ts, loc)
  return today <= ts ? today : Math.min(ts, sunsetOn(dispDayStart(ts, -1) + DAY / 2, loc))
}

/** From the sunset before a block to the sunset after it. A night shift ends when it ends: the next day is yours. */
export function sunsetToSunset(b: TimeStretch, loc: GeoPoint | null): TimeStretch {
  const overnight = !sameDispDay(b.start, b.end - 1) && dispParts(b.end - 1).hour < 12
  return { start: sunsetBefore(b.start, loc), end: overnight ? b.end : Math.max(b.end, sunsetOn(b.end - 1, loc)) }
}

const widened = new WeakMap<TimeStretch, { where: string; to: TimeStretch }>()

/** `sunsetToSunset`, kept per block (blocks are kept themselves: domain/repeatBlocks). */
function widen(b: TimeStretch, loc: GeoPoint | null, where: string): TimeStretch {
  const hit = widened.get(b)
  if (hit?.where === where) return hit.to
  const to = sunsetToSunset(b, loc)
  widened.set(b, { where, to })
  return to
}

/**
 * One colour's blocks as runs: each from sunset to sunset, those that meet joined. `where` names the
 * place and zone the sunsets are read in.
 */
export function skyRuns(blocks: readonly TimeStretch[], color: string, loc: GeoPoint | null, where: string): SkyRun[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start)
  const out: SkyRun[] = []
  for (const b of sorted) {
    const w = widen(b, loc, where)
    const last = out[out.length - 1]
    if (last && w.start <= last.end + MINUTE) {
      last.end = Math.max(last.end, w.end)
      last.lift = last.end + LIFT_MS
      continue
    }
    out.push({ start: w.start, full: Math.min(w.start + CREEP_MS, Math.max(b.start, w.start + LIFT_MS)), end: w.end, lift: w.end + LIFT_MS, color })
  }
  return out
}

/** Several colours' runs in one list: where two overlap the earlier list's shows, and the other has what is left. */
export function layerRuns(lists: readonly SkyRun[][]): SkyRun[] {
  let top: SkyRun[] = []
  for (const list of lists) {
    const added: SkyRun[] = []
    for (const run of list) {
      let left: SkyRun[] = [run]
      for (const t of top) {
        left = left.flatMap(r => {
          if (t.lift <= r.start || t.start >= r.lift) return [r]
          const parts: SkyRun[] = []
          if (r.start < t.start) parts.push({ ...r, full: Math.min(r.full, t.start), end: Math.min(r.end, t.start), lift: Math.min(r.lift, t.full) })
          if (r.end > t.end) parts.push({ ...r, start: Math.max(r.start, t.end), full: Math.max(r.full, t.lift) })
          return parts.filter(p => p.full <= p.end)
        })
      }
      added.push(...left)
    }
    top = [...top, ...added].sort((a, b) => a.start - b.start)
  }
  return top
}

/** How much of a run's colour there is at `t`: 0 outside it, 1 when it is all there. */
export function runWeight(r: SkyRun, t: number): number {
  if (t <= r.start || t >= r.lift) return 0
  if (t < r.full) return smoothstep(r.start, r.full, t)
  return t <= r.end ? 1 : 1 - smoothstep(r.end, r.lift, t)
}

// --- Colours -------------------------------------------------------------------------------

type Tone = 'night' | 'dark' | 'day' | 'noon' | 'flat'
/** How bright a colour is at each part of the day, and how thick. Nights stay tinted: a work night isn't a free one. */
const TONES: Record<Tone, { light: number; alpha: number }> = {
  night: { light: 0.5, alpha: 0.6 }, dark: { light: 0.55, alpha: 0.58 }, day: { light: 0.95, alpha: 0.5 }, noon: { light: 1.05, alpha: 0.54 }, flat: { light: 0.9, alpha: 0.56 },
}
const toneCache = new Map<string, string>()

/** A colour ("#rrggbb") at a tone, as CSS. */
export function toneCss(hex: string, tone: Tone): string {
  const key = `${hex}|${tone}`
  let css = toneCache.get(key)
  if (!css) {
    const { light, alpha } = TONES[tone]
    const c = [1, 3, 5].map(k => Math.min(255, Math.round(parseInt(hex.slice(k, k + 2), 16) * light)))
    toneCache.set(key, css = `rgb(${c.join(' ')} / ${alpha})`)
  }
  return css
}

const mix = (a: string, b: string, ofB: number): string => (ofB <= 0.004 ? a : ofB >= 0.996 ? b : `color-mix(in srgb, ${a}, ${b} ${Math.round(ofB * 100)}%)`)

const KEY_TONE: Record<SkyKey, Tone> = { midnight: 'night', dark: 'dark', astro: 'dark', nautical: 'day', horizon: 'day', day: 'day', noon: 'noon' }
/** The twilights keep half of their own colour, so sunset still reads as one. */
const TWILIGHT = new Set<SkyKey>(['astro', 'nautical', 'horizon'])
/** How much of the sky a run takes over: a little of it always shows through. */
const STRENGTH = 0.92

const skyVar = (key: SkyKey) => `var(--sky-${key})`

function drained(key: SkyKey, color: string, weight: number): string {
  const tone = toneCss(color, KEY_TONE[key])
  return mix(skyVar(key), TWILIGHT.has(key) ? mix(tone, skyVar(key), 0.5) : tone, weight * STRENGTH)
}

export interface ColorStop { t: number; css: string }

/** The part of `list` (sorted by start) that reaches into [from, to]. */
const reaching = (list: readonly SkyRun[], from: number, to: number) => list.filter(r => r.lift > from && r.start < to)

/**
 * The sky's stops with the runs' colour mixed in: each stop drained by how much of a run is there,
 * and stops of its own where a run starts, is all there, ends and has lifted.
 */
export function drainStops(stops: readonly SkyStop[], runs: readonly SkyRun[]): ColorStop[] {
  if (stops.length === 0) return []
  const first = stops[0].t
  const last = stops[stops.length - 1].t
  const near = reaching(runs, first, last)
  if (near.length === 0) return stops.map(s => ({ t: s.t, css: skyVar(s.key) }))
  const marks = near.flatMap(r => [r.start, (r.start + r.full) / 2, r.full, r.end, r.lift]).filter(t => t > first && t < last)
  const times = [...new Set([...stops.map(s => s.t), ...marks])].sort((a, b) => a - b)
  const out: ColorStop[] = []
  let i = 0
  let k = 0
  for (const t of times) {
    while (i + 1 < stops.length && stops[i + 1].t <= t) i++
    while (k < near.length && near[k].lift < t) k++
    // The run there: where one lifts as the next creeps in, whichever has more of the sky.
    let weight = 0
    let color = near[0].color
    for (let j = k; j < near.length && near[j].start <= t; j++) {
      const w = runWeight(near[j], t)
      if (w > weight) { weight = w; color = near[j].color }
    }
    const a = stops[i]
    const b = stops[Math.min(i + 1, stops.length - 1)]
    const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0
    out.push({ t, css: mix(drained(a.key, color, weight), drained(b.key, color, weight), f) })
  }
  return out
}

// --- Zoomed out: flat colours ----------------------------------------------------------------

/** Free time narrower than the first (px) closes up; from the second it is open. */
const GAP_SHUT_PX = 3.6
const GAP_OPEN_PX = 8
const FREE = 'var(--sky-free)'

/**
 * The runs as flat colours, free time between them: what the sky becomes when a day is a few px.
 * Free time closes up as it gets too narrow to read (first a midweek holiday, then weekends), so a
 * year is work with its real breaks in it. Before the first run and after the last there is nothing.
 */
export function flatStops(runs: readonly SkyRun[], pxPerMs: number): ColorStop[] {
  const out: ColorStop[] = []
  runs.forEach((r, i) => {
    const work = toneCss(r.color, 'flat')
    /** The colour of the gap beside the run, that far closed. */
    const gapCss = (from: number, to: number) => mix(work, FREE, smoothstep(GAP_SHUT_PX, GAP_OPEN_PX, (to - from) * pxPerMs))
    const prev = runs[i - 1]
    const next = runs[i + 1]
    const before = prev ? gapCss(prev.end, r.start) : 'transparent'
    const after = next ? gapCss(r.end, next.start) : 'transparent'
    // A gap that has closed takes no stops: the two runs read as one.
    if (before !== work || prev?.color !== r.color) out.push({ t: r.start, css: before }, { t: r.full, css: work })
    if (after !== work || next?.color !== r.color) out.push({ t: r.end, css: work }, { t: r.lift, css: after })
  })
  return out
}
