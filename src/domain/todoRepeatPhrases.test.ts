// Typed and said repeats every N minutes or hours, their hours and how they end (owner
// 2026-12-10, phase 3 of docs/handoffs/2026-12-10-subdaily-repeats.md).
import { describe, expect, it } from 'vitest'
import { parseTodoInput, todoEnds, todoEndsText, todoInputAt } from './todos.ts'
import { readOne } from './todoImport.ts'
import { HOUR, MINUTE } from './time.ts'

describe('the Add box: every N minutes or hours', () => {
  it.each([
    ['stretch every 20 min', 20],
    ['stretch every 20 minutes', 20],
    ['stretch every 20m', 20],
    ['stretch every 2 hours', 120],
    ['stretch every 2h', 120],
    ['stretch every 1h30', 90],
    ['stretch every hour', 60],
    ['stretch hourly', 60],
    ['stretch every half hour', 30],
  ])('%s', (text, every) => {
    const r = parseTodoInput(text)
    expect(r.label).toBe('stretch')
    expect(r.repeat).toEqual({ kind: 'minutes', every })
    // No time: it starts now (the first one an interval on).
    expect(r.time).toBeUndefined()
  })

  it('no time: from now, the first one an interval on', () => {
    const now = Date.UTC(2026, 11, 10, 18, 0, 30)
    expect(todoInputAt(parseTodoInput('stretch every 20 min'), now)).toBe(Date.UTC(2026, 11, 10, 18, 21))
  })

  it('hours of the day: "9a-9p" and "between 9a and 9p" set its window from its start', () => {
    for (const text of ['water every 2 hours 9a-9p', 'water every 2 hours between 9a and 9p']) {
      const r = parseTodoInput(text)
      expect(r.label).toBe('water')
      expect(r.repeat).toEqual({ kind: 'minutes', every: 120, quiet: [{ from: '21:00', to: '09:00' }] })
      expect(r.time).toEqual({ h: 9, m: 0, meridiem: 'am' })
    }
    // Past midnight, said with an a or without.
    for (const text of ['water every 3 hours 8a-2a', 'water every 3 hours between 8a and 2']) {
      expect(parseTodoInput(text).repeat, text).toEqual({ kind: 'minutes', every: 180, quiet: [{ from: text.endsWith('2a') ? '02:00' : '14:00', to: '08:00' }] })
    }
    expect(parseTodoInput('water every hour 10p-2').repeat).toMatchObject({ quiet: [{ from: '02:00', to: '22:00' }] })
    // "1-5p" is the afternoon.
    expect(parseTodoInput('nap check every 30 min 1-5p').time).toEqual({ h: 1, m: 0, meridiem: 'pm' })
    expect(parseTodoInput('shift 9-5').label).toBe('shift 9-5')
  })

  it('ends: "for 4h", "for 2 days", "10 times", "until 6p"', () => {
    expect(parseTodoInput('packing every 20 min for 4h')).toMatchObject({ label: 'packing', repeat: { every: 20 }, ends: { lengthMs: 4 * HOUR } })
    expect(parseTodoInput('packing every 20 min for 4 hours').ends).toEqual({ lengthMs: 4 * HOUR })
    expect(parseTodoInput('meds daily 8a for 2 weeks').ends).toEqual({ lengthMs: 14 * 24 * HOUR })
    expect(parseTodoInput('drink every 30 min 10 times').ends).toEqual({ count: 10 })
    expect(parseTodoInput('drink every 30 min until 6p').ends).toEqual({ untilClock: { h: 6, m: 0, meridiem: 'pm' } })
    expect(todoEndsText(parseTodoInput('drink every 30 min for 3h 10 times').ends)).toBe('for 3h, 10×')
  })

  it('"for" a length shorter than the interval is how long each one takes', () => {
    const r = parseTodoInput('stretch every 2 hours for 5m')
    expect(r).toMatchObject({ label: 'stretch', repeat: { every: 120 }, durationMs: 5 * MINUTE })
    expect(r.ends).toBeUndefined()
    // No repeat: "for 20m" is its length, and "for" leaves the name.
    expect(parseTodoInput('laundry 4p for 20m')).toMatchObject({ label: 'laundry', durationMs: 20 * MINUTE })
  })

  it('what it read before still reads the same', () => {
    expect(parseTodoInput('laundry 4p 20m')).toMatchObject({ label: 'laundry', durationMs: 20 * MINUTE })
    expect(parseTodoInput('feed cats 7a daily').repeat).toEqual({ kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    // A day repeat still needs a time.
    expect(parseTodoInput('feed cats daily')).toEqual({ label: 'feed cats daily' })
    expect(parseTodoInput('buy 2 eggs')).toEqual({ label: 'buy 2 eggs' })
  })

  it('until a clock time: the first after it starts (an ambiguous hour, the sooner)', () => {
    const start = Date.UTC(2026, 11, 10, 20) // 12:00p in LA when tests run there; any zone: after start
    const e = todoEnds({ untilClock: { h: 6, m: 0, meridiem: null } }, start)
    expect(e.untilTs! > start && e.untilTs! - start <= 12 * HOUR).toBe(true)
  })
})

describe('said: every twenty minutes for two hours', () => {
  it('reads the repeat, and a length longer than its interval as how long it runs', () => {
    const now = Date.UTC(2026, 11, 10, 18)
    const row = readOne('check the roast every twenty minutes for two hours', now)
    expect(row.label).toBe('check the roast')
    expect(row.repeat).toEqual({ kind: 'minutes', every: 20 })
    expect(row.ends).toEqual({ lengthMs: 2 * HOUR })
    expect(row.durationMs).toBeUndefined()
    expect(row.at).toBe(now + 20 * MINUTE)
  })

  it('hourly; every two hours', () => {
    const now = Date.UTC(2026, 11, 10, 18)
    expect(readOne('stand up hourly', now).repeat).toEqual({ kind: 'minutes', every: 60 })
    expect(readOne('water the plants every two hours', now).repeat).toEqual({ kind: 'minutes', every: 120 })
  })
})

describe('the Todos box as it reads (readOne: the Add box and N go through it)', () => {
  // 6:26p in LA.
  const now = Date.UTC(2026, 11, 11, 2, 26)
  it('"stretch every 2 hours 9a-9p for 2 days": a window from 9a, first today at 7p, ending in 2 days', () => {
    const row = readOne('stretch every 2 hours 9a-9p for 2 days', now)
    expect(row.label).toBe('stretch')
    expect(row.repeat).toEqual({ kind: 'minutes', every: 120, quiet: [{ from: '21:00', to: '09:00' }] })
    expect(row.ends).toEqual({ lengthMs: 2 * 24 * HOUR })
    expect(row.startClock).toBe('09:00')
    // Its first one is the window's next slot, not tomorrow's start.
    expect(row.at! - now).toBeLessThan(15 * HOUR)
  })

  it.each([
    ['packing every 20 min for 4h', { label: 'packing', repeat: { kind: 'minutes', every: 20 }, ends: { lengthMs: 4 * HOUR } }],
    ['drink water every 30 min until 6p', { label: 'drink water', repeat: { kind: 'minutes', every: 30 }, ends: { untilClock: { h: 6, m: 0, meridiem: 'pm' } } }],
    ['drink water every 30 min 10 times', { label: 'drink water', repeat: { kind: 'minutes', every: 30 }, ends: { count: 10 } }],
    ['stretch every 2h', { label: 'stretch', repeat: { kind: 'minutes', every: 120 } }],
  ])('%s', (text, want) => {
    expect(readOne(text, now)).toMatchObject(want)
  })

  it('no repeat: "until 6p" ends nothing (6p is its time, as before)', () => {
    const row = readOne('work until 6p', now)
    expect(row.label).toBe('work until')
    expect('repeat' in row || 'ends' in row).toBe(false)
  })
})
