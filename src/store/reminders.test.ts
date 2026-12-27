// Repeating todos counted from the last time (docs/prd_reminders.md step 1): any entry of the habit
// counts, done or timed with the stopwatch, and taking its emoji off gives the plan back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useQuick } from './quick.ts'
import { useUi } from './ui.ts'
import { useSettings } from './settings.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import type { Repeat } from '../domain/series.ts'
import { startLeads } from '../domain/reminders.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { DAY, HOUR, MINUTE } from '../domain/time.ts'

const T = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
const NOW = T(10, 14)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [], chimes: [] })
  useQuick.setState({ stopwatch: { marks: [], stopped: false } })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS, timelineFilter: [], tagReviewed: [], stopwatchKeepStart: true })
  useUi.setState({ toast: null })
})
afterEach(() => { vi.useRealTimers() })

const { getInstant } = entities
const instants = () => useEntities.getState().instants
const todos = () => useEntities.getState().todos ?? []
const spans = () => useEntities.getState().spans
const atOf = (id: string) => instants().find(i => i.todo?.id === id && i.todo.role === 'at')

/** A repeating todo with an emoji, counted from the last time, its first one at `ts`. */
function reminder(text: string, ts: number, repeat: Repeat) {
  const id = act.addTodo(text)!
  act.scheduleTodo(id, ts)
  act.repeatInstant(atOf(id)!.id, repeat)
  const first = entities.getTodo(id) ?? todos().find(t => t.status === 'open')!
  act.setTodoRepeatAfter(first.seriesId!, 'done')
  return { id: first.id, seriesId: first.seriesId! }
}
const open = (seriesId: string) => todos().filter(t => t.seriesId === seriesId && t.status === 'open')
const nextTs = (seriesId: string) => { const o = open(seriesId); expect(o).toHaveLength(1); return atOf(o[0].id)!.tsEpochMs }
const every = (h: number): Repeat => ({ kind: 'minutes', every: h * 60 })
/** Drops an instant at `ts` and gives it an emoji. */
const log = (tag: string, ts = Date.now(), label = '') => { const id = entities.createInstant(ts, label); act.setTag(id, tag); return id }

