import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import type { TodoRecord } from './todos.ts'
import {
  buckets, canonicalTag, emojiInNames, emojisInName, frequencyStats, habitEntries, isTagEmoji, matchDueTodo, numberStats, sanitizeHabitNumbers, sumByBucket, periodStart,
  doneByBucket, durationStats, numberText, spentByBucket, readNumber, unitOf, recentTags, reviewGroups, sanitizeTag, sanitizeTagRecords, settlePlanTags, snoozeStats, snoozesByBucket, timesByBucket, splitLeadingTag, syncTags, tagShown, todoStats, touchTag, trend, usualTimes,
  maxChartBack, periodView, periodsBetween, resistChartShift, settleChartShift, sanitizeHabitCharts } from './habits.ts'
import { durationText, habitLines, numbersText } from './habitLines.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const at = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime()
const inst = (id: string, ts: number, extra: Partial<InstantRecord> = {}): InstantRecord => ({ id, tsEpochMs: ts, ownName: '', ...extra })
const todo = (id: string, extra: Partial<TodoRecord> = {}): TodoRecord => ({ id, ownName: 'Take meds', createdAt: 0, status: 'open', order: 0, ...extra })

describe('emoji', () => {
  it('knows emoji from the app’s own marks', () => {
    for (const e of ['💊', '🏋️', '⚖️', '🇺🇸', '👍🏽', '1️⃣', '👨‍👩‍👧']) expect(isTagEmoji(e)).toBe(true)
    for (const m of ['✓', '▶', '⏸', '⌛', '⟳', '↦', '☀', 'a', '1', '©', '★']) expect(isTagEmoji(m)).toBe(false)
  })
  it('takes one emoji, with or without its selector, as one tag', () => {
    expect(sanitizeTag('⚖')).toBe('⚖️')
    expect(sanitizeTag('⚖️')).toBe('⚖️')
    expect(sanitizeTag('💊')).toBe('💊')
    expect(sanitizeTag(' 🏋️ ')).toBe('🏋️')
    expect(sanitizeTag('💊💊')).toBeUndefined()
    expect(sanitizeTag('x')).toBeUndefined()
    expect(sanitizeTag(3)).toBeUndefined()
    expect(canonicalTag('☕')).toBe('☕')
  })
  it('keeps one record per emoji', () => {
    expect(sanitizeTagRecords([{ id: '💊', name: ' Meds ', usedAt: 5, createdAt: 1 }, { emoji: '⚖', usedAt: 2 }, { id: 'no' }, null]))
      .toEqual([{ id: '💊', name: 'Meds', usedAt: 5, createdAt: 1 }, { id: '⚖️', usedAt: 2, createdAt: 0 }])
  })
})

