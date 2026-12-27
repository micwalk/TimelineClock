// Repeats counted from done: what was done sets the next gap, looking ahead and changing one by
// hand, and names under one emoji (docs/prd_reminders.md steps 2 to 4).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useQuick } from './quick.ts'
import { useUi } from './ui.ts'
import { useSettings } from './settings.ts'
import { history } from './history.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import type { Repeat } from '../domain/series.ts'
import { virtualOccurrences } from '../domain/series.ts'
import type { InstantRecord } from '../domain/entities.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { DAY, HOUR, MINUTE } from '../domain/time.ts'
import { ringKey } from '../domain/alarms.ts'

const T = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
const NOW = T(10, 9)
const GAPS = [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [], chimes: [] })
  useQuick.setState({ stopwatch: { marks: [], stopped: false } })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS, timelineFilter: [], tagReviewed: [], stopwatchKeepStart: true })
  useUi.setState({ toast: null, seriesHint: null })
  history.clear()
})
afterEach(() => { vi.useRealTimers() })

const todos = () => useEntities.getState().todos ?? []
const instants = () => useEntities.getState().instants
const inst = (id: string) => entities.getInstant(id)!
const atOf = (id: string) => instants().find(i => i.todo?.id === id && i.todo.role === 'at')
const every = (h: number): Repeat => ({ kind: 'minutes', every: h * 60 })
const toast = () => useUi.getState().toast

function reminder(text: string, ts: number, repeat: Repeat = every(3), gaps = GAPS) {
  const id = act.addTodo(text)!
  act.scheduleTodo(id, ts)
  act.repeatInstant(atOf(id)!.id, repeat)
  const first = entities.getTodo(id)!
  act.setTodoRepeatAfter(first.seriesId!, 'done')
  if (gaps.length > 0) act.setSeriesGaps(first.seriesId!, gaps)
  return { id: first.id, seriesId: first.seriesId! }
}
/** The open ones' times, soonest first. */
const open = (seriesId: string) => todos().filter(t => t.seriesId === seriesId && t.status === 'open').map(t => atOf(t.id)!).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
const openTs = (seriesId: string) => open(seriesId).map(i => i.tsEpochMs)
/** What the timeline shows ahead: what is stored and still to do, and the forecasts. */
const forecasts = (seriesId: string, to = T(11, 9)): InstantRecord[] =>
  virtualOccurrences(entities.getGroup(seriesId) ? [entities.getGroup(seriesId)!] : [], instants(), Date.now(), Date.now(), to, todos())
const forecastTs = (seriesId: string, to?: number) => forecasts(seriesId, to).map(i => i.tsEpochMs)
/** Taps a forecast at `ts`: held, as the timeline does. */
const hold = (seriesId: string, ts: number) => { const f = forecasts(seriesId, ts + DAY).find(i => i.tsEpochMs === ts)!; act.holdVirtual(f); useView.setState({ currentSelectedInstantId: f.id }); return f.id }
const move = (id: string, ts: number) => act.setInstantAt(id, ts)

