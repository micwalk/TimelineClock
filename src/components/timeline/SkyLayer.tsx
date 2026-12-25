// The sky behind the timeline (#11): a gradient along the time axis from the sun's altitude
// (domain/sun.ts), so night, twilight and day read at a glance (no AM/PM mix-ups, #22).
// Like the ticks it is laid out once per zoom over a range wider than the screen, and a pan
// only translates it; the stops are computed again only when the range runs out.
// Work drains it (docs/prd_week.md; domain/workSky, components/timeline/skyRuns): runs of work, sunset
// to sunset, are mixed into the sky's stops, and as the sky fades out with the zoom a second band
// takes over, flat colours for work and free time.
import { useRef } from 'react'
import { useFrameListener } from '../../engine/hooks.ts'
import type { Frame } from '../../engine/viewportEngine.ts'
import { useSettings } from '../../store/settings.ts'
import type { SkyLocation, SkyMode } from '../../store/settings.ts'
import { fixedSkyStops, skyStops } from '../../domain/sun.ts'
import type { SkyStop } from '../../domain/sun.ts'
import { DAY, smoothstep } from '../../domain/time.ts'
import { translateMain } from './axisPlace.ts'
import { displayZone } from '../../domain/zones.ts'
import { drainStops, flatStops } from '../../domain/workSky.ts'
import type { ColorStop, SkyRun } from '../../domain/workSky.ts'
import { runsBetween, useSkyRunSource } from './skyRuns.ts'

/** Stops far off the layer are clamped (the colour there barely changes across the screen). */
const STOP_LIMIT_PX = 1e6
/**
 * Zoomed far out (months, a year) days are a few px wide: the sky fades out between these widths
 * of a day (px), and below the first it isn't drawn at all (thousands of stops for stripes).
 */
const FADE_FROM_DAY_PX = 10
const FADE_TO_DAY_PX = 30
/** Narrower than this a day keeps only its main stops (night, horizon, noon): a third of the stops. */
const SIMPLE_DAY_PX = 60
/** The flat colours of work and free time go too between these widths of a day (px): past a few years on screen. */
const FLAT_FADE_FROM_DAY_PX = 0.4
const FLAT_FADE_TO_DAY_PX = 0.8
/** Runs are looked for this much past the layout at least, so free time running off it is known to end. */
const RUNS_EXTRA_MS = 30 * DAY
const SIMPLE_KEYS = new Set(['midnight', 'dark', 'horizon', 'noon'])

/** The stops for the sky setting over [start, end], or null when the sky is off. */
function stopsFor(mode: SkyMode, loc: SkyLocation | null, start: number, end: number): SkyStop[] | null {
  if (mode === 'off') return null
  return mode === 'auto' && loc ? skyStops(start, end, loc) : fixedSkyStops(start, end)
}

/** A band's gradient from its stops, `x` placing a time on it. */
function gradient(stops: readonly ColorStop[], x: (t: number) => number, start: number, end: number, reversed: boolean, horizontal: boolean): string {
  // The stops the layout needs: those inside it and one on either side.
  let i0 = 0
  while (i0 + 1 < stops.length && stops[i0 + 1].t <= start) i0++
  let i1 = stops.length - 1
  while (i1 - 1 >= 0 && stops[i1 - 1].t >= end) i1--
  const parts: string[] = []
  for (let i = i0; i <= i1; i++) parts.push(`${stops[i].css} ${Math.max(-STOP_LIMIT_PX, Math.min(STOP_LIMIT_PX, x(stops[i].t))).toFixed(1)}px`)
  if (reversed) parts.reverse()
  return `linear-gradient(${horizontal ? 'to right' : 'to bottom'}, ${parts.join(', ')})`
}

/** Shows a band at an opacity (in twentieths), or takes it off. */
function show(band: HTMLElement, opacity: number) {
  const display = opacity > 0 ? '' : 'none'
  if (band.style.display !== display) band.style.display = display
  const o = opacity >= 1 ? '' : String(Math.round(opacity * 20) / 20)
  if (band.style.opacity !== o) band.style.opacity = o
}

