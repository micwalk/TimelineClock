// Occurrences on a repeat counted from done: as many as it says, whatever is done sets between them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alarmList, repeatList } from '../domain/alarmList.ts'
import type { InstantRecord } from '../domain/entities.ts'
import { endsText, lastAfterDone, sanitizeGroups, virtualOccurrences } from '../domain/series.ts'
import { HOUR, MINUTE } from '../domain/time.ts'
import { engine } from '../engine/viewportEngine.ts'
import * as act from './actions.ts'
import { entities, useEntities } from './entities.ts'
import { history } from './history.ts'
import { initialViewState, useView } from './view.ts'

const T = (h: number, m = 0) => new Date(2026, 11, 10, h, m).getTime()
const GAPS = [{ choice: 'Short', ms: 2 * MINUTE }, { choice: 'Long', ms: 5 * MINUTE }]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T(10))
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  history.clear()
})
afterEach(() => { vi.useRealTimers() })

const state = () => useEntities.getState()
const group = () => state().groups![0]
const plans = () => state().instants.filter(i => i.todo?.role === 'at' && entities.getTodo(i.todo.id)?.status === 'open')
const ahead = (): InstantRecord[] => virtualOccurrences(state().groups!, state().instants, Date.now(), Date.now(), Date.now() + 12 * HOUR, state().todos)
const last = () => lastAfterDone(group(), state().instants, state().todos!, Date.now())
/** Short then 2m, Long then 5m, otherwise 3m, ending after `count`; its first at 10:00. */
function dynamic(count: number) {
  const id = act.addTodo('Water')!
  act.scheduleTodo(id, T(10))
  const at = state().instants.find(i => i.todo?.id === id)!
  act.setDynamicRepeat(at.id, GAPS, 3 * MINUTE)
  act.setSeriesEnds(group().id, { count }, T(10))
  return plans()[0]
}
const done = (choice?: string) => act.doneTodo(plans()[0].todo!.id, { choice })!

describe('Occurrences, counted from done', () => {
  it('the same number whichever was done, also once its rule is edited', () => {
    dynamic(8)
    expect(group().untilTs).toBeUndefined()
    const first = done('Short')
    expect([plans().length, ahead().length]).toEqual([1, 6])
    act.setChoice(first, 'Long')
    expect([plans().length, ahead().length]).toEqual([1, 6])
    expect(ahead().at(-1)!.tsEpochMs).toBe(T(10, 35))
    expect(last()).toEqual({ ts: T(10, 35), count: 8 })
    // A change to how it repeats counts its ends again: still no end moment.
    act.updateSeries(group().id, { repeat: { kind: 'minutes', every: 1 } })
    expect(group().untilTs).toBeUndefined()
    expect(ahead()).toHaveLength(6)
    act.setChoice(first, 'Short')
    expect(ahead()).toHaveLength(6)
    expect(endsText(group(), Date.now())).toBe('8 times')
  })

  it('done to the last one: no more, and it leaves the lists; more allowed, it goes on', () => {
    dynamic(3)
    done('Long')
    vi.setSystemTime(T(10, 5)); done('Long')
    expect(ahead()).toEqual([])
    const lists = () => [repeatList(state().instants, state().groups!, Date.now(), state().todos).length, alarmList(state().instants, state().groups!, Date.now(), state().todos).repeating.length]
    expect(lists()[0]).toBe(1)
    vi.setSystemTime(T(10, 10)); done('Short')
    expect(plans()).toEqual([])
    expect(lists()).toEqual([0, 0])
    act.setSeriesEnds(group().id, { count: 5 })
    expect(plans().map(i => i.tsEpochMs)).toEqual([T(10, 12)])
    expect(ahead()).toHaveLength(1)
  })

  it('ticked later on, it counts from there, not those before', () => {
    dynamic(20)
    act.setSeriesEnds(group().id, {})
    for (let k = 0; k < 4; k++) { done('Short'); vi.setSystemTime(Date.now() + 2 * MINUTE) }
    act.setSeriesEnds(group().id, { count: 3 }, plans()[0].tsEpochMs)
    expect([plans().length, ahead().length]).toEqual([1, 2])
    act.setSeriesEnds(group().id, { count: 4 })
    expect([plans().length, ahead().length]).toEqual([1, 3])
    // Kept through storage.
    expect(sanitizeGroups(JSON.parse(JSON.stringify(state().groups)))[0].endsBy).toEqual(group().endsBy)
  })

  it('a Duration or a date still ends it at that moment', () => {
    dynamic(8)
    act.setSeriesEnds(group().id, { count: 8, lengthMs: 12 * MINUTE })
    expect(group().untilTs).toBe(T(10, 12))
    done('Long')
    expect([plans().length, ahead().length]).toEqual([1, 1])
    act.doneTodo(plans()[0].todo!.id, { choice: 'Long' })
    expect(group().untilTs).toBe(T(10, 12))
  })

  it('one saved with an end moment made from its count loses it', () => {
    dynamic(8)
    const old = { ...group(), untilTs: T(10, 21) }
    expect(sanitizeGroups([old])[0].untilTs).toBeUndefined()
    // Ended outright: that moment stays.
    const { endsBy: _e, ...ended } = old
    void _e
    expect(sanitizeGroups([ended])[0].untilTs).toBe(T(10, 21))
  })

  it('Next from Due and back: what is left stays what is left', () => {
    const id = act.addTodo('Water')!
    act.scheduleTodo(id, T(10))
    act.repeatInstant(state().instants.find(i => i.todo?.id === id)!.id, { kind: 'minutes', every: 30 })
    const s = group().id
    act.setTodoRepeatAfter(s, 'done')
    act.setSeriesEnds(s, { count: 5 }, T(10))
    done()
    expect([plans().length, ahead().length]).toEqual([1, 3])
    act.setTodoRepeatAfter(s, 'schedule')
    act.syncSeries()
    expect(plans().length + ahead().length).toBe(4)
    act.setTodoRepeatAfter(s, 'done')
    expect([plans().length, ahead().length]).toEqual([1, 3])
  })
})