describe('what was done sets the gap', () => {
  it('a choice tapped with Done', () => {
    const r = reminder('💊 Med A', NOW)
    const done = act.doneTodo(r.id, { choice: '8' })!
    expect(inst(done).ownName).toBe('Med A 8')
    expect(entities.getTodo(r.id)?.ownName).toBe('Med A 8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    // The next is not an 8 by itself; those after it go by what was done last.
    expect(open(r.seriesId)[0].ownName).toBe('Med A')
    expect(forecastTs(r.seriesId)).toEqual([T(10, 21), T(11, 3), T(11, 9)])
  })

  it('a plain Done asks which, and the answer moves the next one; changing it moves it back', () => {
    const r = reminder('💊 Med A', NOW)
    const done = act.doneTodo(r.id)!
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    const t = toast()!
    expect([t.action!.label, ...(t.more ?? []).map(a => a.label)]).toEqual(['4', '8'])
    t.more![0].run()
    expect(inst(done).ownName).toBe('Med A 8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.setChoice(done, '4')
    expect(inst(done).ownName).toBe('Med A 4')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.renameInstant(done, 'Med A 8 with food')
    // "8" in the middle is no choice.
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.renameInstant(done, 'Med A 8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    expect(todos().filter(x => x.seriesId === r.seriesId)).toHaveLength(2)
  })

  it('done before it was due, changing what was done still moves the next one, either way', () => {
    // Planned for 3p, done at 9a.
    const r = reminder('💊 Med A', T(10, 15))
    const done = act.doneTodo(r.id, { choice: '8' })!
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.setChoice(done, '4')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.setChoice(done, '8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    // And again: the next one's slot is before the one just done by now.
    act.setChoice(done, '4')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.setChoice(done, '8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.setChoice(done, null)
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    expect(todos().filter(x => x.seriesId === r.seriesId)).toHaveLength(2)
  })

  it('done before it was due with the short one, taken for the long one by mistake, and back', () => {
    const r = reminder('💊 Med A', T(10, 15))
    const done = act.doneTodo(r.id, { choice: '4' })!
    act.setChoice(done, '8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.setChoice(done, '4')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
  })

  it('done before it was due: its ✓ moved moves the next one, and Open again takes that away', () => {
    const r = reminder('💊 Med A', T(10, 15))
    const done = act.doneTodo(r.id, { choice: '4' })!
    act.setInstantAt(done, T(10, 8))
    expect(openTs(r.seriesId)).toEqual([T(10, 11)])
    act.setInstantAt(done, T(10, 8, 30))
    expect(openTs(r.seriesId)).toEqual([T(10, 11, 30)])
    act.reopenTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
  })

  it('an entry logged before it was due, then changed, or taken back', () => {
    const r = reminder('💊 Med A', T(10, 15))
    const id = entities.createInstant(NOW, '8')
    act.setTag(id, '💊')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.setChoice(id, '4')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.setTag(id, undefined)
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
  })

  it('days apart too', () => {
    const r = reminder('🏋️ Lift', T(12, 9), { kind: 'interval', every: 2 }, [{ choice: 'light', ms: DAY }, { choice: 'heavy', ms: 3 * DAY }])
    const done = act.doneTodo(r.id, { choice: 'heavy' })!
    expect(openTs(r.seriesId)).toEqual([T(13, 9)])
    act.setChoice(done, 'light')
    expect(openTs(r.seriesId)).toEqual([T(11, 9)])
    act.setChoice(done, 'heavy')
    expect(openTs(r.seriesId)).toEqual([T(13, 9)])
  })

  it('renamed from its row in the Todos tab, its ✓ says it too and the next one moves', () => {
    const r = reminder('💊 Med A', NOW)
    const done = act.doneTodo(r.id, { choice: '8' })!
    act.renameTodo(r.id, 'Med A 4')
    expect(inst(done).ownName).toBe('Med A 4')
    expect(entities.getTodo(r.id)?.ownName).toBe('Med A 4')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
  })

  it('logged as an entry named with it, or given it after', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = entities.createInstant(NOW, '')
    act.setTag(id, '💊')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    expect(toast()).toBeNull()
    act.setChoice(id, '8')
    expect(inst(id).ownName).toBe('8')
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
  })

  it('never in quiet hours, however long the gap', () => {
    const r = reminder('💊 Med A', T(10, 20), { kind: 'minutes', every: 180, quiet: [{ from: '23:00', to: '08:00' }] })
    vi.setSystemTime(T(10, 20))
    act.doneTodo(r.id, { choice: '8' })
    expect(openTs(r.seriesId)).toEqual([T(11, 8)])
  })

  it('planned ahead: Done takes it, and those after it go by it', () => {
    const r = reminder('💊 Med A', NOW)
    act.doneTodo(r.id, { choice: '4' })
    const next = open(r.seriesId)[0]
    act.setChoice(next.id, '8')
    expect(inst(next.id).ownName).toBe('Med A 8')
    expect(forecastTs(r.seriesId)).toEqual([T(10, 18), T(11, 0), T(11, 6)])
    vi.setSystemTime(T(10, 12))
    act.doneTodo(next.todo!.id)
    expect(toast()?.action?.label).not.toBe('4')
    expect(openTs(r.seriesId)).toEqual([T(10, 18)])
    // Just where they were shown before it was done.
    expect(forecastTs(r.seriesId, T(11, 6))).toEqual([T(11, 0), T(11, 6)])
  })

  it('setting the choices up recounts the next one', () => {
    const r = reminder('💊 Med A', NOW, every(3), [])
    act.doneTodo(r.id)
    act.renameInstant(instants().find(i => i.todo?.role === 'done')!.id, 'Med A 8')
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.setSeriesGaps(r.seriesId, GAPS)
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.setSeriesGaps(r.seriesId, [])
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    expect(entities.getGroup(r.seriesId)?.todo?.gaps).toBeUndefined()
  })
})

describe('looking ahead', () => {
  it('a forecast moved stays put, the rest follow it, and Done still makes the one before it', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = hold(r.seriesId, T(10, 16))
    move(id, T(10, 17))
    expect(inst(id)).toMatchObject({ tsEpochMs: T(10, 17), seriesEdited: true, todo: { role: 'at' } })
    expect(inst(id).virtual).toBeUndefined()
    expect(useUi.getState().seriesHint).toBeNull()
    expect(openTs(r.seriesId)).toEqual([T(10, 10), T(10, 17)])
    expect(forecastTs(r.seriesId, T(10, 23))).toEqual([T(10, 13), T(10, 20), T(10, 23)])
    vi.setSystemTime(T(10, 10))
    act.doneTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 13), T(10, 17)])
    vi.setSystemTime(T(10, 13, 30))
    act.doneTodo(open(r.seriesId)[0].todo!.id, { choice: '4' })
    expect(openTs(r.seriesId)).toEqual([T(10, 17)])
    expect(toast()?.text).not.toContain('moves on')
  })

  it('done late, the one put ahead moves on when it would come too soon, and says so', () => {
    const r = reminder('💊 Med A', T(10, 10))
    move(hold(r.seriesId, T(10, 13)), T(10, 13, 20))
    vi.setSystemTime(T(10, 11))
    act.doneTodo(r.id, { choice: '4' })
    expect(openTs(r.seriesId)).toEqual([T(10, 14)])
    expect(toast()?.text).toContain('moves on to')
  })

  it('done late, the ones put ahead after it move on in their turn, never two at once', () => {
    const r = reminder('💊 Med A', T(10, 10))
    move(hold(r.seriesId, T(10, 13)), T(10, 13, 20))
    move(hold(r.seriesId, T(10, 16, 20)), T(10, 16, 30))
    vi.setSystemTime(T(10, 13, 10))
    act.doneTodo(r.id, { choice: '4' })
    expect(openTs(r.seriesId)).toEqual([T(10, 16, 10), T(10, 19, 10)])
  })

  it('one skipped stays skipped, with a later one moved or given a choice', () => {
    for (const change of ['move', 'choice']) {
      useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
      vi.setSystemTime(T(10, 9))
      const r = reminder('💊 Med A', T(10, 10))
      act.skipOccurrence(hold(r.seriesId, T(10, 13)))
      const later = hold(r.seriesId, T(10, 16))
      if (change === 'move') move(later, T(10, 17))
      else act.setChoice(later, '4')
      const at = inst(later).tsEpochMs
      expect(forecastTs(r.seriesId, T(10, 15))).toEqual([])
      vi.setSystemTime(T(10, 10))
      act.doneTodo(r.id, { choice: '4' })
      expect(openTs(r.seriesId)).toEqual([at])
    }
  })

  it('the next one moved a whole gap sooner: one still shows where it was, and Done makes it', () => {
    const r = reminder('💊 Med A', T(10, 13))
    move(open(r.seriesId)[0].id, T(10, 10))
    expect(forecastTs(r.seriesId, T(10, 19))).toEqual([T(10, 13), T(10, 16), T(10, 19)])
    // It can be changed like any other, though that was the id and the slot of the one moved.
    const shown = forecasts(r.seriesId)
    expect(new Set([...instants(), ...shown].map(i => i.id)).size).toBe(instants().length + shown.length)
    act.setChoice(hold(r.seriesId, T(10, 13)), '8')
    expect(openTs(r.seriesId)).toEqual([T(10, 10), T(10, 13)])
    expect(forecastTs(r.seriesId, T(10, 19))).toEqual([T(10, 19)])
    act.syncSeries()
    vi.setSystemTime(T(10, 10))
    act.doneTodo(r.id, { choice: '4' })
    expect(openTs(r.seriesId)).toEqual([T(10, 13)])
  })

  it('skipped: it stays to say so, without alarms, and the next keeps to the beat', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = hold(r.seriesId, T(10, 13))
    act.skipOccurrence(id)
    expect(entities.getTodo(inst(id).todo!.id)?.status).toBe('dropped')
    expect(inst(id).alarms).toBeUndefined()
    expect(forecastTs(r.seriesId, T(10, 19))).toEqual([T(10, 16), T(10, 19)])
    vi.setSystemTime(T(10, 10, 5))
    act.doneTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 16, 5)])
  })

  it('with one skipped, the next one’s choice still moves those after it, and Done sets what they said', () => {
    for (const skip of [T(10, 13), T(10, 16)]) for (const [choice, first] of [['4', skip === T(10, 13) ? T(10, 16) : T(10, 13)], ['8', skip === T(10, 13) ? T(10, 16) : T(10, 22)]] as const) {
      useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
      vi.setSystemTime(T(10, 9))
      const r = reminder('💊 Med A', T(10, 10))
      act.skipOccurrence(hold(r.seriesId, skip))
      act.setChoice(open(r.seriesId)[0].id, choice)
      expect(forecastTs(r.seriesId, T(10, 23))[0]).toBe(first)
      vi.setSystemTime(T(10, 10))
      act.doneTodo(r.id, { choice })
      expect(openTs(r.seriesId)).toEqual([first])
    }
  })

  it('the next one’s choice sets all those after it: one skipped, taken back or not (owner 2026-12-27: 2m/4m)', () => {
    const r = reminder('Water', T(10, 9, 2), { kind: 'minutes', every: 2 }, [{ choice: 'H', ms: 2 * MINUTE }, { choice: 'G', ms: 4 * MINUTE }])
    const next = () => open(r.seriesId)[0].id
    const ahead = () => forecastTs(r.seriesId, T(10, 10)).slice(0, 4).map(t => (t - T(10, 9)) / MINUTE)
    const both = () => ['G', 'H'].map(c => { act.selectInstant(next()); act.setChoice(next(), c); return ahead() })
    const plain = [[6, 10, 14, 18], [4, 6, 8, 10]]
    expect(both()).toEqual(plain)
    for (const [at, skipped] of [[4, [[6, 10, 14, 18], [6, 8, 10, 12]]], [6, [[10, 14, 18, 22], [4, 8, 10, 12]]]] as const) for (const back of ['undo', 'reset']) {
      const id = hold(r.seriesId, T(10, 9, at))
      act.skipOccurrence(id)
      expect(both()).toEqual(skipped)
      if (back === 'reset') act.resetOccurrence(id)
      else while (entities.getInstant(id)?.seriesEdited) act.undo()
      expect(both()).toEqual(plain)
    }
  })

  it('moving the next one, those after it ride along, and stay so far from it once it lands', () => {
    const r = reminder('💊 Med A', T(10, 10))
    act.skipOccurrence(hold(r.seriesId, T(10, 13)))
    const before = forecasts(r.seriesId, T(10, 22))
    expect(before.map(i => i.tsEpochMs)).toEqual([T(10, 16), T(10, 19), T(10, 22)])
    const id = open(r.seriesId)[0].id
    act.enterMove(id); engine.cancelTransition()
    const mm = useView.getState().moveMode!
    expect(before.map(i => mm.riders?.[i.id])).toEqual([6 * HOUR, 9 * HOUR, 12 * HOUR])
    act.moveInstantTo(T(10, 10, 40))
    expect(useView.getState().moveMode).toBeNull()
    expect(forecastTs(r.seriesId, T(10, 23))).toEqual([T(10, 16, 40), T(10, 19, 40), T(10, 22, 40)])
    // Only it was moved: none of those that rode along is made.
    expect(openTs(r.seriesId)).toEqual([T(10, 10, 40)])
  })

  it('moving the next one, those after one put ahead by hand stay with that one', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const placed = hold(r.seriesId, T(10, 16))
    move(placed, T(10, 17))
    act.enterMove(open(r.seriesId)[0].id); engine.cancelTransition()
    expect(Object.values(useView.getState().moveMode!.riders ?? {})).toEqual([3 * HOUR])
    act.cancelMove()
    expect(openTs(r.seriesId)).toEqual([T(10, 10), T(10, 17)])
  })

  it('the next one skipped: the one after is counted from it; Reset takes that back', () => {
    const r = reminder('💊 Med A', T(10, 9))
    act.doneTodo(r.id)
    const next = open(r.seriesId)[0]
    act.deleteOccurrences(next.id, 'this')
    expect(inst(next.id).tsEpochMs).toBe(T(10, 12))
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    act.resetOccurrence(next.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    expect(todos().filter(t => t.seriesId === r.seriesId && t.status === 'dropped')).toHaveLength(0)
    expect(forecastTs(r.seriesId, T(10, 15))).toEqual([T(10, 15)])
  })

  it('the first there ever was, skipped and reset, is to do again', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = open(r.seriesId)[0].id
    act.wontDoTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 13)])
    act.resetOccurrence(id)
    expect(openTs(r.seriesId)).toEqual([T(10, 10)])
    expect(inst(id).alarms).toHaveLength(1)
  })

  it('a moved one reset is a forecast again, and stays selected', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = hold(r.seriesId, T(10, 13))
    move(id, T(10, 14))
    expect(act.canReset(inst(id))).toBe(true)
    act.resetOccurrence(id)
    expect(openTs(r.seriesId)).toEqual([T(10, 10)])
    expect(todos().filter(t => t.seriesId === r.seriesId)).toHaveLength(1)
    const sel = useView.getState().currentSelectedInstantId!
    expect(inst(sel)).toMatchObject({ virtual: true, tsEpochMs: T(10, 13) })
  })

  it('moved before the next one, it is the next one', () => {
    const r = reminder('💊 Med A', T(10, 12))
    move(hold(r.seriesId, T(10, 15)), T(10, 11))
    const [first] = open(r.seriesId)
    expect(first.tsEpochMs).toBe(T(10, 11))
    expect(entities.getTodo(first.todo!.id)!.occurrence! < entities.getTodo(r.id)!.occurrence!).toBe(true)
    // Done on the later one, still ahead, does the one there is to do now.
    act.doneTodo(r.id)
    expect(entities.getTodo(first.todo!.id)?.status).toBe('done')
  })

  it('a skipped one coming by never passes the one still to do', () => {
    const r = reminder('💊 Med A', T(10, 10))
    act.skipOccurrence(hold(r.seriesId, T(10, 13)))
    vi.setSystemTime(T(10, 13, 30))
    act.passTodos()
    expect(entities.getTodo(r.id)?.status).toBe('open')
  })

  it('undo takes a skip, a move or a choice back whole', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const before = JSON.stringify(todos())
    move(hold(r.seriesId, T(10, 13)), T(10, 14))
    act.undo()
    expect(JSON.stringify(todos())).toBe(before)
    expect(openTs(r.seriesId)).toEqual([T(10, 10)])
    act.skipOccurrence(open(r.seriesId)[0].id)
    act.undo()
    expect(openTs(r.seriesId)).toEqual([T(10, 10)])
  })

  it('a count of Occurrences counts the ones put ahead too', () => {
    const r = reminder('💊 Med A', T(10, 10))
    entities.putGroup({ ...entities.getGroup(r.seriesId)!, endsBy: { count: 3, since: T(10, 10) } })
    expect(forecastTs(r.seriesId)).toEqual([T(10, 13), T(10, 16)])
    move(hold(r.seriesId, T(10, 13)), T(10, 14))
    expect(forecastTs(r.seriesId)).toEqual([T(10, 17)])
  })
})