describe('names', () => {
  it('splits a leading emoji off as the tag', () => {
    expect(splitLeadingTag('💊 Take meds')).toEqual({ tag: '💊', name: 'Take meds' })
    expect(splitLeadingTag('⚖️182.4')).toEqual({ tag: '⚖️', name: '182.4' })
    expect(splitLeadingTag('💊')).toEqual({ tag: '💊', name: '' })
    expect(splitLeadingTag('Lunch 🍕')).toEqual({ name: 'Lunch 🍕' })
    expect(splitLeadingTag('✓ Take meds')).toEqual({ name: '✓ Take meds' })
  })
  it('finds emoji anywhere, a middle one staying in the name', () => {
    expect(emojisInName('Lunch 🍕')).toEqual([{ tag: '🍕', place: 'end', name: 'Lunch' }])
    expect(emojisInName('Ate 🍕 with Sam')).toEqual([{ tag: '🍕', place: 'middle', name: 'Ate 🍕 with Sam' }])
    expect(emojisInName('💊')).toEqual([{ tag: '💊', place: 'only', name: '' }])
    expect(emojisInName('✓ 🏋️ Gym')).toEqual([{ tag: '🏋️', place: 'start', name: '✓ Gym' }])
    expect(emojisInName('Pizza night 🍕🍺').map(e => [e.tag, e.place])).toEqual([['🍕', 'middle'], ['🍺', 'end']])
    expect(emojisInName('Plain')).toEqual([])
  })
  it('reads a number wherever it is, with or without a unit', () => {
    for (const label of ['5 mg', '5mg', 'Med A 5 mg', '✅ Med A 5mg', 'took 5 with food']) expect(readNumber(label)).toBe(5)
    expect(readNumber('10,000 steps')).toBe(10000)
    // The first of two; never a digit in a word, or a time.
    expect(readNumber('120/80')).toBe(120)
    for (const label of ['B12', 'at 7:30', 'from 10:30-11:00', '9 pm', '8.30pm']) expect(readNumber(label)).toBeUndefined()
    expect(readNumber('B12 500 mcg')).toBe(500)
  })
  it('finds the unit its entries agree on', () => {
    expect(unitOf(['Med A 5 mg', '10mg', '5'])).toBe('mg')
    expect(unitOf(['40%', '45 %'])).toBe('%')
    expect(unitOf(['182.4 LB', '181 lb', '180 lb'])).toBe('lb')
    expect(unitOf(['5 mg'])).toBeUndefined()
    expect(unitOf(['5 mg', '5 mg', '1', '2', '3'])).toBeUndefined()
    expect(unitOf(['4 with food', '3 with food'])).toBeUndefined()
  })
  it('reads a leading number', () => {
    expect(readNumber('182.4')).toBe(182.4)
    // Zoomed out, the number shows as typed beside the emoji.
    expect(numberText('182.40 lb')).toBe('182.40')
    expect(numberText('Take meds')).toBeUndefined()
    expect(readNumber('182.4 lb')).toBe(182.4)
    expect(readNumber('4 - good day')).toBe(4)
    expect(readNumber('3,5')).toBe(3.5)
    expect(readNumber('7:30 run')).toBeUndefined()
    expect(readNumber('Gym')).toBeUndefined()
  })
})

describe('tags', () => {
  it('shows a plan’s todo tag hollow and an actual’s solid', () => {
    const tagOf = (id: string) => (id === 't1' ? '💊' : undefined)
    expect(tagShown({ tag: '🏋️' }, tagOf)).toEqual({ tag: '🏋️', planned: false })
    expect(tagShown({ todo: { id: 't1', role: 'at' } }, tagOf)).toEqual({ tag: '💊', planned: true })
    expect(tagShown({ todo: { id: 't1', role: 'done' } }, tagOf)).toBeNull()
  })
  it('orders recents by use and makes records on first use', () => {
    let tags = touchTag([], '💊', 10)
    tags = touchTag(tags, '🏋️', 20)
    tags = touchTag(tags, '💊', 30)
    expect(recentTags(tags, 5).map(t => t.id)).toEqual(['💊', '🏋️'])
    expect(recentTags([...tags, { id: '🍕', usedAt: 99, createdAt: 0, archived: true }], 5).map(t => t.id)).toEqual(['💊', '🏋️'])
    // Only a tag, not a habit: offered all the same, and still one after it is used again.
    const tree = touchTag([...tags, { id: '🎄', usedAt: 1, createdAt: 0, kind: 'tag' }], '🎄', 40)
    expect(recentTags(sanitizeTagRecords(tree), 1)).toEqual([{ id: '🎄', usedAt: 40, createdAt: 0, kind: 'tag' }])
    expect(syncTags(tags, [{ tag: '⚖️', tsEpochMs: 5 }], [])).toHaveLength(3)
    expect(syncTags(tags, [{ tag: '💊', tsEpochMs: 5 }], [])).toBe(tags)
  })
})

