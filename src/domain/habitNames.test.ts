// An emoji's names and a repeat's choices in the habit stats, and a repeating todo without an emoji
// read as a habit (docs/prd_reminders.md §2.1, §2.2, §2.5).
import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { TodoRecord } from './todos.ts'
import { emojiNumber, habitEntries, onlyNamed, repeatAsHabit, repeatOfPage, repeatPageId } from './habits.ts'

const GAPS = [{ choice: '4', ms: 1 }, { choice: 'half', ms: 1 }]
const inst = (id: string, ts: number, label: string, over: Partial<InstantRecord> = {}) => ({ id, tsEpochMs: ts, label, createdAt: 0, ...over }) as InstantRecord
const todo = (id: string, label: string, over: Partial<TodoRecord> = {}) => ({ id, label, status: 'done', order: 0, createdAt: 0, ...over }) as TodoRecord

describe('a habit by one of its names', () => {
  const instants = [inst('a', 1, 'Med A 4', { tag: '💊' }), inst('b', 2, 'Vitamin D', { tag: '💊' }), inst('c', 3, '', { tag: '💊' }), inst('d', 4, 'Gym', { tag: '🏋️' })]
  const todos = [todo('t', 'Med A', { tag: '💊' }), todo('u', 'Vitamin D', { tag: '💊' })]
  it('has only its entries and todos', () => {
    const r = onlyNamed(instants, todos, '💊', ['Med A', 'Vitamin D'], 'Med A')
    const h = habitEntries(r.instants, r.todos, '💊', 10, undefined, [], GAPS)
    expect(h.actuals.map(a => [a.id, a.value])).toEqual([['a', 4]])
    expect(h.plans.map(p => p.todoId)).toEqual(['t'])
    expect(r.instants.some(i => i.id === 'd')).toBe(true)
  })
  it('a choice that is a number is one, beside its emoji too', () => {
    expect(emojiNumber('Med A 4', GAPS)).toBe('4')
    expect(emojiNumber('Med A half', GAPS)).toBeUndefined()
    expect(emojiNumber('Med A 4')).toBeUndefined()
    expect(emojiNumber('182.4 lb', GAPS)).toBe('182.4')
  })
})

describe('a repeating todo without an emoji', () => {
  it('its ✓s are its entries', () => {
    const page = repeatPageId('s1')
    expect(repeatOfPage(page)).toBe('s1')
    expect(repeatOfPage('💊')).toBeNull()
    expect(repeatOfPage(null)).toBeNull()
    const r = repeatAsHabit([inst('a', 1, 'Teeth', { todo: { id: 't', role: 'done' } }), inst('b', 2, 'Teeth', { todo: { id: 'u', role: 'at' } }), inst('c', 3, 'Bins', { todo: { id: 'v', role: 'done' } })],
      [todo('t', 'Teeth', { seriesId: 's1' }), todo('u', 'Teeth', { seriesId: 's1', status: 'dropped' }), todo('v', 'Bins', { seriesId: 's2' })], new Set(['s1']), page)
    const h = habitEntries(r.instants, r.todos, page, 10)
    expect(h.actuals.map(a => a.id)).toEqual(['a'])
    expect(h.plans.map(p => [p.todoId, p.status])).toEqual([['t', 'done'], ['u', 'dropped']])
  })
})
