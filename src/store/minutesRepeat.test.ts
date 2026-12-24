// Repeats every N minutes or hours through the real actions: set, undo and redo, end, stop.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useQuick } from './quick.ts'
import { useSettings } from './settings.ts'
import { history } from './history.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import { IDLE_STOPWATCH } from '../domain/quickCreate.ts'
import { clockKey, dateKey } from '../domain/series.ts'
import { HOUR, MINUTE } from '../domain/time.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [], chimes: [] })
  useQuick.setState({ stopwatch: IDLE_STOPWATCH, recentTimers: [], recentAlarms: [] })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS })
  history.clear()
})

const instants = () => useEntities.getState().instants
const groups = () => useEntities.getState().groups ?? []

/** "Every 20 min for 4h" set as the Alarm picker does, starting now (owner 2026-12-10). */
function packing() {
  const now = Date.now()
  const first = Math.ceil((now + 20 * MINUTE) / MINUTE) * MINUTE
  const id = act.setAlarm({
    time: clockKey(first), at: first, repeat: { kind: 'minutes', every: 20 }, from: dateKey(first), warnings: [], label: 'Packing', sound: 'chime',
    ends: { lengthMs: 4 * HOUR }, startsNow: true,
  })
  return { id, first }
}

describe('a repeat every N minutes', () => {
  it('every 20 min for 4h: 13 chimes, from the first to 4 hours after it', () => {
    const { id, first } = packing()
    const made = instants().filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
    expect(made).toHaveLength(13)
    expect(made[0].id).toBe(id)
    expect(made[0].tsEpochMs).toBe(first)
    expect(made.at(-1)!.tsEpochMs).toBe(first + 4 * HOUR)
    expect(made.every(i => i.alarms?.[0].sound === 'chime')).toBe(true)
    expect(made[0].occurrence).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(useQuick.getState().recentAlarms?.[0]).toMatchObject({ ends: { lengthMs: 4 * HOUR }, startsNow: true })
  })

  it('undo takes them all back; redo brings the same ones back', () => {
    packing()
    const ids = instants().map(i => i.id).sort()
    act.undo()
    expect(instants()).toHaveLength(0)
    expect(groups()).toHaveLength(0)
    act.redo()
    expect(instants().map(i => i.id).sort()).toEqual(ids)
    expect(groups()).toHaveLength(1)
  })

  it('a new end drops those after it and lets back those it reaches', () => {
    const { first } = packing()
    const s = groups()[0]
    act.setSeriesEnds(s.id, { untilTs: first + HOUR })
    expect(instants()).toHaveLength(4)
    act.setSeriesEnds(s.id, {})
    // Never: 2 days ahead, at most 96 stored.
    expect(instants()).toHaveLength(96)
  })

  it('delete this and later ends it just before the slot', () => {
    packing()
    const made = instants().slice().sort((a, b) => a.tsEpochMs - b.tsEpochMs)
    act.deleteOccurrences(made[3].id, 'later')
    expect(instants()).toHaveLength(3)
    expect(groups()[0].untilTs).toBe(made[3].tsEpochMs - 1)
  })

  it('delete this and later from its first one: nothing is left, so the repeat goes too', () => {
    packing()
    const made = instants().slice().sort((a, b) => a.tsEpochMs - b.tsEpochMs)
    act.deleteOccurrences(made[0].id, 'later')
    expect(instants()).toEqual([])
    expect(groups()).toEqual([])
    act.undo()
    expect(groups()).toHaveLength(1)
  })

  it('Repeat > Once on a slot stops it after that one', () => {
    packing()
    const made = instants().slice().sort((a, b) => a.tsEpochMs - b.tsEpochMs)
    act.stopRepeating(made[1].id)
    expect(instants()).toHaveLength(2)
    expect(groups()[0].untilTs).toBe(made[1].tsEpochMs)
  })

  it('made from an instant with no sound of its own, more often than hourly: it chimes', () => {
    const at = Date.now() + HOUR
    const id = entities.createInstant(at, 'Stretch')
    entities.patchInstant(id, () => ({ alarms: [{ id: 'a1', offsetMs: 0 }] }))
    act.repeatInstant(id, { kind: 'minutes', every: 30 })
    expect(groups()[0].sound).toBe('chime')
    expect(entities.getInstant(id)!.alarms?.[0].sound).toBe('chime')
    expect(entities.getInstant(id)!.occurrence).toBe(`${dateKey(at)}T${clockKey(at)}`)
    // An alarm set to a tone keeps it.
    const id2 = entities.createInstant(at + MINUTE, 'Water')
    entities.patchInstant(id2, () => ({ alarms: [{ id: 'a2', offsetMs: 0, sound: 'tone3' }] }))
    act.repeatInstant(id2, { kind: 'minutes', every: 30 })
    expect(groups().find(g => g.label === 'Water')?.sound).toBe('tone3')
  })

  it('switching a daily repeat to every 2 hours keeps the occurrence it was changed on', () => {
    const at = Date.now() + HOUR
    const id = entities.createInstant(at, 'Meds')
    entities.patchInstant(id, () => ({ alarms: [{ id: 'a1', offsetMs: 0 }] }))
    act.repeatInstant(id, { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    expect(entities.getInstant(id)!.occurrence).toBe(dateKey(at))
    act.repeatInstant(id, { kind: 'minutes', every: 120 })
    expect(entities.getInstant(id)).toBeDefined()
    expect(entities.getInstant(id)!.occurrence).toBe(`${dateKey(at)}T${clockKey(at)}`)
    // Exactly every hour or more keeps the tone.
    expect(groups()[0].sound).toBeUndefined()
  })
})

describe('Ends ticked together (owner 2026-12-10): the first one reached ends it', () => {
  it('Occurrences 5 and Duration 4h: the 5th comes first; a rule change counts again; ending it outright forgets them', () => {
    const { first } = packing()
    const s = groups()[0]
    act.setSeriesEnds(s.id, { count: 5, lengthMs: 4 * HOUR }, first)
    expect(groups()[0].untilTs).toBe(first + 4 * 20 * MINUTE)
    expect(groups()[0].endsBy).toEqual({ count: 5, lengthMs: 4 * HOUR, since: first })
    expect(instants().filter(i => i.seriesId)).toHaveLength(5)
    // Every 30 min now: still 5 of them, the last 2 hours after the first.
    act.updateSeries(s.id, { repeat: { kind: 'minutes', every: 30 } })
    expect(groups()[0].untilTs).toBe(first + 4 * 30 * MINUTE)
    // Duration 1h is now the nearer end.
    act.setSeriesEnds(s.id, { count: 5, lengthMs: HOUR })
    expect(groups()[0].untilTs).toBe(first + HOUR)
    // Ended before its first one: nothing of it is left, so it goes, its counts with it.
    act.endSeries(s.id)
    expect(groups()).toEqual([])
  })

  it('Until a date with Occurrences: the date when it comes first, kept as a last date', () => {
    const { first } = packing()
    const s = groups()[0]
    act.setSeriesEnds(s.id, { count: 500, until: dateKey(first) }, first)
    expect(groups()[0].until).toBe(dateKey(first))
    expect(groups()[0].untilTs).toBeUndefined()
  })
})

describe('typed in the Todos box (phase 3)', () => {
  it('"packing every 20 min for 4h": a repeating todo from now, chiming, 13 of them', () => {
    const id = act.addTodo('packing every 20 min for 4h')
    expect(id).toBeTruthy()
    const s = groups()[0]
    expect(s).toMatchObject({ label: 'packing', repeat: { kind: 'minutes', every: 20 }, sound: 'chime', todo: {} })
    expect(s.endsBy?.lengthMs).toBe(4 * HOUR)
    const made = instants().filter(i => i.seriesId === s.id).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
    expect(made).toHaveLength(13)
    expect(made[0].tsEpochMs - Date.now()).toBeGreaterThan(19 * MINUTE)
    expect(made[0].tsEpochMs - Date.now()).toBeLessThanOrEqual(21 * MINUTE)
    expect(made.at(-1)!.tsEpochMs - made[0].tsEpochMs).toBe(4 * HOUR)
  })
})

describe('a repeat made on an instant gone by (owner 2026-12-11: it takes effect on the past too)', () => {
  /** An instant dropped 3 hours ago (to the minute), named. */
  function dropped3hAgo() {
    const ts = Math.floor((Date.now() - 3 * HOUR) / MINUTE) * MINUTE
    const id = entities.createInstant(ts, 'Stretch')
    return { id, ts }
  }
  const series = () => instants().filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)

  it('fills in the occurrences since it, as history without alarms', () => {
    const { id, ts } = dropped3hAgo()
    act.repeatInstant(id, { kind: 'minutes', every: 20 })
    const past = series().filter(i => i.tsEpochMs <= Date.now())
    expect(past[0].id).toBe(id)
    expect(past.slice(1).map(i => (i.tsEpochMs - ts) / MINUTE)).toEqual([20, 40, 60, 80, 100, 120, 140, 160, 180].filter(m => ts + m * MINUTE <= Date.now()))
    expect(past.slice(1).every(i => i.filled && !i.alarms && i.label === 'Stretch')).toBe(true)
    // Ahead of now they are made as always.
    expect(series().find(i => i.tsEpochMs > Date.now())?.filled).toBeUndefined()
  })

  it('a rule picked step by step leaves only the last one’s, and keeps a filled one you touched', () => {
    const { id, ts } = dropped3hAgo()
    act.repeatInstant(id, { kind: 'minutes', every: 20 })
    const kept = series().find(i => i.tsEpochMs === ts + 40 * MINUTE)!
    act.setInstantNote(kept.id, 'felt good')
    act.repeatInstant(id, { kind: 'minutes', every: 30 })
    const past = series().filter(i => i.tsEpochMs <= Date.now())
    // The one with a note stays; the new rule (its beat from the instant) fills in around it.
    expect(past.map(i => (i.tsEpochMs - ts) / MINUTE)).toEqual([0, 30, 40, 60, 90, 120, 150, 180].filter(m => ts + m * MINUTE <= Date.now()))
  })

  it('undo takes the filled ones back with the repeat', () => {
    const { id } = dropped3hAgo()
    act.repeatInstant(id, { kind: 'minutes', every: 20 })
    act.undo()
    expect(instants().map(i => i.id)).toEqual([id])
  })
})

describe('moving a repeat’s occurrence (owner 2026-12-12: an interval moves its later ones too by default, a calendar repeat only the one)', () => {
  const byTime = () => instants().filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  const move = (id: string) => { act.enterMove(id); engine.cancelTransition() }

  it('every 20 min: the later ones ride along and land with it, the earlier ones stay', () => {
    packing()
    const [first, second, third, fourth] = byTime()
    move(second.id)
    const mm = useView.getState().moveMode!
    expect(mm.series).toBe('future')
    expect(mm.riders?.[third.id]).toBe(third.tsEpochMs - second.tsEpochMs)
    act.moveInstantTo(second.tsEpochMs + 5 * MINUTE)
    const by = (id: string) => instants().find(i => i.id === id)!.tsEpochMs
    expect(by(first.id)).toBe(first.tsEpochMs)
    expect([second, third, fourth].map(i => by(i.id) - i.tsEpochMs)).toEqual([5 * MINUTE, 5 * MINUTE, 5 * MINUTE])
    expect(instants().find(i => i.id === second.id)?.seriesEdited).toBe(false)
  })

  it('toggled to this one only, it moves alone', () => {
    packing()
    const [, second, third] = byTime()
    move(second.id)
    act.setMoveSeries('one')
    expect(useView.getState().moveMode).toMatchObject({ series: 'one' })
    expect(useView.getState().moveMode?.riders).toBeUndefined()
    act.moveInstantTo(second.tsEpochMs + 5 * MINUTE)
    expect(instants().find(i => i.id === third.id)!.tsEpochMs).toBe(third.tsEpochMs)
    expect(instants().find(i => i.id === second.id)?.seriesEdited).toBe(true)
  })

  it('a calendar repeat moves only the one by default; toggled, all later ones', () => {
    const ts = Math.ceil((Date.now() + HOUR) / MINUTE) * MINUTE
    const id = entities.createInstant(ts, 'Walk')
    act.repeatInstant(id, { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    const [, second, third] = byTime()
    move(second.id)
    expect(useView.getState().moveMode).toMatchObject({ series: 'one' })
    act.setMoveSeries('future')
    expect(useView.getState().moveMode?.riders?.[third.id]).toBe(third.tsEpochMs - second.tsEpochMs)
    // Its computed ones past the horizon ride along too, drawn by the timeline.
    expect(useView.getState().moveMode?.virtuals?.length).toBeGreaterThan(0)
    act.moveInstantTo(second.tsEpochMs + 30 * MINUTE)
    expect(instants().find(i => i.id === third.id)!.tsEpochMs).toBe(third.tsEpochMs + 30 * MINUTE)
    expect(instants().find(i => i.id === id)!.tsEpochMs).toBe(ts)
  })
})

describe('moving the middle of a repeat of 10 with all later ones (the app plans on every series change)', () => {
  let stop: () => void = () => {}
  beforeEach(() => { stop = useEntities.subscribe((s, prev) => { if (s.groups !== prev.groups) act.syncSeries() }) })
  afterEach(() => stop())
  const mine = () => instants().filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  const move = (id: string, by: number) => { act.enterMove(id); engine.cancelTransition(); act.moveInstantTo(instants().find(i => i.id === id)!.tsEpochMs + by) }

  it('earlier ones still ahead (a split): still 10, the later half shifted, nothing twice', () => {
    const first = Math.ceil((Date.now() + 20 * MINUTE) / MINUTE) * MINUTE
    act.setAlarm({ time: clockKey(first), at: first, repeat: { kind: 'minutes', every: 15 }, from: dateKey(first), warnings: [], label: 'Sip', ends: { count: 10 } })
    const before = mine()
    expect(before).toHaveLength(10)
    move(before[4].id, 5 * MINUTE)
    const after = mine()
    expect(after.map(i => (i.tsEpochMs - first) / MINUTE)).toEqual([0, 15, 30, 45, 65, 80, 95, 110, 125, 140])
    expect(new Set(after.map(i => i.id))).toEqual(new Set(before.map(i => i.id)))
    expect(groups()).toHaveLength(2)
  })

  it('earlier ones gone by (no split): still 10, nothing twice', () => {
    const start = Math.floor((Date.now() - 32 * MINUTE) / MINUTE) * MINUTE
    const id = entities.createInstant(start, 'Sip')
    act.repeatInstant(id, { kind: 'minutes', every: 15 })
    act.setSeriesEnds(groups()[0].id, { count: 10 }, start)
    const before = mine()
    expect(before).toHaveLength(10)
    const next = before.findIndex(i => i.tsEpochMs > Date.now())
    move(before[next].id, 5 * MINUTE)
    const after = mine()
    expect(after).toHaveLength(10)
    expect(after.map(i => (i.tsEpochMs - start) / MINUTE)).toEqual(before.map((i, k) => (i.tsEpochMs - start) / MINUTE + (k >= next ? 5 : 0)))
    expect(groups()).toHaveLength(1)
  })
})

describe('a new interval picked on an occurrence', () => {
  const sorted = () => instants().filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  it('counts from that occurrence, not from an older beat', () => {
    const at = Math.ceil((Date.now() + HOUR) / MINUTE) * MINUTE
    act.setAlarm({ time: clockKey(at), at, repeat: { kind: 'minutes', every: 180 }, from: dateKey(at), warnings: [], label: 'Meds' })
    // Every 3 hours; from the second one (3h in: off the 6-hour beat counted from the first), every 6.
    const second = sorted()[1]
    act.repeatInstant(second.id, { kind: 'minutes', every: 360 })
    const next = sorted().filter(i => i.tsEpochMs > second.tsEpochMs)[0]
    expect(sorted().some(i => i.id === second.id)).toBe(true)
    expect(next.tsEpochMs - second.tsEpochMs).toBe(6 * HOUR)
  })
})
