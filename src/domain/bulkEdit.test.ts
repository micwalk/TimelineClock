import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import type { TodoRecord } from './todos.ts'
import type { GroupRecord } from './series.ts'
import { virtualSeasons } from './seasons.ts'
import { pickRange, pickState, planDelete, planRename, planTag, togglePicks } from './bulkEdit.ts'

const inst = (id: string, x: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: 1, ownName: id, ...x })
const span = (a: string, b: string, x: Partial<SpanRecord> = {}): SpanRecord => ({ id: `${a}-${b}`, startInstantId: a, endInstantId: b, label: '', visible: true, endIsNow: false, ...x })
const todo = (id: string, x: Partial<TodoRecord> = {}) => ({ id, name: id, status: 'open', order: 0, ...x }) as TodoRecord
const series = (id: string, x = {}) => ({ id, kind: 'series', label: id, ...x }) as unknown as GroupRecord
const all = (list: InstantRecord[]) => new Set(list.map(i => i.id))

describe('planRename', () => {
  const names = (list: string[], edit: Parameters<typeof planRename>[1]) => {
    const instants = list.map((n, k) => inst(`${k}`, { ownName: n }))
    const plan = planRename(all(instants), edit, instants)
    return { ...plan, to: list.map((n, k) => plan.changes.find(c => c.id === `${k}`)?.to ?? n) }
  }

  it('adds a unit after the numbers, once', () => {
    const p = names(['Med A 4', '8', 'Med A 4 mg', 'Med A 4MG', '8mg', 'Med A', ''], { how: 'end', text: 'mg', numbersOnly: true })
    expect(p.to).toEqual(['Med A 4 mg', '8 mg', 'Med A 4 mg', 'Med A 4MG', '8mg', 'Med A', ''])
    expect(p).toMatchObject({ already: 3, unnamed: 1, numbered: 2, others: 1 })
    expect(names(['Med A', 'Omg'], { how: 'end', text: 'mg' }).to).toEqual(['Med A mg', 'Omg mg'])
    expect(names(['Battery 80'], { how: 'end', text: '%' }).to).toEqual(['Battery 80%'])
    expect(names(['Med A 4'], { how: 'end', text: '  ' }).changes).toEqual([])
  })

  it('finds in any case and replaces; a number only whole', () => {
    expect(names(['med a 4', 'Med A 14', 'Med A 4.5', 'Med A 40', '4, then 4'], { how: 'replace', find: '4', text: '4 mg' }).to)
      .toEqual(['med a 4 mg', 'Med A 14', 'Med A 4.5', 'Med A 40', '4 mg, then 4 mg'])
    expect(names(['med a 4', 'Gym'], { how: 'replace', find: 'Med A', text: 'Med B' }).to).toEqual(['Med B 4', 'Gym'])
    // Read as it says already, it stays; nothing to put takes it out.
    expect(names(['Med A 4 mg', 'Med A 4'], { how: 'replace', find: '4', text: '4 mg' }).to).toEqual(['Med A 4 mg', 'Med A 4 mg'])
    expect(names(['Med A old 4', 'old'], { how: 'replace', find: 'old', text: '' }).to).toEqual(['Med A 4', ''])
    expect(names(['a.b', 'axb'], { how: 'replace', find: 'a.b', text: '$&' }).to).toEqual(['$&', 'axb'])
    expect(names(['Gym'], { how: 'replace', find: '', text: 'x' }).changes).toEqual([])
  })

  it('leaves the sun\'s and the clocks\' names', () => {
    const season = { ...virtualSeasons([], Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 31))[0], virtual: undefined }
    expect(planRename(new Set([season.id]), { how: 'end', text: 'x' }, [season]).changes).toEqual([])
  })
})

describe('planTag', () => {
  it('leaves out a session\'s end when its start is picked, but not a lap that starts the next', () => {
    const instants = [inst('a'), inst('b'), inst('c')]
    const spans = [span('a', 'b'), span('b', 'c')]
    const plan = planTag(all(instants), '🏋️', { instants, spans })
    expect(plan.instants).toEqual(['a', 'b'])
    expect(plan.ends).toBe(1)
    // Picked alone, the end gets it.
    expect(planTag(new Set(['c']), '🏋️', { instants, spans }).instants).toEqual(['c'])
  })

  it('keeps other emoji unless replaced, and counts none that have it already', () => {
    const instants = [inst('a', { tag: '☕' }), inst('b', { tag: '🏋️' }), inst('c')]
    const data = { instants, spans: [] }
    expect(planTag(all(instants), '🏋️', data)).toMatchObject({ instants: ['c'], count: 1, others: 1 })
    expect(planTag(all(instants), '🏋️', data, true)).toMatchObject({ instants: ['a', 'c'], count: 2, others: 1 })
    expect(planTag(all(instants), undefined, data)).toMatchObject({ instants: ['a', 'b'], count: 2, others: 0 })
  })

  it('a repeat and a todo each count once, however many of their instants are picked', () => {
    const instants = [inst('o1', { seriesId: 's' }), inst('o2', { seriesId: 's' }), inst('at', { todo: { id: 't', role: 'at' } }), inst('done', { todo: { id: 't', role: 'done' } })]
    const plan = planTag(all(instants), '💊', { instants, spans: [], todos: [todo('t')], groups: [series('s')] })
    expect(plan).toMatchObject({ series: ['s'], todos: ['t'], instants: [], count: 2 })
  })

  it('a solstice is never tagged or deleted', () => {
    const [s] = virtualSeasons([], Date.UTC(2026, 5, 1), Date.UTC(2026, 6, 1))
    const instants = [{ ...s, virtual: undefined }]
    expect(planTag(all(instants), '💊', { instants, spans: [] }).count).toBe(0)
    expect(planDelete(all(instants), { instants, spans: [] }, 0)).toMatchObject({ instants: [], fixed: 1 })
  })
})

describe('planDelete', () => {
  it('counts the spans and alarms that go, and sends an open todo back to the list', () => {
    const instants = [inst('a', { alarms: [{ id: 'x', offsetMs: 0 }, { id: 'y', offsetMs: 0, answered: 'dismissed' }] }), inst('b'), inst('at', { todo: { id: 't', role: 'at' } })]
    const spans = [span('a', 'b'), span('a', 'a', { id: 'now', endIsNow: true })]
    expect(planDelete(all(instants), { instants, spans, todos: [todo('t')] }, 0)).toEqual({ instants: ['a', 'b'], todos: ['t'], skips: [], spans: 1, alarms: 1, fixed: 0 })
  })
})

describe('ticking', () => {
  it('a box over several: none, some, all; a tap takes the rest, then all of them off', () => {
    const p = new Set(['a', 'z'])
    expect(pickState(['a', 'b'], p)).toBe('some')
    const full = togglePicks(p, ['a', 'b'])
    expect(pickState(['a', 'b'], full)).toBe('all')
    expect([...togglePicks(full, ['a', 'b'])]).toEqual(['z'])
  })
  it('Shift takes every row between, either way; without a start it is one row', () => {
    expect([...pickRange(new Set(['d']), ['a', 'b', 'c', 'd'], 'd', 'b')].sort()).toEqual(['b', 'c', 'd'])
    expect([...pickRange(new Set(), ['a', 'b'], null, 'b')]).toEqual(['b'])
  })
})
