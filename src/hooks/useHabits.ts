// The Habits tab's data (docs/prd_habits.md §4): each tag's entries and stats, from the saved
// instants and todos. Recomputed when they change, and once a minute (what "today" holds).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { storedInstants } from '../domain/entities.ts'
import type { InstantRecord } from '../domain/entities.ts'
import type { DurationStats, HabitEntry, HabitPlan, NumberStats, NumbersAs, SnoozeStats, TagRecord, TodoStats } from '../domain/habits.ts'
import { durationStats, habitEntries, numberStats, onlyNamed, repeatAsHabit, repeatPageId, snoozeStats, todoStats } from '../domain/habits.ts'
import type { Recent } from '../domain/habitRecent.ts'
import { recentEntries } from '../domain/habitRecent.ts'
import type { SpanRecord } from '../domain/entities.ts'
import type { DayCell } from '../domain/habitLines.ts'
import { habitLines, weekCells } from '../domain/habitLines.ts'
import { occurrenceTs, seriesTag } from '../domain/series.ts'
import type { GroupRecord, SeriesRecord } from '../domain/series.ts'
import type { TodoRecord } from '../domain/todos.ts'
import { sortHabits } from '../domain/habitTags.ts'
import { useEntities } from '../store/entities.ts'
import { useSettings } from '../store/settings.ts'

/** Now, to the minute: enough for "today" and "2h ago" in a list. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export interface Habit {
  tag: TagRecord
  actuals: HabitEntry[]
  plans: HabitPlan[]
  /** The instants holding the tag (for snoozes and the entries list). */
  instants: InstantRecord[]
  todo?: TodoStats
  /** How long it lasts: the spans its entries start (a stopwatch tagged gym). */
  durations?: DurationStats
  numbers?: NumberStats
  snoozes?: SnoozeStats
  /** How its numbers read: as picked on its page, else by how they come (NumberStats.as). */
  numbersAs: NumbersAs
  line1: string
  line2: string
  line2IsTodo: boolean
  week: DayCell[]
  lastTs: number
  /** What its averages are from: its entries since the last long break. */
  recent: Recent<HabitEntry>
}

/** When an occurrence of a repeating todo was planned: its series' slot for its date. */
export function plannedOfFor(groups: readonly { id: string }[]): (t: TodoRecord) => number | undefined {
  const byId = new Map(groups.map(g => [g.id, g as SeriesRecord]))
  return t => {
    const s = t.seriesId ? byId.get(t.seriesId) : undefined
    if (!s || !t.occurrence) return undefined
    const ts = occurrenceTs(s, t.occurrence)
    return Number.isFinite(ts) ? ts : undefined
  }
}

/** One habit's entries and stats. */
export function habitOf(tag: TagRecord, instants: readonly InstantRecord[], todos: readonly TodoRecord[], groups: readonly { id: string }[], now: number, gapH: number, spans: readonly SpanRecord[] = [], breakDays?: number, as?: NumbersAs): Habit {
  const { actuals, plans } = habitEntries(instants, todos, tag.id, now, plannedOfFor(groups), spans)
  const mine = instants.filter(i => i.tag === tag.id)
  const todo = todoStats(plans, now)
  const numbers = numberStats(actuals, now, 30, breakDays)
  const snoozes = snoozeStats(mine, now)
  const durations = durationStats(actuals, breakDays)
  const lines = habitLines({ actuals, now, gapH, breakDays, durations, todo, numbers, numbersAs: as, snoozes })
  return {
    tag, actuals, plans, instants: mine, todo, durations, numbers, numbersAs: as ?? numbers?.as ?? 'avg', snoozes,
    line1: lines.line1, line2: lines.line2, line2IsTodo: lines.todo,
    recent: recentEntries(actuals, breakDays),
    week: weekCells(actuals, plans, now),
    lastTs: Math.max(tag.usedAt, actuals.length ? actuals[actuals.length - 1].ts : 0),
  }
}

/** Every habit (archived too), in the tab's order: by hand once ordered (domain/habitTags), else last used first. */
export function useHabits(): Habit[] {
  const instants = useEntities(s => s.instants)
  const todos = useEntities(s => s.todos)
  const groups = useEntities(s => s.groups)
  const tags = useEntities(s => s.tags)
  const spans = useEntities(s => s.spans)
  const gapH = useSettings(s => s.tunables.timeClusterGapH ?? 3)
  const breakDays = useSettings(s => s.tunables.habitBreakDays)
  const numbersAs = useSettings(s => s.habitNumbers)
  const now = useMinuteNow()
  return useMemo(() => {
    const stored = storedInstants(instants)
    return sortHabits((tags ?? []).map(t => habitOf(t, stored, todos ?? [], groups ?? [], now, gapH, spans, breakDays, numbersAs[t.id])))
  }, [instants, todos, groups, tags, spans, now, gapH, breakDays, numbersAs])
}

/** A habit read afresh from part of the records (`pick`); null: none. */
function usePart(pick: (r: { instants: InstantRecord[]; todos: readonly TodoRecord[]; groups: readonly GroupRecord[] }) => { tag: TagRecord; instants: InstantRecord[]; todos: TodoRecord[] } | null): Habit | null {
  const instants = useEntities(s => s.instants)
  const todos = useEntities(s => s.todos)
  const groups = useEntities(s => s.groups)
  const spans = useEntities(s => s.spans)
  const gapH = useSettings(s => s.tunables.timeClusterGapH ?? 3)
  const breakDays = useSettings(s => s.tunables.habitBreakDays)
  const numbersAs = useSettings(s => s.habitNumbers)
  const now = useMinuteNow()
  return useMemo(() => {
    const part = pick({ instants: storedInstants(instants), todos: todos ?? [], groups: groups ?? [] })
    return part && habitOf(part.tag, part.instants, part.todos, groups ?? [], now, gapH, spans, breakDays, numbersAs[part.tag.id])
  }, [pick, instants, todos, groups, spans, now, gapH, breakDays, numbersAs])
}

/** Only a habit's entries and todos of one of its names (null: none picked). */
export function useNamedHabit(tag: TagRecord, names: readonly string[], name: string | null): Habit | null {
  return usePart(useCallback(r => (name === null ? null : { tag, ...onlyNamed(r.instants, r.todos, tag.id, names, name) }), [tag, names, name]))
}

/** The stats of a repeating todo without an emoji, as a habit's; null when it is gone. */
export function useRepeatHabit(seriesId: string): Habit | null {
  return usePart(useCallback(r => {
    const series = r.groups.find(g => g.id === seriesId)
    if (series?.kind !== 'series' || !series.todo) return null
    /* eslint-disable no-restricted-syntax -- repeats typed alike share a page; with no emoji its typed name is all it has */
    const name = series.ownName.trim().toLowerCase()
    const same = r.groups.filter(g => g.id === seriesId || (!!name && g.kind === 'series' && !!g.todo && !seriesTag(g) && g.ownName.trim().toLowerCase() === name))
    const page = repeatPageId(seriesId)
    return { tag: { id: page, name: series.ownName, usedAt: 0, createdAt: 0 }, ...repeatAsHabit(r.instants, r.todos, new Set(same.map(g => g.id)), page) }
    /* eslint-enable no-restricted-syntax */
  }, [seriesId]))
}
