// Habits and emoji tags (docs/prd_habits.md). An instant or a todo carries at most one emoji, its
// tag; the tag is the habit. Only an instant's own tag is an actual (it counts); a todo's `at` and
// `was` show their todo's tag as the plan. Pure: names, numbers in names, periods and the stats
// the Habits tab shows.
import { isSnooze } from './alarms.ts'
import { recentEntries, withoutOdd } from './habitRecent.ts'
import type { InstantRecord, SpanRecord } from './entities.ts'
import type { TodoRecord } from './todos.ts'
import { todoActual } from './todos.ts'
import { dispDayStart, dispParts, dispTime } from './zones.ts'
import { MARKS } from '../config/labels.ts'
import { cleanNames, nameIn } from './choices.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** A tag: an emoji (its key, `id`), and what you call the habit. Stored in `timeline.tags.v1`, in backups as `data.tags`. */
export interface TagRecord {
  /** The emoji itself (one grapheme): the tag's key. */
  id: string
  /** "Gym"; absent = unnamed. */
  name?: string
  /** Last put on anything: the recents order. */
  usedAt: number
  createdAt: number
  /** Out of recents, the strip and the picker; everything keeps it. */
  archived?: true
  /**
   * 'tag': only an emoji to mark things with (🎄 on anything Christmas), not a habit to keep up: under
   * Tags in the Habits tab, out of the habits' list (All activity has them, last). The strip, the picker
   * and its page are the same. Absent: a habit.
   */
  kind?: 'tag'
  /**
   * Its names (sub-habits, docs/prd_reminders.md §2.1: "Med A", "Vitamin D" under 💊): an entry is one of them when its own
   * name says so (domain/choices nameIn), so nothing else is stored on it. Absent: none.
   */
  names?: string[]
  /** Its place in the Habits tab once you order them by hand (domain/habitTags); absent = by last used. */
  order?: number
}

/** Starter emoji offered while there are few tags (the picker's Suggestions). */
export const TAG_SUGGESTIONS = ['💊', '🏋️', '🏃', '🧘', '⚖️', '😊', '☕', '🍕', '🥗', '💧', '🛏️', '⏰', '🚿', '📖', '🎸', '🧹'] as const

// --- Emoji ---------------------------------------------------------------------------------

let segmenter: Intl.Segmenter | null = null
/** A string's graphemes (what a reader calls characters: a flag, a family, 🏋️ with its selector). */
export function graphemes(s: string): string[] {
  if (!s) return []
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    return Array.from(segmenter.segment(s), x => x.segment)
  }
  return Array.from(s)
}

const PICTO = /\p{Extended_Pictographic}/u
const FLAG = /\p{Regional_Indicator}/u
const KEYCAP = /\u20E3/u
const PRESENTATION = /^\p{Emoji_Presentation}$/u

/**
 * Marks the app writes into names itself, never tags: the todo marks (▶ ⏸ ✓ …), lengths and
 * offsets, the sun and clock-change names, and text-like symbols (© ® ™).
 */
const RESERVED = new Set<string>([...Object.values(MARKS), '☀', '🕰', '©', '®', '™', '‼', '⁉', '↔', '↕', '↩', '↪', '▪', '▫', '◀', '⬅', '➡', '⬆', '⬇', '〰', '〽'].map(c => c.replace(/\uFE0F/g, '')))

/** The emoji as a tag's key: one form whether typed with or without its emoji selector ("⚖" and "⚖️" are one tag). */
export function canonicalTag(g: string): string {
  const bare = g.replace(/\uFE0F/g, '')
  const cps = Array.from(bare)
  // A lone symbol shown as text by default (⚖ ☕ is not one) takes the selector, as keyboards type it.
  return cps.length === 1 && !PRESENTATION.test(bare) ? `${bare}\uFE0F` : g.includes('\u200D') || cps.length > 1 ? g : bare
}

/** Whether a grapheme is an emoji that can be a tag (not one of the app's own marks). */
export function isTagEmoji(g: string): boolean {
  if (!g || !(PICTO.test(g) || FLAG.test(g) || KEYCAP.test(g))) return false
  return !RESERVED.has(g.replace(/\uFE0F/g, ''))
}

/** A tag from untrusted input (storage, a backup, a text box): one emoji grapheme, or undefined. */
export function sanitizeTag(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim()
  if (!s || s.length > 16) return undefined
  const g = graphemes(s)
  return g.length === 1 && isTagEmoji(g[0]) ? canonicalTag(g[0]) : undefined
}

/** Tag records from untrusted JSON: one per emoji (the last wins), with junk dropped. */
export function sanitizeTagRecords(data: unknown): TagRecord[] {
  if (!Array.isArray(data)) return []
  const byId = new Map<string, TagRecord>()
  for (const x of data) {
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    const id = sanitizeTag(r.id ?? r.emoji)
    if (!id) continue
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
    // A name of "" is a name on purpose (left blank): the habit is its emoji alone, never "unnamed".
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 80) : undefined
    byId.set(id, { id, ...(name !== undefined ? { name } : {}), usedAt: num(r.usedAt), createdAt: num(r.createdAt), ...(r.archived === true ? { archived: true as const } : {}), ...(r.kind === 'tag' ? { kind: 'tag' as const } : {}),
      ...(typeof r.order === 'number' && Number.isFinite(r.order) ? { order: r.order } : {}), ...(cleanNames(r.names) ? { names: cleanNames(r.names)! } : {}) })
  }
  return [...byId.values()]
}

// --- Names ---------------------------------------------------------------------------------

/** The marks a todo's own instants start with ("✓ Gym", "▶ Gym", "⏸ Gym"). */
const TODO_PREFIXES = [MARKS.todoDoneName, MARKS.todoDone, MARKS.todoStart, MARKS.todoPause]

