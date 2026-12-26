// Repeats every N minutes or hours, and series ends (untilTs, "after N times").
import { describe, expect, it } from 'vitest'
import type { SeriesRecord } from './series.ts'
import {
  OCCURRENCE_KEY, clockKey, countOccurrences, describeRepeat, describeRepeatShort, endsText, firstSlotTs, nextOccurrence, nthOccurrenceTs,
  occurrenceTs, occurrencesBetween, occursAheadBefore, occursOn, parseVirtualId, planOccurrences, refreshOccurrence, sanitizeGroups, sanitizeRepeat,
  slotKey, splitSeries, SUBDAILY_MAX_STORED, virtualId, virtualOccurrences,
} from './series.ts'
import { DAY, HOUR, MINUTE } from './time.ts'
import { wallToEpoch } from './zones.ts'

const LA = 'America/Los_Angeles'
const la = (y: number, mo: number, d: number, h = 0, mi = 0) => wallToEpoch(y, mo, d, h, mi, 0, 0, LA)
const series = (o: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 'g', kind: 'series', ownName: 'Chime', time: '10:00', zone: LA, repeat: { kind: 'minutes', every: 120, end: '22:00' }, alarms: [0], from: '2026-12-10', ...o,
})
const all = (s: SeriesRecord, from: number, to: number, max?: number) => [...occurrencesBetween(s, from, to, max)]
let n = 0
const ids = { instant: () => `i${++n}`, alarm: () => `a${++n}` }

describe('windowed minutes repeats', () => {
  it('every 2 hours from 10a to 10p: seven slots a day on the wall clock', () => {
    const got = all(series(), la(2026, 12, 10), la(2026, 12, 11) - 1)
    expect(got.map(o => o.key)).toEqual(['10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'].map(t => `2026-12-10T${t}`))
    expect(got.map(o => o.ts)).toEqual([10, 12, 14, 16, 18, 20, 22].map(h => la(2026, 12, 10, h)))
  })
  it('weekdays only', () => {
    // Fri Dec 11 2026 … Mon Dec 14.
    const s = series({ repeat: { kind: 'minutes', every: 720, end: '22:00', days: [1, 2, 3, 4, 5] } })
    const keys = all(s, la(2026, 12, 11), la(2026, 12, 15)).map(o => o.key)
    expect(keys).toEqual(['2026-12-11T10:00', '2026-12-11T22:00', '2026-12-14T10:00', '2026-12-14T22:00'])
    expect(occursOn(s, '2026-12-12T10:00')).toBe(false)
    expect(occursOn(s, '2026-12-14T22:00')).toBe(true)
  })
  it('keeps wall times across both DST days and never doubles a skipped slot', () => {
    // Spring forward 2026-03-08 2:00a → 3:00a: 2:30a doesn't exist; 3:30a is a slot of its own.
    const spring = series({ time: '00:30', from: '2026-03-01', repeat: { kind: 'minutes', every: 60, end: '05:30' } })
    const day = all(spring, la(2026, 3, 8), la(2026, 3, 9) - 1)
    expect(new Set(day.map(o => o.ts)).size).toBe(day.length)
    expect(day.map(o => clockKey(o.ts, LA))).toEqual(['00:30', '01:30', '03:30', '04:30', '05:30'])
    // Fall back 2026-11-01: wall times stay put.
    const fall = series({ time: '09:00', from: '2026-10-01', repeat: { kind: 'minutes', every: 180, end: '21:00' } })
    expect(all(fall, la(2026, 11, 1), la(2026, 11, 2) - 1).map(o => clockKey(o.ts, LA))).toEqual(['09:00', '12:00', '15:00', '18:00', '21:00'])
  })
  it('slots off the rule do not occur', () => {
    expect(occursOn(series(), '2026-12-10T11:00')).toBe(false)
    expect(occursOn(series(), '2026-12-10T12:00')).toBe(true)
    expect(occursOn(series(), '2026-12-10')).toBe(false)
  })
})