describe('entries and stats', () => {
  const now = at(2026, 12, 14, 12)
  const instants = [
    inst('a', at(2026, 12, 13, 8, 10), { tag: '💊' }),
    inst('b', at(2026, 12, 13, 20, 30), { tag: '💊' }),
    inst('c', at(2026, 12, 14, 8, 30), { tag: '💊' }),
    inst('future', at(2026, 12, 14, 20), { tag: '💊' }),
    inst('plan', at(2026, 12, 14, 8), { todo: { id: 't1', role: 'at' } }),
    inst('done', at(2026, 12, 14, 8, 30), { todo: { id: 't1', role: 'done' }, tag: '💊' }),
    inst('plan2', at(2026, 12, 14, 20), { todo: { id: 't2', role: 'at' } }),
  ]
  const todos = [todo('t1', { status: 'done', tag: '💊' }), todo('t2', { tag: '💊' })]
  const { actuals, plans } = habitEntries(instants, todos, '💊', now)

  it('counts actuals up to Now and lists plans', () => {
    expect(actuals.map(a => a.id)).toEqual(['a', 'b', 'c', 'done'])
    expect(plans).toEqual([
      { todoId: 't1', ts: at(2026, 12, 14, 8), plannedTs: at(2026, 12, 14, 8), status: 'done', doneTs: at(2026, 12, 14, 8, 30), moved: false },
      { todoId: 't2', ts: at(2026, 12, 14, 20), plannedTs: at(2026, 12, 14, 20), status: 'open', moved: false },
    ])
  })
  it('buckets by day', () => {
    const b = buckets(actuals, plans, 'day', now, 3)
    expect(b.map(x => x.count)).toEqual([0, 2, 2])
    expect(b[2]).toMatchObject({ planned: 1, plannedDone: 1 })
    expect(periodStart(at(2026, 12, 16, 9), 'week', 1)).toBe(at(2026, 12, 14))
    expect(periodStart(at(2026, 12, 16, 9), 'month')).toBe(at(2026, 12, 1))
  })
  it('says how often and when', () => {
    const f = frequencyStats(actuals, now)
    expect(f.count).toBe(4)
    expect(f.sinceLastMs).toBe(now - at(2026, 12, 14, 8, 30))
    const times = usualTimes(actuals.map(a => a.ts))
    expect(times).toHaveLength(2)
    expect(times.map(t => t.minute).sort((x, y) => x - y)).toEqual([8 * 60 + 23, 20 * 60 + 30])
  })
  it('averages times across midnight', () => {
    const t = usualTimes([at(2026, 1, 1, 23, 50), at(2026, 1, 2, 0, 10)])
    expect(t).toHaveLength(1)
    expect(t[0].minute).toBe(0)
  })
  it('measures todos against their plans', () => {
    expect(todoStats(plans, now)).toEqual({ scheduled: 1, done: 1, dropped: 0, passed: 0, moved: 0 })
  })
  it('trends counts', () => {
    expect(trend([1, 1, 2, 3], 2)).toBe(1.5)
    expect(trend([0, 0, 2, 3], 2)).toBeUndefined()
  })
  it('averages numbers found in names', () => {
    const w = [182, 183, 181].map((v, k) => ({ id: String(k), ts: now - (40 - k * 20) * DAY, label: String(v), value: v }))
    const s = numberStats(w, now)!
    expect(s).toMatchObject({ count: 3, latest: 181, min: 181, max: 183 })
    expect(s.avg).toBeCloseTo(182)
    expect(s.change).toBe(-1)
    expect(numberStats([{ id: 'x', ts: now, label: '2 sets', value: 2 }, { id: 'y', ts: now, label: 'legs' }, { id: 'z', ts: now, label: 'arms' }], now)).toBeUndefined()
  })
  it('shows numbers noted only lately, however many entries before had none', () => {
    const t0 = at(2026, 12, 1, 8)
    const e = (k: number, label: string) => ({ id: `${k}`, ts: t0 + k * 6 * HOUR, label, ...(readNumber(label) !== undefined ? { value: readNumber(label)! } : {}) })
    const before = Array.from({ length: 26 }, (_, k) => e(k, 'Med A'))
    const doses = Array.from({ length: 8 }, (_, k) => e(26 + k, k % 3 ? 'Med A 4' : 'Med A 8'))
    const s = numberStats([...before, ...doses], doses[7].ts + HOUR)!
    expect(s).toMatchObject({ as: 'sum', count: 8, latest: 4, min: 4, max: 8, total: 44, since: doses[0].ts })
    // A few among many still say nothing, nor does a stop: numbers once, long ago.
    expect(numberStats([...before, ...doses.slice(0, 4)], doses[4].ts)).toBeUndefined()
    expect(numberStats([...doses.map(d => ({ ...d, ts: d.ts - 90 * DAY })), ...before], before[25].ts)).toBeUndefined()
  })
  it('adds up numbers that come several a day, averages the rest', () => {
    const day0 = at(2026, 1, 10, 0, 0)
    const e = (d: number, h: number, value: number) => ({ id: `${d}:${h}`, ts: day0 + d * DAY + h * 3_600_000, label: `${value} mg`, value })
    const doses = [e(0, 8, 4), e(0, 14, 8), e(1, 8, 4), e(1, 14, 4), e(2, 8, 8), e(2, 9, 4)]
    const s = numberStats(doses, day0 + 2 * DAY + 10 * 3_600_000)!
    expect(s).toMatchObject({ as: 'sum', total: 32, today: 12, perDay: 10, unit: 'mg' })
    expect(numbersText(s)).toBe('12\u00a0mg today · avg 10 a day')
    expect(numbersText(s, 'avg')).toMatch(/^avg 5\.33/)
    expect(numberStats(doses.filter((_, k) => k % 2 === 0), day0 + 3 * DAY)!.as).toBe('avg')
    expect(sumByBucket(buckets(doses, [], 'day', day0 + 2 * DAY + 10 * 3_600_000, 4))).toEqual([0, 12, 8, 12])
    expect(sanitizeHabitNumbers({ '💊': 'sum', x: 'other' })).toEqual({ '💊': 'sum' })
  })
  it('counts snoozes from stored alarms', () => {
    const rang = [
      { tsEpochMs: now - DAY, alarms: [{ id: '1', offsetMs: 0, answered: 'snoozed' as const }, { id: '2', offsetMs: -5 * MIN, snoozeOf: '1', answered: 'dismissed' as const }] },
      { tsEpochMs: now - 2 * DAY, alarms: [{ id: '3', offsetMs: 0, answered: 'dismissed' as const }] },
      { tsEpochMs: now + DAY, alarms: [{ id: '4', offsetMs: 0 }] },
    ]
    expect(snoozeStats(rang, now)).toEqual({ rang: 2, snoozes: 1, perRing: 0.5 })
    // A todo ringing again by itself, not answered, isn't a snooze.
    const again = { tsEpochMs: now - 1, alarms: [{ id: 'a', offsetMs: 0, answered: 'dismissed' as const }, { id: 'b', offsetMs: -5, snoozeOf: 'a', answered: 'dismissed' as const }] }
    expect(snoozeStats([again], now)).toEqual({ rang: 1, snoozes: 0, perRing: 0 })
  })
})