/** Splits a todo instant's mark off its name: ["✓ ", "Gym"], or ["", name]. */
function splitPrefix(label: string): [string, string] {
  for (const m of TODO_PREFIXES) if (label.startsWith(`${m} `)) return [`${m} `, label.slice(m.length + 1)]
  return ['', label]
}

/**
 * A name typed with an emoji first ("💊 Take meds"): the emoji is its tag and the rest its name.
 * No leading emoji: the name as typed, no tag.
 */
export function splitLeadingTag(label: string): { tag?: string; name: string } {
  const s = label.replace(/^\s+/, '')
  const g = graphemes(s)
  if (g.length === 0 || !isTagEmoji(g[0])) return { name: label }
  return { tag: canonicalTag(g[0]), name: g.slice(1).join('').trim() }
}

export type EmojiPlace = 'start' | 'middle' | 'end' | 'only'

/** An emoji in a name: which, where, and the name with it taken out (a middle one stays, so the sentence keeps its words). */
export interface EmojiInName { tag: string; place: EmojiPlace; name: string }

/** Every tag emoji in a name, in order (after a todo's ✓/▶/⏸), each with where it is and the name it would leave. */
export function emojisInName(label: string): EmojiInName[] {
  const [prefix, body] = splitPrefix(label)
  const g = graphemes(body)
  const words = g.map((x, i) => ({ x, i })).filter(({ x }) => !/^\s$/u.test(x))
  if (words.length === 0) return []
  const first = words[0].i
  const last = words[words.length - 1].i
  const out: EmojiInName[] = []
  const seen = new Set<string>()
  for (const { x, i } of words) {
    if (!isTagEmoji(x)) continue
    const tag = canonicalTag(x)
    if (seen.has(tag)) continue
    seen.add(tag)
    const place: EmojiPlace = first === last ? 'only' : i === first ? 'start' : i === last ? 'end' : 'middle'
    const rest = place === 'middle' ? body : [...g.slice(0, i), ...g.slice(i + 1)].join('').replace(/\s{2,}/g, ' ').trim()
    out.push({ tag, place, name: place === 'middle' ? label : rest ? `${prefix}${rest}` : prefix.trim() })
  }
  return out
}

/** The first number in a name: not part of a word ("B12") or a time ("7:30", "9 pm"), and the short unit after it. */
const NUMBER = /(?<![\p{L}\d:.,])([-+]?(?:[1-9]\d{0,2}(?:,\d{3})+|\d+(?:[.,]\d+)?))(?![\d:]|[.,]\d|\s?[ap]m\b)(?:\s?(\p{L}{1,3}(?![\p{L}\d])|%))?/iu

