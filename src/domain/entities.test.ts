import { describe, expect, it } from 'vitest'
import type { InstantRecord, SpanRecord } from './entities.ts'
import { NOW_SENTINEL, sanitizeInstants, sanitizeSpans, syncFavorites } from './entities.ts'
import type { InstantOpts } from '../test/fixtures.ts'
import { instantFields } from '../test/fixtures.ts'

const inst = (id: string, extra: InstantOpts = {}): InstantRecord => ({ id, tsEpochMs: 0, label: '', ...instantFields(id, extra) })
const toNow = (id: string, startInstantId: string, visible = true): SpanRecord =>
  ({ id, startInstantId, endInstantId: NOW_SENTINEL, label: '', visible, endIsNow: true })
const between = (id: string, a: string, b: string): SpanRecord => ({ id, startInstantId: a, endInstantId: b, label: '', visible: true })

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