describe('names under one emoji', () => {
  const log = (label = '') => { const id = entities.createInstant(Date.now(), label); act.setTag(id, '💊'); return id }
  const two = () => ({ a: reminder('💊 Med A', T(10, 10)), b: reminder('💊 Vitamin D', T(11, 9), { kind: 'interval', every: 1 }, []) })

  it('the name says which repeat an entry is for', () => {
    const { a, b } = two()
    const id = log('Vitamin D')
    expect(inst(id).todo?.id).toBe(b.id)
    expect(entities.getTodo(a.id)?.status).toBe('open')
  })

  it('picked after, for one logged without a name; picked again, it counts for the other', () => {
    const { a, b } = two()
    const id = log()
    expect(inst(id).todo).toBeUndefined()
    act.pickName(id, 'Med A')
    expect(inst(id)).toMatchObject({ ownName: 'Med A', todo: { id: a.id, role: 'done' } })
    act.setChoice(id, '8')
    expect(inst(id).ownName).toBe('Med A 8')
    expect(openTs(a.seriesId)).toEqual([T(10, 15)])
    act.pickName(id, 'Vitamin D')
    expect(inst(id).todo?.id).toBe(b.id)
    expect(entities.getTodo(a.id)).toMatchObject({ status: 'open', ownName: 'Med A' })
    expect(openTs(a.seriesId)).toEqual([T(10, 10)])
  })

  it('a name of its own with no repeat changes nothing', () => {
    const r = reminder('💊 Med A', T(10, 10))
    act.setTagNames('💊', ['Med A', 'Vitamin D'])
    const id = log('Vitamin D')
    expect(inst(id).todo).toBeUndefined()
    expect(entities.getTodo(r.id)?.status).toBe('open')
  })
})