/** The number a name says, wherever it is ("182.4", "182.4 lb", "Med A 5 mg": 5, "3,5", "10,000 steps"), or undefined. The first, when it has more ("120/80": 120). */
export function readNumber(label: string | undefined): number | undefined {
  const text = numberText(label)
  if (text === undefined) return undefined
  const n = Number(/^[-+]?[1-9]\d{0,2}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

/** A name's number as it was typed ("182.40"), for a zoomed-out emoji to show beside it. */
export function numberText(label: string | undefined): string | undefined {
  return NUMBER.exec(label ?? '')?.[1]
}

/** The word right after a name's number, when it is short enough to be a unit ("5 mg": "mg"; "4 with food": none). */
export const unitAfter = (label: string | undefined): string | undefined => NUMBER.exec(label ?? '')?.[2]

/**
 * The unit an emoji's numbers are in, from what its entries write after them: the one at least half
 * of the numbers have (twice or more), as it is mostly written. Undefined when they don't agree.
 */
export function unitOf(labels: readonly string[]): string | undefined {
  const count = new Map<string, Map<string, number>>()
  let numbers = 0
  for (const label of labels) {
    if (numberText(label) === undefined) continue
    numbers++
    const unit = unitAfter(label)
    if (!unit) continue
    const as = count.get(unit.toLowerCase()) ?? new Map<string, number>()
    as.set(unit, (as.get(unit) ?? 0) + 1)
    count.set(unit.toLowerCase(), as)
  }
  const total = (as: Map<string, number>) => [...as.values()].reduce((a, b) => a + b, 0)
  const best = [...count.values()].sort((a, b) => total(b) - total(a))[0]
  if (!best || total(best) < 2 || total(best) * 2 < numbers) return undefined
  return [...best].sort((a, b) => b[1] - a[1])[0][0]
}

/** How wide a zoomed-out emoji's number is, px, at `fontPx` (tabular digits; the layout keeps chips clear of it). */
export const numberWidthPx = (text: string, fontPx: number): number => Math.ceil(text.length * fontPx * 0.62) + 6

/** The font size of a zoomed-out emoji's number, for an emoji `px` big. */
export const emojiNumberPx = (px: number): number => Math.max(11, Math.round(px * 0.46))

// --- Whose tag ------------------------------------------------------------------------------

/** What an instant shows in its tag slot: its own tag (an actual), or its todo's on a plan (`at`, `was`). */
export function tagShown(inst: Pick<InstantRecord, 'tag' | 'todo'>, todoTag: (todoId: string) => string | undefined): { tag: string; planned: boolean } | null {
  if (inst.tag) return { tag: inst.tag, planned: false }
  if (inst.todo && (inst.todo.role === 'at' || inst.todo.role === 'was')) {
    const t = todoTag(inst.todo.id)
    if (t) return { tag: t, planned: true }
  }
  return null
}

/** Tags not archived, last used first, at most `n`. */
export function recentTags(tags: readonly TagRecord[], n: number): TagRecord[] {
  return tags.filter(t => !t.archived).sort((a, b) => b.usedAt - a.usedAt || a.id.localeCompare(b.id)).slice(0, Math.max(0, n))
}

/** Tags with `tag` marked used now (made if it has no record yet). */
export function touchTag(tags: readonly TagRecord[], tag: string, now: number): TagRecord[] {
  const found = tags.find(t => t.id === tag)
  if (!found) return [...tags, { id: tag, usedAt: now, createdAt: now }]
  return tags.map(t => (t.id === tag ? { ...t, usedAt: now, ...(t.archived ? { archived: undefined } : {}) } : t)).map(stripUndefined)
}

const stripUndefined = (t: TagRecord): TagRecord => {
  if (t.archived !== undefined) return t
  const { archived: _a, ...rest } = t
  void _a
  return rest
}

/**
 * A todo's plan (its `at` or `was`) never holds a habit of its own, or it would count as done: one
 * it holds (an instant tagged, then made a todo, before 0.15.0) is its todo's, unless that has one.
 */
export function settlePlanTags(instants: InstantRecord[], todos: TodoRecord[]): { instants: InstantRecord[]; todos: TodoRecord[] } {
  const held = new Map<string, string>()
  const next = instants.map(i => {
    if (!i.tag || !i.todo || (i.todo.role !== 'at' && i.todo.role !== 'was')) return i
    const { tag, ...rest } = i
    held.set(i.todo.id, tag)
    return rest
  })
  if (held.size === 0) return { instants, todos }
  return { instants: next, todos: todos.map(t => (!t.tag && held.has(t.id) ? { ...t, tag: held.get(t.id)! } : t)) }
}

/** Records for tags in use that have none (made at their first use). The list itself when none is missing. */
export function syncTags(tags: readonly TagRecord[], instants: readonly Pick<InstantRecord, 'tag' | 'tsEpochMs'>[], todos: readonly Pick<TodoRecord, 'tag' | 'createdAt'>[]): TagRecord[] {
  const have = new Set(tags.map(t => t.id))
  const add = new Map<string, number>()
  const note = (tag: string | undefined, ts: number) => {
    if (!tag || have.has(tag)) return
    add.set(tag, Math.max(add.get(tag) ?? 0, ts))
  }
  for (const i of instants) note(i.tag, i.tsEpochMs)
  for (const t of todos) note(t.tag, t.createdAt)
  if (add.size === 0) return tags as TagRecord[]
  return [...tags, ...[...add].map(([id, ts]) => ({ id, usedAt: ts, createdAt: ts }))]
}

// --- Entries --------------------------------------------------------------------------------

/**
 * One time the habit happened: an instant holding the tag, at or before Now. `durationMs`: how long
 * it lasted, when it starts a saved span (the longest: a stopwatch's run, not its first lap) or is
 * a todo's ✓ with time worked on it (its stretches and time added).
 */
export interface HabitEntry { id: string; ts: number; label: string; value?: number; durationMs?: number }

/** One time it was planned: a todo with the tag, and where it was planned and done. */
export interface HabitPlan {
  todoId: string
  /** Its `at` (or, once it went back to the list, its first `was`); undefined if never scheduled. */
  ts?: number
  /** When it was planned first (an occurrence's slot, else its earliest plan instant): lateness counts from here. */
  plannedTs?: number
  status: TodoRecord['status']
  /** Its ✓ instant's time. */
  doneTs?: number
  /** Moved from where it was planned (rescheduled, snoozed, back to the list). */
  moved: boolean
}

/**
 * How long each of `ids` lasted: the longest saved span from it (spans to Now are still going),
 * or for a todo's ✓ the time worked on its todo. Only those with a length.
 */
export function entryDurations(ids: readonly string[], instants: readonly InstantRecord[], spans: readonly SpanRecord[], todos: readonly TodoRecord[], now: number): Map<string, number> {
  const want = new Set(ids)
  const tsOf = new Map(instants.map(i => [i.id, i.tsEpochMs]))
  const out = new Map<string, number>()
  for (const sp of spans) {
    if (sp.endIsNow) continue
    const x = tsOf.get(sp.startInstantId)
    const y = tsOf.get(sp.endInstantId)
    if (x === undefined || y === undefined || x === y) continue
    // It starts at its earlier end: a span saved backwards (from a later selection to an earlier
    // one) or turned round by a move still counts for the entry it runs from.
    const from = x < y ? sp.startInstantId : sp.endInstantId
    if (want.has(from)) out.set(from, Math.max(out.get(from) ?? 0, Math.abs(y - x)))
  }
  const todoOf = new Map(todos.map(t => [t.id, t]))
  for (const i of instants) {
    if (!want.has(i.id) || out.has(i.id) || i.todo?.role !== 'done') continue
    const t = todoOf.get(i.todo.id)
    if (!t) continue
    const mine = instants.filter(x => x.todo?.id === t.id)
    const ms = todoActual(mine, spans, now, t.startedId, t.extraMs).ms
    if (ms > 0) out.set(i.id, ms)
  }
  return out
}

/**
 * The records of only those of an emoji's entries and todos that go by one of its names
 * (docs/prd_reminders.md §2.1), for its page to read as it reads the whole habit.
 */
export function onlyNamed(instants: readonly InstantRecord[], todos: readonly TodoRecord[], tag: string, names: readonly string[], name: string): { instants: InstantRecord[]; todos: TodoRecord[] } {
  const is = (label: string) => nameIn(label, names) === name
  return { instants: instants.filter(i => i.tag !== tag || is(i.ownName)), todos: todos.filter(t => t.tag !== tag || is(t.ownName)) }
}

/** What stands for the emoji of a repeating todo without one, on its own stats page (`ui.habitOpen`). */
export const repeatPageId = (seriesId: string) => `series:${seriesId}`
export const repeatOfPage = (page: string | null): string | null => (page?.startsWith('series:') ? page.slice(7) : null)

/**
 * A repeating todo without an emoji as if it had one (`page`), so its stats read as a habit's: its
 * todos, and their ✓s as its entries. `seriesIds`: it, and what it was split from (the rule changed
 * from a day on makes a second one of the same name).
 */
export function repeatAsHabit(instants: readonly InstantRecord[], todos: readonly TodoRecord[], seriesIds: ReadonlySet<string>, page: string): { instants: InstantRecord[]; todos: TodoRecord[] } {
  const mine = new Set(todos.filter(t => t.seriesId && seriesIds.has(t.seriesId)).map(t => t.id))
  return {
    instants: instants.map(i => (i.todo?.role === 'done' && mine.has(i.todo.id) ? { ...i, tag: page } : i)),
    todos: todos.map(t => (mine.has(t.id) ? { ...t, tag: page } : t)),
  }
}

/** The habit's actuals (oldest first) and its todos' plans. `plannedOf` gives an occurrence's slot time when known; `spans` give how long each lasted. */
export function habitEntries(instants: readonly InstantRecord[], todos: readonly TodoRecord[], tag: string, now: number, plannedOf?: (t: TodoRecord) => number | undefined, spans: readonly SpanRecord[] = []): { actuals: HabitEntry[]; plans: HabitPlan[] } {
  const actuals: HabitEntry[] = []
  const tagged = new Set(todos.filter(t => t.tag === tag).map(t => t.id))
  const byTodo = new Map<string, { at?: number; was: number[]; done?: number }>()
  for (const i of instants) {
    if (i.virtual) continue
    if (i.tag === tag && i.tsEpochMs <= now) {
      const value = readNumber(i.ownName)
      actuals.push({ id: i.id, ts: i.tsEpochMs, label: i.ownName, ...(value !== undefined ? { value } : {}) })
    }
    if (i.todo && tagged.has(i.todo.id)) {
      const e = byTodo.get(i.todo.id) ?? { was: [] }
      if (i.todo.role === 'at') e.at = i.tsEpochMs
      else if (i.todo.role === 'was') e.was.push(i.tsEpochMs)
      else if (i.todo.role === 'done') e.done = e.done === undefined ? i.tsEpochMs : Math.max(e.done, i.tsEpochMs)
      byTodo.set(i.todo.id, e)
    }
  }
  actuals.sort((a, b) => a.ts - b.ts)
  if (spans.length || todos.length) {
    const lasted = entryDurations(actuals.map(a => a.id), instants, spans, todos, now)
    for (const a of actuals) { const ms = lasted.get(a.id); if (ms !== undefined) a.durationMs = ms }
  }
  const plans: HabitPlan[] = []
  for (const t of todos) {
    if (t.tag !== tag) continue
    const e = byTodo.get(t.id) ?? { was: [] }
    const first = Math.min(...[e.at, ...e.was].filter((x): x is number => x !== undefined))
    const slot = plannedOf?.(t)
    // Its ✓ took its plan's place: the plan's time is on the record.
    const plannedTs = t.plannedTs ?? slot ?? (Number.isFinite(first) ? first : undefined)
    const ts = e.at ?? (e.was.length ? Math.max(...e.was) : undefined)
    const moved = e.was.length > 0 || (slot !== undefined && e.at !== undefined && Math.abs(e.at - slot) >= MINUTE)
    plans.push({ todoId: t.id, ...(ts !== undefined ? { ts } : {}), ...(plannedTs !== undefined ? { plannedTs } : {}), status: t.status, ...(e.done !== undefined ? { doneTs: e.done } : {}), moved })
  }
  plans.sort((a, b) => (a.plannedTs ?? a.ts ?? 0) - (b.plannedTs ?? b.ts ?? 0))
  return { actuals, plans }
}

// --- Periods --------------------------------------------------------------------------------

export type HabitPeriod = 'day' | 'week' | 'month'

/** A habit page's charts (its tiles): the one last picked is remembered per habit (settings `habitCharts`). */
export const HABIT_CHARTS = ['frequency', 'time', 'spent', 'numbers', 'todo', 'snoozes'] as const
export type HabitChart = typeof HABIT_CHARTS[number]

/** The chart picked per habit, in untrusted JSON (storage or an imported file): junk dropped. */
export function sanitizeHabitCharts(raw: unknown): Record<string, HabitChart> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, HabitChart> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 500)) {
    const tag = sanitizeTag(k)
    if (tag && (HABIT_CHARTS as readonly unknown[]).includes(v)) out[tag] = v as HabitChart
  }
  return out
}

