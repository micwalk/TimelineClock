// Repeats every N minutes or hours, and series ends (untilTs, "after N times").
import { describe, expect, it } from 'vitest'
import type { SeriesRecord } from './series.ts'
import {
  OCCURRENCE_KEY, clockKey, countOccurrences, describeRepeat, describeRepeatShort, endsText, firstSlotTs, nextOccurrence, nthOccurrenceTs,
  occurrenceTs, occurrencesBetween, occursAheadBefore, occursOn, parseVirtualId, planOccurrences, refreshOccurrence, restartAfterDone, sanitizeGroups, sanitizeRepeat,
  slotKey, splitSeries, SUBDAILY_MAX_STORED, virtualId, virtualOccurrences,
} from './series.ts'
import { DAY, HOUR, MINUTE } from './time.ts'
import { wallToEpoch } from './zones.ts'

const LA = 'America/Los_Angeles'
const la = (y: number, mo: number, d: number, h = 0, mi = 0) => wallToEpoch(y, mo, d, h, mi, 0, 0, LA)
const series = (o: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 'g', kind: 'series', ownName: 'Chime', time: '10:00', zone: LA, repeat: { kind: 'minutes', every: 120, quiet: [{ from: '22:00', to: '10:00' }] }, alarms: [0], from: '2026-12-10', ...o,
})
const all = (s: SeriesRecord, from: number, to: number, max?: number) => [...occurrencesBetween(s, from, to, max)]
let n = 0
const ids = { instant: () => `i${++n}`, alarm: () => `a${++n}` }

