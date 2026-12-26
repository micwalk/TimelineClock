// Repeating todos counted from the last time (docs/prd_reminders.md): which one an entry of their
// habit counts for, and which button leads on their ringing card. Pure.
import type { InstantRecord, SpanRecord } from './entities.ts'
import { entryDurations, matchDueTodo } from './habits.ts'
import { nextAfterDone } from './series.ts'
import type { GroupRecord } from './series.ts'
import { countingInstant, hasStretches } from './todos.ts'
import type { TodoRecord } from './todos.ts'

export interface ReminderData {
  groups: readonly GroupRecord[]
  todos: readonly TodoRecord[]
  instants: readonly InstantRecord[]
}

/**
 * The repeating todo an entry (an instant of its habit, `ts` at or before `now`) counts for:
 * - `{ todoId }`: the next one of the habit's one repeat counted from the last time. The entry
 *   takes its place, however early or late, without asking (owner 2026-12-24).
 * - `'none'`: that repeat has nothing to take: the entry is older than the last one closed (it
 *   changes nothing about what comes next), still ahead, or it is being done right now.
 * - `null`: not said by this rule, so the app may offer as before: no such repeat, several with
 *   the same emoji (until entries have names, there's no telling which), or another todo of the
 *   habit due about then.
 */
export function entryCountsFor(tag: string, ts: number, now: number, d: ReminderData, near: { beforeH: number; afterH: number }): { todoId: string } | 'none' | null {
  const mine = d.groups.filter(g => g.kind === 'series' && !g.paused && nextAfterDone(g) && g.todo?.tag === tag
    && d.todos.some(t => t.seriesId === g.id && t.status === 'open'))
  if (mine.length !== 1) return null
  const own = d.todos.filter(t => t.seriesId === mine[0].id)
  const others = d.todos.filter(t => t.seriesId !== mine[0].id)
  if (matchDueTodo(others, d.instants, tag, ts, near.beforeH, near.afterH)) return null
  const todo = own.filter(t => t.status === 'open').sort((a, b) => ((a.occurrence ?? '') < (b.occurrence ?? '') ? -1 : 1))[0]
  if (ts > now || countingInstant(d.instants.filter(i => i.todo?.id === todo.id), now, todo.startedId)) return 'none'
  const last = lastClosedTs(own, d.instants)
  return ts > last || (last === -Infinity && ts >= todo.createdAt) ? { todoId: todo.id } : 'none'
}

/** When the latest of a repeat's todos was closed: its ✓'s time, or when it was dropped; -Infinity with none. */
export function lastClosedTs(own: readonly TodoRecord[], instants: readonly InstantRecord[]): number {
  let last = -Infinity
  for (const t of own) {
    if (t.status !== 'done' && t.status !== 'dropped') continue
    const done = instants.filter(i => i.todo?.id === t.id && i.todo.role === 'done').map(i => i.tsEpochMs)
    last = Math.max(last, done.length > 0 ? Math.max(...done) : t.closedAt ?? -Infinity)
  }
  return last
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