describe('daily as the picker makes it (every day of the week), counted from done', () => {
  const daily: Repeat = { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] }
  it('comes the next day, and the timeline shows one a day', () => {
    const r = reminder('Daily test', T(10, 22), daily, [])
    expect(forecastTs(r.seriesId, T(13, 23))).toEqual([T(11, 22), T(12, 22), T(13, 22)])
    act.doneTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(11, 22)])
    // Done early again: still the day after.
    act.doneTodo(open(r.seriesId)[0].todo!.id)
    expect(openTs(r.seriesId)).toEqual([T(11, 22)])
  })
  it('one put a week out before this was fixed: moved to tomorrow and done, it is daily again', () => {
    const r = reminder('Daily test', T(17, 22), daily, [])
    act.rescheduleTodo(r.id, T(11, 22))
    vi.setSystemTime(T(11, 22, 5))
    act.doneTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(12, 22)])
  })
  it('one of the next moved a day on doesn’t swallow the one before it', () => {
    const r = reminder('Daily test', T(10, 22), daily, [])
    move(hold(r.seriesId, T(12, 22)), T(12, 23))
    act.doneTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(11, 22), T(12, 23)])
  })
})

describe('data from 0.15.3, whose early ones could share a date', () => {
  it('each keeps its place, counts once, and the next is still made; opened again, only it is open', () => {
    const r = reminder('Pill', T(11, 12), { kind: 'interval', every: 1 }, [])
    act.setSeriesEnds(r.seriesId, { count: 4 })
    // Two done early today, both still under tomorrow's date, as 0.15.3 stored them.
    const key = '2026-12-11'
    const old = (id: string, h: number) => {
      entities.addTodos([{ id, ownName: 'Pill', createdAt: 0, status: 'done', closedAt: T(10, h), order: 0, seriesId: r.seriesId, occurrence: key }])
      entities.addInstants([{ id: `i-${id}`, tsEpochMs: T(10, h), ownName: 'Pill', seriesId: r.seriesId, occurrence: key, todo: { id, role: 'done' } }])
    }
    old('a', 6)
    old('b', 7)
    act.doneTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(11, 12)])
    act.syncSeries()
    expect(instants().filter(i => i.seriesId === r.seriesId)).toHaveLength(4)
    expect(new Set(instants().map(i => i.occurrence)).size).toBe(4)
    act.reopenTodo(r.id)
    expect(open(r.seriesId).map(i => i.todo!.id)).toEqual([r.id])
    // The fourth is the last its count allows.
    act.doneTodo(r.id)
    act.doneTodo(open(r.seriesId)[0].todo!.id)
    expect(openTs(r.seriesId)).toEqual([])
  })
})