/** How many periods the chart shows (owner: 14 days, 12 weeks, 12 months). */
export const HABIT_RANGES: Record<HabitPeriod, number> = { day: 14, week: 12, month: 12 }

/** The start of the period holding `ts`, in the timeline's zone; weeks start on `weekStartsOn` (0 = Sunday). */
export function periodStart(ts: number, period: HabitPeriod, weekStartsOn = 0): number {
  if (period === 'day') return dispDayStart(ts)
  const p = dispParts(ts)
  if (period === 'month') return dispTime(p.year, p.month, 1)
  return dispTime(p.year, p.month, p.day - ((p.weekday - weekStartsOn + 7) % 7))
}

/** The start of the period `n` periods after the one starting at `start`. */
export function addPeriods(start: number, period: HabitPeriod, n: number): number {
  const p = dispParts(start)
  if (period === 'day') return dispTime(p.year, p.month, p.day + n)
  if (period === 'week') return dispTime(p.year, p.month, p.day + 7 * n)
  return dispTime(p.year, p.month + n, 1)
}

export interface HabitBucket {
  start: number
  end: number
  /** Actuals in it. */
  count: number
  /** Plans (its todos' planned times) in it, and how many of them were done. */
  planned: number
  plannedDone: number
  /** Numbers read from its actuals' names. */
  values: number[]
  /** How long its actuals lasted (those with a length). */
  durations: number[]
}