describe('continuous minutes repeats', () => {
  it('every 20 minutes from its first one, around the clock', () => {
    const s = series({ time: '14:03', repeat: { kind: 'minutes', every: 20 } })
    const got = all(s, la(2026, 12, 10), la(2026, 12, 10, 15, 0))
    expect(got.map(o => o.key)).toEqual(['2026-12-10T14:03', '2026-12-10T14:23', '2026-12-10T14:43'])
    expect(nextOccurrence(s, la(2026, 12, 11, 23, 50))?.date).toBe('2026-12-12T00:03')
  })
  it('stays 20 real minutes apart across a fall-back night, with unique, sorted keys', () => {
    const s = series({ time: '00:00', from: '2026-10-31', repeat: { kind: 'minutes', every: 20 } })
    const got = all(s, la(2026, 11, 1, 0, 30), la(2026, 11, 1, 3, 0))
    for (let k = 1; k < got.length; k++) expect(got[k].ts - got[k - 1].ts).toBe(20 * MINUTE)
    const keys = got.map(o => o.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect([...keys].sort()).toEqual(keys)
    expect(keys).toContain('2026-11-01T01~20')
    for (const o of got) {
      expect(OCCURRENCE_KEY.test(o.key)).toBe(true)
      expect(occurrenceTs(s, o.key)).toBe(o.ts)
      expect(occursOn(s, o.key)).toBe(true)
    }
  })
  it('jumps straight to the slot it needs (never walks from its start)', () => {
    const s = series({ time: '00:00', from: '2000-01-01', repeat: { kind: 'minutes', every: 1 } })
    const t0 = performance.now()
    const got = all(s, la(2026, 12, 10, 9, 30), Infinity, 3)
    expect(performance.now() - t0).toBeLessThan(50)
    expect(got.map(o => o.key)).toEqual(['2026-12-10T09:31', '2026-12-10T09:32', '2026-12-10T09:33'])
  })
  it('a slot off its beat does not occur', () => {
    const s = series({ time: '14:03', repeat: { kind: 'minutes', every: 20 } })
    expect(occursOn(s, '2026-12-10T14:13')).toBe(false)
    expect(occurrenceTs(s, '2026-12-10T14:13')).toBeNaN()
    expect(occursOn(s, '2026-12-10T13:43')).toBe(false)
  })
  it('slotKey names a wall time, the second pass of one with ~2', () => {
    expect(slotKey(la(2026, 12, 10, 14, 20), LA)).toBe('2026-12-10T14:20')
    const first = la(2026, 11, 1, 1, 20)
    expect([slotKey(first, LA), slotKey(first + HOUR, LA)]).toEqual(['2026-11-01T01:20', '2026-11-01T01~20'])
  })
})

describe('ends', () => {
  it('untilTs stops it, inclusive; until (a date) still works', () => {
    const s = series({ untilTs: la(2026, 12, 10, 14) })
    expect(all(s, la(2026, 12, 10), la(2026, 12, 12)).map(o => o.key)).toEqual(['2026-12-10T10:00', '2026-12-10T12:00', '2026-12-10T14:00'])
    expect(occursOn(s, '2026-12-10T16:00')).toBe(false)
    expect(all(series({ until: '2026-12-10' }), la(2026, 12, 10), la(2026, 12, 13))).toHaveLength(7)
    // Day kinds too.
    const daily = series({ time: '07:00', repeat: { kind: 'interval', every: 1 }, untilTs: la(2026, 12, 12, 7) })
    expect(all(daily, la(2026, 12, 10), la(2026, 12, 20)).map(o => o.key)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12'])
  })
  it('after N times is the Nth slot; counted back', () => {
    const s = series({ time: '14:00', repeat: { kind: 'minutes', every: 20 } })
    const start = firstSlotTs(s)
    const end = nthOccurrenceTs(s, 12, start)
    expect(end).toBe(start + 11 * 20 * MINUTE)
    expect(countOccurrences({ ...s, untilTs: end! }, start)).toBe(12)
    // For 4h: 13 chimes counting the first (14:00 … 18:00).
    expect(countOccurrences({ ...s, untilTs: start + 4 * HOUR }, start)).toBe(13)
    expect(countOccurrences(s, start)).toBe(Infinity)
  })
  it('reads its end', () => {
    const now = la(2026, 12, 10, 9)
    expect(endsText(series({ untilTs: la(2026, 12, 10, 14) }), now)).toBe('until 2:00p')
    expect(endsText(series({ untilTs: la(2026, 12, 12, 16) }), now)).toBe('until Dec 12 4:00p')
    expect(endsText(series({ until: '2026-12-20' }), now)).toBe('until Dec 20')
    expect(endsText(series(), now)).toBe('')
  })
})

describe('planning and virtual occurrences', () => {
  it('stores a minutes repeat 96 slots or 2 days ahead; day kinds unchanged', () => {
    const now = la(2026, 12, 10, 9)
    const every1 = series({ id: 'm1', time: '00:00', repeat: { kind: 'minutes', every: 1 } })
    expect(planOccurrences([every1], [], now, now + 14 * DAY, ids)).toHaveLength(SUBDAILY_MAX_STORED)
    const every2h = series({ id: 'h2' })
    // Dec 10 and 11 in full (from 10a; 9a now), Dec 12 none (2 days from 9a ends 9a on the 12th).
    expect(planOccurrences([every2h], [], now, now + 14 * DAY, ids)).toHaveLength(14)
    const daily = series({ id: 'd', time: '07:00', repeat: { kind: 'interval', every: 1 } })
    expect(planOccurrences([daily], [], now, now + 14 * DAY, ids)).toHaveLength(14)
  })
  it('does not make a stored slot again', () => {
    const now = la(2026, 12, 10, 9)
    const s = series()
    const made = planOccurrences([s], [], now, now + 14 * DAY, ids)
    expect(planOccurrences([s], made, now, now + 14 * DAY, ids)).toEqual([])
    expect(made[0].occurrence).toBe('2026-12-10T10:00')
  })
  it('virtual ids carry the slot and parse back', () => {
    const now = la(2026, 12, 10, 9)
    const v = virtualOccurrences([series()], [], now, now, now + 3 * HOUR)
    expect(v.map(i => i.id)).toEqual(['v:g@2026-12-10T10:00', 'v:g@2026-12-10T12:00'])
    expect(parseVirtualId(virtualId('g', '2026-11-01T01~20'))).toEqual({ seriesId: 'g', date: '2026-11-01T01~20' })
    expect(parseVirtualId('v:g@2026-12-10')).toEqual({ seriesId: 'g', date: '2026-12-10' })
  })
  it('a rule change drops the slots off the new rule and keeps the rest', () => {
    const now = la(2026, 12, 10, 9)
    const s = series({ time: '10:00', repeat: { kind: 'minutes', every: 20 } })
    const made = planOccurrences([s], [], now, now + DAY, ids)
    const next = { ...s, repeat: { kind: 'minutes' as const, every: 30 } }
    const at1020 = made.find(i => i.occurrence === '2026-12-10T10:20')!
    const at1100 = made.find(i => i.occurrence === '2026-12-10T11:00')!
    expect(refreshOccurrence(next, at1020, now, () => 'x')).toBeNull()
    expect(refreshOccurrence(next, at1100, now, () => 'x')?.tsEpochMs).toBe(la(2026, 12, 10, 11))
  })
  it('occursAheadBefore compares slots', () => {
    const now = la(2026, 12, 10, 11)
    expect(occursAheadBefore(series(), '2026-12-10T14:00', now)).toBe(true)
    expect(occursAheadBefore(series(), '2026-12-10T12:00', now)).toBe(false)
  })
  it('splits at a slot: the old part ends just before it, the new one starts there', () => {
    const s = series()
    const [old, next] = splitSeries(s, '2026-12-10T14:00', { ownName: 'New' }, 'g2')
    expect(old.untilTs).toBe(la(2026, 12, 10, 14) - 1)
    expect(next).toMatchObject({ id: 'g2', ownName: 'New', from: '2026-12-10', time: '10:00', fromTs: la(2026, 12, 10, 14) })
    expect(all(old, la(2026, 12, 10), la(2026, 12, 11)).map(o => o.key)).toEqual(['2026-12-10T10:00', '2026-12-10T12:00'])
    expect(all(next, la(2026, 12, 10), la(2026, 12, 10, 18)).map(o => o.key)).toEqual(['2026-12-10T14:00', '2026-12-10T16:00', '2026-12-10T18:00'])
    const c = series({ repeat: { kind: 'minutes', every: 20 } })
    const [, c2] = splitSeries(c, '2026-12-10T11:00', {}, 'c2')
    expect(c2.time).toBe('11:00')
    expect(nextOccurrence(c2, la(2026, 12, 10, 9))?.date).toBe('2026-12-10T11:00')
  })
})

describe('storage and words', () => {
  it('sanitizes the new shapes', () => {
    expect(sanitizeRepeat({ kind: 'minutes', every: 20 })).toEqual({ kind: 'minutes', every: 20 })
    expect(sanitizeRepeat({ kind: 'minutes', every: 120, end: '22:00', days: [1, 2, 9] })).toEqual({ kind: 'minutes', every: 120, end: '22:00', days: [1, 2] })
    expect(sanitizeRepeat({ kind: 'minutes', every: 0 })).toBeNull()
    expect(sanitizeRepeat({ kind: 'minutes', every: 1441 })).toBeNull()
    const [g] = sanitizeGroups([{ ...series(), time: '23:00', untilTs: 5, fromTs: 2, skips: ['2026-12-10T12:00', 'junk'] }], LA)
    expect(g.repeat).toEqual({ kind: 'minutes', every: 120 })
    expect(g).toMatchObject({ untilTs: 5, fromTs: 2, skips: ['2026-12-10T12:00'] })
    const [withSun] = sanitizeGroups([{ ...series(), sun: { event: 'sunset', lat: 34, lon: -118 } }], LA)
    expect(withSun.sun).toBeUndefined()
  })
  it('describes them', () => {
    const w = (o: Partial<SeriesRecord['repeat'] & { kind: 'minutes' }>) => ({ kind: 'minutes' as const, every: 120, ...o })
    expect(describeRepeat(w({ every: 20 }))).toBe('Every 20 min')
    expect(describeRepeat(w({ end: '22:00' }), undefined, '10:00')).toBe('Every 2 hours, 10:00a–10:00p')
    expect(describeRepeat(w({ end: '22:00', days: [1, 2, 3, 4, 5] }), undefined, '10:00')).toBe('Every 2 hours, 10:00a–10:00p, weekdays')
    expect(describeRepeat(w({ every: 60 }))).toBe('Hourly')
    expect(describeRepeat(w({ every: 1 }))).toBe('Every minute')
    expect(describeRepeatShort(w({ every: 20 }))).toBe('20m')
    expect(describeRepeatShort(w({ end: '22:00' }), '10:00')).toBe('2h 10a–10p')
    expect(describeRepeatShort(w({ end: '22:00', days: [1, 2, 3, 4, 5] }), '10:00')).toBe('2h 10a–10p Wkdays')
    expect(describeRepeatShort(w({ every: 60 }))).toBe('Hourly')
  })
})
