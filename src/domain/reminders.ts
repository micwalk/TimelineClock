// Repeating todos counted from the last time (docs/prd_reminders.md): which one an entry of their
// habit counts for, the names an emoji goes by, which button leads on their ringing card, and when
// one not answered rings again. Pure.
import type { InstantRecord, SpanRecord } from './entities.ts'
import { nameIn, withChoice } from './choices.ts'
import type { TagRecord } from './habits.ts'
import { entryDurations, matchDueTodo } from './habits.ts'
import { autoSnoozeMin, holdQuiet, isMinutesRepeat, nextAfterDone, seriesZone } from './series.ts'
import type { GroupRecord, SeriesRecord } from './series.ts'
import { countingInstant, hasStretches } from './todos.ts'
import type { TodoRecord } from './todos.ts'
import { MINUTE } from './time.ts'

export interface ReminderData {
  groups: readonly GroupRecord[]
  todos: readonly TodoRecord[]
  instants: readonly InstantRecord[]
  tags?: readonly TagRecord[]
}

/** A repeat's name without a choice in it ("Med A 4" → "Med A"). */
const bareName = (s: SeriesRecord) => withChoice(s.ownName, s.todo?.gaps, null)

/**
 * The names an emoji goes by (sub-habits, docs/prd_reminders.md §2.1): those you gave it, and those
 * of its repeating todos once two or more share it (their names are then what tells them apart).
 */
export function habitNames(tag: string, d: { groups: readonly GroupRecord[]; tags?: readonly TagRecord[] }): string[] {
  const own = d.tags?.find(t => t.id === tag)?.names ?? []
  const repeats = d.groups.filter(g => g.kind === 'series' && g.todo?.tag === tag).map(bareName).filter(Boolean)
  const out = [...own]
  if (repeats.length > 1) for (const n of repeats) if (!out.some(o => o.toLowerCase() === n.toLowerCase())) out.push(n)
  return out
}

/** The repeats an entry could count for: counted from the last time, running, with one to do. */
const openRepeats = (tag: string, d: ReminderData) =>
  d.groups.filter(g => g.kind === 'series' && !g.paused && nextAfterDone(g) && g.todo?.tag === tag
    && d.todos.some(t => t.seriesId === g.id && t.status === 'open'))

/**
 * Which repeat an entry named `label` is of: the one with the name it says, else one that goes by
 * no name (it follows every entry of the emoji). Unnamed, only when there is no telling two apart.
 */
function repeatOf(tag: string, label: string, d: ReminderData): SeriesRecord | null {
  const known = habitNames(tag, d)
  const mine = openRepeats(tag, d).map(s => ({ s, name: nameIn(bareName(s), known) }))
  const said = nameIn(label, known)
  const named = said ? mine.filter(m => m.name === said) : []
  const pick = named.length > 0 ? named : said ? mine.filter(m => !m.name) : mine
  if (pick.length !== 1) return null
  // Unnamed under an emoji with other names, its one repeat may not be what it was.
  return said || !pick[0].name || known.length === 1 ? pick[0].s : null
}

/**
 * The repeating todo an entry (an instant of its habit, `ts` at or before `now`, named `label`)
 * counts for:
 * - `{ todoId }`: the next one of the habit's repeat counted from the last time (with several, the
 *   one its name says). The entry takes its place, however early or late, without asking (owner
 *   2026-12-24).
 * - `'none'`: that repeat has nothing to take: the entry is older than the last one closed (it
 *   changes nothing about what comes next), still ahead, or it is being done right now.
 * - `null`: not said by this rule, so the app may offer as before: no such repeat, several and no
 *   name to tell which, or another todo of the habit due about then.
 */
export function entryCountsFor(tag: string, ts: number, now: number, d: ReminderData, near: { beforeH: number; afterH: number }, label = ''): { todoId: string } | 'none' | null {
  const mine = repeatOf(tag, label, d)
  if (!mine) return null
  const own = d.todos.filter(t => t.seriesId === mine.id)
  const others = notOther(d.todos.filter(t => t.seriesId !== mine.id), tag, label, d)
  if (matchDueTodo(others, d.instants, tag, ts, near.beforeH, near.afterH)) return null
  const todo = firstOpen(own)
  if (!todo || ts > now || countingInstant(d.instants.filter(i => i.todo?.id === todo.id), now, todo.startedId)) return 'none'
  const last = lastClosedTs(own, d.instants)
  return ts > last || (last === -Infinity && ts >= todo.createdAt) ? { todoId: todo.id } : 'none'
}