/** The last `count` periods up to the one holding `now` (oldest first), `back` periods earlier when scrolled. */
export function buckets(actuals: readonly HabitEntry[], plans: readonly HabitPlan[], period: HabitPeriod, now: number, count: number, opts: { weekStartsOn?: number; back?: number } = {}): HabitBucket[] {
  const last = addPeriods(periodStart(now, period, opts.weekStartsOn), period, -(opts.back ?? 0))
  const out: HabitBucket[] = []
  for (let k = count - 1; k >= 0; k--) {
    const start = addPeriods(last, period, -k)
    out.push({ start, end: addPeriods(start, period, 1), count: 0, planned: 0, plannedDone: 0, values: [], durations: [] })
  }
  const find = (ts: number) => out.find(b => ts >= b.start && ts < b.end)
  for (const a of actuals) {
    const b = find(a.ts)
    if (!b) continue
    b.count++
    if (a.value !== undefined) b.values.push(a.value)
    if (a.durationMs !== undefined) b.durations.push(a.durationMs)
  }
  for (const p of plans) {
    const at = p.plannedTs ?? p.ts
    if (at === undefined || at > now) continue
    const b = find(at)
    if (!b) continue
    b.planned++
    if (p.status === 'done') b.plannedDone++
  }
  return out
}

/** Whole periods from the one holding `from` to the one holding `to` (0 for the same one; negative when `to` is earlier). */
export function periodsBetween(from: number, to: number, period: HabitPeriod, weekStartsOn = 0): number {
  const a = periodStart(from, period, weekStartsOn)
  const b = periodStart(to, period, weekStartsOn)
  if (period === 'month') {
    const pa = dispParts(a)
    const pb = dispParts(b)
    return (pb.year - pa.year) * 12 + (pb.month - pa.month)
  }
  // Rounded: a day across a clock change is 23 or 25 hours.
  return Math.round((b - a) / ((period === 'week' ? 7 : 1) * 86_400_000))
}

/**
 * How far back a habit page's chart scrolls (periods behind the latest): until its earliest entry
 * is in the first column shown, and never into the future. `count` columns show at once.
 */
export function maxChartBack(earliest: number | undefined, now: number, period: HabitPeriod, count: number): number {
  if (earliest === undefined || earliest >= now) return 0
  return Math.max(0, periodsBetween(earliest, now, period) - (count - 1))
}

/**
 * Where a scrolled chart comes to rest: `shift` is how far its columns were dragged (in columns, right
 * = older), from `back` periods behind the latest; it settles on the nearest whole column within 0…`maxBack`.
 */
export function settleChartShift(shift: number, back: number, maxBack: number): number {
  return Math.min(maxBack, Math.max(0, back + Math.round(shift))) - back
}

/**
 * Dragged past either end (the latest, the earliest entry) the chart gives way less, so it reads as
 * an edge: what is past the end moves at a third of the finger's pace.
 */
export function resistChartShift(shift: number, back: number, maxBack: number): number {
  const lo = -back
  const hi = maxBack - back
  if (shift > hi) return hi + (shift - hi) / 3
  if (shift < lo) return lo + (shift - lo) / 3
  return shift
}

/**
 * The timeline's view for a chart's period (a double tap on its column): centered on it, wide
 * enough to show it whole with a little room either side, its edges in view.
 */
export function periodView(start: number, end: number): { center: number; width: number } {
  return { center: (start + end) / 2, width: (end - start) * 1.15 }
}

// --- Stats ----------------------------------------------------------------------------------

export interface FrequencyStats {
  count: number
  /** Average time between entries (ms), since the last long break (domain/habitRecent). */
  avgGapMs?: number
  longestGapMs?: number
  /** Since the last one. */
  sinceLastMs?: number
}

export function frequencyStats(actuals: readonly HabitEntry[], now: number, breakDays?: number): FrequencyStats {
  const n = actuals.length
  if (n === 0) return { count: 0 }
  const { gaps } = recentEntries(actuals, breakDays)
  return {
    count: n,
    ...(gaps.length ? { avgGapMs: gaps.reduce((a, b) => a + b, 0) / gaps.length, longestGapMs: Math.max(...gaps) } : {}),
    sinceLastMs: Math.max(0, now - actuals[n - 1].ts),
  }
}

/** The change from the `periods` periods before to the last `periods` (counts), as a fraction (0.2 = up 20%); undefined with nothing before. */
export function trend(counts: readonly number[], periods: number): number | undefined {
  if (counts.length < periods * 2 || periods <= 0) return undefined
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
  const recent = sum(counts.slice(-periods))
  const before = sum(counts.slice(-2 * periods, -periods))
  if (before === 0) return undefined
  return (recent - before) / before
}

/** A time of day the habit clusters around: minutes after midnight (circular mean), its spread, and how many. */
export interface UsualTime { minute: number; spreadMin: number; count: number; earliest: number; latest: number }

/**
 * When in the day it usually happens. Entries are grouped on the clock face first, split by gaps
 * of `gapH` hours with none in them, so twice-daily meds read "8:20a and 8:35p", not "2:28a"; then
 * each group gets a circular mean (11:50p and 12:10a average to midnight). Largest group first.
 */