describe("an unnamed todo, called by its habit's name", () => {
  it('takes a subcategory, and what was chosen, as its name', () => {
    const at = entities.createInstant(T(10, 10), '')
    act.setTag(at, '💊')
    act.renameTag('💊', 'Meds')
    act.makeInstantTodo(at)
    const id = inst(at).todo!.id
    expect(entities.getTodo(id)?.ownName).toBe('')
    act.repeatInstant(at, every(3))
    const seriesId = entities.getTodo(id)!.seriesId!
    act.setTodoRepeatAfter(seriesId, 'done') // a dynamic repeat counts from Done
    act.setSeriesGaps(seriesId, GAPS)
    act.nameTodo(id, 'Med A', true)
    expect(entities.getTodo(id)?.ownName).toBe('Med A')
    act.setChoice(at, '8')
    expect(inst(at).ownName).toBe('Med A 8')
    act.setChoice(at, null)
    act.nameTodo(id, null)
    act.doneTodo(id, { choice: '4' })
    expect(inst(at)).toMatchObject({ ownName: 'Meds 4', todo: { id, role: 'done' } })
  })
})

describe("a todo's subcategory", () => {
  it("a repeating one's goes on the repeat and all still to do, as its emoji does, in one undo step", () => {
    const r = reminder('💊 Stuff', T(10, 10))
    act.setTagNames('💊', ['Med A', 'Vitamin D'])
    act.nameTodo(r.id, 'Med A')
    expect(entities.getGroup(r.seriesId)?.ownName).toBe('Med A Stuff')
    expect(entities.getTodo(r.id)?.ownName).toBe('Med A Stuff')
    expect(atOf(r.id)).toMatchObject({ ownName: 'Med A Stuff' })
    expect(atOf(r.id)?.seriesEdited).toBeFalsy()
    expect(forecasts(r.seriesId)[0].ownName).toBe('Med A Stuff')
    // An entry of the other is not its Done.
    const id = entities.createInstant(Date.now(), 'Vitamin D'); act.setTag(id, '💊')
    expect(entities.getTodo(r.id)?.status).toBe('open')
    act.nameTodo(r.id, null)
    expect(entities.getGroup(r.seriesId)?.ownName).toBe('Stuff')
    act.undo()
    expect(entities.getGroup(r.seriesId)?.ownName).toBe('Med A Stuff')
  })

  it("the habit's own name gives way to it and comes back; what was done keeps what it says", () => {
    const r = reminder('💊 Meds', T(10, 10))
    act.renameTag('💊', 'Meds')
    act.setTagNames('💊', ['Med A'])
    act.doneTodo(r.id)
    const next = open(r.seriesId)[0].todo!.id
    act.pickName(atOf(next)!.id, 'Med A')
    expect(entities.getTodo(next)?.ownName).toBe('Med A')
    expect(entities.getTodo(r.id)?.ownName).toBe('Meds')
    act.nameTodo(next, null)
    expect(entities.getTodo(next)?.ownName).toBe('Meds')
  })

  it('added with it', () => {
    const id = act.addTodo('💊 Stuff')!
    act.nameTodo(id, 'Zinc', true)
    expect(entities.getTodo(id)?.ownName).toBe('Zinc Stuff')
    expect(useEntities.getState().tags[0].names).toEqual(['Zinc'])
  })
})