describe('matchDueTodo', () => {
  const plan = inst('p', at(2026, 12, 14, 8), { todo: { id: 't', role: 'at' } })
  const todos = [todo('t', { tag: '💊' })]
  it('finds an open todo due near the instant', () => {
    expect(matchDueTodo(todos, [plan], '💊', at(2026, 12, 14, 8, 30))).toEqual({ todoId: 't', atTs: at(2026, 12, 14, 8) })
    expect(matchDueTodo(todos, [plan], '💊', at(2026, 12, 14, 7, 30))).not.toBeNull()
  })
  it('leaves out other tags, closed todos and times too far', () => {
    expect(matchDueTodo(todos, [plan], '🏋️', at(2026, 12, 14, 8, 30))).toBeNull()
    expect(matchDueTodo(todos, [plan], '💊', at(2026, 12, 14, 13))).toBeNull()
    expect(matchDueTodo(todos, [plan], '💊', at(2026, 12, 14, 6, 30))).toBeNull()
    expect(matchDueTodo([todo('t', { tag: '💊', status: 'done' })], [plan], '💊', at(2026, 12, 14, 8, 30))).toBeNull()
  })
})

describe('the review', () => {
  it('lists names with emoji, a leading one ticked', () => {
    const rows = emojiInNames([
      inst('a', 3, { ownName: '💊 Take meds' }),
      inst('b', 2, { ownName: 'Lunch 🍕' }),
      inst('c', 1, { ownName: '💊', tag: '💊' }),
      inst('d', 0, { ownName: 'plain' }),
      inst('e', 4, { ownName: '🏋️ legs', todo: { id: 'x', role: 'at' } }),
    ], [todo('t', { ownName: '💊 meds', createdAt: 5 })], new Set(['zz']))
    expect(rows.map(r => [r.id, r.ticked])).toEqual([['t', true], ['a', true], ['b', false]])
    expect(reviewGroups(rows).map(g => [g.tag, g.rows.length])).toEqual([['💊', 2], ['🍕', 1]])
    expect(emojiInNames([inst('a', 3, { ownName: '💊 Take meds' })], [], new Set(['a']))).toEqual([])
  })
})