describe('an entry of the habit counts for its repeating todo', () => {
  it('far ahead of its time, without asking: it takes the plan’s place and the next counts from it', () => {
    const r = reminder('🪥 Brush teeth', T(11, 9), every(24))
    const id = log('🪥')
    expect(useUi.getState().toast).toBeNull()
    expect(entities.getTodo(r.id)?.status).toBe('done')
    expect(getInstant(id)).toMatchObject({ tag: '🪥', ownName: '', tsEpochMs: NOW, todo: { id: r.id, role: 'done', own: true } })
    expect(nextTs(r.seriesId)).toBe(T(11, 14))
    // Only the entry and the next one are left.
    expect(instants()).toHaveLength(2)
  })

  it('from a habit’s ＋, its name box stays open and empty', () => {
    const r = reminder('🪥 Brush teeth', T(11, 9), every(24))
    const id = act.logHabit('🪥')
    expect(useView.getState().editingInstantId).toBe(id)
    expect(getInstant(id)?.ownName).toBe('')
    expect(nextTs(r.seriesId)).toBe(T(11, 14))
  })

  it('a daily one done the day before still has one the next day', () => {
    const r = reminder('🪥 Brush teeth', T(11, 9), { kind: 'interval', every: 1 })
    log('🪥')
    expect(nextTs(r.seriesId)).toBe(T(11, 9))
    log('🪥', NOW + 1)
    vi.setSystemTime(NOW + HOUR)
    log('🪥')
    expect(nextTs(r.seriesId)).toBe(T(11, 9))
    const keys = instants().filter(i => i.occurrence).map(i => i.occurrence)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('so does one with a length, done from its box the day before', () => {
    const r = reminder('🏋️ Gym 45m', T(11, 9), { kind: 'interval', every: 1 })
    act.setTodoLength(r.id, 45 * MINUTE)
    act.doneTodo(open(r.seriesId)[0].id)
    expect(nextTs(r.seriesId)).toBe(T(11, 9))
  })

  it('held out of quiet hours', () => {
    const r = reminder('💊 Med A', T(10, 23), { kind: 'minutes', every: 6 * 60, quiet: [{ from: '23:00', to: '07:00' }] })
    vi.setSystemTime(T(10, 19))
    log('💊')
    expect(nextTs(r.seriesId)).toBe(T(11, 7))
  })

  it('logged after the fact, it counts from when it was; older than the last one, it changes nothing', () => {
    const r = reminder('💊 Med A', T(10, 15), every(3))
    log('💊')
    expect(nextTs(r.seriesId)).toBe(T(10, 17))
    vi.setSystemTime(T(10, 20))
    log('💊', T(10, 18))
    expect(nextTs(r.seriesId)).toBe(T(10, 21))
    const old = log('💊', T(10, 9))
    expect(getInstant(old)?.todo).toBeUndefined()
    expect(nextTs(r.seriesId)).toBe(T(10, 21))
    expect(useUi.getState().toast).toBeNull()
  })

  it('two repeats with the same emoji: it asks, as before', () => {
    const a = reminder('💊 Med A', T(10, 15), every(3))
    const b = reminder('💊 Vitamin D', T(11, 9), every(24))
    log('💊')
    expect(useUi.getState().toast?.action).toBeTruthy()
    expect(open(a.seriesId)).toHaveLength(1)
    expect(open(b.seriesId)).toHaveLength(1)
    expect(todos().every(t => t.status === 'open')).toBe(true)
  })

  it('one step to undo', () => {
    const r = reminder('🪥 Brush teeth', T(11, 9), every(24))
    const id = entities.createInstant(NOW, '')
    act.setTag(id, '🪥')
    act.undo()
    expect(getInstant(id)?.tag).toBeUndefined()
    expect(getInstant(id)?.todo).toBeUndefined()
    expect(nextTs(r.seriesId)).toBe(T(11, 9))
    expect(entities.getTodo(r.id)?.status).toBe('open')
  })
})

describe('an entry that wasn’t one after all', () => {
  it('given another emoji, the plan is back and the repeat keeps its own', () => {
    const r = reminder('💊 Med A', T(10, 20), every(6))
    const id = log('💊')
    act.setTag(id, '🪥')
    expect(getInstant(id)).toMatchObject({ tag: '🪥' })
    expect(getInstant(id)?.todo).toBeUndefined()
    expect(getInstant(id)?.seriesId).toBeUndefined()
    expect(entities.getGroup(r.seriesId)?.todo?.tag).toBe('💊')
    expect(nextTs(r.seriesId)).toBe(T(10, 20))
    expect(atOf(open(r.seriesId)[0].id)?.alarms?.map(a => a.offsetMs)).toEqual([0])
  })

  it('deleted, the plan is back', () => {
    const r = reminder('💊 Med A', T(10, 20), every(6))
    const id = log('💊')
    act.deleteInstant(id)
    expect(getInstant(id)).toBeUndefined()
    expect(nextTs(r.seriesId)).toBe(T(10, 20))
    expect(entities.getGroup(r.seriesId)?.skips ?? []).toEqual([])
  })

  it('an older one deleted leaves what comes next alone', () => {
    const r = reminder('💊 Med A', T(10, 20), every(6))
    const first = log('💊')
    vi.setSystemTime(T(10, 16))
    log('💊')
    act.deleteInstant(first)
    expect(nextTs(r.seriesId)).toBe(T(10, 22))
    expect(todos().filter(t => t.status !== 'open')).toHaveLength(1)
  })
})

describe('timed ones (the gym)', () => {
  it('a stopwatch given the emoji is that todo started; Stop is its ✓, the time its own, the next from its end', () => {
    const r = reminder('🏋️ Gym', T(10, 18), { kind: 'interval', every: 2 })
    act.startStopwatch()
    const start = useQuick.getState().stopwatch.marks[0]
    act.setTag(start, '🏋️')
    expect(entities.getTodo(r.id)).toMatchObject({ status: 'open', startedId: start })
    expect(open(r.seriesId)).toHaveLength(1)
    expect(useUi.getState().toast).toBeNull()
    vi.setSystemTime(NOW + 45 * MINUTE)
    act.stopStopwatch()
    expect(entities.getTodo(r.id)?.status).toBe('done')
    const done = instants().filter(i => i.tag === '🏋️')
    expect(done).toHaveLength(1)
    expect(done[0]).toMatchObject({ tsEpochMs: NOW + 45 * MINUTE, todo: { id: r.id, role: 'done' } })
    const run = spans().filter(sp => sp.startInstantId === start)
    expect(run).toHaveLength(1)
    expect(run[0]).toMatchObject({ endInstantId: done[0].id })
    expect(run[0].endIsNow).toBeFalsy()
    expect(nextTs(r.seriesId)).toBe(T(12, 18))
  })

  it('done from its row, the stopwatch stops; laps are kept', () => {
    const r = reminder('🏋️ Gym', T(10, 18), every(48))
    act.startStopwatch()
    const start = useQuick.getState().stopwatch.marks[0]
    act.setTag(start, '🏋️')
    vi.setSystemTime(NOW + 10 * MINUTE)
    act.lapStopwatch()
    vi.setSystemTime(NOW + 30 * MINUTE)
    act.doneTodo(r.id)
    expect(useQuick.getState().stopwatch.stopped).toBe(true)
    expect(entities.getTodo(r.id)?.status).toBe('done')
    expect(spans().filter(sp => !sp.endIsNow)).toHaveLength(3)
    expect(spans().filter(sp => sp.endIsNow)).toHaveLength(0)
    expect(nextTs(r.seriesId)).toBe(NOW + 30 * MINUTE + 48 * HOUR)
  })

  it('paused, the stopwatch stops and it is still to do', () => {
    const r = reminder('🏋️ Gym', T(10, 18), every(48))
    act.startStopwatch()
    act.setTag(useQuick.getState().stopwatch.marks[0], '🏋️')
    vi.setSystemTime(NOW + 10 * MINUTE)
    act.pauseTodo(r.id)
    expect(useQuick.getState().stopwatch.stopped).toBe(true)
    expect(entities.getTodo(r.id)).toMatchObject({ status: 'open' })
    expect(spans()).toHaveLength(1)
    expect(open(r.seriesId)).toHaveLength(1)
  })

  it('the emoji taken off a running one: just a stopwatch again, the plan back', () => {
    const r = reminder('🏋️ Gym', T(10, 18), every(48))
    act.startStopwatch()
    const start = useQuick.getState().stopwatch.marks[0]
    act.setTag(start, '🏋️')
    act.setTag(start, undefined)
    expect(getInstant(start)?.todo).toBeUndefined()
    expect(getInstant(start)?.favorite).toBe(true)
    expect(entities.getGroup(r.seriesId)?.todo?.tag).toBe('🏋️')
    expect(nextTs(r.seriesId)).toBe(T(10, 18))
  })

  it('tagged once stopped, it is done and the next counts from its end', () => {
    const r = reminder('🏋️ Gym', T(10, 18), every(48))
    act.startStopwatch()
    const start = useQuick.getState().stopwatch.marks[0]
    vi.setSystemTime(NOW + HOUR)
    act.stopStopwatch()
    act.setTag(start, '🏋️')
    expect(entities.getTodo(r.id)?.status).toBe('done')
    expect(nextTs(r.seriesId)).toBe(NOW + HOUR + 48 * HOUR)
  })
})

describe('which button leads on the card', () => {
  const leads = (id: string) => startLeads(entities.getTodo(id)!, { todos: todos(), instants: instants(), spans: spans() }, Date.now())
  it('Done, until it has a length or was timed; one timed long ago doesn’t count for ever', () => {
    const r = reminder('🏋️ Gym', T(10, 18), every(48))
    expect(leads(r.id)).toBe(false)
    act.startTodo(r.id)
    vi.setSystemTime(NOW + 30 * MINUTE)
    act.doneTodo(r.id)
    expect(leads(open(r.seriesId)[0].id)).toBe(true)
    for (let k = 1; k <= 5; k++) { vi.setSystemTime(NOW + k * DAY); log('🏋️') }
    expect(leads(open(r.seriesId)[0].id)).toBe(false)
    const plain = act.addTodo('Laundry 20m')!
    expect(leads(plain)).toBe(true)
  })
})
