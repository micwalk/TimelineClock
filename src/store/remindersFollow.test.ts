// A dynamic repeat's next one follows the ✓ it is counted from, sooner or later, and stays the same one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MINUTE } from '../domain/time.ts'
import { findDueAlarms, ringTime } from '../domain/alarms.ts'
import { desiredNativeAlarms } from '../domain/nativeNotifications.ts'
import { virtualOccurrences } from '../domain/series.ts'
import * as act from './actions.ts'
import { useAlarms } from './alarms.ts'
import { entities, namesIn, useEntities } from './entities.ts'
import { useUi } from './ui.ts'

const T0 = new Date(2026, 11, 26, 20, 46, 0).getTime()
const GAPS = [{ choice: 'Short', ms: 2 * MINUTE }, { choice: 'Long', ms: 4 * MINUTE }]
const open = () => useEntities.getState().instants.filter(i => i.todo?.role === 'at').sort((a, b) => a.tsEpochMs - b.tsEpochMs)
const inst = (id: string) => useEntities.getState().instants.find(i => i.id === id)!

/** A dynamic todo due at T0, done 8 s late as `choice`. */
function doneAs(choice: string) {
  const id = act.addTodo('Water')!
  act.scheduleTodo(id, T0)
  act.setDynamicRepeat(open()[0].id, GAPS, MINUTE)
  vi.setSystemTime(T0 + 8000)
  return { todoId: id, done: act.doneTodo(id, { choice })! }
}

beforeEach(() => {
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useAlarms.setState({ ringing: [], chimes: [], answered: [] })
  useUi.setState({ toast: null })
  vi.useFakeTimers({ toFake: ['Date'], now: T0 - 5 * MINUTE })
})
afterEach(() => { vi.useRealTimers(); useAlarms.setState({ answered: [] }) })

describe('the next one follows the ✓', () => {
  it('done some seconds late, it is the gap later to the minute', () => {
    doneAs('Short')
    expect(open()[0].tsEpochMs).toBe(T0 + 2 * MINUTE)
  })
  it('Long to Short brings it closer, Short to Long takes it later: the same one, its row still open', () => {
    const { done } = doneAs('Long')
    const next = open()[0]
    expect(next.tsEpochMs).toBe(T0 + 4 * MINUTE)
    act.setChoice(done, 'Short')
    expect(open()).toHaveLength(1)
    expect(open()[0]).toMatchObject({ id: next.id, todo: next.todo, tsEpochMs: T0 + 2 * MINUTE })
    act.setChoice(done, 'Long')
    expect(open()[0]).toMatchObject({ id: next.id, tsEpochMs: T0 + 4 * MINUTE })
  })
  it('given a choice of its own, it still comes closer, and keeps that choice', () => {
    const { done } = doneAs('Long')
    act.setChoice(open()[0].id, 'Long')
    const next = open()[0]
    act.setChoice(done, 'Short')
    expect(open()).toHaveLength(1)
    expect(open()[0]).toMatchObject({ id: next.id, tsEpochMs: T0 + 2 * MINUTE, ownName: 'Water Long' })
  })
  it('moved by hand, it stays unless it would come too soon', () => {
    const { done } = doneAs('Short')
    act.setInstantAt(open()[0].id, T0 + 3 * MINUTE)
    const next = open()[0].id
    act.setChoice(done, 'Long')
    expect(inst(next).tsEpochMs).toBeGreaterThanOrEqual(T0 + 4 * MINUTE)
  })
  it('a choice’s gap or Otherwise changed keeps the todo it was changed on', () => {
    doneAs('Long')
    const next = open()[0]
    act.setDynamicRepeat(next.id, [GAPS[0], { choice: 'Long', ms: 6 * MINUTE }], MINUTE)
    expect(open()[0]).toMatchObject({ id: next.id, todo: next.todo, tsEpochMs: T0 + 6 * MINUTE })
    act.setDynamicRepeat(next.id, [GAPS[0], { choice: 'Long', ms: 6 * MINUTE }], 3 * MINUTE)
    expect(open().map(i => i.id)).toEqual([next.id])
  })
  it('one undo puts it back', () => {
    const { done } = doneAs('Long')
    const next = open()[0]
    act.setChoice(done, 'Short')
    act.undo()
    expect(inst(done).ownName).toBe('Water Long')
    expect(open()[0]).toMatchObject({ id: next.id, tsEpochMs: T0 + 4 * MINUTE })
  })
})

describe('answered on the notification', () => {
  it('Done there leaves a card, not a toast; an old one or a widget’s leaves none', () => {
    const id = act.addTodo('Water')!
    act.scheduleTodo(id, T0)
    vi.setSystemTime(T0 + 3 * MINUTE)
    act.doneElsewhere(id, T0 + MINUTE)
    expect(useAlarms.getState().answered).toEqual([{ todoId: id, how: 'done' }])
    act.clearAnswered(id)
    const early = act.addTodo('Tea')!
    act.scheduleTodo(early, T0 + 60 * MINUTE)
    act.doneElsewhere(early, T0 + 2 * MINUTE)
    const old = act.addTodo('Bins')!
    act.scheduleTodo(old, T0 + 4 * MINUTE)
    vi.setSystemTime(T0 + 300 * MINUTE)
    act.doneElsewhere(old, T0 + 5 * MINUTE)
    expect(useAlarms.getState().answered).toEqual([])
  })
  it('Snooze there says until when', () => {
    const id = act.addTodo('Water')!
    act.scheduleTodo(id, T0)
    const at = open()[0]
    vi.setSystemTime(T0 + MINUTE)
    act.snoozeFromNotification(`${at.id}|${at.alarms![0].id}`, T0 + 6 * MINUTE)
    expect(useAlarms.getState().answered).toEqual([{ todoId: id, how: 'snooze' }])
    expect(open()[0].tsEpochMs).toBe(T0 + 6 * MINUTE)
  })
})

