import { describe, expect, it } from 'vitest'
import {
  alarmLabel, alarmsToCancel, nextFreeOffset, rearmAfterMove, findDueAlarms, hasArmedAlarm, nextAlarmTime, parseRingKey, parseSnoozeLabel, ringKey, ringingChoices, snoozeBaseLabel, snoozeLabel,
  snoozeLanding, syncAlarmVisibility,
} from './alarms.ts'
import { findAdjacent, pushFocusHistory, stepFocusHistory } from './navigation.ts'
import type { AlarmRecord, InstantRecord } from './entities.ts'
import { legacyAlarmId, sanitizeInstants } from './entities.ts'
import { namesFor } from '../test/fixtures.ts'
import { HOUR as HOUR_MS, MINUTE, SECOND } from './time.ts'

const now = 1_800_000_000_000
/** An instant `offsetMs` from now with one alarm at it (none when `alarm` is false); its ring key is its id. */
const inst = (id: string, offsetMs: number, alarm = true): InstantRecord =>
  ({ id, tsEpochMs: now + offsetMs, ownName: id, ...(alarm ? { alarms: [{ id: legacyAlarmId(id), offsetMs: 0 }] } : {}) })
const withAlarms = (id: string, offsetMs: number, alarms: AlarmRecord[], label = id): InstantRecord => ({ id, tsEpochMs: now + offsetMs, ownName: label, alarms })

describe('findDueAlarms', () => {
  const list = [inst('past', -1000), inst('stale', -10 * MINUTE), inst('future', 1000), inst('off', -500, false)]
  it('rings alarms that came due within the grace window', () => {
    expect(findDueAlarms(list, now, new Set(), 5 * MINUTE).map(d => d.inst.id)).toEqual(['past'])
  })
  it('rings an alarm before its instant at its own time, and never an answered one', () => {
    const meeting = withAlarms('meeting', 10 * MINUTE, [
      { id: 'at', offsetMs: 0 }, { id: 'early', offsetMs: 10 * MINUTE + 1000 }, { id: 'heard', offsetMs: 10 * MINUTE + 500, answered: 'dismissed' },
    ])
    expect(findDueAlarms([meeting], now, new Set(), 5 * MINUTE).map(d => d.alarm.id)).toEqual(['early'])
    expect(findDueAlarms([meeting], now, new Set([ringKey('meeting', 'early')]), 5 * MINUTE)).toEqual([])
  })
  it('does not ring an alarm twice', () => {
    expect(findDueAlarms(list, now, new Set(['past']), 5 * MINUTE)).toEqual([])
  })
  it('catches alarms a throttled timer overshot by seconds', () => {
    expect(findDueAlarms([inst('late', -30_000)], now, new Set(), 5 * MINUTE)).toHaveLength(1)
  })
})

describe('nextAlarmTime', () => {
  it('finds the soonest future enabled alarm', () => {
    expect(nextAlarmTime([inst('a', 5000), inst('b', 2000), inst('c', 1000, false), inst('d', -1)], now)).toBe(now + 2000)
    expect(nextAlarmTime([inst('d', -1)], now)).toBeNull()
  })
  it('counts alarms before their instants, and skips answered ones', () => {
    const wake = withAlarms('wake', 60 * MINUTE, [{ id: 'at', offsetMs: 0 }, { id: 'early', offsetMs: 15 * MINUTE }, { id: 'heard', offsetMs: 50 * MINUTE, answered: 'dismissed' }])
    expect(nextAlarmTime([wake], now)).toBe(now + 45 * MINUTE)
  })
})

describe('ring keys', () => {
  it('name one alarm, and read back', () => {
    expect(parseRingKey(ringKey('i_1', 'a_2'))).toEqual({ instantId: 'i_1', alarmId: 'a_2' })
  })
  it('keep an old alarm’s bare instant id, so the Android app’s alarms carry over', () => {
    expect(ringKey('i_1', legacyAlarmId('i_1'))).toBe('i_1')
    expect(parseRingKey('i_1')).toEqual({ instantId: 'i_1', alarmId: legacyAlarmId('i_1') })
  })
})

