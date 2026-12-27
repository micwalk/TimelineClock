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

/** A change to several names: words added at their end, or found and replaced (`text` empty: taken out). */
export type RenameEdit = { how: 'end'; text: string; numbersOnly?: boolean } | { how: 'replace'; find: string; text: string }

export interface RenamePlan {
  changes: { id: string; from: string; to: string }[]
  /** Names that say it already: left alone. */
  already: number
  /** Without a name: nothing to add to. */
  unnamed: number
  /** Names ending in a number, and the other names (whether `numbersOnly` makes a difference). */
  numbered: number
  others: number
}

const endsInNumber = (name: string) => /\d$/.test(name)

/** "Med A 4" and "mg": "Med A 4 mg". No space before punctuation ("4" and "%"). */
const addAtEnd = (name: string, text: string) => name + (/^[\p{L}\p{N}(+&]/u.test(text) ? ' ' : '') + text

const saysAtEnd = (name: string, text: string) => {
  const at = name.length - text.length
  if (at < 0 || name.slice(at).toLowerCase() !== text.toLowerCase()) return false
  // "4mg" ends in the word "mg"; "Omg" doesn't, nor "14" in "4".
  return at === 0 || !(/^\p{L}/u.test(text) && /\p{L}$/u.test(name.slice(0, at))) && !(/^\d/.test(text) && /\d$/.test(name.slice(0, at)))
}

/** `find` replaced in a name, any case. A number is found whole ("4" is not in "14", "40" or "4.5"), and one that reads as `text` already stays. */
function replaceIn(name: string, find: string, text: string): string {
  const literal = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`${/^\d/.test(find) ? '(?<!\\d)(?<!\\d[.,])' : ''}${literal}${/\d$/.test(find) ? '(?!\\d|[.,]\\d)' : ''}`, 'giu')
  const within = text.toLowerCase().indexOf(find.toLowerCase())
  const out = name.replace(re, (hit: string, at: number) => {
    const from = at - within
    return within >= 0 && text !== '' && from >= 0 && name.slice(from, from + text.length).toLowerCase() === text.toLowerCase() && text.toLowerCase() !== find.toLowerCase() ? hit : text
  })
  return out === name ? name : out.replace(/\s+/g, ' ').trim()
}

/** What renaming the picked instants changes. The sun's and the clocks' names stay. */
export function planRename(picked: ReadonlySet<string>, edit: RenameEdit, instants: readonly InstantRecord[]): RenamePlan {
  const plan: RenamePlan = { changes: [], already: 0, unnamed: 0, numbered: 0, others: 0 }
  const text = edit.text.trim()
  const find = edit.how === 'replace' ? edit.find.trim() : ''
  for (const i of pickedInstants(picked, instants)) {
    if (isFixedTime(i)) continue
    const name = i.ownName.trim()
    if (!name) { plan.unnamed++; continue }
    if (edit.how === 'end' && text && saysAtEnd(name, text)) { plan.already++; continue }
    if (endsInNumber(name)) plan.numbered++; else plan.others++
    if (edit.how === 'end' ? !text || (edit.numbersOnly && !endsInNumber(name)) : !find) continue
    const to = edit.how === 'end' ? addAtEnd(name, text) : replaceIn(name, find, text)
    if (to !== name) plan.changes.push({ id: i.id, from: name, to })
  }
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