// Owner 2026-12-27: a ✓ moved 10 minutes back left the next one in the past, silent, with only
// forecasts ahead of it that looked set to ring, never did, and went as their time came.
describe('counted to a time gone by, the next one still rings', () => {
  const RING = 5 * MINUTE
  const st = () => useEntities.getState()
  /** What Android is given to ring. */
  const native = () => desiredNativeAlarms(st().instants, st().spans, namesIn(), Date.now(), RING).map(a => a.at)
  const drawn = () => virtualOccurrences(st().groups!, st().instants, Date.now(), Date.now(), Date.now() + 12 * MINUTE, st().todos!).map(i => i.tsEpochMs)
  const live = (id: string) => inst(id).alarms!.filter(a => !a.answered).map(a => ringTime(inst(id), a))

  it('its ✓ moved well back: it keeps its time and rings now', () => {
    const { done } = doneAs('Short')
    const next = open()[0].id
    vi.setSystemTime(T0 + 30_000)
    act.setInstantAt(done, T0 - 10 * MINUTE)
    expect(open()).toHaveLength(1)
    expect(open()[0]).toMatchObject({ id: next, tsEpochMs: T0 - 8 * MINUTE })
    expect(native()).toEqual([T0 + 32_000])
    vi.setSystemTime(T0 + 32_000)
    expect(findDueAlarms(st().instants, Date.now(), new Set(), RING).map(d => d.inst.id)).toEqual([next])
  })
  it('moved a little back, it is only just due: it rings by itself', () => {
    const { done } = doneAs('Short')
    vi.setSystemTime(T0 + 30_000)
    act.setInstantAt(done, T0 - 3 * MINUTE)
    expect(native()).toEqual([T0 - MINUTE])
    expect(findDueAlarms(st().instants, Date.now(), new Set(), RING)).toHaveLength(1)
  })
  it('moved back, then right again: it is ahead once more, with its own alarm', () => {
    const { done } = doneAs('Short')
    const next = open()[0].id
    vi.setSystemTime(T0 + 30_000)
    act.setInstantAt(done, T0 - 10 * MINUTE)
    act.setInstantAt(done, T0 - 9 * MINUTE)
    expect(live(next)).toEqual([T0 + 32_000])
    act.setInstantAt(done, T0)
    expect(open().map(i => [i.id, i.tsEpochMs])).toEqual([[next, T0 + 2 * MINUTE]])
    expect(native()).toEqual([T0 + 2 * MINUTE])
  })
  it('one changed to Short after its time went by rings too', () => {
    const { done } = doneAs('Long')
    act.setSeriesGaps(open()[0].seriesId!, [{ choice: 'Short', ms: 2 * MINUTE }, { choice: 'Long', ms: 20 * MINUTE }])
    vi.setSystemTime(T0 + 15 * MINUTE)
    act.setChoice(done, 'Short')
    expect(open()[0].tsEpochMs).toBe(T0 + 2 * MINUTE)
    expect(native()).toEqual([T0 + 15 * MINUTE + 2000])
  })
  it('its next one rang and was answered, but not done: that is still the one to do, no second one', () => {
    const { done } = doneAs('Short')
    const next = open()[0]
    vi.setSystemTime(next.tsEpochMs + 30_000)
    entities.patchInstant(next.id, i => ({ alarms: i.alarms!.map(a => ({ ...a, answered: 'dismissed' as const })) }))
    act.setInstantAt(done, inst(done).tsEpochMs - 10 * MINUTE)
    expect(open().map(i => [i.id, i.tsEpochMs])).toEqual([[next.id, next.tsEpochMs]])
  })

  it('moved back before an earlier ✓, the next counts from that one', () => {
    const first = doneAs('Short')
    vi.setSystemTime(T0 + 2 * MINUTE)
    const second = act.doneTodo(open()[0].todo!.id, { choice: 'Short' })!
    expect(open()[0].tsEpochMs).toBe(T0 + 4 * MINUTE)
    vi.setSystemTime(T0 + 2 * MINUTE + 5000)
    act.setInstantAt(second, inst(first.done).tsEpochMs - MINUTE)
    expect(open().map(i => i.tsEpochMs)).toEqual([T0 + 2 * MINUTE])
    expect(native()).toContain(T0 + 2 * MINUTE)
  })
  it('nothing is drawn ahead that would not ring: the ones after an overdue one wait for it', () => {
    const { todoId, done } = doneAs('Short')
    expect(drawn().length).toBeGreaterThan(0)
    vi.setSystemTime(T0 + 3 * MINUTE)
    expect(drawn().length).toBeGreaterThan(0)
    vi.setSystemTime(T0 + 4 * MINUTE)
    expect(drawn()).toEqual([])
    act.doneTodo(open()[0].todo!.id, { choice: 'Short' })
    expect(native()).toEqual([T0 + 6 * MINUTE])
    expect(drawn()[0]).toBe(T0 + 8 * MINUTE)
    expect(todoId && done).toBeTruthy()
  })
  it('an alarm due that the page had not rung yet does not ring once it is done', () => {
    const { done } = doneAs('Short')
    expect(findDueAlarms([inst(done)], Date.now(), new Set(), RING)).toEqual([])
  })
})