describe('minutes apart, not the clock', () => {
  it('one logged at 9:07 has its next at 12:07', () => {
    const r = reminder('💊 Med A', T(10, 10))
    vi.setSystemTime(NOW + 7 * MINUTE)
    act.doneTodo(r.id, { choice: '4' })
    expect(openTs(r.seriesId)).toEqual([T(10, 12, 7)])
  })
})

describe('rings again until done', () => {
  const ring = (id: string) => ringKey(id, inst(id).alarms!.at(-1)!.id)
  it('another alarm, the time where it was, never in quiet hours; Done ends it', () => {
    const r = reminder('💊 Med A', T(10, 22), { kind: 'minutes', every: 180, quiet: [{ from: '23:00', to: '08:00' }] })
    act.setSeriesSnooze(r.seriesId, { min: 15, auto: true })
    const id = open(r.seriesId)[0].id
    vi.setSystemTime(T(10, 22, 5))
    act.nagElsewhere(ring(id))
    expect(inst(id).tsEpochMs).toBe(T(10, 22))
    expect(inst(id).alarms!.map(a => [T(10, 22) - a.offsetMs, a.answered])).toEqual([[T(10, 22), 'dismissed'], [T(10, 22, 20), undefined]])
    vi.setSystemTime(T(10, 22, 25))
    act.nagElsewhere(ring(id))
    vi.setSystemTime(T(10, 22, 50))
    act.nagElsewhere(ring(id))
    // The first and the last stay; held till morning.
    expect(inst(id).alarms!.map(a => T(10, 22) - a.offsetMs)).toEqual([T(10, 22), T(10, 22, 40), T(11, 8)])
    act.doneTodo(r.id)
    expect((inst(id).alarms ?? []).some(a => !a.answered)).toBe(false)
  })
  it('not a plain one, nor a warning, nor with it off', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = open(r.seriesId)[0].id
    expect(act.nagElsewhere(ring(id))).toBeUndefined()
    act.setSeriesSnooze(r.seriesId, { min: 15, auto: true })
    act.addAlarmAt(id, 5 * MINUTE)
    expect(act.nagElsewhere(ringKey(id, inst(id).alarms!.find(a => a.offsetMs > 0)!.id))).toBeUndefined()
    act.setSeriesSnooze(r.seriesId, { auto: false })
    expect(entities.getGroup(r.seriesId)?.todo).toMatchObject({ snoozeMin: 15 })
    expect(entities.getGroup(r.seriesId)?.todo?.autoSnooze).toBeUndefined()
  })
})

