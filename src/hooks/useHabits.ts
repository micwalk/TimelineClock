// The Habits tab's data (docs/prd_habits.md §4): each tag's entries and stats, from the saved
// instants and todos. Recomputed when they change, and once a minute (what "today" holds).
import { useEffect, useMemo, useState } from 'react'
import { storedInstants } from '../domain/entities.ts'
import type { InstantRecord } from '../domain/entities.ts'
import type { DurationStats, HabitEntry, HabitPlan, NumberStats, SnoozeStats, TagRecord, TodoStats } from '../domain/habits.ts'
import { durationStats, habitEntries, numberStats, snoozeStats, todoStats } from '../domain/habits.ts'
import type { Recent } from '../domain/habitRecent.ts'
import { recentEntries } from '../domain/habitRecent.ts'
import type { SpanRecord } from '../domain/entities.ts'
import type { DayCell } from '../domain/habitLines.ts'
import { habitLines, weekCells } from '../domain/habitLines.ts'
import { occurrenceTs } from '../domain/series.ts'
import type { SeriesRecord } from '../domain/series.ts'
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
export function habitOf(tag: TagRecord, instants: readonly InstantRecord[], todos: readonly TodoRecord[], groups: readonly { id: string }[], now: number, gapH: number, spans: readonly SpanRecord[] = [], breakDays?: number): Habit {
  const { actuals, plans } = habitEntries(instants, todos, tag.id, now, plannedOfFor(groups), spans)
  const mine = instants.filter(i => i.tag === tag.id)
  const todo = todoStats(plans, now)
  const numbers = numberStats(actuals, now, 30, breakDays)
  const snoozes = snoozeStats(mine, now)
  const durations = durationStats(actuals, breakDays)
  const lines = habitLines({ actuals, now, gapH, breakDays, durations, todo, numbers, snoozes })
  return {
    tag, actuals, plans, instants: mine, todo, durations, numbers, snoozes,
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
  const now = useMinuteNow()
  return useMemo(() => {
    const stored = storedInstants(instants)
    return sortHabits((tags ?? []).map(t => habitOf(t, stored, todos ?? [], groups ?? [], now, gapH, spans, breakDays)))
  }, [instants, todos, groups, tags, spans, now, gapH, breakDays])
}
