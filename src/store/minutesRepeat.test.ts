// Repeats every N minutes or hours through the real actions: set, undo and redo, end, stop.
import { beforeEach, describe, expect, it } from 'vitest'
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
    act.endSeries(s.id)
    expect(groups()[0].endsBy).toBeUndefined()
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
