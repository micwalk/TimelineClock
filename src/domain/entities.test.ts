import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import { NOW_SENTINEL, orderSpans, sanitizeInstants, sanitizeSpans, syncFavorites } from './entities.ts'
import type { InstantOpts } from '../test/fixtures.ts'
import { instantFields } from '../test/fixtures.ts'

const inst = (id: string, extra: InstantOpts = {}): InstantRecord => ({ id, tsEpochMs: 0, ownName: '', ...instantFields(id, extra) })
const toNow = (id: string, startInstantId: string, visible = true): SpanRecord =>
  ({ id, startInstantId, endInstantId: NOW_SENTINEL, label: '', visible, endIsNow: true })
const between = (id: string, a: string, b: string): SpanRecord => ({ id, startInstantId: a, endInstantId: b, label: '', visible: true })

describe('orderSpans', () => {
  const at = (id: string, ts: number): InstantRecord => ({ ...inst(id), tsEpochMs: ts })
  it('swaps a span whose ends crossed, so its start is its earlier end', () => {
    const instants = [at('a', 2000), at('b', 1000), at('c', 3000)]
    const spans = [between('ab', 'a', 'b'), between('ac', 'a', 'c')]
    const out = orderSpans(instants, spans)
    expect(out[0]).toMatchObject({ id: 'ab', startInstantId: 'b', endInstantId: 'a' })
    expect(out[1]).toBe(spans[1])
  })

  it('returns the list itself when every span runs forward; leaves spans to Now and ties alone', () => {
    const instants = [at('a', 5000), at('b', 5000)]
    const spans = [between('ab', 'a', 'b'), toNow('n', 'a')]
    expect(orderSpans(instants, spans)).toBe(spans)
  })

  it('checks only the spans touching the instants given', () => {
    const instants = [at('a', 2000), at('b', 1000), at('c', 4000), at('d', 3000)]
    const spans = [between('ab', 'a', 'b'), between('cd', 'c', 'd')]
    const out = orderSpans(instants, spans, new Set(['c']))
    expect(out.map(sp => sp.startInstantId)).toEqual(['a', 'd'])
  })
})

describe('syncFavorites', () => {
  it('leaves data that follows the rule alone', () => {
    const instants = [inst('a', { favorite: true }), inst('b')]
    const spans = [toNow('n', 'a'), between('s', 'a', 'b')]
    const out = syncFavorites(instants, spans)
    expect(out.instants).toBe(instants)
    expect(out.spans).toBe(spans)
  })

  it('drops a span to Now left by an unfavorite; a favorite’s hidden lane stays hidden (in the list only)', () => {
    const out = syncFavorites([inst('a'), inst('b', { favorite: true })], [toNow('na', 'a', false), toNow('nb', 'b', false)])
    expect(out.spans).toEqual([toNow('nb', 'b', false)])
  })

  it('keeps a lane’s zoom range through sanitizing', () => {
    const [sp] = sanitizeSpans([{ ...toNow('n', 'a'), zoom: { from: 'month', to: 'week' } }])
    expect(sp.zoom).toEqual({ from: 'week', to: 'month' })
    expect(sanitizeSpans([{ ...toNow('n', 'a'), zoom: { from: 'hour', to: 'always' } }])[0].zoom).toEqual({ from: 'hour', to: 'always' }) // Any zoom is kept: absent is Auto
    expect(sanitizeSpans([{ ...toNow('n', 'a'), zoom: { from: 'bogus', to: 'always' } }])[0].zoom).toBeUndefined()
  })

  it('unfavorites an instant an alarm favorited without a span; gives other favorites theirs', () => {
    const out = syncFavorites([inst('alarm', { favorite: true, alarm: true }), inst('fav', { favorite: true })], [])
    expect(out.instants.find(i => i.id === 'alarm')?.favorite).toBe(false)
    expect(out.spans).toHaveLength(1)
    expect(out.spans[0]).toMatchObject({ startInstantId: 'fav', endIsNow: true, visible: true })
  })

  it('keeps one span to Now per favorite', () => {
    const out = syncFavorites([inst('a', { favorite: true })], [toNow('n1', 'a'), toNow('n2', 'a')])
    expect(out.spans.map(s => s.id)).toEqual(['n1'])
  })
})

describe('alarms after their instant (owner 2026-12-03)', () => {
  it('load as they were, a snooze or not', () => {
    const [inst] = sanitizeInstants([{ id: 'rice', tsEpochMs: 1, label: 'Rice', favorite: false, alarms: [{ id: 'a', offsetMs: -600000 }, { id: 'b', offsetMs: 300000 }] }])
    expect(inst.alarms?.map(a => a.offsetMs)).toEqual([-600000, 300000])
  })
})