export function usualTimes(ts: readonly number[], gapH = 3): UsualTime[] {
  if (ts.length === 0) return []
  const mins = ts.map(t => {
    const p = dispParts(t)
    return p.hour * 60 + p.minute
  }).sort((a, b) => a - b)
  const gap = gapH * 60
  // Find the clock's widest gap, cut the circle there, and walk round splitting at gaps ≥ gapH.
  let cut = 0
  let widest = -1
  for (let i = 0; i < mins.length; i++) {
    const next = i + 1 < mins.length ? mins[i + 1] : mins[0] + 1440
    const g = next - mins[i]
    if (g > widest) { widest = g; cut = (i + 1) % mins.length }
  }
  const ring = [...mins.slice(cut), ...mins.slice(0, cut).map(m => m + 1440)]
  const groups: number[][] = [[ring[0]]]
  for (let i = 1; i < ring.length; i++) {
    if (ring[i] - ring[i - 1] >= gap) groups.push([])
    groups[groups.length - 1].push(ring[i])
  }
  return groups.map(g => {
    const angles = g.map(m => (m / 1440) * 2 * Math.PI)
    const x = angles.reduce((a, b) => a + Math.cos(b), 0) / g.length
    const y = angles.reduce((a, b) => a + Math.sin(b), 0) / g.length
    let mean = ((Math.atan2(y, x) / (2 * Math.PI)) * 1440 + 1440) % 1440
    if (!Number.isFinite(mean)) mean = g[0] % 1440
    const center = g.reduce((a, b) => a + b, 0) / g.length
    const spread = Math.sqrt(g.reduce((a, m) => a + (m - center) ** 2, 0) / g.length)
    return { minute: Math.round(mean) % 1440, spreadMin: Math.round(spread), count: g.length, earliest: g[0] % 1440, latest: g[g.length - 1] % 1440 }
  }).sort((a, b) => b.count - a.count || a.minute - b.minute)
}

/** How a habit's numbers read: added up (mg, steps) or averaged (a weight). */
export type NumbersAs = 'sum' | 'avg'
/** Usually this many a day or more: numbers to add up (doses), until picked otherwise. */
const SUM_PER_DAY = 1.5

export const sanitizeHabitNumbers = (v: unknown): Record<string, NumbersAs> =>
  Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})
    .flatMap(([k, as]) => (k && (as === 'sum' || as === 'avg') ? [[k, as as NumbersAs]] : [])))

/** How many of the latest entries can speak for a habit's numbers, however many before them had none. */
const NUMBERS_LATEST = 10

/** Numbers a period, added up. */
export const sumByBucket = (bs: readonly Pick<HabitBucket, 'values'>[]): number[] => bs.map(b => b.values.reduce((a, v) => a + v, 0))

export interface NumberStats {
  /** How they read until picked (settings `habitNumbers`): added up when there are usually several a day, else averaged. */
  as: NumbersAs
  /** All of them, added up; today's; and a day's on average, over the whole days since the last long break. */
  total: number
  today: number
  perDay?: number
  /** When the numbers its averages are from began. */
  since: number
  count: number
  avg: number
  latest: number
  min: number
  max: number
  /** What they are in, when the entries agree (unitOf: "mg"). */
  unit?: string
  /** Latest minus the average of the 30 days before (`changeDays`); undefined without enough. */
  change?: number
}

/** Numbers found in names (readNumber), with the change over the last `changeDays` days; average and change since the last long break. */
export function numberStats(actuals: readonly HabitEntry[], now: number, changeDays = 30, breakDays?: number): NumberStats | undefined {
  const all = actuals.filter(a => a.value !== undefined)
  // Numbers say something only when most entries have them (a stray "2 sets" in a gym name doesn't):
  // most of all of them, or of the latest ones (a dose noted from some day on).
  const mostOf = (es: readonly HabitEntry[]) => es.filter(a => a.value !== undefined).length * 2 >= es.length
  if (all.length < 2 || !(mostOf(actuals) || mostOf(actuals.slice(-NUMBERS_LATEST)))) return undefined
  const vs = all.map(a => a.value!)
  const latest = vs[vs.length - 1]
  const withValue = recentEntries(all, breakDays).entries
  const recent = withValue.map(a => a.value!)
  const earlier = withValue.filter(a => a.ts <= now - changeDays * DAY)
  const ref = earlier.length ? earlier[earlier.length - 1].value! : withValue[0].ts < now - DAY ? recent[0] : undefined
  const unit = unitOf(all.map(a => a.label))
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
  const today = periodStart(now, 'day')
  const before = withValue.filter(a => a.ts < today)
  const days = before.length ? periodsBetween(before[0].ts, now, 'day') : 0
  const active = new Set(withValue.map(a => periodStart(a.ts, 'day'))).size
  return {
    as: withValue.length >= active * SUM_PER_DAY && Math.min(...vs) >= 0 ? 'sum' : 'avg',
    total: sum(vs),
    today: sum(all.filter(a => a.ts >= today).map(a => a.value!)),
    ...(days > 0 ? { perDay: sum(before.map(a => a.value!)) / days } : {}),
    since: withValue[0].ts,
    count: vs.length,
    ...(unit ? { unit } : {}),
    avg: sum(recent) / recent.length,
    latest, min: Math.min(...vs), max: Math.max(...vs),
    ...(ref !== undefined && withValue.length > 1 ? { change: latest - ref } : {}),
  }
}

export interface DurationStats {
  /** Sessions: entries with a length. */
  count: number
  /** The average session: since the last long break, without the odd ones (domain/habitRecent). */
  avgMs: number
  medianMs: number
  totalMs: number
  latestMs: number
  longestMs: number
  shortestMs: number
  /** At least a third of its entries have a length: enough to speak for the habit (its row's line). */
  typical: boolean
  /** When its sessions were taken up again after a long break (else the first). */
  since: number
  /** Sessions left out of the average as odd: far longer or shorter than usual. */
  odd: number
  /** The shortest and longest that aren't odd: what the averages and trend of time spent count (usualSpent). */
  usual: [number, number]
}

