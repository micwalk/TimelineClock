import { afterEach, describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { SeriesRecord } from './series.ts'
import {
  EVERY_DAY, LOCAL_ZONE, WEEKDAYS, WEEKENDS, anchorRepeat, clockKey, nextCandidate, sanitizeRepeat, duplicateOccurrences, dateKey, daysBetween, describeRepeat, describeRepeatShort, nextDateKey, nextOccurrence, occurrenceTs, occursOn,
  occursAheadBefore, parseVirtualId, planOccurrences, BACKFILL_MAX, backfillOccurrences, staleFills, nextOccurrence as nextOf, restartAfterDone, prevDateKey, splitSeries, refreshOccurrence, remakeable, ruleFromOccurrence, sanitizeGroups, seriesFromInstant, virtualOccurrences,
} from './series.ts'
import { DAY, MINUTE } from './time.ts'
import { setViewZone } from './zones.ts'

// Monday 2026-10-12, local time.
const at = (d: number, h = 0, m = 0) => new Date(2026, 9, d, h, m).getTime()
const series = (o: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 'g', kind: 'series', ownName: 'Wake up', time: '07:00', repeat: { kind: 'weekly', days: WEEKDAYS }, alarms: [0, 15 * MINUTE], from: '2026-10-12', ...o,
})
let n = 0
const ids = { instant: () => `i${++n}`, alarm: () => `a${++n}` }

describe('dates', () => {
  it('reads local dates and wall-clock times', () => {
    expect(dateKey(at(12, 23, 59))).toBe('2026-10-12')
    expect(clockKey(at(12, 7, 5))).toBe('07:05')
    expect(nextDateKey('2026-10-31')).toBe('2026-11-01')
    expect(daysBetween('2026-10-12', '2026-11-02')).toBe(21)
    expect(occurrenceTs(series(), '2026-10-13')).toBe(at(13, 7))
  })
})

describe('occursOn', () => {
  it('runs on its days, inside its dates, minus skipped ones', () => {
    const s = series({ until: '2026-10-23', skips: ['2026-10-14'] })
    expect(['2026-10-11', '2026-10-12', '2026-10-14', '2026-10-17', '2026-10-23', '2026-10-26'].map(d => occursOn(s, d)))
      .toEqual([false, true, false, false, true, false])
  })
  it('every N days from its first date', () => {
    const s = series({ repeat: { kind: 'interval', every: 3 } })
    expect(['2026-10-12', '2026-10-13', '2026-10-15', '2026-10-18'].map(d => occursOn(s, d))).toEqual([true, false, true, true])
  })
})

describe('nextOccurrence', () => {
  it('finds the next one after now, and none for a paused or ended series', () => {
    expect(nextOccurrence(series(), at(12, 8))).toEqual({ date: '2026-10-13', ts: at(13, 7) })
    expect(nextOccurrence(series(), at(16, 8))?.date).toBe('2026-10-19') // Friday → Monday
    expect(nextOccurrence(series({ paused: true }), at(12, 8))).toBeNull()
    expect(nextOccurrence(series({ until: '2026-10-12' }), at(12, 8))).toBeNull()
  })
})

describe('planOccurrences', () => {
  it('makes the missing occurrences from now to the horizon, with the series’ alarms', () => {
    const made = planOccurrences([series()], [], at(12, 8), at(12, 8) + 7 * DAY, ids)
    expect(made.map(i => i.occurrence)).toEqual(['2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-19'])
    expect(made[0]).toMatchObject({ tsEpochMs: at(13, 7), ownName: 'Wake up', seriesId: 'g' })
    expect(made[0].alarms?.map(a => a.offsetMs)).toEqual([0, 15 * MINUTE])
  })
  it('never makes one twice, nor back-fills the past, nor for a paused series', () => {
    const have: InstantRecord = { id: 'x', tsEpochMs: at(13, 7), ownName: 'Wake up', seriesId: 'g', occurrence: '2026-10-13' }
    expect(planOccurrences([series()], [have], at(12, 8), at(13, 23), ids)).toEqual([])
    expect(planOccurrences([series()], [], at(12, 8), at(12, 23), ids)).toEqual([]) // today's 7:00 has passed
    expect(planOccurrences([series({ paused: true })], [], at(12, 8), at(20), ids)).toEqual([])
  })
})

