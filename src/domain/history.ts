// Undo and redo (owner 2026-12-03): what one user operation changed in the saved data, as a
// delta that applies either way. Pure.
//
// A delta lists, per kind of record (instants, spans, series, groups, todos), each record the
// operation created, deleted or changed: its whole record before and after (records are
// immutable, so these are references, not copies). Applying it puts back only what it changed,
// field by field, onto whatever is there now, so changes made since by something else (an alarm
// answered, a series' occurrence made) survive an undo. A list of records with ids inside a
// record (an instant's alarms) is changed item by item the same way.
//
// An alarm that has rung stays answered: undo never makes one ring again (dismissing is not
// undone). An alarm comes back unanswered only when its time is still ahead (a move re-armed it).
import type { AlarmAnswer, InstantRecord, SpanRecord } from './entities.ts'
import type { GroupRecord } from './series.ts'
import type { CollectionRecord } from './collections.ts'
import type { TodoRecord } from './todos.ts'
import type { TagRecord } from './habits.ts'
import { rearmAfterMove } from './alarms.ts'

/** The saved data undo works on. */
export interface EntityLists {
  instants: InstantRecord[]
  spans: SpanRecord[]
  groups: GroupRecord[]
  collections: CollectionRecord[]
  todos: TodoRecord[]
  tags: TagRecord[]
}

export const ENTITY_KINDS = ['instants', 'spans', 'groups', 'collections', 'todos', 'tags'] as const
export type EntityKind = (typeof ENTITY_KINDS)[number]

interface Keyed { id: string }

/** One record's change: no `before`, it was created; no `after`, deleted. `index`: its place in the list (where a deleted one goes back). */
export interface Change<T extends Keyed = Keyed> {
  id: string
  before?: T
  after?: T
  index: number
}

export type Delta = { [K in EntityKind]?: Change<EntityLists[K][number]>[] }

/** Undo puts the `before` side back; redo the `after` side. */
export type Direction = 'undo' | 'redo'

/** Structural equality for record fields (JSON-like values). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    return a.length === bb.length && a.every((x, i) => same(x, bb[i]))
  }
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  const ka = Object.keys(ra).filter(k => ra[k] !== undefined)
  const kb = Object.keys(rb).filter(k => rb[k] !== undefined)
  return ka.length === kb.length && ka.every(k => same(ra[k], rb[k]))
}

/** What changed from `before` to `after` in one list (by id). `skip`: records that aren't data (a held virtual instant). */
export function diffList<T extends Keyed>(before: readonly T[], after: readonly T[], skip?: (r: T) => boolean): Change<T>[] {
  if (before === after) return []
  const was = new Map<string, { rec: T; index: number }>()
  before.forEach((rec, index) => { if (!skip?.(rec)) was.set(rec.id, { rec, index }) })
  const out: Change<T>[] = []
  const seen = new Set<string>()
  after.forEach((rec, index) => {
    if (skip?.(rec)) return
    seen.add(rec.id)
    const b = was.get(rec.id)
    if (!b) out.push({ id: rec.id, after: rec, index })
    else if (b.rec !== rec && !same(b.rec, rec)) out.push({ id: rec.id, before: b.rec, after: rec, index: b.index })
  })
  for (const [id, b] of was) if (!seen.has(id)) out.push({ id, before: b.rec, index: b.index })
  return out
}

const isVirtual = (i: InstantRecord) => !!i.virtual

/** What changed in the saved data (held virtual instants aren't data). */
export function diffEntities(before: EntityLists, after: EntityLists): Delta {
  const d: Delta = {}
  const instants = diffList(before.instants, after.instants, isVirtual)
  if (instants.length) d.instants = instants
  const spans = diffList(before.spans, after.spans)
  if (spans.length) d.spans = spans
  const groups = diffList(before.groups, after.groups)
  if (groups.length) d.groups = groups
  const collections = diffList(before.collections, after.collections)
  if (collections.length) d.collections = collections
  const todos = diffList(before.todos, after.todos)
  if (todos.length) d.todos = todos
  const tags = diffList(before.tags, after.tags)
  if (tags.length) d.tags = tags
  return d
}

export const isEmptyDelta = (d: Delta) => ENTITY_KINDS.every(k => !d[k]?.length)

/** How many records a delta touches. */
export const deltaSize = (d: Delta) => ENTITY_KINDS.reduce((n, k) => n + (d[k]?.length ?? 0), 0)

/** One delta after another, as one (a drag's many steps undone at once). */
export function composeDeltas(a: Delta, b: Delta): Delta {
  const out: Delta = {}
  for (const k of ENTITY_KINDS) {
    const first = (a[k] ?? []) as Change[]
    const second = (b[k] ?? []) as Change[]
    if (!first.length && !second.length) continue
    const byId = new Map(first.map(c => [c.id, c]))
    for (const c of second) {
      const prev = byId.get(c.id)
      byId.set(c.id, prev ? { id: c.id, before: prev.before, after: c.after, index: prev.before ? prev.index : c.index } : c)
    }
    const list = [...byId.values()].filter(c => (c.before || c.after) && !(c.before && c.after && same(c.before, c.after)))
    if (list.length) (out as Record<string, Change[]>)[k] = list
  }
  return out
}

const hasIds = (v: unknown): v is Keyed[] =>
  Array.isArray(v) && v.every(x => !!x && typeof x === 'object' && typeof (x as Keyed).id === 'string')

