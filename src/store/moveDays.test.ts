// Moving a repeat's occurrence with all later ones onto another date: the whole repeat goes along
// (it used to keep its dates: 11:58p +30m landed 23½ hours earlier, and a day's move snapped back).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import type { Repeat } from '../domain/series.ts'
import { occursOn, virtualOccurrences } from '../domain/series.ts'

const MIN = 60_000
const at = (d: number, h: number, m = 0, mo = 11) => new Date(2026, mo, d, h, m).getTime()
const mine = () => useEntities.getState().instants.filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
const times = (n = 4) => mine().slice(0, n).map(i => i.tsEpochMs)
const series = () => useEntities.getState().groups[useEntities.getState().groups.length - 1]
let stop: () => void = () => {}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: at(23, 11) })
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  // As the app does: planned again on every series change.
  stop = useEntities.subscribe((s, prev) => { if (s.groups !== prev.groups) act.syncSeries() })
})
afterEach(() => { stop(); vi.useRealTimers() })

const start = (ts: number, repeat: Repeat) => { const id = entities.createInstant(ts, 'Walk'); act.repeatInstant(id, repeat); return mine() }
const moveAll = (id: string, to: number) => { act.enterMove(id); engine.cancelTransition(); act.setMoveSeries('future'); act.moveInstantTo(to) }
const daily: Repeat = { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] }

describe('all later ones, moved to another date', () => {
  it('daily at 11:58p, half an hour later: 12:28a the day after, each keeping its id', () => {
    const [a, b, c, d] = start(at(23, 23, 58), daily)
    moveAll(b.id, b.tsEpochMs + 30 * MIN)
    expect(times()).toEqual([at(23, 23, 58), at(25, 0, 28), at(26, 0, 28), at(27, 0, 28)])
    expect(mine().slice(0, 4).map(i => i.id)).toEqual([a, b, c, d].map(i => i.id))
    expect(mine().every(i => !i.seriesEdited)).toBe(true)
  })

  it('from its first one, and back again before midnight', () => {
    const [a] = start(at(23, 23, 58), daily)
    moveAll(a.id, a.tsEpochMs + 30 * MIN)
    expect(times(3)).toEqual([at(24, 0, 28), at(25, 0, 28), at(26, 0, 28)])
    moveAll(a.id, at(23, 23, 58))
    expect(times(3)).toEqual([at(23, 23, 58), at(24, 23, 58), at(25, 23, 58)])
    act.undo()
    expect(times(2)).toEqual([at(24, 0, 28), at(25, 0, 28)])
  })

  it('every 3 days, a day later: its cadence goes along, the computed ones too', () => {
    const [, b] = start(at(23, 12), { kind: 'interval', every: 3 })
    moveAll(b.id, at(27, 12))
    expect(times()).toEqual([at(23, 12), at(27, 12), at(30, 12), at(2, 12, 0, 12)])
    const s = series()
    expect(occursOn(s, '2027-01-26')).toBe(true)
    const v = virtualOccurrences([s], useEntities.getState().instants, Date.now(), at(20, 0, 0, 12), at(30, 0, 0, 12))
    expect(v.map(i => new Date(i.tsEpochMs).getDate())).toEqual([20, 23, 26, 29])
  })

  it('every Wednesday becomes Thursdays, every other week still; a skipped one stays skipped', () => {
    const [, b, c] = start(at(23, 9), { kind: 'weekly', days: [3] })
    act.deleteOccurrences(c?.id ?? b.id, 'this')
    const [first] = mine()
    moveAll(first.id, at(24, 9))
    const s = series()
    expect(s.repeat).toMatchObject({ kind: 'weekly', days: [4] })
    expect(times(1)).toEqual([at(24, 9)])
    expect(s.skips).toEqual([c ? '2027-01-07' : '2026-12-31'])
  })

  it('monthly on the 28th, four days later: on the 1st', () => {
    const [a] = start(at(28, 9), { kind: 'monthly', day: 28 })
    moveAll(a.id, at(1, 9, 0, 12))
    expect(series()).toMatchObject({ from: '2027-01-01', repeat: { kind: 'monthly', day: 1 } })
    expect(occursOn(series(), '2027-02-01')).toBe(true)
  })

  it('a repeat of 5 stays 5', () => {
    const [a, b] = start(at(23, 23, 58), daily)
    act.setSeriesEnds(a.seriesId!, { count: 5 }, a.tsEpochMs)
    expect(mine()).toHaveLength(5)
    moveAll(b.id, b.tsEpochMs + 30 * MIN)
    expect(mine().map(i => i.tsEpochMs)).toEqual([at(23, 23, 58), at(25, 0, 28), at(26, 0, 28), at(27, 0, 28), at(28, 0, 28)])
    const [x] = mine()
    moveAll(x.id, at(23, 23, 50))
    expect(mine().length).toBeLessThanOrEqual(5)
  })

  it('one changed on its own keeps its place, and no second one is made for its day', () => {
    const [, b, c] = start(at(23, 23, 58), daily)
    act.renameInstant(c.id, 'Long walk')
    moveAll(b.id, b.tsEpochMs + 30 * MIN)
    expect(times(4)).toEqual([at(23, 23, 58), at(25, 0, 28), c.tsEpochMs, at(27, 0, 28)])
    expect(useEntities.getState().instants.find(i => i.id === c.id)?.ownName).toBe('Long walk')
  })

  it('moved alone past midnight, then Apply to all future: the same', () => {
    const [, b] = start(at(23, 23, 58), daily)
    act.enterMove(b.id); engine.cancelTransition(); act.moveInstantTo(b.tsEpochMs + 30 * MIN)
    expect(times(3)).toEqual([at(23, 23, 58), at(25, 0, 28), at(25, 23, 58)])
    act.applyToFutureOccurrences(b.id)
    expect(times(3)).toEqual([at(23, 23, 58), at(25, 0, 28), at(26, 0, 28)])
  })

  it('a repeating todo’s records go along', () => {
    const [, b] = start(at(23, 23, 58), daily)
    act.makeInstantTodo(b.id)
    const before = (useEntities.getState().todos ?? []).length
    moveAll(b.id, entities.getInstant(b.id)!.tsEpochMs + 30 * MIN)
    const { todos, instants } = useEntities.getState()
    expect(todos).toHaveLength(before)
    for (const i of instants.filter(x => x.todo)) expect(todos.find(t => t.id === i.todo!.id)?.occurrence).toBe(i.occurrence)
  })
})
