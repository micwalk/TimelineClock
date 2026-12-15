// Settings › Data › Start over: what counts as typing "reset", and what a wipe would take, read
// out for its confirmation (components/panels/StartOver).
import type { InstantRecord, SpanRecord } from './entities.ts'
import { storedInstants } from './entities.ts'
import type { GroupRecord } from './series.ts'
import type { CollectionRecord } from './collections.ts'
import type { TodoRecord } from './todos.ts'
import type { TagRecord } from './habits.ts'
import { RESET_UI } from '../config/labels.ts'

/** Whether what was typed confirms a wipe: the word, any case, spaces around it ignored. */
export const confirmsReset = (typed: string): boolean => typed.trim().toLowerCase() === RESET_UI.word

export interface DataToWipe {
  instants: readonly InstantRecord[]
  spans: readonly SpanRecord[]
  groups?: readonly GroupRecord[]
  collections: readonly CollectionRecord[]
  todos: readonly TodoRecord[]
  tags: readonly TagRecord[]
}

const count = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null)

/** "12 instants, 3 spans, 1 repeat, 4 todos, 2 habits, 2 groups": only what there is; computed instants don't count. */
export function dataCounts(d: DataToWipe): string {
  return [
    count(storedInstants(d.instants).length, 'instant', 'instants'),
    count(d.spans.length, 'span', 'spans'),
    count((d.groups ?? []).length, 'repeat', 'repeats'),
    count(d.todos.length, 'todo', 'todos'),
    count(d.tags.length, 'habit', 'habits'),
    // Default always stays: only the others go.
    count(d.collections.length - 1, 'group', 'groups'),
  ].filter(Boolean).join(', ')
}

/** How many alarms the saved instants hold, rung or still to ring. */
export const alarmCount = (instants: readonly InstantRecord[]): number =>
  storedInstants(instants).reduce((n, i) => n + (i.alarms?.length ?? 0), 0)