/** Todos an entry named `label` may be: with a name said, not those that go by another. */
export function notOther(todos: readonly TodoRecord[], tag: string, label: string, d: { groups: readonly GroupRecord[]; tags?: readonly TagRecord[] }): TodoRecord[] {
  const known = habitNames(tag, d)
  const said = nameIn(label, known)
  if (!said) return [...todos]
  return todos.filter(t => { const n = nameIn(t.ownName, known); return !n || n === said })
}

/** A repeat's one to do: its first open one (its keys sort in time order). */
export const firstOpen = (own: readonly TodoRecord[]): TodoRecord | undefined =>
  own.filter(t => t.status === 'open').sort((a, b) => ((a.occurrence ?? '') < (b.occurrence ?? '') ? -1 : 1))[0]

/** The latest of a repeat's todos closed, and when: its ✓'s time, or when it was dropped (not one skipped ahead of its time, its instant still there). */
export function lastClosed(own: readonly TodoRecord[], instants: readonly InstantRecord[]): { todo: TodoRecord; ts: number } | null {
  let last: { todo: TodoRecord; ts: number } | null = null
  for (const t of own) {
    if (t.status !== 'done' && t.status !== 'dropped') continue
    const mine = instants.filter(i => i.todo?.id === t.id)
    if (t.status === 'dropped' && isSkipped(t, mine)) continue
    const done = mine.filter(i => i.todo!.role === 'done').map(i => i.tsEpochMs)
    const ts = done.length > 0 ? Math.max(...done) : t.closedAt ?? -Infinity
    if (ts > (last?.ts ?? -Infinity)) last = { todo: t, ts }
  }
  return last
}

/** When the latest of a repeat's todos was closed; -Infinity with none. */
export const lastClosedTs = (own: readonly TodoRecord[], instants: readonly InstantRecord[]): number => lastClosed(own, instants)?.ts ?? -Infinity

/** Skipped before its time: dropped, its instant kept where it was, to say so. */
export const isSkipped = (todo: Pick<TodoRecord, 'status' | 'closedAt'>, mine: readonly InstantRecord[]): boolean =>
  todo.status === 'dropped' && mine.some(i => i.todo?.role === 'at' && i.tsEpochMs > (todo.closedAt ?? Infinity))

/** Ringing again, when not answered (auto snooze): its snooze from `now`, after the quiet hours it would fall in. Null: it doesn't. */
export function nagAt(s: SeriesRecord | undefined, now: number): number | null {
  const min = autoSnoozeMin(s)
  if (!s || !min || s.paused) return null
  const ts = now + min * MINUTE
  return isMinutesRepeat(s.repeat) ? Math.max(ts, holdQuiet(s.repeat, ts, seriesZone(s))) : ts
}

/** How many of the latest times say whether it is something you time. */
const TIMED_LOOKBACK = 5

/**
 * Whether ▶ Start leads on a todo's ringing card, or ✓ Done (owner 2026-12-26): Start when it has
 * a length, was worked on already, or one of its last few times was timed (the gym); else Done
 * (brush teeth). Its last times are its habit's entries, or its repeat's todos without one.
 */
export function startLeads(todo: TodoRecord, d: { todos: readonly TodoRecord[]; instants: readonly InstantRecord[]; spans: readonly SpanRecord[] }, now: number): boolean {
  if (todo.durationMs || todo.extraMs || hasStretches(d.instants.filter(i => i.todo?.id === todo.id), d.spans, now, todo.startedId)) return true
  const kin = new Set(todo.seriesId ? d.todos.filter(t => t.seriesId === todo.seriesId).map(t => t.id) : [])
  const last = d.instants
    .filter(i => !i.virtual && i.tsEpochMs <= now && ((!!todo.tag && i.tag === todo.tag) || (i.todo?.role === 'done' && kin.has(i.todo.id))))
    .sort((a, b) => b.tsEpochMs - a.tsEpochMs)
    .slice(0, TIMED_LOOKBACK)
    .map(i => i.id)
  return last.length > 0 && entryDurations(last, d.instants, d.spans, d.todos, now).size > 0
}
