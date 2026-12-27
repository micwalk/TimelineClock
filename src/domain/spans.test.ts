import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import { canStopNowSpan, spanPercentValue, spanRuns, resolveSpan, resolveTimeRef, savedSpanLanes, spanChain, spanElapsedTicks, spanElapsedValue, spanGeometry, spanHeader, spanPercentTotal, spanReadingTotal, spanReadingValue } from './spans.ts'
import { DAY, HOUR, MINUTE, WEEK } from './time.ts'

describe('spanGeometry', () => {
  it('clamps to the screen and reports off-screen ends', () => {
    expect(spanGeometry(-100, 300, 1000)).toEqual({ left: 0, right: 300, mid: 150, leftOffscreen: true, rightOffscreen: false, onScreen: true })
    expect(spanGeometry(800, 1500, 1000)).toMatchObject({ left: 800, right: 1000, rightOffscreen: true })
  })
  it('is on screen when spanning the whole width, off when entirely to one side', () => {
    expect(spanGeometry(-50, 2000, 1000)).toMatchObject({ onScreen: true, mid: 500 })
    expect(spanGeometry(-500, -10, 1000).onScreen).toBe(false)
    expect(spanGeometry(1100, 1200, 1000).onScreen).toBe(false)
    expect(spanGeometry(300, 300, 1000).onScreen).toBe(false)
  })
})

describe('span readings', () => {
  // A pregnancy, 12 weeks and 3 days in, a week across a 1000px screen.
  const f = (now: number, pxPerMs = 1000 / WEEK) => ({ now, center: 0, pxPerMs })
  const now = 12 * WEEK + 3 * DAY
  it('elapsed: the time gone by while it contains Now, else its length', () => {
    expect(spanElapsedValue(0, 40 * WEEK, f(now), 'weeks')).toBe('12w 3d')
    expect(spanElapsedValue(40 * WEEK, 0, f(now), 'weeks')).toBe('12w 3d')
    expect(spanElapsedValue(0, 40 * WEEK, f(-DAY), 'weeks')).toBe('40w')
    expect(spanElapsedValue(0, 40 * WEEK, f(41 * WEEK), 'weeks')).toBe('40w')
    expect(spanElapsedValue(0, 2 * HOUR, f(26 * MINUTE))).toBe('26:00')
  })
  it('asks for every frame only while it shows less than a second', () => {
    expect(spanElapsedTicks(0, 2 * HOUR, f(26 * MINUTE))).toBe(false)
    expect(spanElapsedTicks(0, 2 * HOUR, f(26 * MINUTE, 1))).toBe(true)
    expect(spanElapsedTicks(0, 2 * HOUR, f(3 * HOUR, 1))).toBe(false)
  })
  it('remaining and elapsed read apart only while it contains Now', () => {
    expect([-DAY, now, 41 * WEEK].map(t => spanRuns(0, 40 * WEEK, f(t)))).toEqual([false, true, false])
    expect(spanPercentValue(0, 40 * WEEK, f(now), 'remain')).toBe('69%')
    expect(spanPercentValue(0, 40 * WEEK, f(now), 'elapsed')).toBe('31%')
  })
  it('in weeks, every part of the reading is', () => {
    expect(spanReadingValue(0, 40 * WEEK, f(now), 'weeks')).toBe('27w 4d')
    expect(spanReadingTotal(0, 40 * WEEK, f(now), 'weeks')).toBe('/40w')
    expect(spanPercentTotal(0, 40 * WEEK, f(now), 'weeks')).toBe('/40w')
  })
})

describe('canStopNowSpan', () => {
  const start = (ts: number, favorite = true): InstantRecord => ({ id: 'a', tsEpochMs: ts, ownName: 'Rice', favorite })
  const toNow: SpanRecord = { id: 's', startInstantId: 'a', endInstantId: '', label: '', visible: true, endIsNow: true }
  it('stops a favorite’s span to Now once it counts up', () => {
    expect(canStopNowSpan({ span: toNow, start: start(0) }, HOUR)).toBe(true)
    expect(canStopNowSpan({ span: toNow, start: start(HOUR) }, HOUR)).toBe(true)
  })
  it('not a countdown to a favorite ahead, a span between instants, or a non-favorite', () => {
    expect(canStopNowSpan({ span: toNow, start: start(2 * HOUR) }, HOUR)).toBe(false)
    expect(canStopNowSpan({ span: { ...toNow, endIsNow: false }, start: start(0), end: start(HOUR) }, 2 * HOUR)).toBe(false)
    expect(canStopNowSpan({ span: toNow, start: start(0, false) }, HOUR)).toBe(false)
  })
})