describe('remaking after a rule change', () => {
  it('remakes only occurrences ahead, never edited, with no alarm answered', () => {
    const now = at(13, 12)
    const list: InstantRecord[] = [
      { id: 'past', tsEpochMs: at(13, 7), ownName: '', seriesId: 'g', occurrence: '2026-10-13' },
      { id: 'plain', tsEpochMs: at(14, 7), ownName: '', seriesId: 'g', occurrence: '2026-10-14' },
      { id: 'edited', tsEpochMs: at(15, 7), ownName: '', seriesId: 'g', occurrence: '2026-10-15', seriesEdited: true },
      { id: 'answered', tsEpochMs: at(16, 7), ownName: '', seriesId: 'g', occurrence: '2026-10-16', alarms: [{ id: 'a', offsetMs: 2 * DAY, answered: 'dismissed' }] },
      { id: 'other', tsEpochMs: at(14, 7), ownName: '', seriesId: 'h', occurrence: '2026-10-14' },
    ]
    expect(remakeable(series(), list, now).map(i => i.id)).toEqual(['plain'])
  })
  it('takes the rule from an occurrence: name, time of day, alarms (not snoozes)', () => {
    const inst: InstantRecord = { id: 'i', tsEpochMs: at(14, 6, 30), ownName: 'Up!', alarms: [
      { id: 'a', offsetMs: 0 }, { id: 'b', offsetMs: 10 * MINUTE }, { id: 'c', offsetMs: -5 * MINUTE, snoozeOf: 'a' },
    ] }
    expect(ruleFromOccurrence(inst)).toEqual({ ownName: 'Up!', time: '06:30', alarms: [10 * MINUTE, 0] })
    expect(seriesFromInstant(inst, { kind: 'weekly', days: WEEKENDS }, 'g2')).toMatchObject({ id: 'g2', from: '2026-10-14', time: '06:30' })
  })
})

describe('computed occurrences (past the horizon)', () => {
  it('are computed for the window, never where an instant exists, never in the past, and are marked virtual', () => {
    const have: InstantRecord = { id: 'x', tsEpochMs: at(14, 7), ownName: 'Wake up', seriesId: 'g', occurrence: '2026-10-14' }
    const out = virtualOccurrences([series(), series({ id: 'p', paused: true })], [have], at(13, 8), at(12), at(16, 23))
    expect(out.map(i => i.occurrence)).toEqual(['2026-10-15', '2026-10-16'])
    expect(out[0]).toMatchObject({ id: 'v:g@2026-10-15', virtual: true, seriesId: 'g', tsEpochMs: at(15, 7) })
    expect(out[0].alarms?.map(a => a.offsetMs)).toEqual([0, 15 * MINUTE])
    expect(parseVirtualId(out[0].id)).toEqual({ seriesId: 'g', date: '2026-10-15' })
    expect(parseVirtualId('i_123')).toBeNull()
  })
})

describe('refreshOccurrence', () => {
  const inst: InstantRecord = { id: 'o', tsEpochMs: at(14, 7), ownName: 'Wake up', seriesId: 'g', occurrence: '2026-10-14',
    alarms: [{ id: 'keep', offsetMs: 0 }, { id: 'drop', offsetMs: 15 * MINUTE }] }
  it('takes the new time, name and alarms in place, keeping alarm ids at offsets it had', () => {
    const next = refreshOccurrence(series({ time: '06:30', ownName: 'Up', alarms: [0, 5 * MINUTE] }), inst, at(13), () => 'new')
    expect(next).toMatchObject({ id: 'o', tsEpochMs: at(14, 6, 30), ownName: 'Up', alarms: [{ id: 'keep', offsetMs: 0 }, { id: 'new', offsetMs: 5 * MINUTE }] })
  })
  it('goes when the rule no longer runs that day, the series is paused, or its new time has passed', () => {
    expect(refreshOccurrence(series({ repeat: { kind: 'weekly', days: [1] } }), inst, at(13), () => 'n')).toBeNull()
    expect(refreshOccurrence(series({ paused: true }), inst, at(13), () => 'n')).toBeNull()
    expect(refreshOccurrence(series({ time: '06:00' }), inst, at(14, 6, 30), () => 'n')).toBeNull()
  })
})

