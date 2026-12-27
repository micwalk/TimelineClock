import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import type { SeriesRecord } from './series.ts'
import type { TodoRecord } from './todos.ts'
import { formatClockCompact } from './format.ts'
import { namesFor } from '../test/fixtures.ts'

const T = new Date(2026, 11, 26, 15, 40).getTime()
const inst = (id: string, p: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: T, ownName: '', ...p })
const todo = (id: string, p: Partial<TodoRecord> = {}): TodoRecord => ({ id, ownName: '', createdAt: 0, status: 'open', order: 0, ...p })
const span = (label: string): SpanRecord => ({ id: 's', startInstantId: 'a', endInstantId: 'b', label, visible: true })
const series = (p: Partial<SeriesRecord>): SeriesRecord =>
  ({ id: 'g', kind: 'series', ownName: '', time: '15:40', repeat: { kind: 'interval', every: 1 }, alarms: [0], from: '2026-12-26', ...p })
const tags = [{ id: '💊', name: 'Adderall', usedAt: 0, createdAt: 0 }, { id: '🧘', name: '', usedAt: 0, createdAt: 0 }]
const clock = formatClockCompact(T, false)

describe('what an instant is called', () => {
  it('its own name comes first, whatever else could name it', () => {
    const names = namesFor([], [], { tags, todos: [todo('t', { ownName: 'Pills', tag: '💊' })] })
    expect(names.name(inst('a', { ownName: 'Rice', tag: '💊', todo: { id: 't', role: 'at' } }))).toEqual({ text: 'Rice', kind: 'own' })
  })

  it('then its todo’s, then its habit’s, on the instant itself or through its todo', () => {
    const names = namesFor([], [], { tags, todos: [todo('t', { tag: '💊' }), todo('n', { ownName: 'Pills', tag: '💊' })] })
    expect(names.name(inst('a', { todo: { id: 'n', role: 'at' } }))).toEqual({ text: 'Pills', kind: 'todo' })
    expect(names.name(inst('a', { todo: { id: 't', role: 'at' } }))).toEqual({ text: 'Adderall', kind: 'habit' })
    expect(names.of(inst('a', { tag: '💊' }))).toBe('Adderall')
  })

  it('a repeating todo’s computed one, with no record yet, takes its series’ habit', () => {
    const names = namesFor([], [], { tags, groups: [series({ todo: { tag: '💊' } })] })
    expect(names.of(inst('v', { virtual: true, seriesId: 'g' }))).toBe('Adderall')
  })

  it('then the span it bounds; said beside that span, its time instead', () => {
    const list = [inst('a'), inst('b', { tsEpochMs: T + 60_000 })]
    const names = namesFor(list, [span('Drive')])
    expect(names.name(list[0])).toEqual({ text: 'start of Drive', kind: 'span' })
    expect(names.of(list[1])).toBe('end of Drive')
    expect(names.end(list[0])).toBe(clock)
  })

  it('then its emoji (a habit left unnamed), then its time, which `known` leaves out', () => {
    const names = namesFor([], [], { tags })
    expect(names.name(inst('a', { tag: '🧘' }))).toEqual({ text: '🧘', kind: 'emoji' })
    expect(names.known(inst('a', { tag: '🧘' }))).toBe('🧘')
    expect(names.name(inst('a'))).toEqual({ text: clock, kind: 'time' })
    expect(names.known(inst('a'))).toBeUndefined()
  })
})

describe('what a todo and a repeat are called', () => {
  const names = namesFor([], [], { tags })
  it('a todo: its name, its habit’s, else its instant’s', () => {
    expect(names.todo(todo('t', { ownName: 'Pills', tag: '💊' })).text).toBe('Pills')
    expect(names.todo(todo('t', { tag: '💊' }), inst('a')).text).toBe('Adderall')
    expect(names.todo(todo('t'), inst('a')).text).toBe(clock)
    expect(names.todo(todo('t'))).toEqual({ text: '', kind: 'time' })
  })
  it('a repeat: its name, else its habit’s (a repeating todo’s too), else nothing', () => {
    expect(names.series(series({ ownName: 'Meds', tag: '💊' }))).toBe('Meds')
    expect(names.series(series({ tag: '💊' }))).toBe('Adderall')
    expect(names.series(series({ todo: { tag: '💊' } }))).toBe('Adderall')
    expect(names.series(series({}))).toBeUndefined()
  })
})