describe('the ringing card', () => {
  it('its Snooze is the repeat’s own', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = open(r.seriesId)[0].id
    const key = ringKey(id, inst(id).alarms![0].id)
    expect(act.snoozeMinutesFor(key)).toBe(5)
    act.setSeriesSnooze(r.seriesId, { min: 20 })
    expect(act.snoozeMinutesFor(key)).toBe(20)
    vi.setSystemTime(T(10, 10, 1))
    act.snoozeElsewhere(key)
    expect(openTs(r.seriesId)).toEqual([T(10, 10, 21)])
  })
  it('says when the next would be', () => {
    const r = reminder('💊 Med A', NOW)
    expect([act.nextIfDone(r.id), act.nextIfDone(r.id, '4'), act.nextIfDone(r.id, '8')]).toEqual([T(10, 12), T(10, 12), T(10, 15)])
    move(hold(r.seriesId, T(10, 12)), T(10, 12, 30))
    expect([act.nextIfDone(r.id, '4'), act.nextIfDone(r.id, '8')]).toEqual([T(10, 12, 30), T(10, 15)])
  })
})

describe('with several at once and Move to cursor', () => {
  /** A dose logged by its emoji at `ts`: it takes the open one's place. */
  const log = (ts: number, label = '') => { const id = entities.createInstant(ts, label); act.setTag(id, '💊'); return id }

  it('an emoji put on several counts the latest one, no offer', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const ids = [T(10, 5), T(10, 8)].map(ts => entities.createInstant(ts, ''))
    useUi.setState({ toast: null })
    act.bulkTag(new Set(ids), '💊')
    expect(ids.map(id => inst(id).todo?.role)).toEqual([undefined, 'done'])
    expect(openTs(r.seriesId)).toEqual([T(10, 11)])
  })

  it('an emoji taken off an entry that counted gives the plan back, and leaves the repeat its own', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = log(T(10, 8))
    expect(openTs(r.seriesId)).toEqual([T(10, 11)])
    expect(act.bulkTag(new Set([id]), undefined)).toBe(1)
    expect(inst(id)).toMatchObject({ tsEpochMs: T(10, 8) })
    expect([inst(id).tag, inst(id).todo]).toEqual([undefined, undefined])
    expect(entities.getGroup(r.seriesId)?.todo?.tag).toBe('💊')
    expect(openTs(r.seriesId)).toEqual([T(10, 10)])
  })

  it('entries deleted together give the plan back', () => {
    const r = reminder('💊 Med A', T(10, 6))
    const ids = [log(T(10, 5)), log(T(10, 8))]
    expect(openTs(r.seriesId)).toEqual([T(10, 11)])
    act.bulkDelete(new Set(ids))
    expect(ids.map(id => entities.getInstant(id))).toEqual([undefined, undefined])
    expect(openTs(r.seriesId)).toEqual([T(10, 6)])
    act.undo()
    expect(openTs(r.seriesId)).toEqual([T(10, 11)])
  })

  it('one ahead deleted with others is skipped: the repeat goes on from it', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const at = atOf(r.id)!.id
    const other = entities.createInstant(T(10, 7), 'other')
    act.bulkDelete(new Set([at, other]))
    expect(entities.getInstant(other)).toBeUndefined()
    expect(entities.getTodo(r.id)?.status).toBe('dropped')
    expect(openTs(r.seriesId)).toEqual([T(10, 13)])
  })

  it('a forecast comes to the cursor and stays there, the rest following on', () => {
    const r = reminder('💊 Med A', T(10, 10))
    const id = hold(r.seriesId, T(10, 13))
    act.focusCursorAt(T(10, 14), false)
    useView.setState({ currentSelectedInstantId: id })
    expect(act.canMoveToCursor(id)).toBe(true)
    expect(act.moveToCursor(id)).toBe(true)
    expect(inst(id)).toMatchObject({ tsEpochMs: T(10, 14), seriesEdited: true })
    expect(inst(id).virtual).toBeFalsy()
    expect(openTs(r.seriesId)).toEqual([T(10, 10), T(10, 14)])
    expect(forecastTs(r.seriesId)[0]).toBe(T(10, 17))
  })

  it('a ✓ brought to the cursor: the next is counted from there', () => {
    const r = reminder('💊 Med A', T(10, 9))
    const done = act.doneTodo(r.id)!
    expect(openTs(r.seriesId)).toEqual([T(10, 12)])
    act.focusCursorAt(T(10, 8), false)
    act.moveToCursor(done)
    expect(openTs(r.seriesId)).toEqual([T(10, 11)])
  })
})

describe('an entry logged late', () => {
  it('whose next one is already due leaves that one to do, not passed', () => {
    const { seriesId } = reminder('💊 Med A', T(10, 10))
    const entry = entities.createInstant(T(10, 1), 'Med A 4')
    act.setTag(entry, '💊')
    act.passTodos()
    expect(openTs(seriesId)).toEqual([T(10, 4)])
  })
})