describe('alarm labels', () => {
  it('say how long is left for an alarm before its instant; unnamed instants read as their time', () => {
    const wake = withAlarms('wake', 0, [], 'Wake up')
    expect(alarmLabel(namesFor(), wake, { id: 'a', offsetMs: 0 })).toBe('Wake up')
    expect(alarmLabel(namesFor(), wake, { id: 'a', offsetMs: 15 * MINUTE })).toBe('Wake up in 15m')
    expect(alarmLabel(namesFor(), wake, { id: 'a', offsetMs: -5 * MINUTE, snoozeOf: 'b' })).toBe('Wake up (snoozed)')
    expect(alarmLabel(namesFor(), { ...wake, ownName: '' }, { id: 'a', offsetMs: 90 * MINUTE })).toMatch(/^\d.* in 1h 30m$/)
  })
})

describe('alarm visibility', () => {
  it('an instant with an alarm still to ring is never hidden', () => {
    const list = [
      { ...withAlarms('soon', 5 * MINUTE, [{ id: 'a', offsetMs: 0 }]), hidden: true },
      { ...withAlarms('heard', 5 * MINUTE, [{ id: 'a', offsetMs: 0, answered: 'dismissed' }]), hidden: true },
      { ...withAlarms('past', -5 * MINUTE, [{ id: 'a', offsetMs: 0 }]), hidden: true },
    ]
    expect(syncAlarmVisibility(list, now).map(i => [i.id, !!i.hidden])).toEqual([['soon', false], ['heard', true], ['past', true]])
    expect(hasArmedAlarm(list[0], now)).toBe(true)
  })
  it('returns the same list when nothing breaks the rule', () => {
    const list = [inst('a', MINUTE)]
    expect(syncAlarmVisibility(list, now)).toBe(list)
  })
})

describe('stored alarms', () => {
  it('turn an old `alarm: true` into one alarm at the instant, with a stable id', () => {
    const [a] = sanitizeInstants([{ id: 'i_1', tsEpochMs: 5, label: 'x', alarm: true }])
    expect(a).toEqual({ id: 'i_1', tsEpochMs: 5, ownName: 'x', alarms: [{ id: legacyAlarmId('i_1'), offsetMs: 0 }] })
    const [b] = sanitizeInstants([{ id: 'i_2', tsEpochMs: 5, label: 'x', alarm: false }])
    expect(b).toEqual({ id: 'i_2', tsEpochMs: 5, ownName: 'x' })
  })
  it('keep well-formed alarms only, with distinct ids; any may ring after its instant', () => {
    const [a] = sanitizeInstants([{ id: 'i', tsEpochMs: 5, label: '', alarms: [
      { id: 'a', offsetMs: 60_000, answered: 'dismissed' }, { id: 'a', offsetMs: 1 }, { id: 'b', offsetMs: -5 }, { id: 'c' }, 'junk',
      { id: 'd', offsetMs: 0, answered: 'maybe' }, { id: 'e', offsetMs: -MINUTE, snoozeOf: 'a', answered: 'snoozed' },
      { id: 'f', offsetMs: 0, answered: 'skipped' },
    ] }])
    expect(a.alarms).toEqual([
      { id: 'a', offsetMs: 60_000, answered: 'dismissed' }, { id: 'b', offsetMs: -5 }, { id: 'd', offsetMs: 0 },
      { id: 'e', offsetMs: -MINUTE, snoozeOf: 'a', answered: 'snoozed' },
    ])
  })
  it('read 0.3\u2019s `done: true` as dismissed', () => {
    const [a] = sanitizeInstants([{ id: 'i', tsEpochMs: 5, label: '', alarms: [{ id: 'a', offsetMs: 0, done: true }] }])
    expect(a.alarms).toEqual([{ id: 'a', offsetMs: 0, answered: 'dismissed' }])
  })
})

