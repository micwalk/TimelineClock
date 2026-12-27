import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import { NO_FILTER, dayHeader, daysWords, isFiltering, matchesFilter, matchesWords, rowRelative, agendaEntries } from './agendaList.ts'
import { HOUR } from './time.ts'

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()
const inst = (id: string, ts: number, extra: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: ts, ownName: '', ...extra })
const now = at(2026, 12, 12, 15)

describe('agenda list', () => {
  it('names the days near today, and says how far the rest are', () => {
    expect(dayHeader(at(2026, 12, 12, 1), now)).toMatchObject({ title: 'Today', offset: 0 })
    expect(dayHeader(at(2026, 12, 11, 23), now)).toMatchObject({ title: 'Yesterday', offset: -1 })
    expect(dayHeader(at(2026, 12, 13, 0), now)).toMatchObject({ title: 'Tomorrow', offset: 1 })
    const far = dayHeader(at(2026, 12, 3), now)
    expect(far.aside).toBe('9 days ago')
    expect(far.title).toMatch(/Dec 3/)
    expect(dayHeader(at(2025, 11, 3), now).title).toMatch(/2025/)
  })

  it('counts days in weeks, months and years as they grow', () => {
    expect(daysWords(-2)).toBe('2 days ago')
    expect(daysWords(13)).toBe('in 13 days')
    expect(daysWords(-21)).toBe('3 weeks ago')
    expect(daysWords(-7)).toBe('7 days ago')
    expect(daysWords(90)).toBe('in 2 months')
    expect(daysWords(-800)).toBe('2 years ago')
  })

  it('rows near Now say how far; older ones leave it to their header', () => {
    expect(rowRelative(now - 3 * HOUR, now)).toBe('3h ago')
    expect(rowRelative(now + 5 * HOUR, now)).toBe('in 5h')
    expect(rowRelative(now - 3 * 24 * HOUR, now)).toBe('')
  })

  it('puts a header before each day’s first instant', () => {
    const list = [inst('a', at(2026, 12, 10, 9)), inst('b', at(2026, 12, 10, 18)), inst('c', at(2026, 12, 12, 8))]
    const rows = agendaEntries(list)
    expect(rows.map(r => r.kind)).toEqual(['day', 'instant', 'instant', 'day', 'instant'])
    expect(rows[4]).toMatchObject({ kind: 'instant', index: 2 })
  })

  it('puts Now under its own day, with a header of its own when nothing else is on it', () => {
    const list = [inst('a', at(2026, 12, 10, 9)), inst('b', at(2026, 12, 14, 9))]
    const today = new Date(2026, 11, 12).getTime()
    const rows = agendaEntries(list, [{ key: 'now', index: 1, dayTs: today }])
    expect(rows.map(r => r.key)).toEqual([`day:${new Date(2026, 11, 10).getTime()}`, 'a', `day:${today}`, 'now', `day:${new Date(2026, 11, 14).getTime()}`, 'b'])
    // Today's instants after Now: one header, Now first under it.
    const later = [inst('c', at(2026, 12, 12, 18))]
    expect(agendaEntries(later, [{ key: 'now', index: 0, dayTs: today }]).map(r => r.kind)).toEqual(['day', 'mark', 'instant'])
  })

  it('filters by words in the name or note, and by what an instant has', () => {
    const rice = inst('r', now, { ownName: 'Rice on', note: 'Basmati, 2 cups' })
    const bare = inst('u', now)
    const alarm = inst('al', now + HOUR, { ownName: 'Dentist', alarms: [{ id: 'x', offsetMs: 0 }] })
    expect(isFiltering(NO_FILTER)).toBe(false)
    expect(matchesFilter(rice, { ...NO_FILTER, q: 'basmati' }, 'Rice on')).toBe(true)
    expect(matchesFilter(rice, { ...NO_FILTER, q: 'rice cups' }, 'Rice on')).toBe(true)
    expect(matchesFilter(rice, { ...NO_FILTER, q: 'rice beans' }, 'Rice on')).toBe(false)
    expect(matchesFilter(bare, { ...NO_FILTER, named: true }, '3:00p')).toBe(false)
    expect(matchesFilter(bare, { ...NO_FILTER, q: 'end of drive' }, 'end of Drive')).toBe(true)
    expect(matchesFilter(alarm, { ...NO_FILTER, alarms: true }, 'Dentist')).toBe(true)
    expect(matchesFilter(rice, { ...NO_FILTER, alarms: true }, 'Rice on')).toBe(false)
    expect(matchesFilter(rice, { ...NO_FILTER, notes: true }, 'Rice on')).toBe(true)
  })

  it('finds every word typed anywhere in what a row says', () => {
    expect(matchesWords('', undefined)).toBe(true)
    expect(matchesWords(' GYM  week', 'Push day', '🏋️ Gym', undefined, 'Weekly on Mon')).toBe(true)
    expect(matchesWords('gym monthly', 'Gym', 'Weekly on Mon')).toBe(false)
  })
})
