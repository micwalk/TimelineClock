import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import type { EntityLists } from './history.ts'
import { applyDelta, composeDeltas, diffEntities, diffList, dropDanglingSpans, isEmptyDelta, mergeRecord, removedIds, same } from './history.ts'
import { HOUR, MINUTE } from './time.ts'

const NOW = 100 * HOUR
const inst = (id: string, extra: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: NOW + HOUR, ownName: '', favorite: false, ...extra })
const lists = (p: Partial<EntityLists> = {}): EntityLists => ({ instants: [], spans: [], groups: [], collections: [], todos: [], tags: [], ...p })
const opts = { now: NOW }

describe('same', () => {
  it('compares JSON-like values by content, absent and undefined alike', () => {
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true)
    expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(same([1, 2], [2, 1])).toBe(false)
    expect(same({ a: 1 }, { a: '1' })).toBe(false)
    expect(same(null, {})).toBe(false)
  })
})

describe('diffList', () => {
  it('finds created, deleted and changed records, by id', () => {
    const a = inst('a'), b = inst('b'), c = inst('c')
    const b2 = { ...b, label: 'Rice' }
    const d = inst('d')
    const changes = diffList([a, b, c], [a, b2, d])
    expect(changes).toEqual([
      { id: 'b', before: b, after: b2, index: 1 },
      { id: 'd', after: d, index: 2 },
      { id: 'c', before: c, index: 2 },
    ])
  })
  it('ignores a new copy with the same content', () => {
    const a = inst('a')
    expect(diffList([a], [{ ...a }])).toEqual([])
  })
})

describe('diffEntities', () => {
  it('leaves held virtual instants out: a virtual one made real reads as created', () => {
    const v = inst('v:s@2026-12-04', { virtual: true })
    const { virtual: _v, ...real } = v
    void _v
    const d = diffEntities(lists({ instants: [v] }), lists({ instants: [real] }))
    expect(d.instants).toEqual([{ id: v.id, after: real, index: 0 }])
    expect(isEmptyDelta(diffEntities(lists(), lists({ instants: [v] })))).toBe(true)
  })
})

describe('applyDelta', () => {
  it('undo and redo a creation, a deletion and an edit', () => {
    const a = inst('a', { ownName: 'Old' })
    const b = inst('b')
    const before = lists({ instants: [a, b] })
    const after = lists({ instants: [{ ...a, ownName: 'New' }, inst('c')] })
    const d = diffEntities(before, after)
    const undone = applyDelta(after, d, 'undo', opts)
    expect(undone.instants).toEqual([a, b])
    expect(applyDelta(undone, d, 'redo', opts).instants).toEqual(after.instants)
  })
  it('puts back only the fields it changed: a later change to another field stays', () => {
    const a = inst('a', { ownName: 'Old' })
    const d = diffEntities(lists({ instants: [a] }), lists({ instants: [{ ...a, ownName: 'New' }] }))
    const since = lists({ instants: [{ ...a, ownName: 'New', favorite: true }] })
    expect(applyDelta(since, d, 'undo', opts).instants[0]).toEqual({ ...a, favorite: true })
  })
  it('leaves a record deleted since deleted', () => {
    const a = inst('a', { ownName: 'Old' })
    const d = diffEntities(lists({ instants: [a] }), lists({ instants: [{ ...a, ownName: 'New' }] }))
    expect(applyDelta(lists(), d, 'undo', opts).instants).toEqual([])
  })
  it('changes an instant’s alarms one by one: an alarm added since stays', () => {
    const a = inst('a', { alarms: [{ id: 'x', offsetMs: 0 }] })
    const moved = { ...a, alarms: [{ id: 'x', offsetMs: 5 * MINUTE }] }
    const d = diffEntities(lists({ instants: [a] }), lists({ instants: [moved] }))
    const since = lists({ instants: [{ ...moved, alarms: [...moved.alarms, { id: 'y', offsetMs: 0, snoozeOf: 'x' }] }] })
    expect(applyDelta(since, d, 'undo', opts).instants[0].alarms).toEqual([{ id: 'x', offsetMs: 0 }, { id: 'y', offsetMs: 0, snoozeOf: 'x' }])
  })
  it('never un-answers an alarm that rang: undoing a delete brings it back answered', () => {
    const a = inst('a', { tsEpochMs: NOW - MINUTE, alarms: [{ id: 'x', offsetMs: 0 }, { id: 'w', offsetMs: -HOUR }] })
    const d = diffEntities(lists({ instants: [a] }), lists())
    const answered = (id: string, alarmId: string) => (id === 'a' && alarmId === 'x' ? 'dismissed' as const : undefined)
    const back = applyDelta(lists(), d, 'undo', { now: NOW, answered }).instants[0]
    // x rang (dismissed as it was deleted); w is a snooze still ahead, so it may ring.
    expect(back.alarms).toEqual([{ id: 'x', offsetMs: 0, answered: 'dismissed' }, { id: 'w', offsetMs: -HOUR }])
  })
  it('keeps an answer given since, even where the delta had the alarm unanswered', () => {
    const a = inst('a', { tsEpochMs: NOW - MINUTE, ownName: 'Old', alarms: [{ id: 'x', offsetMs: 0 }] })
    const renamed = { ...a, label: 'New' }
    const d = diffEntities(lists({ instants: [a] }), lists({ instants: [renamed] }))
    const since = lists({ instants: [{ ...renamed, alarms: [{ id: 'x', offsetMs: 0, answered: 'dismissed' as const }] }] })
    expect(applyDelta(since, d, 'undo', opts).instants[0]).toEqual({ ...a, alarms: [{ id: 'x', offsetMs: 0, answered: 'dismissed' }] })
  })
  it('an alarm still ahead takes the side put back (a move that re-armed it, redone)', () => {
    const a = inst('a', { tsEpochMs: NOW - MINUTE, alarms: [{ id: 'x', offsetMs: 0, answered: 'dismissed' }] })
    const moved = { ...a, tsEpochMs: NOW + HOUR, alarms: [{ id: 'x', offsetMs: 0 }] }
    const d = diffEntities(lists({ instants: [a] }), lists({ instants: [moved] }))
    const undone = applyDelta(lists({ instants: [moved] }), d, 'undo', opts)
    expect(undone.instants[0]).toEqual(a)
    expect(applyDelta(undone, d, 'redo', opts).instants[0]).toEqual(moved)
  })
  it('puts a deleted record back at its place', () => {
    const [a, b, c] = [inst('a'), inst('b'), inst('c')]
    const d = diffEntities(lists({ instants: [a, b, c] }), lists({ instants: [a, c] }))
    expect(applyDelta(lists({ instants: [a, c] }), d, 'undo', opts).instants.map(i => i.id)).toEqual(['a', 'b', 'c'])
  })
  it('replaces a held virtual copy when it puts the real one back', () => {
    const real = inst('v:s@2026-12-04', { ownName: 'Wake' })
    const d = diffEntities(lists(), lists({ instants: [real] }))
    const held = lists({ instants: [{ ...real, ownName: '', virtual: true }] })
    expect(applyDelta(held, d, 'redo', opts).instants).toEqual([real])
  })
  it('keeps lists it doesn’t touch', () => {
    const state = lists({ instants: [inst('a')] })
    const d = diffEntities(state, { ...state, todos: [{ id: 't', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }] })
    const undone = applyDelta({ ...state, todos: [{ id: 't', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }] }, d, 'undo', opts)
    expect(undone.instants).toBe(state.instants)
    expect(undone.todos).toEqual([])
  })
})

