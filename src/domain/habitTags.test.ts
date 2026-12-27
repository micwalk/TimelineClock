import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { TodoRecord } from './todos.ts'
import type { GroupRecord } from './series.ts'
import type { TagRecord } from './habits.ts'
import { sanitizeTagRecords } from './habits.ts'
import { STACK_SLOTS, hasOwnOrder, movedOrder, retag, sortHabits, spentStacks, stackSlots } from './habitTags.ts'

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime()
const MIN = 60_000
const tag = (id: string, extra: Partial<TagRecord> = {}): TagRecord => ({ id, usedAt: 0, createdAt: 0, ...extra })

describe('the order habits are in', () => {
  const h = (id: string, lastTs: number, extra: Partial<TagRecord> = {}) => ({ tag: tag(id, extra), lastTs })
  it('reads last used first until ordered by hand', () => {
    const list = [h('💊', 10), h('🏋️', 30), h('⚖️', 20)]
    expect(hasOwnOrder(list.map(x => x.tag))).toBe(false)
    expect(sortHabits(list).map(x => x.tag.id)).toEqual(['🏋️', '⚖️', '💊'])
  })
  it('ordered by hand: by place, new ones (no place yet) on top', () => {
    const list = [h('💊', 10, { order: 1 }), h('🏋️', 30, { order: 0 }), h('⚖️', 20, { order: 2 }), h('🧘', 5)]
    expect(sortHabits(list).map(x => x.tag.id)).toEqual(['🧘', '🏋️', '💊', '⚖️'])
  })
  it('an archived habit with a place doesn\'t make the order by hand', () => {
    expect(hasOwnOrder([tag('💊', { order: 0, archived: true }), tag('🏋️')])).toBe(false)
  })
  it('moving one renumbers them all', () => {
    expect([...movedOrder(['a', 'b', 'c', 'd'], 'd', 1)]).toEqual([['a', 0], ['d', 1], ['b', 2], ['c', 3]])
    expect([...movedOrder(['a', 'b', 'c'], 'a', 9)]).toEqual([['b', 0], ['c', 1], ['a', 2]])
  })
  it('a backup keeps the place', () => {
    expect(sanitizeTagRecords([{ id: '💊', usedAt: 1, createdAt: 1, order: 3 }, { id: '🏋️', usedAt: 1, createdAt: 1, order: 'x' }]))
      .toEqual([{ id: '💊', usedAt: 1, createdAt: 1, order: 3 }, { id: '🏋️', usedAt: 1, createdAt: 1 }])
  })
})

describe('changing a habit\'s emoji', () => {
  const inst = (id: string, t?: string) => ({ id, tsEpochMs: 0, ownName: '', createdAt: 0, ...(t ? { tag: t } : {}) }) as InstantRecord
  const lists = () => ({
    instants: [inst('a', '🏃'), inst('b', '💊'), inst('c')],
    todos: [{ id: 't', ownName: 'Run', createdAt: 0, status: 'open', order: 0, tag: '🏃' } as TodoRecord],
    groups: [{ id: 'g', kind: 'series', label: 'Run', tag: '🏃', todo: { tag: '🏃' } } as unknown as GroupRecord],
    tags: [tag('🏃', { name: 'Run', usedAt: 5, createdAt: 2 }), tag('💊', { name: 'Meds' })],
  })
  it('moves everything to the new emoji, its name kept', () => {
    const r = retag(lists(), '🏃', '🏃‍♀️')
    expect(r.instants.map(i => i.tag)).toEqual(['🏃‍♀️', '💊', undefined])
    expect(r.todos[0].tag).toBe('🏃‍♀️')
    expect(r.groups[0].tag).toBe('🏃‍♀️')
    expect(r.groups[0].todo?.tag).toBe('🏃‍♀️')
    expect(r.tags).toEqual([tag('🏃‍♀️', { name: 'Run', usedAt: 5, createdAt: 2 }), tag('💊', { name: 'Meds' })])
  })
  it('onto a habit already there, the two become one (its name wins)', () => {
    const r = retag(lists(), '🏃', '💊')
    expect(r.instants.map(i => i.tag)).toEqual(['💊', '💊', undefined])
    expect(r.tags).toEqual([tag('💊', { name: 'Meds', usedAt: 5, createdAt: 0 })])
  })
  it('a merged habit with no name takes the other\'s', () => {
    const l = lists()
    l.tags[1] = tag('💊', { usedAt: 9, createdAt: 1 })
    expect(retag(l, '🏃', '💊').tags).toEqual([tag('💊', { name: 'Run', usedAt: 9, createdAt: 1 })])
  })
  it('leaves lists without it as they are', () => {
    const l = lists()
    const r = retag(l, '💊', '🧘')
    expect(r.todos).toBe(l.todos)
    expect(r.groups).toBe(l.groups)
  })
})

describe('the Time overview', () => {
  it('stacks every habit\'s time per period, counted where each starts', () => {
    const now = at(2026, 12, 16, 12)
    const gym = [{ id: 'g1', ts: at(2026, 12, 15, 18), label: '', durationMs: 60 * MIN }, { id: 'g2', ts: at(2026, 12, 16, 7), label: '', durationMs: 30 * MIN }, { id: 'g3', ts: at(2026, 12, 16, 8), label: '' }]
    const read = [{ id: 'r1', ts: at(2026, 12, 15, 23, 30), label: '', durationMs: 90 * MIN }, { id: 'r2', ts: at(2026, 12, 1), label: '', durationMs: 5 * MIN }]
    const s = spentStacks([{ tag: '🏋️', actuals: gym }, { tag: '📖', actuals: read }], 'day', now, 3)
    expect(s.map(b => b.start)).toEqual([at(2026, 12, 14), at(2026, 12, 15), at(2026, 12, 16)])
    expect(s.map(b => b.total)).toEqual([0, 150 * MIN, 30 * MIN])
    expect(s[1].parts).toEqual([{ tag: '🏋️', value: 60 * MIN, sessions: 1 }, { tag: '📖', value: 90 * MIN, sessions: 1 }])
    expect(s[2].parts[1]).toEqual({ tag: '📖', value: 0, sessions: 0 })
    const weeks = spentStacks([{ tag: '📖', actuals: read }], 'week', now, 3, { back: 0 })
    expect(weeks[0].total).toBe(5 * MIN)
    // Counted: every entry, a length or not.
    const n = spentStacks([{ tag: '🏋️', actuals: gym }, { tag: '📖', actuals: read }], 'day', now, 3, { measure: 'count' })
    expect(n.map(b => b.total)).toEqual([0, 2, 2])
    expect(n[2].parts).toEqual([{ tag: '🏋️', value: 2, sessions: 2 }, { tag: '📖', value: 0, sessions: 0 }])
  })
  it('a colour follows its habit: by when it was made, the ninth on sharing Other', () => {
    const tags = Array.from({ length: STACK_SLOTS + 1 }, (_, k) => tag(String.fromCodePoint(0x1f600 + k), { createdAt: 100 - k }))
    const slots = stackSlots(tags)
    expect(slots.get(tags[STACK_SLOTS].id)).toBe(0)
    expect(slots.get(tags[0].id)).toBe('other')
    expect(stackSlots(tags.slice(1)).get(tags[1].id)).toBe(slots.get(tags[1].id))
    // The timed ones first: the oldest untimed habit waits behind them.
    const timedFirst = stackSlots(tags, new Set([tags[0].id]))
    expect(timedFirst.get(tags[0].id)).toBe(0)
    expect(timedFirst.get(tags[STACK_SLOTS].id)).toBe(1)
  })
})