describe('describeRepeat', () => {
  it('reads like a phone alarm', () => {
    expect(describeRepeat({ kind: 'weekly', days: EVERY_DAY })).toBe('Daily')
    expect(describeRepeat({ kind: 'weekly', days: WEEKDAYS })).toBe('Weekdays')
    expect(describeRepeat({ kind: 'weekly', days: [0, 6] })).toBe('Weekends')
    expect(describeRepeat({ kind: 'weekly', days: [5, 1, 3] })).toBe('Mon, Wed, Fri')
    expect(describeRepeat({ kind: 'interval', every: 3 })).toBe('Every 3 days')
  })
  it('has a short form for tight spots', () => {
    expect(describeRepeatShort({ kind: 'weekly', days: [5, 1, 3] })).toBe('MWF')
    expect(describeRepeatShort({ kind: 'weekly', days: [2, 4] })).toBe('TuTh')
    expect(describeRepeatShort({ kind: 'weekly', days: WEEKDAYS })).toBe('Wkdays')
    expect(describeRepeatShort({ kind: 'interval', every: 3 })).toBe('Every 3d')
  })
})

describe('sanitizeGroups', () => {
  it('keeps well-formed series only', () => {
    const good = series({ until: '2026-12-01', skips: ['2026-10-14', 'bad'], paused: true })
    const out = sanitizeGroups([good, { ...good, id: 'g' }, { ...series({ id: 'h' }), time: '25:00' }, { ...series({ id: 'k' }), repeat: { kind: 'weekly', days: [] } }, 'junk'], 'America/Los_Angeles')
    expect(out).toEqual([{ ...good, zone: 'America/Los_Angeles', skips: ['2026-10-14'] }])
  })

  it('keeps a zone or local, and gives one from before zones the default', () => {
    const out = sanitizeGroups([series({ id: 'a', zone: 'America/New_York' }), series({ id: 'b', zone: 'local' }), series({ id: 'c', zone: 'Mars/Base' }), series({ id: 'd' })], 'Asia/Kolkata')
    expect(out.map(g => g.zone)).toEqual(['America/New_York', 'local', 'Asia/Kolkata', 'Asia/Kolkata'])
  })
})

describe('zones (#9)', () => {
  const LA = 'America/Los_Angeles'
  const NY = 'America/New_York'

  it("keeps a fixed zone's wall clock: 7:00 in LA is 10:00 in NY", () => {
    const t = occurrenceTs(series({ zone: LA }), '2026-12-07')
    expect(t).toBe(Date.UTC(2026, 11, 7, 15, 0))
    expect(clockKey(t, NY)).toBe('10:00')
    expect(occurrenceTs(series({ zone: NY }), '2026-12-07')).toBe(Date.UTC(2026, 11, 7, 12, 0))
  })

  it("reads dates and weekdays in the series' zone", () => {
    // 11:00p Sunday in LA is 2:00a Monday in NY: a weekday series fixed to LA skips it.
    const late = series({ zone: LA, time: '23:00' })
    expect(occursOn(late, '2026-12-06')).toBe(false)
    expect(dateKey(occurrenceTs(late, '2026-12-07'), LA)).toBe('2026-12-07')
    expect(dateKey(occurrenceTs(late, '2026-12-07'), NY)).toBe('2026-12-08')
  })

  it("plans occurrences on the zone's dates", () => {
    const now = Date.UTC(2026, 11, 7, 6, 0) // Sun Dec 6 10:00p in LA, Mon 1:00a in NY
    const made = planOccurrences([series({ zone: LA, repeat: { kind: 'interval', every: 1 }, from: '2026-12-01' })], [], now, now + 2 * DAY, ids)
    expect(made.map(i => i.occurrence)).toEqual(['2026-12-07', '2026-12-08'])
    expect(made[0].tsEpochMs).toBe(Date.UTC(2026, 11, 7, 15, 0))
  })

  it('local follows the phone', () => {
    expect(occurrenceTs(series({ zone: 'local' }), '2026-10-13')).toBe(at(13, 7))
  })

  it('a series from an instant takes the zone it is made in', () => {
    const inst = { id: 'x', tsEpochMs: Date.UTC(2026, 11, 7, 15, 0), ownName: 'Standup' }
    const s = seriesFromInstant(inst, { kind: 'weekly', days: WEEKDAYS }, 'g1', NY)
    expect(s).toMatchObject({ zone: NY, time: '10:00', from: '2026-12-07' })
    expect(seriesFromInstant(inst, { kind: 'weekly', days: WEEKDAYS }, 'g2', LA)).toMatchObject({ zone: LA, time: '07:00' })
  })
})