/**
 * How long it lasts, from the spans its entries start (a gym visit timed with the stopwatch, a
 * todo's time worked): its sessions' average, median, longest, shortest and total. Any habit with a
 * session has them; `typical` once a third of its entries are sessions (a stray span doesn't speak
 * for the habit on its row).
 */
export function durationStats(actuals: readonly HabitEntry[], breakDays?: number): DurationStats | undefined {
  const sessions = actuals.filter(a => a.durationMs !== undefined)
  const ds = sessions.map(a => a.durationMs!)
  if (ds.length === 0) return undefined
  const recent = recentEntries(sessions, breakDays)
  const mine = recent.entries.map(a => a.durationMs!)
  const usual = withoutOdd(mine).sort((a, b) => a - b)
  const mid = usual.length >> 1
  const { entries } = recentEntries(actuals, breakDays)
  return {
    count: ds.length, avgMs: usual.reduce((a, b) => a + b, 0) / usual.length, totalMs: ds.reduce((a, b) => a + b, 0), latestMs: ds[ds.length - 1],
    medianMs: usual.length % 2 ? usual[mid] : (usual[mid - 1] + usual[mid]) / 2,
    longestMs: Math.max(...ds), shortestMs: Math.min(...ds),
    typical: entries.filter(a => a.durationMs !== undefined).length * 3 >= entries.length,
    since: recent.since ?? sessions[0].ts, odd: mine.length - usual.length, usual: [usual[0], usual[usual.length - 1]],
  }
}

/** Per period (buckets): the time spent in all, its sessions, and the average session. */
export interface SpentBucket { totalMs: number; sessions: number; avgMs?: number }

export function spentByBucket(bs: readonly Pick<HabitBucket, 'durations'>[]): SpentBucket[] {
  return bs.map(b => {
    const totalMs = b.durations.reduce((a, c) => a + c, 0)
    return { totalMs, sessions: b.durations.length, ...(b.durations.length ? { avgMs: totalMs / b.durations.length } : {}) }
  })
}

/** Per period, the time spent with each odd session counted as a typical one (it did happen): what its average and trend go by. */
export function usualSpent(bs: readonly Pick<HabitBucket, 'durations'>[], s: Pick<DurationStats, 'odd' | 'usual' | 'medianMs'>): number[] {
  const [lo, hi] = s.usual
  return bs.map(b => b.durations.reduce((a, d) => a + (s.odd > 0 && (d < lo || d > hi) ? s.medianMs : d), 0))
}

export interface TodoStats {
  /** Todos whose time came (or that were done). */
  scheduled: number
  done: number
  dropped: number
  passed: number
  moved: number
}

export function todoStats(plans: readonly HabitPlan[], now: number): TodoStats | undefined {
  if (plans.length === 0) return undefined
  const due = plans.filter(p => p.status === 'done' || p.status === 'dropped' || p.status === 'passed' || ((p.plannedTs ?? p.ts ?? Infinity) <= now))
  // Done or not, never how late (owner 2026-12-14: a ✓ is often only recorded late).
  return {
    scheduled: due.length,
    done: due.filter(p => p.status === 'done').length,
    dropped: due.filter(p => p.status === 'dropped').length,
    passed: due.filter(p => p.status === 'passed').length,
    moved: due.filter(p => p.moved).length,
  }
}

export interface SnoozeStats {
  /** Instants whose alarms rang (answered or snoozed). */
  rang: number
  /** Snoozes in all, and per instant that rang. */
  snoozes: number
  perRing: number
}

/** Snoozes from the alarms already stored (`snoozeOf`): how often an alarm is put off. */
export function snoozeStats(instants: readonly Pick<InstantRecord, 'alarms' | 'tsEpochMs'>[], now: number): SnoozeStats | undefined {
  let rang = 0
  let snoozes = 0
  for (const i of instants) {
    const list = i.alarms ?? []
    if (!list.some(a => a.answered)) continue
    if (i.tsEpochMs > now) continue
    rang++
    snoozes += list.filter(a => isSnooze(a, list)).length
  }
  if (rang === 0) return undefined
  return { rang, snoozes, perRing: snoozes / rang }
}

// --- Capture matches a due todo (§2.6) --------------------------------------------------------

/**
 * The open todo with `tag` an instant at `ts` most likely did: its `at` up to `beforeH` hours
 * before `ts` or `afterH` after it, or (no `at`) waiting in Now. Nearest first; null for none.
 */
export function matchDueTodo(todos: readonly TodoRecord[], instants: readonly InstantRecord[], tag: string, ts: number, beforeH = 4, afterH = 1): { todoId: string; atTs?: number } | null {
  const open = new Map(todos.filter(t => t.tag === tag && t.status === 'open').map(t => [t.id, t]))
  if (open.size === 0) return null
  let best: { todoId: string; atTs: number; d: number } | null = null
  for (const i of instants) {
    if (!i.todo || i.todo.role !== 'at' || !open.has(i.todo.id)) continue
    const d = ts - i.tsEpochMs
    if (d > beforeH * HOUR || -d > afterH * HOUR) continue
    if (!best || Math.abs(d) < best.d) best = { todoId: i.todo.id, atTs: i.tsEpochMs, d: Math.abs(d) }
  }
  return best ? { todoId: best.todoId, atTs: best.atTs } : null
}

// --- The review: emoji in names (§2.3) --------------------------------------------------------

export interface TagReviewRow {
  /** 'instant' or 'todo' (a series template's name follows its todos). */
  kind: 'instant' | 'todo'
  id: string
  label: string
  ts: number
  /** The name's emoji, first one offered; a tap cycles. */
  options: EmojiInName[]
  /** Ticked to start with: a leading emoji (or the name is only one). */
  ticked: boolean
}