describe('spanHeader', () => {
  it('is the span’s name, a favorite’s span to Now included once renamed', () => {
    const start: InstantRecord = { id: 'a', tsEpochMs: 0, ownName: 'Rice', favorite: true }
    const toNow: SpanRecord = { id: 's', startInstantId: 'a', endInstantId: 'now', label: '', visible: true, endIsNow: true }
    expect(spanHeader({ span: toNow, start })).toBeUndefined()
    expect(spanHeader({ span: { ...toNow, label: 'Simmer' }, start })).toBe('Simmer')
  })
})

describe('savedSpanLanes', () => {
  const instants: InstantRecord[] = [
    { id: 'a', tsEpochMs: 0, ownName: 'A' },
    { id: 'b', tsEpochMs: 2 * HOUR, ownName: 'B' },
    { id: 'c', tsEpochMs: 4 * HOUR, ownName: 'C' },
  ]
  const byId = new Map(instants.map(i => [i.id, i]))
  const spans: SpanRecord[] = [
    { id: 'bc', startInstantId: 'b', endInstantId: 'c', label: '', visible: true },
    { id: 'ab', startInstantId: 'a', endInstantId: 'b', label: '', visible: false },
    { id: 'ac', startInstantId: 'a', endInstantId: 'c', label: '', visible: true },
  ]
  const resolved = spans.map(s => resolveSpan(s, byId)!)
  const base = {
    resolved, focusMode: 'now', focusedInstantId: null, focusedSpanId: null, selectedInstantId: null, now: 0 }

  it('shows only visible spans without a selection, ordered by midpoint', () => {
    expect(savedSpanLanes(base).map(s => s.span.id)).toEqual(['ac', 'bc'])
  })
  it('puts spans touching the selection first, even hidden ones', () => {
    const lanes = savedSpanLanes({ ...base, selectedInstantId: 'a' })
    expect(lanes.map(s => [s.span.id, s.priority])).toEqual([['ab', 1], ['ac', 1], ['bc', 2]])
  })
  it('prioritizes the focused instant in instant mode', () => {
    const lanes = savedSpanLanes({ ...base, focusMode: 'instant', focusedInstantId: 'c' })
    expect(lanes.map(s => [s.span.id, s.priority])).toEqual([['ac', 0], ['bc', 0]])
  })
  it('puts the focused span first and marks it', () => {
    const lanes = savedSpanLanes({ ...base, focusMode: 'span', focusedSpanId: 'ab' })
    expect(lanes.map(s => [s.span.id, s.focused])).toEqual([['ab', true], ['ac', false], ['bc', false]])
  })
  it('drops spans whose endpoints no longer exist', () => {
    expect(resolveSpan({ id: 'x', startInstantId: 'a', endInstantId: 'gone', label: '' }, byId)).toBeNull()
  })
  it('always shows lanes for favorites to Now', () => {
    const fav: InstantRecord = { id: 'f', tsEpochMs: HOUR, ownName: 'Rice', favorite: true }
    const favById = new Map([...byId, ['f', fav]])
    const favSpan = resolveSpan({ id: 'fn', startInstantId: 'f', endInstantId: '__NOW__', label: '', visible: true, endIsNow: true }, favById)!
    const all = { ...base, resolved: [...resolved, favSpan] }
    expect(savedSpanLanes(all).map(s => s.span.id)).toContain('fn')
    expect(savedSpanLanes({ ...all, selectedInstantId: 'f' }).map(s => s.span.id)).toContain('fn')
  })
})


describe('spanChain', () => {
  const sp = (id: string, a: string, b: string, endIsNow = false): SpanRecord => ({ id, startInstantId: a, endInstantId: b, label: '', endIsNow })
  it('reaches everything chained through saved spans, not through spans to Now', () => {
    const spans = [sp('1', 'a', 'b'), sp('2', 'b', 'c'), sp('3', 'x', 'y'), sp('4', 'c', '__NOW__', true), sp('5', 'z', 'c')]
    expect([...spanChain(spans, ['a', 'b'])].sort()).toEqual(['a', 'b', 'c', 'z'])
  })
})

describe('resolveTimeRef', () => {
  it('a rider is that far from the cursor', () => {
    expect(resolveTimeRef({ center: 5 }, 100, 1000)).toBe(1005)
    expect(resolveTimeRef('center', 100, 1000)).toBe(1000)
  })
})
