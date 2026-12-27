// A dynamic repeat's next one follows the ✓ it is counted from, sooner or later, and stays the same one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MINUTE } from '../domain/time.ts'
import * as act from './actions.ts'
import { useAlarms } from './alarms.ts'
import { useEntities } from './entities.ts'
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
