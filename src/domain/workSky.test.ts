import { describe, expect, it } from 'vitest'
import { drainStops, flatStops, layerRuns, runWeight, skyRuns, sunsetToSunset, toneCss } from './workSky.ts'
import { fixedSkyStops, sunEventOnDay } from './sun.ts'
import { DAY, HOUR, MINUTE } from './time.ts'

const at = (d: number, h = 0, m = 0) => new Date(2026, 2, d, h, m).getTime()
/** March 2, 2026 is a Monday. */
const day = (d: number, from = 9, to = 17) => ({ start: at(d, from), end: at(d, to) })
const week = (monday: number) => [0, 1, 2, 3, 4].map(k => day(monday + k))
const runs = (blocks: { start: number; end: number }[], color = '#a4623a') => skyRuns(blocks, color, null, 'x')

describe('skyRuns', () => {
  it('runs from the sunset before Monday to the sunset after Friday, evenings and all', () => {
    const [run, ...more] = runs(week(2))
    expect(more).toEqual([])
    expect(run).toMatchObject({ start: at(1, 18), full: at(1, 22), end: at(6, 18), lift: at(6, 18, 30) })
  })
  it('leaves the weekend, and a day off, alone', () => {
    expect(runs([...week(2), ...week(9)]).map(r => [r.start, r.end])).toEqual([[at(1, 18), at(6, 18)], [at(8, 18), at(13, 18)]])
    expect(runs(week(2).filter((_, k) => k !== 2)).map(r => [r.start, r.end])).toEqual([[at(1, 18), at(3, 18)], [at(4, 18), at(6, 18)]])
  })
  it('a Monday off makes the weekend three days', () => {
    const [a, b] = runs([...week(2), ...week(9).slice(1)])
    expect(b.start - a.end).toBe(at(9, 18) - at(6, 18))
  })
  it('never ends before the work does, and a night shift ends with it', () => {
    expect(sunsetToSunset(day(2, 12, 21), null)).toEqual({ start: at(1, 18), end: at(2, 21) })
    expect(sunsetToSunset({ start: at(2, 22), end: at(3, 6) }, null)).toEqual({ start: at(2, 18), end: at(3, 6) })
  })
  it('uses the sun’s own sunset where it is known', () => {
    const la = { lat: 34.05, lon: -118.24 }
    expect(sunsetToSunset(day(2), la).end).toBe(Math.max(at(2, 17), sunEventOnDay(at(2, 12), la, 'sunset')!))
  })
  it('creeps in and lifts', () => {
    const [r] = runs(week(2))
    expect([at(1, 17), at(1, 20), at(4), at(6, 18, 15), at(6, 19)].map(t => runWeight(r, t))).toEqual([0, 0.5, 1, 0.5, 0])
  })
})

it('layerRuns: the first colour shows where two overlap', () => {
  const out = layerRuns([runs([day(3)], '#111111'), runs(week(2), '#222222')])
  expect(out.map(r => r.color)).toEqual(['#222222', '#111111', '#222222'])
  for (let i = 1; i < out.length; i++) expect(out[i].start).toBeGreaterThanOrEqual(out[i - 1].end)
})

describe('drainStops', () => {
  const stops = fixedSkyStops(at(1), at(9))
  it('leaves the sky alone with no work, and on the weekend', () => {
    expect(drainStops(stops, []).every(s => /^var\(--sky-\w+\)$/.test(s.css))).toBe(true)
    const saturday = drainStops(stops, runs(week(2))).filter(s => s.t > at(7) && s.t < at(8, 17))
    expect(saturday.length).toBeGreaterThan(3)
    expect(saturday.every(s => /^var\(--sky-\w+\)$/.test(s.css))).toBe(true)
  })
  it('colours work days, evenings and nights, in order', () => {
    const out = drainStops(stops, runs(week(2)))
    expect(out.filter(s => s.t >= at(1, 22) && s.t <= at(6, 18)).every(s => s.css.includes('rgb('))).toBe(true)
    expect(out.every((s, i) => i === 0 || s.t > out[i - 1].t)).toBe(true)
  })
})

describe('flatStops', () => {
  const weeks = runs([...week(2), ...week(9), ...week(23)])
  const at1 = (dayPx: number) => flatStops(weeks, dayPx / DAY)
  it('shows weekends free while they are wide enough, then only the week off', () => {
    const free = (dayPx: number) => at1(dayPx).filter(s => s.css === 'var(--sky-free)').length
    expect(free(20)).toBe(4)
    expect(free(1.5)).toBe(2)
    expect(at1(1.5).filter(s => s.t > at(6) && s.t < at(9))).toEqual([])
  })
  it('is nothing before the first run and after the last', () => {
    const s = at1(5)
    expect([s[0].css, s[s.length - 1].css]).toEqual(['transparent', 'transparent'])
    expect(s[1]).toEqual({ t: weeks[0].full, css: toneCss('#a4623a', 'flat') })
  })
})

it('a short first block never makes the colour creep past it', () => {
  const [r] = runs([{ start: at(2, 18, 10), end: at(2, 18, 20) }])
  expect(r.full).toBe(r.start + 30 * MINUTE)
  expect(r.end).toBeLessThan(r.start + HOUR)
})