/**
 * Names with an emoji in them that have no tag yet and haven't been reviewed: instants (not
 * computed ones, not a todo's plan, which shows its todo's) and todos. Newest first.
 */
export function emojiInNames(instants: readonly InstantRecord[], todos: readonly TodoRecord[], reviewed: ReadonlySet<string>): TagReviewRow[] {
  const rows: TagReviewRow[] = []
  for (const i of instants) {
    if (i.virtual || i.tag || reviewed.has(i.id) || i.sun) continue
    if (i.todo && (i.todo.role === 'at' || i.todo.role === 'was')) continue
    const options = emojisInName(i.ownName)
    if (options.length === 0) continue
    rows.push({ kind: 'instant', id: i.id, label: i.ownName, ts: i.tsEpochMs, options, ticked: options[0].place === 'start' || options[0].place === 'only' })
  }
  for (const t of todos) {
    if (t.tag || reviewed.has(t.id)) continue
    const options = emojisInName(t.ownName)
    if (options.length === 0) continue
    rows.push({ kind: 'todo', id: t.id, label: t.ownName, ts: t.createdAt, options, ticked: options[0].place === 'start' || options[0].place === 'only' })
  }
  return rows.sort((a, b) => b.ts - a.ts)
}

/** Review rows by the emoji each offers (the review's sections), most rows first. */
export function reviewGroups(rows: readonly TagReviewRow[], choice: (row: TagReviewRow) => number = () => 0): { tag: string; rows: TagReviewRow[] }[] {
  const by = new Map<string, TagReviewRow[]>()
  for (const r of rows) {
    const tag = r.options[Math.min(choice(r), r.options.length - 1)].tag
    by.set(tag, [...(by.get(tag) ?? []), r])
  }
  return [...by].map(([tag, list]) => ({ tag, rows: list })).sort((a, b) => b.rows.length - a.rows.length || a.tag.localeCompare(b.tag))
}

/** How a duration reads in the habit lines: "2.4 days", "5h", "40m". */
export function gapText(ms: number): string {
  if (ms >= 1.5 * DAY) return `${(ms / DAY).toFixed(1).replace(/\.0$/, '')} days`
  if (ms >= HOUR) return `${Math.round(ms / HOUR)}h`
  return `${Math.max(1, Math.round(ms / MINUTE))}m`
}

// --- The timeline's tag filter (§3.4) ---------------------------------------------------------

/**
 * Which instants the timeline's tag filter hides: all but those holding one of its tags, or a
 * plan of a todo with one (plan against practice). Null when the filter is off. `keep`: shown
 * anyway (selected, focused, being named: a fresh drop never vanishes under the filter).
 */
export function tagFilterHidden(filter: readonly string[], todos: readonly Pick<TodoRecord, 'id' | 'tag'>[], keep: ReadonlySet<string> = new Set()): ((i: Pick<InstantRecord, 'id' | 'tag' | 'todo'>) => boolean) | null {
  if (filter.length === 0) return null
  const tags = new Set(filter)
  const planned = new Set(todos.filter(t => t.tag && tags.has(t.tag)).map(t => t.id))
  return i => !(keep.has(i.id) || (!!i.tag && tags.has(i.tag)) || (!!i.todo && (i.todo.role === 'at' || i.todo.role === 'was') && planned.has(i.todo.id)))
}

/** The badge the Zoom button wears while the filter is on: "💊", or "💊+2". */
export function filterBadge(filter: readonly string[]): string | null {
  if (filter.length === 0) return null
  return filter.length === 1 ? filter[0] : `${filter[0]}+${filter.length - 1}`
}

// --- What the page's chart shows, by the tile picked (owner 2026-12-14) ------------------------

const inBucket = (b: Pick<HabitBucket, 'start' | 'end'>, ts: number) => ts >= b.start && ts < b.end

/** Each period's actuals as minutes into their day (the time-of-day chart), in time order. */
export function timesByBucket(actuals: readonly HabitEntry[], bs: readonly Pick<HabitBucket, 'start' | 'end'>[]): number[][] {
  return bs.map(b => actuals.filter(a => inBucket(b, a.ts)).map(a => { const p = dispParts(a.ts); return p.hour * 60 + p.minute }))
}

/** A period's plans, by when they were planned, whose time has come: how many were done, and how many not (won't do, passed). */
export interface DoneBucket { planned: number; done: number; missed: number }

export function doneByBucket(plans: readonly HabitPlan[], bs: readonly Pick<HabitBucket, 'start' | 'end'>[], now: number): DoneBucket[] {
  return bs.map(b => {
    const out: DoneBucket = { planned: 0, done: 0, missed: 0 }
    for (const p of plans) {
      const at = p.plannedTs ?? p.ts
      if (at === undefined || !inBucket(b, at) || (at > now && p.status === 'open')) continue
      out.planned++
      if (p.status === 'done') out.done++
      else if (p.status !== 'open') out.missed++
    }
    return out
  })
}

/** A period's alarms that rang (answered), and the snoozes among them. */
export interface SnoozeBucket { rang: number; snoozes: number }

export function snoozesByBucket(instants: readonly Pick<InstantRecord, 'alarms' | 'tsEpochMs'>[], bs: readonly Pick<HabitBucket, 'start' | 'end'>[], now: number): SnoozeBucket[] {
  return bs.map(b => {
    const out: SnoozeBucket = { rang: 0, snoozes: 0 }
    for (const i of instants) {
      if (i.tsEpochMs > now || !inBucket(b, i.tsEpochMs)) continue
      const list = i.alarms ?? []
      if (!list.some(a => a.answered)) continue
      out.rang++
      out.snoozes += list.filter(a => isSnooze(a, list)).length
    }
    return out
  })
}
