// The Habits tab's own bookkeeping (docs/prd_habits.md §4): the order you put habits in, a habit's
// emoji changed (or merged into another's), and the time spent by every habit stacked per period
// (the Time overview). Pure.
import type { InstantRecord } from './entities.ts'
import type { TodoRecord } from './todos.ts'
import type { GroupRecord } from './series.ts'
import type { HabitEntry, HabitPeriod, TagRecord } from './habits.ts'
import { addPeriods, periodStart } from './habits.ts'
import { cleanNames } from './choices.ts'

// --- Order ---------------------------------------------------------------------------------

/** Ordered by hand: any habit not archived has a place (`order`). Else they read last used first. */
export function hasOwnOrder(tags: readonly TagRecord[]): boolean {
  return tags.some(t => !t.archived && t.order !== undefined)
}

/**
 * Habits in the tab's order. By hand (hasOwnOrder): by their places, any without one (new since)
 * on top, last used first among them. Else last used first.
 */
export function sortHabits<T extends { tag: TagRecord; lastTs: number }>(list: readonly T[]): T[] {
  const byLast = (a: T, b: T) => b.lastTs - a.lastTs || a.tag.id.localeCompare(b.tag.id)
  if (!hasOwnOrder(list.map(h => h.tag))) return [...list].sort(byLast)
  return [...list].sort((a, b) => {
    const oa = a.tag.order
    const ob = b.tag.order
    if (oa === undefined || ob === undefined) return oa === ob ? byLast(a, b) : oa === undefined ? -1 : 1
    return oa - ob || byLast(a, b)
  })
}

/** Places for `ids` (the tab's order now) with `id` moved to index `to` among them: emoji → order. */
export function movedOrder(ids: readonly string[], id: string, to: number): Map<string, number> {
  const rest = ids.filter(x => x !== id)
  const at = Math.max(0, Math.min(rest.length, to))
  const next = ids.includes(id) ? [...rest.slice(0, at), id, ...rest.slice(at)] : rest
  return new Map(next.map((x, k) => [x, k]))
}

// --- Changing a habit's emoji -----------------------------------------------------------------

export interface TaggedLists {
  instants: InstantRecord[]
  todos: TodoRecord[]
  groups: GroupRecord[]
  tags: TagRecord[]
}

/**
 * Every `from` becomes `to`: on instants, todos, series (and a repeating todo's template) and the
 * habit's record. When `to` is a habit already, the two become one: its record stays, taking
 * `from`'s name if it has none, the earlier start and the later use. Lists untouched keep their identity.
 */
export function retag(lists: TaggedLists, from: string, to: string): TaggedLists {
  if (from === to) return lists
  const swap = <R extends { tag?: string }>(list: R[]): R[] => (list.some(r => r.tag === from) ? list.map(r => (r.tag === from ? { ...r, tag: to } : r)) : list)
  const groups = lists.groups.some(g => g.tag === from || g.todo?.tag === from)
    ? lists.groups.map(g => {
      const todo = g.todo?.tag === from ? { ...g, todo: { ...g.todo, tag: to } } : g
      return todo.tag === from ? { ...todo, tag: to } : todo
    })
    : lists.groups
  const old = lists.tags.find(t => t.id === from)
  const into = lists.tags.find(t => t.id === to)
  let tags = lists.tags
  if (old && into) {
    const merged: TagRecord = {
      ...into,
      ...(into.name === undefined && old.name !== undefined ? { name: old.name } : {}),
      usedAt: Math.max(into.usedAt, old.usedAt),
      createdAt: Math.min(into.createdAt, old.createdAt) || into.createdAt,
      ...(into.order === undefined && old.order !== undefined ? { order: old.order } : {}),
      ...(old.names || into.names ? { names: cleanNames([...(into.names ?? []), ...(old.names ?? [])]) } : {}),
    }
    tags = lists.tags.filter(t => t.id !== from).map(t => (t.id === to ? merged : t))
  } else if (old) {
    tags = lists.tags.map(t => (t.id === from ? { ...t, id: to } : t))
  }
  return { instants: swap(lists.instants), todos: swap(lists.todos), groups, tags }
}

// --- The Time overview: every habit's time spent, stacked ---------------------------------------

/** Habits a stack gives its own colour (`--c-series-1`…); the rest share "Other". */
export const STACK_SLOTS = 8

/**
 * Each habit's colour slot (0…STACK_SLOTS-1), or 'other': by when it was made, so a colour follows
 * its habit, never its rank or the list's order, and a habit coming or going leaves the others theirs.
 */
export function stackSlots(tags: readonly Pick<TagRecord, 'id' | 'createdAt' | 'kind'>[], first?: ReadonlySet<string>): Map<string, number | 'other'> {
  // `first` (the timed habits) take their slots before the rest, so each keeps its colour in both views;
  // emoji that are only tags take what is left, never a habit's.
  const rank = (t: Pick<TagRecord, 'id' | 'kind'>) => (t.kind === 'tag' ? 2 : 0) + (first && !first.has(t.id) ? 1 : 0)
  const sorted = [...tags].sort((a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  return new Map(sorted.map((t, k) => [t.id, k < STACK_SLOTS ? k : 'other']))
}

/** What the overview stacks: time spent (entries with a length) or how often (every entry). */
export type StackMeasure = 'time' | 'count'

/** One period of the overview: its total, and each habit's (in the order given; none left out). `value` is ms or a count. */
export interface StackBucket {
  start: number
  end: number
  total: number
  parts: { tag: string; value: number; sessions: number }[]
}

/**
 * The last `count` periods up to the one holding `now` (`back` periods earlier when scrolled), each
 * holding every habit's time spent (its entries with a length) or, `measure: 'count'`, how many
 * entries it had: counted in the period they start (as a habit's own charts count them).
 */
export function spentStacks(habits: readonly { tag: string; actuals: readonly HabitEntry[] }[], period: HabitPeriod, now: number, count: number, opts: { weekStartsOn?: number; back?: number; measure?: StackMeasure } = {}): StackBucket[] {
  const byCount = opts.measure === 'count'
  const last = addPeriods(periodStart(now, period, opts.weekStartsOn), period, -(opts.back ?? 0))
  const out: StackBucket[] = []
  for (let k = count - 1; k >= 0; k--) {
    const start = addPeriods(last, period, -k)
    out.push({ start, end: addPeriods(start, period, 1), total: 0, parts: habits.map(h => ({ tag: h.tag, value: 0, sessions: 0 })) })
  }
  if (out.length === 0) return out
  const first = out[0].start
  const end = out[out.length - 1].end
  habits.forEach((h, j) => {
    for (const a of h.actuals) {
      if ((!byCount && a.durationMs === undefined) || a.ts < first || a.ts >= end) continue
      const b = out.find(x => a.ts >= x.start && a.ts < x.end)
      if (!b) continue
      const v = byCount ? 1 : (a.durationMs ?? 0)
      b.parts[j].value += v
      b.parts[j].sessions++
      b.total += v
    }
  })
  return out
}

/** The Habits tab's page for the Time overview: `ui.habitOpen` holds this where a habit's emoji would be (no emoji looks like it). */
export const HABITS_TIME = ':time'