describe('splitting a series ("apply to all future" while earlier ones are ahead)', () => {
  it('knows whether an earlier occurrence is still ahead', () => {
    expect(occursAheadBefore(series(), '2026-10-14', at(12, 8))).toBe(true) // Tue the 13th is ahead
    expect(occursAheadBefore(series(), '2026-10-13', at(12, 8))).toBe(false) // Mon the 12th has passed
    expect(occursAheadBefore(series({ paused: true }), '2026-10-14', at(12, 8))).toBe(false)
  })

  it('ends the old part the day before; the new part runs from that date with the new rule', () => {
    const s = series({ skips: ['2026-10-13', '2026-10-20'], until: '2026-12-31' })
    const [old, next] = splitSeries(s, '2026-10-15', { ownName: 'Up', time: '06:30', alarms: [0] }, 'g2')
    expect(prevDateKey('2026-11-01')).toBe('2026-10-31')
    expect(old).toMatchObject({ id: 'g', ownName: 'Wake up', time: '07:00', until: '2026-10-14', skips: ['2026-10-13'] })
    expect(next).toMatchObject({ id: 'g2', ownName: 'Up', time: '06:30', alarms: [0], from: '2026-10-15', until: '2026-12-31', skips: ['2026-10-20'] })
    expect(occursOn(next, '2026-10-14')).toBe(false)
    expect(occursOn(next, '2026-10-16')).toBe(true)
  })
})

describe('duplicateOccurrences', () => {
  it('drops spare untouched copies of a series date, keeping the edited one', () => {
    const occ = (id: string, o: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: at(13, 7), ownName: 'x', seriesId: 'g', occurrence: '2026-10-13', ...o })
    expect(duplicateOccurrences([occ('a'), occ('b', { seriesEdited: true }), occ('c'), occ('d', { occurrence: '2026-10-14' })])).toEqual(['a', 'c'])
    expect(duplicateOccurrences([occ('a', { alarms: [{ id: 'r', offsetMs: 0, answered: 'dismissed' }] }), occ('b', { seriesEdited: true })])).toEqual([])
  })
})

describe('sound', () => {
  it('gives every occurrence the series sound, and reads it back from one', () => {
    const s = series({ sound: 'tone3' })
    const inst = newOccurrenceFor(s)
    expect(inst.alarms?.every(a => a.sound === 'tone3')).toBe(true)
    expect(virtualOccurrences([s], [], at(12), at(26), at(26) + DAY)[0].alarms?.every(a => a.sound === 'tone3')).toBe(true)
    expect(refreshOccurrence(series({ sound: 'chime' }), inst, at(12), () => 'n')?.alarms?.every(a => a.sound === 'chime')).toBe(true)
    expect(ruleFromOccurrence(inst).sound).toBe('tone3')
    expect(ruleFromOccurrence({ ...inst, alarms: [] }).sound).toBeUndefined()
  })

  it('keeps a known sound from storage, drops others', () => {
    expect(sanitizeGroups([{ ...series(), sound: 'chime' }])[0].sound).toBe('chime')
    expect(sanitizeGroups([{ ...series(), sound: 'loud' }])[0].sound).toBeUndefined()
  })
})

function newOccurrenceFor(s: SeriesRecord): InstantRecord {
  return planOccurrences([s], [], at(12), at(20), ids)[0]
}

describe('“wherever I am” follows the app’s current zone, not the phone’s', () => {
  afterEach(() => setViewZone(null))

  it('rings on the clock of the zone the timeline reads in; a fixed one keeps its zone', () => {
    const local = { time: '07:00', zone: LOCAL_ZONE }
    const fixed = { time: '07:00', zone: 'America/Los_Angeles' }
    setViewZone('America/New_York')
    expect(occurrenceTs(local, '2026-12-05')).toBe(Date.UTC(2026, 11, 5, 12))
    expect(occurrenceTs(fixed, '2026-12-05')).toBe(Date.UTC(2026, 11, 5, 15))
    setViewZone('Asia/Kolkata')
    expect(occurrenceTs(local, '2026-12-05')).toBe(Date.UTC(2026, 11, 5, 1, 30))
    expect(dateKey(Date.UTC(2026, 11, 5, 20))).toBe('2026-12-06')
  })
})

