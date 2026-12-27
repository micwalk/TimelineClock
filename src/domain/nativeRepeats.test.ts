// What the Android app gets to keep a repeating todo going by itself. Its side of the times:
// android RepeatsTest (the same cases).
import { namesFor } from '../test/fixtures.ts'
import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { SeriesRecord } from './series.ts'
import { planNext } from './series.ts'
import type { TodoRecord } from './todos.ts'
import { nativeRepeats, parseNativeNext, todoAlarm } from './nativeRepeats.ts'
import { HOUR, MINUTE } from './time.ts'
import { wallToEpoch } from './zones.ts'

const LA = 'America/Los_Angeles'
const t = (d: number, h: number, m = 0, s = 0) => wallToEpoch(2026, 12, d, h, m, s, 0, LA)
const series = (over: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 's1', kind: 'series', ownName: 'Med A', time: '12:00', zone: LA, from: '2026-12-26', alarms: [0], createdAt: 0,
  repeat: { kind: 'minutes', every: 180, quiet: [{ from: '23:00', to: '08:00' }] },
  todo: { after: 'done', snoozeMin: 15, autoSnooze: true, gaps: [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }] }, ...over,
} as SeriesRecord)
const todo = (id: string, over: Partial<TodoRecord> = {}): TodoRecord => ({ id, ownName: 'Med A', createdAt: 0, status: 'open', order: 0, seriesId: 's1', ...over })
const at = (id: string, ts: number, key: string, over: Partial<InstantRecord> = {}): InstantRecord =>
  ({ id: `i-${id}`, tsEpochMs: ts, ownName: 'Med A', createdAt: 0, favorite: false, seriesId: 's1', occurrence: key, todo: { id, role: 'at' }, alarms: [{ id: 'a', offsetMs: 0 }], ...over }) as InstantRecord
const head = at('t1', t(26, 12), '2026-12-26T12:00')

describe('nativeRepeats', () => {
  it('has the one to do, its gaps, quiet hours and those put ahead', () => {
    const skipped = at('t2', t(26, 18), '2026-12-26T18:00')
    const r = nativeRepeats([series()], [head, skipped], [todo('t1'), todo('t2', { status: 'dropped', closedAt: t(26, 9) })], 'tone2', namesFor())
    expect(r).toEqual({ s1: {
      todo: 't1', title: 'Med A', sound: 'tone2', every: 3 * HOUR, snoozeMs: 15 * MINUTE, nagMs: 15 * MINUTE, quiet: '23:00-08:00', zone: LA,
      gaps: [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }],
      ahead: [{ at: t(26, 18), slot: t(26, 18), skipped: true }],
    } })
  })
  it('one counted in days says when; its end goes along', () => {
    const s = series({ repeat: { kind: 'interval', every: 3 }, time: '09:00', until: '2027-01-01', todo: { after: 'done', gaps: [{ choice: 'deep', ms: 10 * 24 * HOUR }] } })
    const r = nativeRepeats([s], [at('t1', t(26, 9), '2026-12-26')], [todo('t1')], 'tone1', namesFor()).s1
    expect(r).toMatchObject({ at: t(29, 9), until: wallToEpoch(2027, 1, 1, 9, 0, 0, 0, LA) })
    expect(r.every).toBeUndefined()
  })
  it('none for one on a schedule, paused, silent, or with nothing open', () => {
    for (const s of [series({ todo: {} }), series({ paused: true }), series({ alarms: [] })]) expect(nativeRepeats([s], [head], [todo('t1')], 'tone1', namesFor())).toEqual({})
    expect(nativeRepeats([series()], [head], [todo('t1', { status: 'done' })], 'tone1', namesFor())).toEqual({})
  })
  it('the page makes the same next ones (RepeatsTest)', () => {
    const next = (ts: number, gap?: number) => planNext(series(), ts, gap, [], gap)!.make!.ts
    expect(next(t(26, 12, 0, 20), 3 * HOUR)).toBe(t(26, 15))
    expect(next(t(26, 12, 0, 20), 6 * HOUR)).toBe(t(26, 18))
    expect(next(t(26, 12, 0, 30), 3 * HOUR)).toBe(t(26, 15, 1))
    expect(next(t(26, 19), 6 * HOUR)).toBe(t(27, 8))
    expect(next(t(27, 1), 3 * HOUR)).toBe(t(27, 8))
    const past = (h: number, gap: number, m = 0) => planNext(series(), t(26, 12, m), gap, [{ inst: at('t2', t(26, h), `2026-12-26T${h}:00`), skipped: true, slot: t(26, h) }], gap)!.make!.ts
    expect(past(15, 3 * HOUR)).toBe(t(26, 18))
    expect(past(15, 3 * HOUR, 20)).toBe(t(26, 18, 20))
    expect(past(15, 6 * HOUR)).toBe(t(26, 18))
    expect(past(18, 3 * HOUR)).toBe(t(26, 15))
    expect(past(18, 6 * HOUR)).toBe(t(27, 8))
  })
})

describe('todoAlarm', () => {
  const d = (s: SeriesRecord | null, instants = [head], over: Partial<TodoRecord> = {}) =>
    ({ todos: new Map([['t1', todo('t1', { ...over, ...(s ? {} : { seriesId: undefined }) })]]), series: new Map(s ? [[s.id, s]] : []), instants })
  it('has a Done for each choice and rings again', () => {
    expect(todoAlarm(head, head.alarms![0], d(series()))).toEqual({ done: true, choices: '4\n8', snoozeMs: 15 * MINUTE, nagMs: 15 * MINUTE, quiet: '23:00-08:00', zone: LA })
  })
  it('on a schedule, only until the next one', () => {
    const next = at('t2', t(27, 12), '2026-12-27')
    expect(todoAlarm(head, head.alarms![0], d(series({ repeat: { kind: 'interval', every: 1 }, todo: { snoozeMin: 30, autoSnooze: true } }), [head, next]))).toEqual({ done: true, snoozeMs: 30 * MINUTE, nagMs: 30 * MINUTE, nagUntil: t(27, 12) })
  })
  it('a plain todo is only Done; a warning has its snooze alone, a closed one and a plain alarm nothing', () => {
    expect(todoAlarm(head, head.alarms![0], d(null))).toEqual({ done: true })
    expect(todoAlarm(head, { id: 'w', offsetMs: MINUTE }, d(series()))).toEqual({ snoozeMs: 15 * MINUTE })
    expect(todoAlarm(head, head.alarms![0], d(series(), [head], { status: 'done' }))).toEqual({})
    expect(todoAlarm({ ...head, todo: undefined }, head.alarms![0], d(series()))).toEqual({})
  })
})

it('parseNativeNext', () => {
  expect(parseNativeNext('next:s1:123')).toEqual({ seriesId: 's1', at: 123 })
  expect(parseNativeNext('i1|a1')).toBeNull()
})