/**
 * `cur` with the fields that differ between `from` and `to` set to `to`'s; the rest are kept as
 * they are now. Lists of records with ids (an instant's alarms) change item by item.
 */
export function mergeRecord<T extends object>(cur: T, from: T, to: T): T {
  const c = cur as Record<string, unknown>
  const f = from as Record<string, unknown>
  const t = to as Record<string, unknown>
  const out: Record<string, unknown> = { ...c }
  for (const key of new Set([...Object.keys(f), ...Object.keys(t)])) {
    if (same(f[key], t[key])) continue
    const fv = f[key] ?? []
    const tv = t[key] ?? []
    const cv = c[key] ?? []
    if (hasIds(fv) && hasIds(tv) && hasIds(cv) && (fv.length > 0 || tv.length > 0)) {
      const merged = applyChanges(cv, diffList(fv, tv), 'redo')
      if (merged.length > 0) out[key] = merged
      else delete out[key]
    } else if (t[key] === undefined) delete out[key]
    else out[key] = t[key]
  }
  return out as T
}

/**
 * Applies a list's changes one way. A record put back is merged field by field onto what is
 * there now (domain/history mergeRecord); one gone since is left gone; a deleted one goes back at
 * its place. `fix` adjusts each record written (keeps alarms that rang answered).
 */
export function applyChanges<T extends Keyed>(list: readonly T[], changes: readonly Change<T>[], dir: Direction, fix?: (rec: T, cur: T | undefined) => T): T[] {
  if (changes.length === 0) return list as T[]
  const index = new Map(list.map((r, i) => [r.id, i]))
  const replace = new Map<string, T>()
  const remove = new Set<string>()
  const insert: { index: number; rec: T }[] = []
  for (const ch of changes) {
    const from = dir === 'undo' ? ch.after : ch.before
    const to = dir === 'undo' ? ch.before : ch.after
    const at = index.get(ch.id)
    const cur = at === undefined ? undefined : list[at]
    if (!to) { if (cur) remove.add(ch.id); continue }
    // Changed, but gone since (deleted by something else): it stays gone.
    if (!cur) { if (!from) insert.push({ index: ch.index, rec: fix ? fix(to, undefined) : to }); continue }
    const next = from && !(cur as { virtual?: boolean }).virtual ? mergeRecord(cur, from, to) : to
    replace.set(ch.id, fix ? fix(next, cur) : next)
  }
  const out = list.filter(r => !remove.has(r.id)).map(r => replace.get(r.id) ?? r)
  for (const ins of insert.sort((a, b) => a.index - b.index)) out.splice(Math.min(ins.index, out.length), 0, ins.rec)
  return out
}

export interface ApplyOptions {
  now: number
  /** How an alarm (by instant and alarm id) was answered, if it ever was: it stays so. */
  answered?: (instantId: string, alarmId: string) => AlarmAnswer | undefined
}

/**
 * An alarm that rang stays answered: an alarm due by now that is answered now (or ever was)
 * keeps its answer, whatever the side being put back says. One still ahead takes that side's.
 */
function keepAnswers(rec: InstantRecord, cur: InstantRecord | undefined, opts: ApplyOptions): InstantRecord {
  if (!rec.alarms?.length) return rec
  let changed = false
  const alarms = rec.alarms.map(a => {
    if (a.answered || rec.tsEpochMs - a.offsetMs > opts.now) return a
    const answer = cur?.alarms?.find(x => x.id === a.id)?.answered ?? opts.answered?.(rec.id, a.id)
    if (!answer) return a
    changed = true
    return { ...a, answered: answer }
  })
  const out = changed ? { ...rec, alarms } : rec
  // Back at a time still ahead (a move undone after it rang): it rings again then, as any move does. A ✓'s stay as they rang.
  const again = cur && cur.tsEpochMs !== rec.tsEpochMs && rec.todo?.role !== 'done' ? rearmAfterMove(out, opts.now) : null
  return again ? { ...out, alarms: again } : out
}

/** Applies a delta one way to the saved data; lists it doesn't touch keep their identity. */
export function applyDelta(state: EntityLists, delta: Delta, dir: Direction, opts: ApplyOptions): EntityLists {
  return {
    instants: applyChanges(state.instants, delta.instants ?? [], dir, (rec, cur) => keepAnswers(rec, cur, opts)),
    spans: applyChanges(state.spans, delta.spans ?? [], dir),
    groups: applyChanges(state.groups, delta.groups ?? [], dir),
    collections: applyChanges(state.collections, delta.collections ?? [], dir),
    todos: applyChanges(state.todos, delta.todos ?? [], dir),
    tags: applyChanges(state.tags, delta.tags ?? [], dir),
  }
}

/** Spans whose instants are gone go too (a span always has both ends). */
export function dropDanglingSpans(instants: readonly InstantRecord[], spans: SpanRecord[]): SpanRecord[] {
  const ids = new Set(instants.map(i => i.id))
  const ok = (sp: SpanRecord) => ids.has(sp.startInstantId) && (sp.endIsNow || ids.has(sp.endInstantId))
  return spans.every(ok) ? spans : spans.filter(ok)
}

/** The ids a delta's `dir` side doesn't have (deleted by applying it that way). */
export function removedIds(delta: Delta, dir: Direction, kind: EntityKind): string[] {
  return ((delta[kind] ?? []) as Change[]).filter(c => !(dir === 'undo' ? c.before : c.after)).map(c => c.id)
}
