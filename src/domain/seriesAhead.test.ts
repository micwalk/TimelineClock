// Repeats counted from done, ahead of the next one (docs/prd_reminders.md §2.3): choices with
// their own gaps, and what was changed by hand staying put while the rest follow.
import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { SeriesRecord } from './series.ts'
import { chainOf, planNext, restartWithGap, nextOccurrence, sanitizeGroups, virtualOccurrences } from './series.ts'
import type { TodoRecord } from './todos.ts'
import { DAY, HOUR } from './time.ts'

const at = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime()
const key = (d: number, h: number, m = 0) => `2026-10-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
const meds = (more: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: 's', kind: 'series', label: 'Med A', time: '09:00', zone: 'local', repeat: { kind: 'minutes', every: 180 }, alarms: [0], from: '2026-10-12',
  todo: { after: 'done', gaps: [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }] }, ...more,
})
const one = (id: string, ts: number, occurrence: string, label = 'Med A', role: 'at' | 'done' = 'at'): InstantRecord => ({ id, tsEpochMs: ts, label, seriesId: 's', occurrence, todo: { id: `t${id}`, role } })
const todo = (id: string, status: TodoRecord['status'] = 'open'): TodoRecord => ({ id: `t${id}`, label: 'Med A', createdAt: 0, status, order: 0, seriesId: 's', occurrence: id })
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
    expect(times(meds(), [last, { ...nxt, label: 'Med A 4' }], [todo('a', 'done'), todo('b')])).toEqual([at(12, 15), at(12, 21)])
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
    expect(plan(at(12, 10), p)?.keep).toEqual({ inst: p, to: at(12, 13) })
    const soon = one('p', at(12, 11), key(12, 12))
    expect(plan(at(12, 9), soon)?.keep).toEqual({ inst: soon })
    expect(plan(at(12, 9, 20), soon)?.keep).toEqual({ inst: soon, to: at(12, 11, 20) })
  })
  it('a skipped one passes its turn on; done late, its place is where it was', () => {
    const p = one('p', at(12, 12), key(12, 12))
    expect(plan(at(12, 9, 10), p, 'dropped')?.make?.ts).toBe(at(12, 15))
    expect(plan(at(12, 11), p, 'dropped')?.make?.ts).toBe(at(12, 15))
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
    expect(g.todo).toEqual({ after: 'done', gaps: [{ choice: '4', ms: 3 * HOUR }], nagMin: 10 })
    expect(sanitizeGroups([{ ...meds(), todo: { nagMin: 1 } }])[0].todo).toEqual({})
  })
})