describe('snoozeLanding', () => {
  const SNOOZE_JOIN = 60 * SECOND
  const ts = now + 10 * MINUTE
  const wake = (alarms: AlarmRecord[]) => withAlarms('wake', 10 * MINUTE, alarms)
  it('lands a snooze at its time: before the instant, or after it for the alarm at the instant', () => {
    const w = wake([{ id: 'early', offsetMs: 9 * MINUTE }, { id: 'at', offsetMs: 0 }])
    expect(snoozeLanding(w, w.alarms![0], now + 5 * MINUTE)).toEqual({ offsetMs: 5 * MINUTE, ringTs: now + 5 * MINUTE })
    expect(snoozeLanding(w, w.alarms![1], ts + 5 * MINUTE)).toEqual({ offsetMs: -5 * MINUTE, ringTs: ts + 5 * MINUTE })
  })
  it('never lets a warning land past its instant: it joins the alarm there', () => {
    const w = wake([{ id: 'w3', offsetMs: 3 * MINUTE }, { id: 'at', offsetMs: 0 }])
    expect(snoozeLanding(w, w.alarms![0], ts + 2 * MINUTE)).toEqual({ joins: 'at', ringTs: ts })
  })
  it('joins the alarm at the instant once the instant has passed too, never a second alarm at 0', () => {
    const w = withAlarms('late', -30 * SECOND, [{ id: 'w1', offsetMs: MINUTE }, { id: 'at', offsetMs: 0 }])
    expect(snoozeLanding(w, w.alarms![0], w.tsEpochMs)).toEqual({ joins: 'at', ringTs: w.tsEpochMs })
    expect(snoozeLanding(w, w.alarms![0], now + 5 * MINUTE)).toEqual({ joins: 'at', ringTs: w.tsEpochMs })
  })
  it('rounds to whole seconds before the instant rules, so rounding never makes a second alarm at the instant', () => {
    const w = wake([{ id: 'w3', offsetMs: 3 * MINUTE }, { id: 'at', offsetMs: 0 }])
    // 0.4s before the instant: rounds to 0, and joins rather than adding a second alarm at 0.
    expect(snoozeLanding(w, w.alarms![0], ts - 400, 0)).toEqual({ joins: 'at', ringTs: ts })
    expect(snoozeLanding(w, w.alarms![0], ts - 2 * MINUTE - 400, 0)).toEqual({ offsetMs: 2 * MINUTE, ringTs: ts - 2 * MINUTE })
  })
  it('joins the instant when a warning would ring within the join distance before it', () => {
    const w = wake([{ id: 'w3', offsetMs: 3 * MINUTE }, { id: 'at', offsetMs: 0 }])
    expect(snoozeLanding(w, w.alarms![0], ts - 30 * SECOND)).toEqual({ joins: 'at', ringTs: ts })
    expect(snoozeLanding(w, w.alarms![0], ts - 90 * SECOND)).toEqual({ offsetMs: 90 * SECOND, ringTs: ts - 90 * SECOND })
  })
  it('takes a typed length as said (exact): past the instant, joining only on the very same second', () => {
    const w = wake([{ id: 'w3', offsetMs: 3 * MINUTE }, { id: 'at', offsetMs: 0 }])
    expect(snoozeLanding(w, w.alarms![0], ts + 2 * MINUTE, SNOOZE_JOIN, true)).toEqual({ offsetMs: -2 * MINUTE, ringTs: ts + 2 * MINUTE })
    expect(snoozeLanding(w, w.alarms![0], ts - 20 * SECOND, SNOOZE_JOIN, true)).toEqual({ offsetMs: 20 * SECOND, ringTs: ts - 20 * SECOND })
    expect(snoozeLanding(w, w.alarms![0], ts + 300, SNOOZE_JOIN, true)).toEqual({ joins: 'at', ringTs: ts })
  })
  it('keeps a snooze of the alarm at the instant after it, by at least a second', () => {
    const w = wake([{ id: 'at', offsetMs: 0 }])
    expect(snoozeLanding(w, w.alarms![0], ts + 300)).toEqual({ offsetMs: -SECOND, ringTs: ts + SECOND })
  })
  it('or becomes the alarm at the instant when there is none still to ring', () => {
    const w = wake([{ id: 'w3', offsetMs: 3 * MINUTE }, { id: 'at', offsetMs: 0, answered: 'dismissed' }])
    expect(snoozeLanding(w, w.alarms![0], ts + 2 * MINUTE)).toEqual({ offsetMs: 0, ringTs: ts })
  })
})

