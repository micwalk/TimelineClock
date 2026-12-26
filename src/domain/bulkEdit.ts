// Several instants edited at once (the Agenda's select mode: components/panels/BulkBar): what an
// action will really touch, worked out before it runs, so the bar can say it. Pure.
//
// An emoji counts a habit, so it goes on things, not rows: a repeat's occurrences are one (one
// emoji for a whole series), a todo's instants (its plan, ▶, ⏸, ✓) are one, and a session's end is
// left out when its start gets the emoji too (both would count it twice).
import type { InstantRecord, SpanRecord } from './entities.ts'
import type { GroupRecord } from './series.ts'
import { nextAfterDone, seriesTag } from './series.ts'
import type { TodoRecord } from './todos.ts'
import { openAlarms } from './alarms.ts'
import { isFixedTime } from './dst.ts'

export interface BulkData {
  instants: readonly InstantRecord[]
  spans: readonly SpanRecord[]
  todos?: readonly TodoRecord[]
  groups?: readonly GroupRecord[]
}

/** The selected instants that are still there, in the data's order. */
export const pickedInstants = (picked: ReadonlySet<string>, instants: readonly InstantRecord[]): InstantRecord[] =>
  instants.filter(i => !i.virtual && picked.has(i.id))

export interface TagPlan {
  /** Repeats that get it (every occurrence), todos, and plain instants. */
  series: string[]
  todos: string[]
  instants: string[]
  /** How many things it goes on. */
  count: number
  /** Things with another emoji: left alone, unless replaced. */
  others: number
  /** Ends of a session whose start gets it: left out. */
  ends: number
}

/** What putting `tag` on the picked instants touches (undefined: taking theirs off). */
export function planTag(picked: ReadonlySet<string>, tag: string | undefined, data: BulkData, replace = false): TagPlan {
  const plan: TagPlan = { series: [], todos: [], instants: [], count: 0, others: 0, ends: 0 }
  const rows = pickedInstants(picked, data.instants).filter(i => !isFixedTime(i))
  const groups = new Map((data.groups ?? []).map(g => [g.id, g]))
  const todos = new Map((data.todos ?? []).map(t => [t.id, t]))
  const taking = new Set(rows.map(i => i.id))
  const saved = data.spans.filter(sp => !sp.endIsNow)
  const starts = new Set(saved.map(sp => sp.startInstantId))
  const ends = new Set(saved.filter(sp => taking.has(sp.startInstantId)).map(sp => sp.endInstantId))
  const seen = new Set<string>()
  const add = (list: string[], id: string, current: string | undefined) => {
    if (seen.has(id)) return
    seen.add(id)
    if (current === tag) return
    if (tag && current) {
      plan.others++
      if (!replace) return
    }
    list.push(id)
    plan.count++
  }
  for (const i of rows) {
    const todo = i.todo ? todos.get(i.todo.id) : undefined
    const series = groups.get(i.seriesId ?? todo?.seriesId ?? '')
    // An entry that counted for a todo (`own`) is its own thing: another emoji on it is never the repeat's.
    if (i.todo?.own) add(plan.instants, i.id, i.tag ?? todo?.tag)
    else if (series) add(plan.series, series.id, seriesTag(series))
    else if (todo) add(plan.todos, todo.id, todo.tag)
    else if (tag && ends.has(i.id) && !starts.has(i.id)) { if (i.tag !== tag) plan.ends++ }
    else add(plan.instants, i.id, i.tag)
  }
  return plan
}

export interface DeletePlan {
  /** Instants that go. */
  instants: string[]
  /** Open todos whose schedule goes: they are back on the list (as their chip's trash does). */
  todos: string[]
  /** Ones ahead of a repeat counted from done: skipped, the repeat going on from them. */
  skips: string[]
  /** Saved spans that go with them. */
  spans: number
  /** Alarms still to ring that go with them. */
  alarms: number
  /** Sunrises, sunsets, clock changes: never deleted. */
  fixed: number
}

export function planDelete(picked: ReadonlySet<string>, data: BulkData, now: number): DeletePlan {
  const plan: DeletePlan = { instants: [], todos: [], skips: [], spans: 0, alarms: 0, fixed: 0 }
  const open = new Set((data.todos ?? []).filter(t => t.status === 'open').map(t => t.id))
  const counting = new Set((data.todos ?? []).filter(t => t.startedId).map(t => t.id))
  const afterDone = new Set((data.groups ?? []).filter(nextAfterDone).map(g => g.id))
  for (const i of pickedInstants(picked, data.instants)) {
    if (isFixedTime(i)) { plan.fixed++; continue }
    if (i.todo?.role === 'at' && !i.seriesId && open.has(i.todo.id)) { plan.todos.push(i.todo.id); continue }
    if (i.todo?.role === 'at' && i.seriesId && afterDone.has(i.seriesId) && i.tsEpochMs > now && open.has(i.todo.id) && !counting.has(i.todo.id)) { plan.skips.push(i.id); continue }
    plan.instants.push(i.id)
    plan.alarms += openAlarms(i).length
  }
  const gone = new Set(plan.instants)
  plan.spans = data.spans.filter(sp => !sp.endIsNow && (gone.has(sp.startInstantId) || gone.has(sp.endInstantId))).length
  return plan
}

/** How much of a list is picked: a tri-state box. */
export function pickState(ids: readonly string[], picked: ReadonlySet<string>): 'none' | 'some' | 'all' {
  const n = ids.reduce((k, id) => k + (picked.has(id) ? 1 : 0), 0)
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some'
}

/** A tap on a tri-state box: everything in `ids`, or none of it when it all was. */
export function togglePicks(picked: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(picked)
  const all = pickState(ids, picked) === 'all'
  for (const id of ids) if (all) next.delete(id); else next.add(id)
  return next
}

/** Shift and a click: every row from the last one tapped to this one, in the list's order. */
export function pickRange(picked: ReadonlySet<string>, order: readonly string[], from: string | null, to: string): Set<string> {
  const a = from === null ? -1 : order.indexOf(from)
  const b = order.indexOf(to)
  if (a < 0 || b < 0) return togglePicks(picked, [to])
  return new Set([...picked, ...order.slice(Math.min(a, b), Math.max(a, b) + 1)])
}
