// Repeats counted from done, ahead of the next one (docs/prd_reminders.md §2.3): choices with
// their own gaps, and what was changed by hand staying put while the rest follow.
import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { SeriesRecord } from './series.ts'
import { chainOf, describeSeries, dynamicRepeat, isDynamic, planNext, restartWithGap, nextOccurrence, sanitizeGroups, virtualOccurrences } from './series.ts'
import type { TodoRecord } from './todos.ts'
import { DAY, HOUR } from './time.ts'

const at = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime()
const key = (d: number, h: number, m = 0) => `2026-10-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
const meds = (more: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 's', kind: 'series', ownName: 'Med A', time: '09:00', zone: 'local', repeat: { kind: 'minutes', every: 180 }, alarms: [0], from: '2026-10-12',
  todo: { after: 'done', gaps: [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }] }, ...more,
})
const one = (id: string, ts: number, occurrence: string, label = 'Med A', role: 'at' | 'done' = 'at'): InstantRecord => ({ id, tsEpochMs: ts, ownName: label, seriesId: 's', occurrence, todo: { id: `t${id}`, role } })
const todo = (id: string, status: TodoRecord['status'] = 'open'): TodoRecord => ({ id: `t${id}`, ownName: 'Med A', createdAt: 0, status, order: 0, seriesId: 's', occurrence: id })
const times = (s: SeriesRecord, instants: InstantRecord[], todos: TodoRecord[], to = at(13, 1), now = at(12, 8)) =>
  virtualOccurrences([s], instants, now, now, to, todos).map(i => i.tsEpochMs)

describe('what was done sets the gap', () => {
  const next = (gap?: number, s = meds()) => nextOccurrence(restartWithGap(s, at(12, 9), gap), at(12, 9))?.ts
  it('its own, else the repeat’s, and the repeat’s own stays as it was', () => {
    expect(next(3 * HOUR)).toBe(at(12, 12))
    expect(next(6 * HOUR)).toBe(at(12, 15))
    expect(next()).toBe(at(12, 12))
    expect(restartWithGap(meds(), at(12, 9), 6 * HOUR).repeat).toEqual({ kind: 'minutes', every: 180 })
  })
  it('held by quiet hours, and in days for an every-N-days one', () => {
    expect(next(6 * HOUR, meds({ repeat: { kind: 'minutes', every: 180, quiet: [{ from: '14:00', to: '16:00' }] } }))).toBe(at(12, 16))
    expect(next(3 * DAY, meds({ repeat: { kind: 'interval', every: 1 } }))).toBe(at(15, 9))
  })
  it('the forecasts go by what was done last, and by a choice made for the next', () => {
    const last = one('a', at(12, 6), key(12, 6), 'Med A 8', 'done')
    const nxt = one('b', at(12, 12), key(12, 12))
    expect(times(meds(), [last, nxt], [todo('a', 'done'), todo('b')])).toEqual([at(12, 18), at(13, 0)])
    expect(times(meds(), [last, { ...nxt, ownName: 'Med A 4' }], [todo('a', 'done'), todo('b')])).toEqual([at(12, 15), at(12, 18), at(12, 21), at(13, 0)])
  })
})

describe('ones changed ahead', () => {
  const head = one('h', at(12, 9), key(12, 9))
  it('moved: it stays put, nothing shows where it was, and the rest follow it', () => {
    const p = one('p', at(12, 16), key(12, 15))
    expect(times(meds(), [head, p], [todo('h'), todo('p')])).toEqual([at(12, 12), at(12, 19), at(12, 22), at(13, 1)])
  })
  it('skipped: its place is empty and the ones after keep their times', () => {
    const p = one('p', at(12, 12), key(12, 12))
    expect(times(meds(), [head, p], [todo('h'), todo('p', 'dropped')])).toEqual([at(12, 15), at(12, 18), at(12, 21), at(13, 0)])
  })

  const plan = (ts: number, p: InstantRecord, status: TodoRecord['status'] = 'open', gap?: number) => {
    const s = meds()
    const c = chainOf(s, [head, p], [todo('h'), todo('p', status)])!
    return planNext(s, ts, gap, c.ahead)
  }
  it('done: the next is a new one while another fits before the one moved', () => {
    const p = one('p', at(12, 16), key(12, 15))
    expect(plan(at(12, 9), p)?.make?.ts).toBe(at(12, 12))
    expect(plan(at(12, 10), p)?.make?.ts).toBe(at(12, 13))
    expect(plan(at(12, 11), p)?.keep).toEqual({ inst: p })
  })
  it('done late: one that would come too soon moves on, one put sooner on purpose stays as much sooner', () => {
    const p = one('p', at(12, 12, 30), key(12, 12))
    expect(plan(at(12, 9), p)?.keep).toEqual({ inst: p })
    expect(plan(at(12, 10), p)?.keep).toEqual({ inst: p, to: at(12, 13), date: key(12, 13) })
    const soon = one('p', at(12, 11), key(12, 12))
    expect(plan(at(12, 9), soon)?.keep).toEqual({ inst: soon })
    expect(plan(at(12, 9, 20), soon)?.keep).toEqual({ inst: soon, to: at(12, 11, 20), date: key(12, 12, 20) })
  })
  it('a skipped one lets its turn go by, the beat kept from when the one before was done', () => {
    const p = one('p', at(12, 12), key(12, 12))
    expect(plan(at(12, 9, 10), p, 'dropped')?.make?.ts).toBe(at(12, 15, 10))
    expect(plan(at(12, 11), p, 'dropped')?.make?.ts).toBe(at(12, 17))
    // Past the skipped time, there is nothing to skip.
    expect(plan(at(12, 12), p, 'dropped')?.make?.ts).toBe(at(12, 15))
  })
  it('a skipped one is a time let go: a turn that comes elsewhere now comes all the same', () => {
    // The next is 09:00; 12:00 is skipped. After the bigger one the turn is at 15:00, and stays there.
    const p = one('p', at(12, 12), key(12, 12))
    expect(plan(at(12, 9), p, 'dropped', 6 * HOUR)?.make?.ts).toBe(at(12, 15))
    expect(times(meds(), [{ ...head, ownName: 'Med A 8' }, p], [todo('h'), todo('p', 'dropped')])).toEqual([at(12, 15), at(12, 21)])
    // 15:00 is skipped (the bigger one was meant); after the small one, 12:00 comes between.
    const q = one('p', at(12, 15), key(12, 15))
    expect(plan(at(12, 9), q, 'dropped', 3 * HOUR)?.make?.ts).toBe(at(12, 12))
    // The turn it does take goes by, as the forecasts say.
    expect(plan(at(12, 9), q, 'dropped', 6 * HOUR)?.make?.ts).toBe(at(12, 21))
    expect(times(meds(), [{ ...head, ownName: 'Med A 8' }, q], [todo('h'), todo('p', 'dropped')])).toEqual([at(12, 21)])
  })
  it('after the bigger one, the small one’s place goes by', () => {
    const p = one('p', at(12, 16), key(12, 15))
    expect(plan(at(12, 9), p, 'open', 6 * HOUR)?.keep).toEqual({ inst: p })
  })
  it('over at its end', () => {
    expect(planNext(meds({ untilTs: at(12, 11) }), at(12, 9), undefined, [])).toBeNull()
  })
})

describe('from storage', () => {
  it('keeps the choices and how often it rings again', () => {
    const [g] = sanitizeGroups([{ ...meds(), todo: { after: 'done', gaps: [{ choice: '4', ms: 3 * HOUR }, { ms: 4 }], nagMin: 10 } }])
    // `nagMin`: how earlier previews of 0.16.0 kept what is now auto snooze.
    expect(g.todo).toEqual({ after: 'done', gaps: [{ choice: '4', ms: 3 * HOUR }], snoozeMin: 10, autoSnooze: true })
    expect(sanitizeGroups([{ ...meds(), todo: { nagMin: 1 } }])[0].todo).toEqual({})
    expect(sanitizeGroups([{ ...meds(), todo: { nagMin: 5 } }])[0].todo).toEqual({ autoSnooze: true })
    expect(sanitizeGroups([{ ...meds(), todo: { snoozeMin: 20 } }])[0].todo).toEqual({ snoozeMin: 20 })
  })
})

describe('a dynamic interval (owner 2026-12-27)', () => {
  const quiet = [{ from: '22:00', to: '08:00' }]
  it('is one counted from done, by an interval, with choices', () => {
    expect(isDynamic(meds())).toBe(true)
    expect(isDynamic(meds({ todo: { after: 'done' } }))).toBe(false)
    expect(isDynamic(meds({ todo: { gaps: [{ choice: '4', ms: HOUR }] } }))).toBe(false)
    expect(isDynamic(meds({ repeat: { kind: 'weekly', days: [1] } }))).toBe(false)
  })
  it('reads as what sets it, not as an interval it may not keep', () => {
    expect(describeSeries(meds({ repeat: { kind: 'minutes', every: 60, quiet } }))).toBe('Dynamic: 4 → 3h, 8 → 6h, not 10:00p–8:00a')
    expect(describeSeries(meds({ repeat: { kind: 'minutes', every: 60, quiet } }), true)).toBe('Dynamic not 10p–8a')
    expect(describeSeries(meds({ todo: { after: 'done' } }))).toBe('Every 3 hours')
  })
  it('keeps the interval it had for anything else, else takes its first choice\'s', () => {
    const gaps = [{ choice: '4', ms: 3 * HOUR }]
    expect(dynamicRepeat({ kind: 'minutes', every: 60, quiet }, gaps)).toEqual({ kind: 'minutes', every: 60, quiet })
    expect(dynamicRepeat({ kind: 'minutes', every: 60, quiet }, gaps, 5 * HOUR)).toEqual({ kind: 'minutes', every: 300, quiet })
    expect(dynamicRepeat({ kind: 'weekly', days: [1] }, gaps)).toEqual({ kind: 'minutes', every: 180 })
    expect(dynamicRepeat(null, gaps)).toEqual({ kind: 'minutes', every: 180 })
  })
  it('goes by days only when every gap does: hours are never rounded to a day', () => {
    const days = [{ choice: 'light', ms: DAY }, { choice: 'heavy', ms: 3 * DAY }]
    expect(dynamicRepeat(null, days)).toEqual({ kind: 'interval', every: 1 })
    expect(dynamicRepeat({ kind: 'interval', every: 2 }, days)).toEqual({ kind: 'interval', every: 2 })
    expect(dynamicRepeat({ kind: 'interval', every: 1 }, [...days, { choice: 'walk', ms: 12 * HOUR }])).toEqual({ kind: 'minutes', every: 1440 })
  })
})