// Owner 2026-12-03: monthly, yearly and every-N-weeks (alternating) cadences.
describe('monthly, yearly and alternating weeks', () => {
  const on = (s: SeriesRecord, dates: string[]) => dates.map(d => occursOn(s, d))
  it('every other week on its days, counted from its anchor (Mon 2026-10-12)', () => {
    const s = series({ repeat: { kind: 'weekly', days: [1, 4], every: 2 } })
    expect(on(s, ['2026-10-12', '2026-10-15', '2026-10-19', '2026-10-22', '2026-10-26', '2026-10-29'])).toEqual([true, true, false, false, true, true])
    // An anchor in the off week moves the phase.
    const t = series({ repeat: { kind: 'weekly', days: [1], every: 2, anchor: '2026-10-21' } })
    expect(on(t, ['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02'])).toEqual([false, true, false, true])
  })
  it('monthly on its day; a shorter month runs on its last day', () => {
    const s = series({ from: '2026-10-31', repeat: { kind: 'monthly', day: 31 } })
    expect(on(s, ['2026-10-31', '2026-11-30', '2026-11-29', '2026-12-31', '2027-02-28', '2027-01-31'])).toEqual([true, true, false, true, true, true])
    // Its day left to its first date.
    expect(occursOn(series({ from: '2026-10-15', repeat: { kind: 'monthly' } }), '2026-12-15')).toBe(true)
    // Every 3 months.
    const q = series({ repeat: { kind: 'monthly', day: 12, every: 3 } })
    expect(on(q, ['2026-10-12', '2026-11-12', '2027-01-12', '2027-04-12'])).toEqual([true, false, true, true])
  })
  it('yearly on its date; Feb 29 is Feb 28 in other years', () => {
    const s = series({ from: '2028-02-29', repeat: { kind: 'yearly', month: 2, day: 29 } })
    expect(on(s, ['2028-02-29', '2029-02-28', '2029-03-01', '2032-02-29', '2032-02-28'])).toEqual([true, true, false, true, false])
    const b = series({ repeat: { kind: 'yearly', month: 10, day: 12, every: 2 } })
    expect(on(b, ['2026-10-12', '2027-10-12', '2028-10-12'])).toEqual([true, false, true])
  })
  it('finds the next one months or years ahead, jumping between its days', () => {
    const y = series({ repeat: { kind: 'yearly', month: 10, day: 12, every: 5 } })
    expect(nextOccurrence(y, at(12, 8))?.date).toBe('2031-10-12')
    const m = series({ repeat: { kind: 'monthly', day: 5 } })
    expect(nextOccurrence(m, at(12, 8))?.date).toBe('2026-11-05')
    expect(nextCandidate(m, '2026-10-12')).toBe('2026-11-05')
    expect(nextCandidate(m, '2026-10-01')).toBe('2026-10-05')
    const v = virtualOccurrences([m], [], at(12), at(12), at(12) + 400 * DAY)
    expect(v.map(i => i.occurrence)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05', '2027-05-05', '2027-06-05', '2027-07-05', '2027-08-05', '2027-09-05', '2027-10-05', '2027-11-05'])
  })
  it('anchors a picked repeat on the date it repeats from', () => {
    expect(anchorRepeat({ kind: 'monthly' }, '2026-12-03')).toEqual({ kind: 'monthly', day: 3 })
    expect(anchorRepeat({ kind: 'yearly', every: 2 }, '2026-12-03')).toEqual({ kind: 'yearly', month: 12, day: 3, every: 2, anchor: '2026-12-03' })
    // Thu 2026-12-03: "every other week" typed with no days takes Thursday.
    expect(anchorRepeat({ kind: 'weekly', days: [], every: 2 }, '2026-12-03')).toEqual({ kind: 'weekly', days: [4], every: 2, anchor: '2026-12-03' })
    expect(anchorRepeat({ kind: 'weekly', days: WEEKDAYS }, '2026-12-03')).toEqual({ kind: 'weekly', days: WEEKDAYS })
    expect(anchorRepeat({ kind: 'interval', every: 3 }, '2026-12-03')).toEqual({ kind: 'interval', every: 3, anchor: '2026-12-03' })
  })
  it('reads them in words', () => {
    expect(describeRepeat({ kind: 'weekly', days: [1, 4], every: 2 })).toBe('Every 2 weeks: Mon, Thu')
    expect(describeRepeat({ kind: 'monthly', day: 3 })).toBe('Monthly on the 3rd')
    expect(describeRepeat({ kind: 'monthly' }, '2026-10-22')).toBe('Monthly on the 22nd')
    expect(describeRepeat({ kind: 'monthly', day: 11, every: 3 })).toBe('Every 3 months on the 11th')
    expect(describeRepeat({ kind: 'yearly', month: 12, day: 3 })).toBe('Yearly on Dec 3')
    expect(describeRepeatShort({ kind: 'weekly', days: [1, 4], every: 2 })).toBe('2wk MTh')
    expect(describeRepeatShort({ kind: 'monthly', day: 3 })).toBe('Monthly')
  })
  it('keeps them through storage, dropping what is out of range', () => {
    expect(sanitizeRepeat({ kind: 'weekly', days: [1], every: 2, anchor: '2026-10-12' })).toEqual({ kind: 'weekly', days: [1], every: 2, anchor: '2026-10-12' })
    expect(sanitizeRepeat({ kind: 'weekly', days: [1], every: 1, anchor: '2026-10-12' })).toEqual({ kind: 'weekly', days: [1] })
    expect(sanitizeRepeat({ kind: 'monthly', day: 40, every: 999 })).toEqual({ kind: 'monthly' })
    expect(sanitizeRepeat({ kind: 'yearly', month: 2, day: 30 })).toEqual({ kind: 'yearly' })
    expect(sanitizeRepeat({ kind: 'yearly', month: 2, day: 29, every: 4 })).toEqual({ kind: 'yearly', month: 2, day: 29, every: 4 })
    expect(sanitizeRepeat({ kind: 'hourly' })).toBeNull()
  })
})

describe('backfillOccurrences (a repeat made on an instant gone by)', () => {
  it('fills in the dates since it, up to now, with no alarms', () => {
    const s = series({ from: '2026-10-08', repeat: { kind: 'interval', every: 1 } })
    const made = backfillOccurrences(s, at(8, 7), at(12, 8), [], ids)
    expect(made.map(i => i.occurrence)).toEqual(['2026-10-09', '2026-10-10', '2026-10-11', '2026-10-12'])
    expect(made.every(i => i.filled && !i.alarms && i.seriesId === 'g')).toBe(true)
  })
  it('skips dates it has, and none for an instant ahead, a paused series or a repeating todo', () => {
    const s = series({ from: '2026-10-08', repeat: { kind: 'interval', every: 1 } })
    const have: InstantRecord = { id: 'x', tsEpochMs: at(10, 7), ownName: 'Wake up', seriesId: 'g', occurrence: '2026-10-10' }
    expect(backfillOccurrences(s, at(8, 7), at(11, 8), [have], ids).map(i => i.occurrence)).toEqual(['2026-10-09', '2026-10-11'])
    expect(backfillOccurrences(s, at(13, 7), at(12, 8), [], ids)).toEqual([])
    expect(backfillOccurrences({ ...s, paused: true }, at(8, 7), at(12, 8), [], ids)).toEqual([])
    expect(backfillOccurrences({ ...s, todo: {} }, at(8, 7), at(12, 8), [], ids)).toEqual([])
  })
  it('keeps the latest BACKFILL_MAX of a minute’s repeat begun long ago', () => {
    const s = series({ from: '2026-10-01', time: '00:00', repeat: { kind: 'minutes', every: 1 } })
    const made = backfillOccurrences(s, at(1), at(12, 8), [], ids)
    expect(made).toHaveLength(BACKFILL_MAX)
    expect(made.at(-1)!.tsEpochMs).toBe(at(12, 8))
  })
  it('staleFills: untouched filled ones in the stretch, not the kept one nor touched ones', () => {
    const f = (id: string, h: number, more: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: at(12, h), ownName: '', seriesId: 'g', occurrence: `o${id}`, filled: true, ...more })
    const list = [f('a', 1), f('b', 2), f('c', 3, { note: 'x' }), f('d', 4), f('e', 5, { filled: undefined }), f('k', 6), f('z', 9)]
    expect(staleFills('g', list, at(12, 1), at(12, 8), new Set(['d']), 'k')).toEqual(['b'])
  })
})