describe('ringingChoices', () => {
  const ts = now + 10 * MINUTE
  it('a warning: Snooze 5m only while it lands before the instant; Until start; the others to answer', () => {
    const w = withAlarms('w', 10 * MINUTE, [{ id: 'w8', offsetMs: 8 * MINUTE }, { id: 'w3', offsetMs: 3 * MINUTE }, { id: 'at', offsetMs: 0 }])
    expect(ringingChoices(w, w.alarms![0], now, 5 * MINUTE)).toEqual({ snooze: { ringTs: now + 5 * MINUTE }, untilStart: { ringTs: ts }, others: 2 })
    // 3 minutes to go: 5 more would pass the instant.
    expect(ringingChoices(w, w.alarms![1], ts - 3 * MINUTE, 5 * MINUTE).snooze).toBeNull()
  })
  it('the alarm at the instant (or a snooze after it): Snooze 5m, no Until start', () => {
    const w = withAlarms('w', 0, [{ id: 'at', offsetMs: 0 }])
    expect(ringingChoices(w, w.alarms![0], now, 5 * MINUTE)).toEqual({ snooze: { ringTs: now + 5 * MINUTE }, untilStart: null, others: 0 })
  })
})

describe('cancelling', () => {
  it('covers every unanswered alarm', () => {
    const w = withAlarms('w', 10 * MINUTE, [
      { id: 'w15', offsetMs: 15 * MINUTE }, { id: 'w5', offsetMs: 5 * MINUTE }, { id: 'at', offsetMs: 0 }, { id: 'heard', offsetMs: 7 * MINUTE, answered: 'dismissed' },
    ])
    expect(alarmsToCancel(w).map(a => a.id)).toEqual(['w15', 'w5', 'at'])
  })
})

describe('snooze labels', () => {
  it('never stacks prefixes', () => {
    expect(snoozeLabel('Wake up', 1)).toBe('Snooze 1: Wake up')
    expect(snoozeLabel('Snooze 1: Wake up', 2)).toBe('Snooze 2: Wake up')
    expect(snoozeBaseLabel('Snooze 2: Snooze 1: Wake up')).toBe('Wake up')
  })
  it('parses the latest snooze count and the base label', () => {
    expect(parseSnoozeLabel('Snooze 2: Wake up')).toEqual({ base: 'Wake up', count: 2 })
    expect(parseSnoozeLabel('Snooze 3: Snooze 2: Wake up')).toEqual({ base: 'Wake up', count: 3 })
    expect(parseSnoozeLabel('snooze  12:Wake up')).toEqual({ base: 'Wake up', count: 12 })
    expect(parseSnoozeLabel('Wake up')).toBeNull()
    expect(parseSnoozeLabel('My Snooze 2: thing')).toBeNull()
  })
})