describe('tag records keep a name left blank', () => {
  it('"" is a name; absent is none', () => {
    expect(sanitizeTagRecords([{ id: '🧘', name: '', usedAt: 1, createdAt: 1 }])[0]).toEqual({ id: '🧘', name: '', usedAt: 1, createdAt: 1 })
    expect(sanitizeTagRecords([{ id: '🧘', usedAt: 1, createdAt: 1 }])[0].name).toBeUndefined()
  })
})

describe('the page chart by tile', () => {
  const day0 = new Date(2026, 11, 10).getTime()
  const bs = [0, 1, 2].map(k => ({ start: day0 + k * 86_400_000, end: day0 + (k + 1) * 86_400_000 }))
  const now = day0 + 3 * 86_400_000
  it('times of day per period', () => {
    const at = (d: number, h: number, m: number) => ({ id: `${d}${h}`, ts: new Date(2026, 11, 10 + d, h, m).getTime(), label: '' })
    expect(timesByBucket([at(0, 8, 20), at(0, 20, 35), at(2, 7, 0)], bs)).toEqual([[500, 1235], [], [420]])
  })
  it('done or not per period, by when it was planned', () => {
    const plan = (d: number, late: number | null, status: 'done' | 'dropped' | 'passed' | 'open' = 'done') => ({
      todoId: `t${d}${late}`, plannedTs: bs[d].start + 8 * 3_600_000, status, moved: false,
      ...(late !== null ? { doneTs: bs[d].start + 8 * 3_600_000 + late * 60_000 } : {}),
    })
    const r = doneByBucket([plan(0, 18), plan(0, -5), plan(1, null, 'passed'), plan(2, null, 'open')], bs, now)
    expect(r[0]).toEqual({ planned: 2, done: 2, missed: 0 })
    expect(r[1]).toEqual({ planned: 1, done: 0, missed: 1 })
    expect(r[2]).toEqual({ planned: 1, done: 0, missed: 0 })
  })
  it('snoozes per period', () => {
    const inst = (d: number, n: number) => ({ tsEpochMs: bs[d].start + 3_600_000, alarms: [{ id: 'a', offsetMs: 0, answered: 'snoozed' as const }, ...Array.from({ length: n }, (_, k) => ({ id: `s${k}`, offsetMs: -k, snoozeOf: 'a', answered: 'dismissed' as const }))] })
    expect(snoozesByBucket([inst(0, 2), inst(2, 0)], bs, now)).toEqual([{ rang: 1, snoozes: 2 }, { rang: 0, snoozes: 0 }, { rang: 1, snoozes: 0 }])
  })
})

