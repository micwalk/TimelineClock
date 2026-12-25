import { describe, expect, it } from 'vitest'
import type { SeriesRecord } from './series.ts'
import { backfillOccurrences, dateKey, planOccurrences, sanitizeGroups, virtualOccurrences } from './series.ts'
import { blockOn, blocksBetween, currentOrNextBlock, daysOff } from './repeatBlocks.ts'
import { DAY, HOUR } from './time.ts'

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime()
const work = (patch: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 'g_work', kind: 'series', label: 'Work', time: '09:00', durationMs: 8 * HOUR, repeat: { kind: 'weekly', days: [1, 2, 3, 4, 5] }, alarms: [], from: '2026-01-05', tag: '💼', ...patch,
})

describe('blocksBetween', () => {
  it('computes a week of work, past weeks too', () => {
    const week = blocksBetween([work()], at(2026, 3, 2), at(2026, 3, 9))
    expect(week.map(b => b.date)).toEqual(['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'])
    expect(week[0]).toMatchObject({ start: at(2026, 3, 2, 9), end: at(2026, 3, 2, 17), label: 'Work', tag: '💼' })
  })
  it('makes each day once over a long range, and none before the first', () => {
    const all = blocksBetween([work()], at(2025, 1, 1), at(2027, 1, 1))
    expect(all[0].date).toBe('2026-01-05')
    expect(new Set(all.map(b => b.key)).size).toBe(all.length)
    expect(all.length).toBe(259)
  })
  it('has one under way at the range’s edge, a night shift too', () => {
    expect(blocksBetween([work()], at(2026, 3, 2, 12), at(2026, 3, 2, 13))).toHaveLength(1)
    expect(blocksBetween([work({ time: '22:00' })], at(2026, 3, 3, 2), at(2026, 3, 3, 3)).map(b => b.date)).toEqual(['2026-03-02'])
  })
  it('keeps a day off as an off block, to put back', () => {
    const s = work({ skips: ['2026-03-03', '2026-03-07'] })
    expect(blocksBetween([s], at(2026, 3, 2), at(2026, 3, 9)).filter(b => b.off).map(b => b.date)).toEqual(['2026-03-03'])
    // A skipped Saturday was never a work day.
    expect(daysOff(s, '2026-01-01')).toEqual(['2026-03-03'])
    expect(blockOn(s, '2026-03-03')?.off).toBe(true)
    expect(blockOn(s, '2026-03-07')).toBeNull()
  })
  it('has none while paused, nor for a repeat with no length', () => {
    expect(blocksBetween([work({ paused: true }), work({ durationMs: undefined })], at(2026, 3, 2), at(2026, 3, 9))).toEqual([])
  })
})

it('currentOrNextBlock: the one under way, else the next', () => {
  expect(currentOrNextBlock(work(), at(2026, 3, 2, 12))?.date).toBe('2026-03-02')
  expect(currentOrNextBlock(work(), at(2026, 3, 6, 18))?.date).toBe('2026-03-09')
})

it('never makes instants', () => {
  const now = at(2026, 3, 2)
  const ids = { instant: () => 'i', alarm: () => 'a' }
  expect(planOccurrences([work()], [], now, now + 14 * DAY, ids)).toEqual([])
  expect(virtualOccurrences([work()], [], now, now, now + 14 * DAY)).toEqual([])
  expect(backfillOccurrences(work(), at(2026, 1, 5), now, [], ids)).toEqual([])
})

describe('sanitizeGroups', () => {
  it('keeps a length, within a week, but not on a repeat of minutes', () => {
    expect(sanitizeGroups([work()])[0].durationMs).toBe(8 * HOUR)
    expect(sanitizeGroups([work({ durationMs: 30 * DAY })])[0].durationMs).toBe(7 * DAY)
    expect('durationMs' in sanitizeGroups([work({ durationMs: -5 })])[0]).toBe(false)
    expect('durationMs' in sanitizeGroups([work({ repeat: { kind: 'minutes', every: 60 } })])[0]).toBe(false)
  })
  it('dates are local', () => expect(dateKey(at(2026, 3, 2, 9))).toBe('2026-03-02'))
})