describe('navigation', () => {
  const items = [
    { kind: 'now' as const, ts: 50 },
    { kind: 'saved' as const, id: 'x', ts: 10 },
    { kind: 'saved' as const, id: 'y', ts: 90 },
  ]
  it('finds the nearest item strictly before/after the anchor', () => {
    expect(findAdjacent(items, 50, 1)).toMatchObject({ id: 'y' })
    expect(findAdjacent(items, 50, -1)).toMatchObject({ id: 'x' })
    expect(findAdjacent(items, 10, -1)).toBeNull()
  })
  it('returns only history fields, even when given a whole view state', () => {
    const state = { focusHistory: ['a'], focusHistoryIndex: 0, viewFocusMode: 'cursor', focusedInstantId: null }
    expect(Object.keys(pushFocusHistory(state, 'a')).sort()).toEqual(['focusHistory', 'focusHistoryIndex'])
    expect(Object.keys(pushFocusHistory(state, 'b')).sort()).toEqual(['focusHistory', 'focusHistoryIndex'])
  })

  it('records focus history without consecutive duplicates', () => {
    let h = { focusHistory: [] as string[], focusHistoryIndex: -1 }
    h = pushFocusHistory(h, 'a')
    h = pushFocusHistory(h, 'b')
    h = pushFocusHistory(h, 'b')
    expect(h).toEqual({ focusHistory: ['a', 'b'], focusHistoryIndex: 1 })
    expect(stepFocusHistory(h, -1)).toBe(0)
    expect(stepFocusHistory(h, 1)).toBeNull()
  })
})

describe('rearmAfterMove', () => {
  it('an answered alarm ahead again rings again, and its snoozes go; others stay', () => {
    const moved = withAlarms('m', HOUR_MS, [
      { id: 'at', offsetMs: 0, answered: 'snoozed' },
      { id: 's1', offsetMs: -5 * MINUTE, snoozeOf: 'at', answered: 'snoozed' },
      { id: 's2', offsetMs: -10 * MINUTE, snoozeOf: 's1' },
      { id: 'w', offsetMs: 2 * HOUR_MS, answered: 'dismissed' }, // still in the past: history
    ])
    expect(rearmAfterMove(moved, now)).toEqual([{ id: 'at', offsetMs: 0 }, { id: 'w', offsetMs: 2 * HOUR_MS, answered: 'dismissed' }])
    expect(rearmAfterMove(withAlarms('p', -HOUR_MS, [{ id: 'at', offsetMs: 0, answered: 'dismissed' }]), now)).toBeNull()
  })
  it('never makes two live alarms at one offset: one already live there keeps it, else the latest answered', () => {
    // Rang and went unanswered, then the chip's bell added another at its time: a move keeps one.
    const readded = withAlarms('m', HOUR_MS, [{ id: 'old', offsetMs: 0, answered: 'dismissed' }, { id: 'new', offsetMs: 0 }])
    expect(rearmAfterMove(readded, now)).toBeNull()
    const both = withAlarms('m', HOUR_MS, [{ id: 'old', offsetMs: 0, answered: 'dismissed' }, { id: 'new', offsetMs: 0, answered: 'dismissed' }])
    expect(rearmAfterMove(both, now)).toEqual([{ id: 'old', offsetMs: 0, answered: 'dismissed' }, { id: 'new', offsetMs: 0 }])
  })
})

describe('nextFreeOffset', () => {
  it('takes the first free 5-minute step: at the instant, then before it', () => {
    expect(nextFreeOffset(withAlarms('m', HOUR_MS, []), now)).toBe(0)
    expect(nextFreeOffset(withAlarms('m', HOUR_MS, [{ id: 'a', offsetMs: 0 }]), now)).toBe(5 * MINUTE)
    expect(nextFreeOffset(withAlarms('m', HOUR_MS, [{ id: 'a', offsetMs: 0 }, { id: 'b', offsetMs: 5 * MINUTE }]), now)).toBe(10 * MINUTE)
  })
  it('an answered alarm holds no step', () => {
    expect(nextFreeOffset(withAlarms('m', HOUR_MS, [{ id: 'a', offsetMs: 0, answered: 'dismissed' }]), now)).toBe(0)
  })
  it('after the instant once no step before it is ahead', () => {
    expect(nextFreeOffset(withAlarms('m', 7 * MINUTE, [{ id: 'a', offsetMs: 0 }, { id: 'b', offsetMs: 5 * MINUTE }]), now)).toBe(-5 * MINUTE)
    expect(nextFreeOffset(withAlarms('m', 3 * MINUTE, [{ id: 'a', offsetMs: 0 }, { id: 'c', offsetMs: -5 * MINUTE }]), now)).toBe(-10 * MINUTE)
  })
})