export function SkyLayer() {
  const mode = useSettings(s => s.sky)
  const skyLoc = useSettings(s => s.skyLocation)
  const loc = mode === 'auto' ? skyLoc : null
  const work = useSkyRunSource()
  const bandRef = useRef<HTMLDivElement>(null)
  const flatRef = useRef<HTMLDivElement>(null)
  const s = useRef({
    center: 0, pxPerMs: 0, start: 0, end: 0, mainSize: 0, dir: 1, orientation: 'horizontal' as Frame['orientation'],
    source: null as unknown, work: null as unknown,
    cache: { from: 0, to: 0, stops: null as SkyStop[] | null, runs: [] as SkyRun[] },
  }).current

  useFrameListener(f => {
    const band = bandRef.current
    const flat = flatRef.current
    if (!band || !flat) return
    // The phone's zone too: the fixed 6a–6p day is on its clock (#9).
    const source = `${mode}|${loc?.lat}|${loc?.lon}|${displayZone()}`
    const sourceChanged = source !== s.source || work !== s.work
    if (sourceChanged) { s.source = source; s.work = work; s.cache.from = s.cache.to = 0; s.cache.stops = null }
    const dayPx = f.pxPerMs * DAY
    const fade = mode === 'off' ? 0 : smoothstep(FADE_FROM_DAY_PX, FADE_TO_DAY_PX, dayPx)
    const flatFade = mode === 'off' || work.length === 0 ? 0 : (1 - fade) * smoothstep(FLAT_FADE_FROM_DAY_PX, FLAT_FADE_TO_DAY_PX, dayPx)
    show(band, fade)
    show(flat, flatFade)
    if (fade <= 0 && flatFade <= 0) { s.pxPerMs = 0; return }
    const zoomed = s.pxPerMs !== 0 && Math.abs(f.pxPerMs - s.pxPerMs) > s.pxPerMs * 1e-6
    const stale = sourceChanged || s.pxPerMs === 0 || zoomed || f.mainSize !== s.mainSize || f.dir !== s.dir ||
      f.orientation !== s.orientation || f.start < s.start || f.end > s.end
    if (stale) {
      const range = f.end - f.start
      const margin = zoomed ? 0.1 : 0.75
      s.start = f.start - range * margin
      s.end = f.end + range * margin
      s.center = f.center
      s.pxPerMs = f.pxPerMs
      s.mainSize = f.mainSize
      s.dir = f.dir
      s.orientation = f.orientation
      // Stops for a little more than the layout, so pans and small zooms reuse them (the sky's only while it shows).
      if (s.start < s.cache.from || s.end > s.cache.to || (fade > 0 && s.cache.stops === null)) {
        const extra = Math.max(range, DAY)
        s.cache.from = s.start - extra
        s.cache.to = s.end + extra
        s.cache.stops = fade > 0 ? stopsFor(mode, loc, s.cache.from, s.cache.to) : null
        s.cache.runs = runsBetween(work, loc, s.cache.from - RUNS_EXTRA_MS, s.cache.to + RUNS_EXTRA_MS)
      }
      const x = (t: number) => s.mainSize / 2 + s.dir * (t - s.center) * s.pxPerMs
      const a = x(s.dir === 1 ? s.start : s.end)
      const len = Math.abs(x(s.end) - x(s.start))
      const horizontal = f.orientation === 'horizontal'
      const place = (el: HTMLElement, stops: readonly ColorStop[]) => {
        el.style.background = stops.length < 2 ? 'none' : gradient(stops, t => x(t) - a, s.start, s.end, s.dir === -1, horizontal)
        el.style.left = horizontal ? `${a}px` : '0'
        el.style.top = horizontal ? '0' : `${a}px`
        el.style.width = horizontal ? `${len}px` : '100%'
        el.style.height = horizontal ? '100%' : `${len}px`
      }
      if (fade > 0) {
        const all = s.cache.stops ?? []
        place(band, drainStops(dayPx < SIMPLE_DAY_PX ? all.filter(st => SIMPLE_KEYS.has(st.key)) : all, s.cache.runs))
      }
      if (flatFade > 0) place(flat, flatStops(s.cache.runs, f.pxPerMs))
    }
    const moved = translateMain(f.orientation, s.dir * (s.center - f.center) * f.pxPerMs)
    band.style.transform = moved
    flat.style.transform = moved
  })

  return (
    <div className="tl-sky" aria-hidden>
      <div ref={flatRef} className="tl-sky__band" />
      <div ref={bandRef} className="tl-sky__band" />
    </div>
  )
}
