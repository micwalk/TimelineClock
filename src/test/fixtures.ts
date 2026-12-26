// Test fixtures shared by several test files.
import type { InstantRecord, SpanRecord } from '../domain/entities.ts'
import { legacyAlarmId } from '../domain/entities.ts'
import type { NameSources, Names } from '../domain/names.ts'
import { namesFrom } from '../domain/names.ts'
import { spanNames } from '../domain/spanNames.ts'

/** An instant's fields, where `alarm: true` stands for one alarm at the instant (its ring key is the bare instant id). */
export type InstantOpts = Partial<InstantRecord> & { alarm?: boolean }

export function instantFields(id: string, { alarm, ...rest }: InstantOpts): Partial<InstantRecord> {
  return alarm ? { alarms: [{ id: legacyAlarmId(id), offsetMs: 0 }], ...rest } : rest
}

/** What records are called (domain/names), from plain lists. */
export const namesFor = (instants: InstantRecord[] = [], spans: SpanRecord[] = [], rest: Partial<Omit<NameSources, 'spans'>> = {}): Names =>
  namesFrom({ spans: spanNames(instants, spans), todos: [], groups: [], tags: [], ...rest })