describe('restartAfterDone (a repeating todo after done, owner 2026-12-12)', () => {
  const done = at(14, 15, 20) // Wed Oct 14, 3:20p
  const next = (s: SeriesRecord) => nextOf(restartAfterDone(s, done), done)
  it('every N days, weeks, months or years: one step on from the day it was done, at its time', () => {
    expect(next(series({ repeat: { kind: 'interval', every: 3 } }))).toEqual({ date: '2026-10-17', ts: at(17, 7) })
    // Weekly on Mondays: the first Monday a week on (Wed + 7 = Wed 21 → Mon 26).
    expect(next(series({ repeat: { kind: 'weekly', days: [1] } }))?.date).toBe('2026-10-26')
    expect(next(series({ repeat: { kind: 'monthly', day: 3, every: 3 } }))?.date).toBe('2027-01-14')
    expect(next(series({ repeat: { kind: 'yearly', month: 3, day: 1 } }))?.date).toBe('2027-10-14')
  })
  it('on several days of the week: the next of them, not a week on (owner 2026-12-26: a daily one came every 7 days)', () => {
    const on = (days: number[], more = {}) => next(series({ repeat: { kind: 'weekly', days, ...more } }))?.date
    expect(on([0, 1, 2, 3, 4, 5, 6])).toBe('2026-10-15')
    expect(on([1, 3, 5])).toBe('2026-10-16')
    expect(on([0, 6])).toBe('2026-10-17')
    expect(on([1, 2])).toBe('2026-10-19')
    // Every 2 weeks: what is left of this week, then two weeks on.
    expect(on([1, 5], { every: 2 })).toBe('2026-10-16')
    expect(on([1, 2], { every: 2 })).toBe('2026-10-26')
  })
  it('a month on from the 31st is a short month’s last day', () => {
    const s = series({ repeat: { kind: 'monthly', day: 5 } })
    expect(nextOf(restartAfterDone(s, at(31, 9)), at(31, 9))?.date).toBe('2026-11-30')
  })
  it('every N minutes: N minutes after it was done', () => {
    const s = series({ time: '09:00', repeat: { kind: 'minutes', every: 90 } })
    expect(nextOf(restartAfterDone(s, done), done)?.ts).toBe(done + 90 * MINUTE)
  })
  it('after done, none are planned ahead or computed', () => {
    const s = series({ repeat: { kind: 'interval', every: 1 }, todo: { after: 'done' } })
    expect(planOccurrences([s], [], at(12, 8), at(30), ids)).toEqual([])
    expect(virtualOccurrences([s], [], at(12, 8), at(12), at(30))).toEqual([])
  })
  it('after done, the timeline still shows the ones after the next, as if each is done on time (owner 2026-12-14)', () => {
    const s = series({ time: '09:00', repeat: { kind: 'minutes', every: 360 }, todo: { after: 'done' } })
    const next = { id: 'n', tsEpochMs: at(12, 15), ownName: 'Meds', seriesId: s.id, occurrence: '2026-10-12T15:00', todo: { id: 't', role: 'at' as const } }
    const v = virtualOccurrences([s], [next], at(12, 11), at(12), at(13, 12))
    expect(v.map(i => i.tsEpochMs)).toEqual([at(12, 21), at(13, 3), at(13, 9)])
    expect(v.every(i => i.virtual)).toBe(true)
    // A count of Occurrences: only as many as are left.
    const counted = { ...s, endsBy: { since: 0, count: 2 } }
    expect(virtualOccurrences([counted], [next], at(12, 11), at(12), at(13, 12)).map(i => i.tsEpochMs)).toEqual([at(12, 21)])
  })
})

describe('sanitizeGroups keeps a repeating todo’s after done', () => {
  it('keeps after: done and drops anything else', () => {
    const [kept] = sanitizeGroups([series({ todo: { durationMs: MINUTE, after: 'done' } })], 'UTC')
    expect(kept.todo).toEqual({ durationMs: MINUTE, after: 'done' })
    const [other] = sanitizeGroups([{ ...series(), todo: { after: 'later' } }], 'UTC')
    expect(other.todo).toEqual({})
  })
})