describe('minutes repeats with quiet hours', () => {
  it('every 2 hours from 10a to 10p: seven slots a day on the wall clock', () => {
    const got = all(series(), la(2026, 12, 10), la(2026, 12, 11) - 1)
    expect(got.map(o => o.key)).toEqual(['10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'].map(t => `2026-12-10T${t}`))
    expect(got.map(o => o.ts)).toEqual([10, 12, 14, 16, 18, 20, 22].map(h => la(2026, 12, 10, h)))
  })
  it('weekdays only', () => {
    // Fri Dec 11 2026 … Mon Dec 14.
    const s = series({ repeat: { kind: 'minutes', every: 720, quiet: [{ from: '22:00', to: '10:00' }], days: [1, 2, 3, 4, 5] } })
    const keys = all(s, la(2026, 12, 11), la(2026, 12, 15)).map(o => o.key)
    expect(keys).toEqual(['2026-12-11T10:00', '2026-12-11T22:00', '2026-12-14T10:00', '2026-12-14T22:00'])
    expect(occursOn(s, '2026-12-12T10:00')).toBe(false)
    expect(occursOn(s, '2026-12-14T22:00')).toBe(true)
  })
  it('keeps wall times across both DST days and never doubles a skipped slot', () => {
    // Spring forward 2026-03-08 2:00a → 3:00a: 2:30a doesn't exist; 3:30a is a slot of its own.
    const spring = series({ time: '00:30', from: '2026-03-01', repeat: { kind: 'minutes', every: 60, quiet: [{ from: '05:30', to: '00:30' }] } })
    const day = all(spring, la(2026, 3, 8), la(2026, 3, 9) - 1)
    expect(new Set(day.map(o => o.ts)).size).toBe(day.length)
    expect(day.map(o => clockKey(o.ts, LA))).toEqual(['00:30', '01:30', '03:30', '04:30', '05:30'])
    // Fall back 2026-11-01: wall times stay put.
    const fall = series({ time: '09:00', from: '2026-10-01', repeat: { kind: 'minutes', every: 180, quiet: [{ from: '21:00', to: '09:00' }] } })
    expect(all(fall, la(2026, 11, 1), la(2026, 11, 2) - 1).map(o => clockKey(o.ts, LA))).toEqual(['09:00', '12:00', '15:00', '18:00', '21:00'])
  })
  it('over midnight: every 3 hours, not 2a–8a, rings from 8a to 2a and waits for 8a', () => {
    const s = series({ time: '08:00', repeat: { kind: 'minutes', every: 180, quiet: [{ from: '02:00', to: '08:00' }] } })
    const got = all(s, la(2026, 12, 12, 7), la(2026, 12, 13, 12))
    expect(got.map(o => o.key)).toEqual(['12T08:00', '12T11:00', '12T14:00', '12T17:00', '12T20:00', '12T23:00', '13T02:00', '13T08:00', '13T11:00'].map(k => `2026-12-${k}`))
    // Only Fridays: the one at 2a on Saturday is Friday's.
    const fri = { ...s, repeat: { ...s.repeat, days: [5] } as SeriesRecord['repeat'] }
    expect(all(fri, la(2026, 12, 10), la(2026, 12, 17)).map(o => o.key).at(-1)).toBe('2026-12-12T02:00')
    expect(occursOn(fri, '2026-12-12T02:00')).toBe(true)
    expect(occursOn(fri, '2026-12-11T02:00')).toBe(false)
  })
  it('begun off their grid, the first day goes on from the first one; one put in quiet hours stays', () => {
    const every3 = { kind: 'minutes' as const, every: 180, quiet: [{ from: '02:00', to: '08:00' }] }
    expect(all(series({ time: '21:40', repeat: every3 }), la(2026, 12, 10), la(2026, 12, 11, 12)).map(o => o.key))
      .toEqual(['10T21:40', '11T00:40', '11T08:00', '11T11:00'].map(k => `2026-12-${k}`))
    expect(all(series({ time: '03:00', repeat: every3 }), la(2026, 12, 10), la(2026, 12, 10, 12)).map(o => o.key))
      .toEqual(['10T03:00', '10T08:00', '10T11:00'].map(k => `2026-12-${k}`))
  })
  it('an interval longer than the quiet hours keeps its gap past them; several quiet hours join up', () => {
    const s = series({ time: '08:00', repeat: { kind: 'minutes', every: 540, quiet: [{ from: '02:00', to: '08:00' }] } })
    expect(all(s, la(2026, 12, 10), la(2026, 12, 11, 12)).map(o => o.key)).toEqual(['10T08:00', '10T17:00', '11T02:00', '11T11:00'].map(k => `2026-12-${k}`))
    const two = series({ time: '18:00', repeat: { kind: 'minutes', every: 60, quiet: [{ from: '23:00', to: '07:00' }, { from: '06:30', to: '17:00' }] } })
    expect(all(two, la(2026, 12, 11), la(2026, 12, 12)).map(o => clockKey(o.ts, LA))).toEqual(['17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00'])
  })
  it('jumping ahead gives the same times as going there one by one', () => {
    for (const [every, from, to] of [[180, '02:00', '08:00'], [45, '13:00', '13:30'], [420, '23:00', '05:00'], [7, '12:00', '12:05'], [1440, '02:00', '08:00'], [90, '22:15', '06:50']] as const) {
      // Across the clocks going back (Nov 1).
      const s = series({ time: '09:20', from: '2026-10-20', repeat: { kind: 'minutes', every, quiet: [{ from, to }] } })
      const whole = all(s, 0, la(2026, 11, 8))
      expect(whole.length).toBeGreaterThan(15)
      for (const at of [la(2026, 10, 25, 1, 30), la(2026, 11, 1, 1, 30), la(2026, 11, 1, 23), la(2026, 11, 5, 13, 10)]) {
        expect(all(s, at, la(2026, 11, 8))).toEqual(whole.filter(o => o.ts > at))
      }
      for (const o of whole) expect(occurrenceTs(s, o.key)).toBe(o.ts)
    }
  })
  it('years on, straight there', () => {
    for (const quiet of [[{ from: '02:00', to: '08:00' }], [{ from: '13:00', to: '13:20' }]]) {
      const s = series({ time: '00:00', from: '2016-01-01', repeat: { kind: 'minutes', every: 30, quiet } })
      // Quiet hours shorter than the interval are walked through once.
      const first = all(s, la(2026, 12, 10, 9), Infinity, 3)
      const t0 = performance.now()
      for (let k = 0; k < 20; k++) expect(all(s, la(2026, 12, 10, 9), Infinity, 3)).toEqual(first)
      expect(performance.now() - t0).toBeLessThan(250)
    }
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
    expect(parseVirtualId(`${virtualId('g', '2026-11-01T01~20')}~`)).toEqual({ seriesId: 'g', date: '2026-11-01T01~20' })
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
    expect(next).toMatchObject({ id: 'g2', ownName: 'New', from: '2026-12-10', time: '14:00' })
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
    // A window stored before quiet hours: quiet from its end to its start, over midnight or not.
    expect(sanitizeRepeat({ kind: 'minutes', every: 120, end: '22:00', days: [1, 2, 9] }, '10:00')).toEqual({ kind: 'minutes', every: 120, quiet: [{ from: '22:00', to: '10:00' }], days: [1, 2] })
    expect(sanitizeRepeat({ kind: 'minutes', every: 120, quiet: [{ from: '02:00', to: '08:00' }, { from: '9', to: '10:00' }, { from: '09:00', to: '09:00' }] })).toEqual({ kind: 'minutes', every: 120, quiet: [{ from: '02:00', to: '08:00' }] })
    // Quiet all day long: none.
    expect(sanitizeRepeat({ kind: 'minutes', every: 120, quiet: [{ from: '02:00', to: '14:00' }, { from: '14:00', to: '02:00' }] })).toEqual({ kind: 'minutes', every: 120 })
    expect(sanitizeRepeat({ kind: 'minutes', every: 0 })).toBeNull()
    expect(sanitizeRepeat({ kind: 'minutes', every: 1441 })).toBeNull()
    const [g] = sanitizeGroups([{ ...series(), time: '23:00', repeat: { kind: 'minutes', every: 120, end: '23:00' }, untilTs: 5, fromTs: 2, skips: ['2026-12-10T12:00', 'junk'] }], LA)
    expect(g.repeat).toEqual({ kind: 'minutes', every: 120 })
    expect(g).toMatchObject({ untilTs: 5, fromTs: 2, skips: ['2026-12-10T12:00'] })
    const [withSun] = sanitizeGroups([{ ...series(), sun: { event: 'sunset', lat: 34, lon: -118 } }], LA)
    expect(withSun.sun).toBeUndefined()
  })
  it('describes them', () => {
    const w = (o: Partial<SeriesRecord['repeat'] & { kind: 'minutes' }>) => ({ kind: 'minutes' as const, every: 120, ...o })
    expect(describeRepeat(w({ every: 20 }))).toBe('Every 20 min')
    expect(describeRepeat(w({ quiet: [{ from: '22:00', to: '10:00' }] }))).toBe('Every 2 hours, not 10:00p–10:00a')
    expect(describeRepeat(w({ quiet: [{ from: '22:00', to: '10:00' }], days: [1, 2, 3, 4, 5] }))).toBe('Every 2 hours, not 10:00p–10:00a, weekdays')
    expect(describeRepeat(w({ every: 60 }))).toBe('Hourly')
    expect(describeRepeat(w({ every: 1 }))).toBe('Every minute')
    expect(describeRepeatShort(w({ every: 20 }))).toBe('20m')
    expect(describeRepeatShort(w({ quiet: [{ from: '22:00', to: '10:00' }] }))).toBe('2h not 10p–10a')
    expect(describeRepeatShort(w({ quiet: [{ from: '22:00', to: '10:00' }], days: [1, 2, 3, 4, 5] }))).toBe('2h not 10p–10a Wkdays')
    expect(describeRepeatShort(w({ every: 60 }))).toBe('Hourly')
  })
})

describe('counted from done, in the hour the clocks go back', () => {
  // Nov 1 2026: 1:00a to 2:00a comes twice in Los Angeles.
  const first = la(2026, 11, 1, 1)
  const next = (done: number, every: number) => nextOccurrence(restartAfterDone(series({ repeat: { kind: 'minutes', every } }), done), done)!
  it('the gap is as long as ever: never an hour early, ringing as soon as it was done', () => {
    for (const every of [10, 30, 60, 90, 180]) for (let m = -60; m <= 150; m += 10) expect(next(first + m * MINUTE, every).ts).toBe(first + (m + every) * MINUTE)
  })
  it('and the ones after it keep the beat', () => {
    const s = restartAfterDone(series({ repeat: { kind: 'minutes', every: 30 } }), first + 40 * MINUTE)
    expect(all(s, first + 41 * MINUTE, first + 170 * MINUTE).map(o => (o.ts - first) / MINUTE)).toEqual([70, 100, 130, 160])
  })
})