describe('how long it lasts: the span each entry starts', () => {
  const now = at(2026, 12, 14, 20)
  const gym = (k: number) => inst(`g${k}`, now - k * DAY, { tag: '🏋️' })
  const ends = (k: number, ms: number) => inst(`e${k}`, now - k * DAY + ms)
  const span = (id: string, a: string, b: string, extra = {}) => ({ id, startInstantId: a, endInstantId: b, label: '', visible: true, ...extra })
  it('the longest saved span from it (a run, not its first lap); one to Now is still going', () => {
    const all = [gym(1), ends(1, 50 * MIN), inst('lap', now - DAY + 20 * MIN), gym(2), ends(2, 70 * MIN), gym(3)]
    const spans = [span('lap1', 'g1', 'lap'), span('run', 'g1', 'e1'), span('s2', 'g2', 'e2'), span('n', 'g3', 'g3', { endIsNow: true })]
    const { actuals } = habitEntries(all, [], '🏋️', now, undefined, spans)
    expect(actuals.map(a => a.durationMs)).toEqual([undefined, 70 * MIN, 50 * MIN])
    const d = durationStats(actuals)!
    expect(d).toMatchObject({ count: 2, avgMs: 60 * MIN, medianMs: 60 * MIN, latestMs: 50 * MIN, longestMs: 70 * MIN, shortestMs: 50 * MIN, totalMs: 120 * MIN, typical: true })
    expect(spentByBucket([{ durations: [70 * MIN, 30 * MIN] }, { durations: [] }])).toEqual([{ totalMs: 100 * MIN, sessions: 2, avgMs: 50 * MIN }, { totalMs: 0, sessions: 0 }])
    expect(durationText(d)).toBe('1h a time · last 50m')
    expect(habitLines({ actuals, now, gapH: 3, durations: d }).line2).toBe('1h a time · last 50m')
    expect(buckets(actuals, [], 'day', now, 3).map(b => b.durations)).toEqual([[70 * MIN], [50 * MIN], []])
  })
  it('a span saved backwards (end picked first) counts for the entry at its earlier end', () => {
    // Shower 6:45p tagged, 7:11p made first: the span was stored 7:11p → 6:45p.
    const all = [gym(1), ends(1, 26 * MIN)]
    const { actuals } = habitEntries(all, [], '🏋️', now, undefined, [span('back', 'e1', 'g1')])
    expect(actuals.map(a => a.durationMs)).toEqual([26 * MIN])
  })
  it('a todo\'s ✓ lasted the time worked on its todo', () => {
    const t = todo('t1', { tag: '🏋️', status: 'done', extraMs: 25 * MIN })
    const done = inst('d', now - HOUR, { tag: '🏋️', todo: { id: 't1', role: 'done' } })
    expect(habitEntries([done], [t], '🏋️', now, undefined, []).actuals[0].durationMs).toBe(25 * MIN)
  })
  it('a stray session has its stats but doesn\'t speak for the habit on its row', () => {
    const acts = [0, 1, 2, 3].map(k => ({ id: `a${k}`, ts: now - k * DAY, label: '', ...(k === 0 ? { durationMs: MIN } : {}) }))
    const d = durationStats(acts)!
    expect(d).toMatchObject({ count: 1, typical: false })
    expect(habitLines({ actuals: acts, now, gapH: 3, durations: d }).line2).toBe('')
    expect(durationStats(acts.map(a => ({ ...a, durationMs: undefined })))).toBeUndefined()
  })
})