describe('taken back', () => {
  it('a next one moved sooner and done, both undone: it rings at its own time again', () => {
    const r = reminder('💊 Med A', T(10, 10))
    move(atOf(r.id)!.id, T(10, 9, 30))
    vi.setSystemTime(T(10, 9, 30))
    act.doneTodo(r.id, { choice: '4' })
    act.undo()
    act.undo()
    expect(openTs(r.seriesId)).toEqual([T(10, 10)])
    expect(atOf(r.id)!.alarms!.map(a => a.answered)).toEqual([undefined])
  })
  it('done early by mistake, the next one changed, then opened again: one to do, not two', () => {
    const r = reminder('💊 Med A', T(10, 15))
    act.doneTodo(r.id, { choice: '4' })
    act.setChoice(open(r.seriesId)[0].id, '8')
    move(open(r.seriesId)[0].id, T(10, 13))
    act.reopenTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
    expect(entities.getGroup(r.seriesId)!.skips ?? []).toEqual([])
    // One put after it stays, ahead.
    act.doneTodo(r.id, { choice: '4' })
    move(open(r.seriesId)[0].id, T(10, 17))
    act.reopenTodo(r.id)
    expect(openTs(r.seriesId)).toEqual([T(10, 15), T(10, 17)])
  })

  it('done early by mistake, one after it skipped, then opened again: Reset on the skipped one leaves one to do', () => {
    const r = reminder('💊 Med A', T(10, 15))
    act.doneTodo(r.id, { choice: '4' })
    // The one after the next comes when this one was planned.
    const skipped = hold(r.seriesId, T(10, 15))
    act.skipOccurrence(skipped)
    act.reopenTodo(r.id)
    act.resetOccurrence(skipped)
    expect(openTs(r.seriesId)).toEqual([T(10, 15)])
  })
})

describe('done on its notification, one put ahead by hand moves on', () => {
  it('opened when that one has come too: it still rings, though the page rang it at its old time first', () => {
    const r = reminder('💊 Med A', T(10, 10), every(1), [{ choice: '4', ms: 4 * MINUTE }])
    act.setChoice(open(r.seriesId)[0].id, '4')
    move(hold(r.seriesId, T(10, 10, 4)), T(10, 10, 5))
    const placed = open(r.seriesId)[1] ?? instants().find(i => i.seriesId === r.seriesId && i.tsEpochMs === T(10, 10, 5))!
    // Done at 10:02 with the app closed, so it moves on to 10:06; opened at 10:07, before that is taken in.
    vi.setSystemTime(T(10, 10, 7))
    useAlarms.setState({ ringing: [{ instantId: placed.id, alarmId: placed.alarms![0].id, at: T(10, 10, 5) }] as never })
    act.doneElsewhere(r.id, T(10, 10, 2), '4')
    expect(inst(placed.id).tsEpochMs).toBe(T(10, 10, 6))
    expect(inst(placed.id).alarms!.map(a => a.answered)).toEqual([undefined])
  })
})

describe('a forecast you had selected, once the repeat no longer comes then', () => {
  /** Everything the timeline draws ahead: stored, held and computed. */
  const drawn = (seriesId: string, to = T(11, 0)) => [...instants().filter(i => i.seriesId === seriesId && i.todo?.role !== 'done' && i.tsEpochMs > Date.now()), ...forecasts(seriesId, to)]
    .map(i => i.tsEpochMs).filter(ts => ts <= to).sort((a, b) => a - b)

  it('goes when the next one is given a longer choice, and is not left there', () => {
    const r = reminder('💊 Med A', T(10, 10))
    hold(r.seriesId, T(10, 13))
    act.selectInstant(open(r.seriesId)[0].id)
    act.setChoice(open(r.seriesId)[0].id, '8')
    expect(drawn(r.seriesId)).toEqual([T(10, 10), T(10, 16), T(10, 22)])
    act.setChoice(open(r.seriesId)[0].id, '4')
    expect(drawn(r.seriesId)).toEqual([T(10, 10), T(10, 13), T(10, 16), T(10, 19), T(10, 22)])
  })
  it('still selected or focused as the choice is taken back: nothing is, and the view stays there', () => {
    const r = reminder('💊 Med A', T(10, 10))
    act.setChoice(open(r.seriesId)[0].id, '8')
    const id = hold(r.seriesId, T(10, 16))
    act.focusInstant(id, false)
    act.undo()
    // Without the 8 there is one at 4p too: it stays.
    expect(useView.getState().focusedInstantId).toBe(id)
    act.redo()
    act.setChoice(open(r.seriesId)[0].id, null)
    const at13 = hold(r.seriesId, T(10, 13))
    act.focusInstant(at13, false)
    act.setChoice(open(r.seriesId)[0].id, '8')
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'cursor', timeCenter: T(10, 13), currentSelectedInstantId: null })
    expect(drawn(r.seriesId)).toEqual([T(10, 10), T(10, 16), T(10, 22)])
  })
  it('done, the one made there takes its place, still selected, and is drawn once', () => {
    const r = reminder('💊 Med A', T(10, 10))
    hold(r.seriesId, T(10, 13))
    vi.setSystemTime(T(10, 10))
    act.doneTodo(r.id, { choice: '4' })
    expect(drawn(r.seriesId)).toEqual([T(10, 13), T(10, 16), T(10, 19), T(10, 22)])
    expect(useView.getState().currentSelectedInstantId).toBe(open(r.seriesId)[0].id)
  })
})
