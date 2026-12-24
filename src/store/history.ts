// Undo and redo (owner 2026-12-03): every user operation in store/actions that changes saved data
// (instants, spans, alarms set, series, groups, todos, the stopwatch) runs as a command: what it
// changed is recorded as a delta (domain/history) that undo puts back and redo applies again,
// field by field, so what changed since by itself (an alarm answered, an occurrence made) stays.
// Answering an alarm (dismiss, snooze) is never a command and is never undone. The last
// HISTORY_LIMIT commands are kept for this session (not saved across reloads).
import { create } from 'zustand'
import type { AlarmAnswer } from '../domain/entities.ts'
import { orderSpans, syncFavorites } from '../domain/entities.ts'
import { syncAlarmVisibility } from '../domain/alarms.ts'
import type { Delta, Direction, EntityLists } from '../domain/history.ts'
import { applyDelta, composeDeltas, diffEntities, dropDanglingSpans, isEmptyDelta } from '../domain/history.ts'
import type { StopwatchState } from '../domain/quickCreate.ts'
import { useEntities } from './entities.ts'
import { useQuick } from './quick.ts'

/** How many operations undo goes back (at least 50: owner 2026-12-03). */
export const HISTORY_LIMIT = 100
/** Steps of one gesture (a strip's handle dragged) closer than this are one operation. */
export const MERGE_MS = 1500

/** The command pattern: something done that can be taken back and done again. */
export interface Command {
  /** What it did, as the Undo button and its toast say it ("Rename", "Delete instant"). */
  readonly label: string
  undo(): void
  redo(): void
}

interface Snapshot { lists: EntityLists; stopwatch: StopwatchState }

const snapshot = (): Snapshot => {
  const s = useEntities.getState()
  return {
    lists: { instants: s.instants, spans: s.spans, groups: s.groups ?? [], collections: s.collections ?? [], todos: s.todos ?? [], tags: s.tags ?? [] },
    stopwatch: useQuick.getState().stopwatch,
  }
}

/** Every alarm seen answered this session (instant|alarm): it stays answered whatever is put back. */
const answers = new Map<string, AlarmAnswer>()
const answerKey = (instantId: string, alarmId: string) => `${instantId}|${alarmId}`
useEntities.subscribe((s, prev) => {
  if (s.instants === prev.instants) return
  const old = new Set(prev.instants)
  for (const i of s.instants) {
    if (old.has(i) || !i.alarms) continue
    for (const a of i.alarms) if (a.answered) answers.set(answerKey(i.id, a.id), a.answered)
  }
})

/** Puts one side of a delta (and of the stopwatch) back onto the data as it is now. */
function applyData(delta: Delta, dir: Direction, stopwatch: StopwatchState | undefined) {
  const now = Date.now()
  const s = snapshot().lists
  const next = applyDelta(s, delta, dir, { now, answered: (i, a) => answers.get(answerKey(i, a)) })
  const synced = syncFavorites(next.instants, orderSpans(next.instants, dropDanglingSpans(next.instants, next.spans)))
  useEntities.setState({
    instants: syncAlarmVisibility(synced.instants, now), spans: synced.spans, groups: next.groups, collections: next.collections, todos: next.todos, tags: next.tags,
  })
  if (stopwatch) useQuick.setState({ stopwatch })
}

/** A user operation's change to the saved data. */
class DataCommand implements Command {
  readonly label: string
  readonly mergeKey: string | undefined
  /** When its last step was done. */
  at: number
  private delta: Delta
  private stopwatch: { before: StopwatchState; after: StopwatchState } | null
  constructor(label: string, delta: Delta, stopwatch: DataCommand['stopwatch'], mergeKey: string | undefined, at: number) {
    this.label = label
    this.delta = delta
    this.stopwatch = stopwatch
    this.mergeKey = mergeKey
    this.at = at
  }
  undo() { applyData(this.delta, 'undo', this.stopwatch?.before) }
  redo() { applyData(this.delta, 'redo', this.stopwatch?.after) }
  get empty() { return isEmptyDelta(this.delta) && !this.stopwatch }
  /** The next step of the same gesture joins this one. */
  absorb(next: DataCommand) {
    this.delta = composeDeltas(this.delta, next.delta)
    if (next.stopwatch) this.stopwatch = { before: this.stopwatch?.before ?? next.stopwatch.before, after: next.stopwatch.after }
    this.at = next.at
  }
}

let past: DataCommand[] = []
let future: DataCommand[] = []
/** Inside an operation being recorded: the operations it calls are part of it. */
let depth = 0
/** Not recording (undo, redo, answering an alarm). */
let quiet = 0

export interface HistoryState {
  /** What Undo would take back, or null. */
  undo: string | null
  /** What Redo would do again, or null. */
  redo: string | null
}

export const useHistory = create<HistoryState>(() => ({ undo: null, redo: null }))
const publish = () => useHistory.setState({ undo: past.at(-1)?.label ?? null, redo: future.at(-1)?.label ?? null })

function record(label: string, before: Snapshot, mergeKey: string | undefined) {
  const after = snapshot()
  const delta = diffEntities(before.lists, after.lists)
  const stopwatch = before.stopwatch === after.stopwatch ? null : { before: before.stopwatch, after: after.stopwatch }
  if (isEmptyDelta(delta) && !stopwatch) return
  const now = Date.now()
  const cmd = new DataCommand(label, delta, stopwatch, mergeKey, now)
  const top = past.at(-1)
  if (mergeKey && top?.mergeKey === mergeKey && now - top.at < MERGE_MS && future.length === 0) {
    top.absorb(cmd)
    // Back where the gesture began: nothing to undo.
    if (top.empty) past.pop()
  }
  else {
    past.push(cmd)
    if (past.length > HISTORY_LIMIT) past = past.slice(-HISTORY_LIMIT)
  }
  future = []
  publish()
}

/**
 * Makes an operation undoable: what it changes in the saved data, and in what it calls, is one
 * command named `label`. `merge`: steps of one gesture with the same key, close together, are
 * one command (a strip's handle dragged through many values).
 */
export function undoable<A extends unknown[], R>(
  label: string | ((...args: A) => string),
  fn: (...args: A) => R,
  opts: { merge?: (...args: A) => string } = {},
): (...args: A) => R {
  return (...args: A): R => {
    if (depth > 0 || quiet > 0) return fn(...args)
    const before = snapshot()
    depth++
    try {
      return fn(...args)
    } finally {
      depth--
      record(typeof label === 'function' ? label(...args) : label, before, opts.merge?.(...args))
    }
  }
}

/** Runs something that is not undoable (answering an alarm: a snooze) without recording it. */
export function untracked<R>(fn: () => R): R {
  quiet++
  try { return fn() } finally { quiet-- }
}

/** Undo and redo. Each returns what it took back or did again, or null when there was nothing. */
export const history = {
  undo(): string | null {
    const cmd = past.pop()
    if (!cmd) return null
    untracked(() => cmd.undo())
    future.push(cmd)
    publish()
    return cmd.label
  },
  redo(): string | null {
    const cmd = future.pop()
    if (!cmd) return null
    untracked(() => cmd.redo())
    past.push(cmd)
    publish()
    return cmd.label
  },
  /** Forgets every command (the data was replaced by an import; tests). */
  clear() {
    past = []
    future = []
    publish()
  },
  /** How many commands undo and redo hold. */
  depth: () => ({ undo: past.length, redo: future.length }),
}