describe('mergeRecord', () => {
  it('drops a field the side put back doesn’t have', () => {
    expect(mergeRecord({ id: 'a', hidden: true, label: 'x' }, { id: 'a', label: 'x' }, { id: 'a', hidden: true, label: 'x' })).toEqual({ id: 'a', hidden: true, label: 'x' })
    expect(mergeRecord({ id: 'a', hidden: true }, { id: 'a', hidden: true }, { id: 'a' })).toEqual({ id: 'a' })
  })
})

describe('composeDeltas', () => {
  it('one drag of many steps undoes to where it started', () => {
    const a = inst('a', { ownName: '1' })
    const s1 = lists({ instants: [a] })
    const s2 = lists({ instants: [{ ...a, ownName: '2' }] })
    const s3 = lists({ instants: [{ ...a, ownName: '3' }] })
    const d = composeDeltas(diffEntities(s1, s2), diffEntities(s2, s3))
    expect(applyDelta(s3, d, 'undo', opts).instants).toEqual([a])
  })
  it('made and deleted again is nothing', () => {
    const d = composeDeltas(diffEntities(lists(), lists({ instants: [inst('a')] })), diffEntities(lists({ instants: [inst('a')] }), lists()))
    expect(isEmptyDelta(d)).toBe(true)
  })
})

describe('dropDanglingSpans / removedIds', () => {
  it('a span loses its place with either end', () => {
    const sp = (id: string, a: string, b: string, endIsNow = false): SpanRecord => ({ id, startInstantId: a, endInstantId: b, label: '', visible: true, endIsNow })
    const spans = [sp('s1', 'a', 'b'), sp('s2', 'a', 'c'), sp('s3', 'a', '__NOW__', true)]
    expect(dropDanglingSpans([inst('a'), inst('b')], spans).map(s => s.id)).toEqual(['s1', 's3'])
  })
  it('names what applying a delta one way deletes', () => {
    const d = diffEntities(lists({ instants: [inst('a')] }), lists({ instants: [inst('b')] }))
    expect(removedIds(d, 'undo', 'instants')).toEqual(['b'])
    expect(removedIds(d, 'redo', 'instants')).toEqual(['a'])
  })
})
