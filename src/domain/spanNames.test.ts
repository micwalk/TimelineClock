import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import { referenceName, repeatsSpanName, spanLook, spanNames, spanNamesOf } from './spanNames.ts'
import { sanitizeSpans } from './entities.ts'

const MIN = 60_000
const inst = (id: string, t: number, label = ''): InstantRecord => ({ id, tsEpochMs: t * MIN, label } as InstantRecord)
const span = (id: string, a: string, b: string, label = '', extra: Partial<SpanRecord> = {}): SpanRecord =>
  ({ id, startInstantId: a, endInstantId: b, label, visible: true, ...extra })

describe('spanNames', () => {
  it('an unnamed start borrows its span’s name; an unnamed end keeps its time on its chip', () => {
    const n = spanNames([inst('a', 0), inst('b', 90)], [span('s', 'a', 'b', 'Turkey reheat')])
    expect(n.borrowed.get('a')).toBe('Turkey reheat')
    expect(n.borrowed.has('b')).toBe(false)
    expect(n.carried.has('s')).toBe(true)
  })

  it('in references both ends say which span they bound', () => {
    const instants = [inst('a', 0), inst('b', 60)]
    const n = spanNames(instants, [span('s', 'a', 'b', 'Drive to airport')])
    expect(referenceName(n, instants[0])).toBe('start of Drive to airport')
    expect(referenceName(n, instants[1])).toBe('end of Drive to airport')
  })

  it('a named end keeps its own name, and the span’s name stays in its label box', () => {
    const instants = [inst('a', 0, 'Oven on'), inst('b', 90, 'Chicken out')]
    const n = spanNames(instants, [span('s', 'a', 'b', 'Roast chicken')])
    expect(n.borrowed.size).toBe(0)
    expect(n.carried.has('s')).toBe(false)
    expect(referenceName(n, instants[0])).toBe('Oven on')
  })

  it('a start whose name repeats the span’s (▶ Laundry) carries it', () => {
    const n = spanNames([inst('a', 0, '▶ Laundry'), inst('b', 25, '✓ Laundry')], [span('s', 'a', 'b', 'Laundry')])
    expect(n.borrowed.size).toBe(0)
    expect(n.carried.has('s')).toBe(true)
  })

  it('a start shared by several spans names them all, longest first (a stopwatch and its first lap)', () => {
    const instants = [inst('st', 0), inst('l1', 26), inst('l2', 61), inst('sp', 120)]
    const spans = [
      span('lap1', 'st', 'l1', 'Lap 1'), span('lap2', 'l1', 'l2', 'Lap 2'), span('lap3', 'l2', 'sp', 'Lap 3'),
      span('run', 'st', 'sp', 'Stopwatch'),
    ]
    const n = spanNames(instants, spans)
    expect(n.borrowed.get('st')).toBe('Stopwatch, Lap 1')
    expect(n.borrowed.get('l1')).toBe('Lap 2')
    expect(n.borrowed.get('l2')).toBe('Lap 3')
    expect(n.borrowed.has('sp')).toBe(false)
    expect([...n.carried].sort()).toEqual(['lap1', 'lap2', 'lap3', 'run'])
    // A lap boundary is the start of the next lap in references; the stop is the end of the run.
    expect(referenceName(n, instants[1])).toBe('start of Lap 2')
    expect(referenceName(n, instants[3])).toBe('end of Stopwatch')
  })

  it('spans to Now, hidden spans and unnamed spans lend no names', () => {
    const n = spanNames([inst('a', 0), inst('b', 10), inst('c', 20)], [
      span('now', 'a', '__NOW__', 'Running', { endIsNow: true }),
      span('hid', 'b', 'c', 'Hidden one', { visible: false }),
      span('anon', 'a', 'c'),
    ])
    expect(n.borrowed.size).toBe(0)
    expect(n.reference.size).toBe(0)
  })

  it('a span drawn backwards (end before start) lends from its earlier end', () => {
    const n = spanNames([inst('a', 50), inst('b', 10)], [span('s', 'a', 'b', 'Backwards')])
    expect(n.borrowed.get('b')).toBe('Backwards')
  })

  it('box ends are the ends of shown spans drawn as boxes, named or not', () => {
    const n = spanNames([inst('a', 0), inst('b', 10), inst('c', 20), inst('d', 30)], [
      span('box', 'a', 'b'),
      span('line', 'c', 'd', 'Thin', { look: 'line' }),
    ])
    expect([...n.boxEnds].sort()).toEqual(['a', 'b'])
  })

  it('memoizes on the arrays', () => {
    const instants = [inst('a', 0), inst('b', 10)]
    const spans = [span('s', 'a', 'b', 'X')]
    expect(spanNamesOf(instants, spans)).toBe(spanNamesOf(instants, spans))
  })
})

describe('repeatsSpanName', () => {
  it('ignores case and a leading ▶, ⏸ or ✓', () => {
    expect(repeatsSpanName('⏸ laundry', 'Laundry')).toBe(true)
    expect(repeatsSpanName('Laundry done', 'Laundry')).toBe(false)
    expect(repeatsSpanName('Laundry', '')).toBe(false)
  })
})

describe('spanLook', () => {
  it('is a box unless a line was picked; spans to Now are lines', () => {
    expect(spanLook({})).toBe('box')
    expect(spanLook({ look: 'line' })).toBe('line')
    expect(spanLook({ endIsNow: true })).toBe('line')
  })
})

describe('sanitizeSpans look', () => {
  it('keeps box and line, and drops any other style (it reads as a box)', () => {
    const out = sanitizeSpans([
      span('a', 'x', 'y', '', { look: 'line' }),
      span('b', 'x', 'y', '', { look: 'box' }),
      span('c', 'x', 'y', '', { look: 'calendar' as 'box' }),
    ])
    expect(out.map(s => s.look)).toEqual(['line', 'box', undefined])
  })
})

describe('sanitizeSpans reading', () => {
  it('keeps percent and elapsed (and both), and drops length or anything else (it reads as its length)', () => {
    const out = sanitizeSpans([
      span('a', 'x', 'y', '', { reading: 'percent' }),
      span('b', 'x', 'y', '', { reading: 'length' }),
      span('c', 'x', 'y', '', { reading: 'fraction' as 'percent' }),
      span('d', 'x', 'y', ''),
      span('e', 'x', 'y', '', { reading: 'elapsed' }),
      span('f', 'x', 'y', '', { reading: 'percentElapsed' }),
    ])
    expect(out.map(s => s.reading)).toEqual(['percent', undefined, undefined, undefined, 'elapsed', 'percentElapsed'])
  })
  it('keeps weeks, and drops any other units', () => {
    const out = sanitizeSpans([
      span('a', 'x', 'y', '', { units: 'weeks' }),
      span('b', 'x', 'y', '', { units: 'fortnights' as 'weeks' }),
      span('c', 'x', 'y', ''),
    ])
    expect(out.map(s => s.units)).toEqual(['weeks', undefined, undefined])
  })
})