describe('scrolling the page chart', () => {
  it('counts whole periods between two times', () => {
    expect(periodsBetween(at(2026, 12, 1, 23), at(2026, 12, 15, 1), 'day')).toBe(14)
    expect(periodsBetween(at(2026, 3, 7, 12), at(2026, 3, 9, 12), 'day')).toBe(2)
    expect(periodsBetween(at(2026, 12, 15), at(2026, 12, 15, 23), 'day')).toBe(0)
    expect(periodsBetween(at(2026, 11, 29), at(2026, 12, 15), 'week')).toBe(2)
    expect(periodsBetween(at(2025, 11, 30), at(2026, 2, 1), 'month')).toBe(3)
    expect(periodsBetween(at(2026, 2, 1), at(2025, 11, 30), 'month')).toBe(-3)
  })
  it('scrolls back until the earliest entry is in the first column', () => {
    const now = at(2026, 12, 15, 12)
    expect(maxChartBack(undefined, now, 'day', 14)).toBe(0)
    expect(maxChartBack(at(2026, 12, 10), now, 'day', 14)).toBe(0)
    expect(maxChartBack(at(2026, 11, 1), now, 'day', 14)).toBe(44 - 13)
    expect(maxChartBack(at(2024, 12, 1), now, 'month', 12)).toBe(24 - 11)
  })
  it('comes to rest on a whole column, never past the ends', () => {
    expect(settleChartShift(2.4, 0, 10)).toBe(2)
    expect(settleChartShift(2.6, 0, 10)).toBe(3)
    expect(settleChartShift(-1.7, 0, 10)).toBe(0)
    expect(settleChartShift(-1.7, 5, 10)).toBe(-2)
    expect(settleChartShift(9, 5, 10)).toBe(5)
  })
  it('gives way less past the ends', () => {
    expect(resistChartShift(2, 0, 10)).toBe(2)
    expect(resistChartShift(-3, 0, 10)).toBe(-1)
    expect(resistChartShift(8, 5, 10)).toBe(6)
  })
  it('a period on the timeline: centered, shown whole with a little room', () => {
    const v = periodView(at(2026, 12, 14), at(2026, 12, 15))
    expect(v.center).toBe(at(2026, 12, 14, 12))
    expect(v.width).toBeCloseTo(1.15 * DAY)
  })
})

describe('sanitizeHabitCharts', () => {
  it('keeps a known chart per habit emoji and drops junk', () => {
    expect(sanitizeHabitCharts({ '💊': 'time', '🚶': 'pie', '': 'spent', x: 3 })).toEqual({ '💊': 'time' })
    expect(sanitizeHabitCharts(null)).toEqual({})
    expect(sanitizeHabitCharts(['time'])).toEqual({})
  })
})

describe('settlePlanTags', () => {
  const inst = (id: string, tag?: string, todo?: InstantRecord['todo']): InstantRecord => ({ id, tsEpochMs: 0, ownName: '', favorite: false, ...(tag ? { tag } : {}), ...(todo ? { todo } : {}) })
  const todo = (id: string, tag?: string): TodoRecord => ({ id, ownName: '', createdAt: 0, status: 'open', order: 0, ...(tag ? { tag } : {}) })
  it("moves a plan's own tag to its todo, unless it has one; a done one keeps its", () => {
    const out = settlePlanTags(
      [inst('a', '💊', { id: 't1', role: 'at' }), inst('b', '💊', { id: 't2', role: 'was' }), inst('c', '💊', { id: 't3', role: 'done' }), inst('d', '💊')],
      [todo('t1'), todo('t2', '🧘'), todo('t3')])
    expect(out.instants.map(i => i.tag)).toEqual([undefined, undefined, '💊', '💊'])
    expect(out.todos.map(t => t.tag)).toEqual(['💊', '🧘', undefined])
  })
  it('hands the lists back untouched when there is nothing to settle', () => {
    const instants = [inst('d', '💊')]
    const todos = [todo('t1')]
    expect(settlePlanTags(instants, todos)).toEqual({ instants, todos })
    expect(settlePlanTags(instants, todos).instants).toBe(instants)
  })
})
