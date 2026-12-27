// What the Habits tab says about a habit (docs/prd_habits.md §4): a row's two short lines, a
// minute of the day as a clock, and the week strip's cells. Pure, from domain/habits' stats.
import type { DurationStats, HabitEntry, HabitPlan, NumberStats, NumbersAs, SnoozeStats, TodoStats, UsualTime } from './habits.ts'
import { frequencyStats, gapText, usualTimes } from './habits.ts'
import { recentEntries } from './habitRecent.ts'
import { formatClockCompact, formatDurationShort } from './format.ts'
import { dispDayStart, dispTime } from './zones.ts'

const DAY = 86_400_000

/** A minute of the day as a clock: 500 → "8:20a". */
export function minuteClock(minute: number): string {
  const h = Math.floor(minute / 60) % 24
  return formatClockCompact(dispTime(2024, 1, 1, h, minute % 60), false)
}

/** A second usual time is one only when it comes at least this often beside the first (one stray 3:00p isn't). */
const SECOND_SHARE = 1 / 5

/** "usually 8:20a and 8:35p" (up to two usual times), with the spread for one ("± 20m"). */
export function usualText(all: readonly UsualTime[]): string {
  const times = all.filter(t => t.count >= all[0].count * SECOND_SHARE)
  if (times.length === 0) return ''
  if (times.length === 1) {
    const t = times[0]
    return `usually ${minuteClock(t.minute)}${t.count >= 3 && t.spreadMin >= 5 ? ` ± ${t.spreadMin}m` : ''}`
  }
  return `usually ${[...times.slice(0, 2)].sort((x, y) => x.minute - y.minute).map(t => minuteClock(t.minute)).join(' and ')}`
}

/** How often: "2.1 a day", "daily", "every 2.4 days", "3 times" (too few to say), "once". */
export function frequencyText(actuals: readonly HabitEntry[], now: number, breakDays?: number): string {
  const f = frequencyStats(actuals, now, breakDays)
  if (f.count === 0) return 'not yet'
  if (f.count === 1) return 'once'
  if (f.count < 3 || f.avgGapMs === undefined) return `${f.count} times`
  if (f.avgGapMs < DAY * 0.8) return `${(DAY / f.avgGapMs).toFixed(1).replace(/\.0$/, '')} a day`
  if (f.avgGapMs < DAY * 1.2) return 'daily'
  return `every ${gapText(f.avgGapMs)}`
}

/** A number with its unit, when there is one: "5 mg", "40%". */
export const withUnit = (text: string, unit?: string) => (!unit ? text : unit === '%' ? `${text}%` : `${text}\u00a0${unit}`)

/** A number as read out: "4.25", "182.4", "12,350". */
export const numText = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 10 ? 1 : 2 })
/** The same on a chart's axis, where there is little room: "12.4k". */
export const numShort = (x: number) => (Math.abs(x) >= 10_000 ? x.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 }).replace('K', 'k') : numText(x))

/** "avg 183.1 lb · ↓1.8 in 30d", or added up "8 mg today · avg 12 a day". */
export function numbersText(n: NumberStats, as: NumbersAs = n.as): string {
  if (as === 'sum') return `${withUnit(numText(n.today), n.unit)} today${n.perDay === undefined ? '' : ` · avg ${numText(n.perDay)} a day`}`
  const change = n.change === undefined || n.change === 0 ? '' : ` · ${n.change > 0 ? '↑' : '↓'}${numText(Math.abs(n.change))} in 30d`
  return `avg ${withUnit(numText(n.avg), n.unit)}${change}`
}

/** "1h 5m a time · last 52m". */
export function durationText(d: DurationStats): string {
  const avg = formatDurationShort(d.avgMs)
  return d.count > 1 ? `${avg} a time · last ${formatDurationShort(d.latestMs)}` : `lasted ${formatDurationShort(d.latestMs)}`
}

/** "13 of 14 done". */
export function todoText(t: TodoStats): string {
  return `${t.done} of ${t.scheduled} done`
}

/** "snoozed 1.4× a time". */
export function snoozeText(s: SnoozeStats): string {
  return s.snoozes === 0 ? 'never snoozed' : `snoozed ${s.perRing.toFixed(1).replace(/\.0$/, '')}× a time`
}

/** A row's two lines: how often and when; then how long it lasts, its todo, numbers or snoozes (the first that has something to say). */
export function habitLines(p: { actuals: readonly HabitEntry[]; now: number; gapH: number; breakDays?: number; durations?: DurationStats; todo?: TodoStats; numbers?: NumberStats; numbersAs?: NumbersAs; snoozes?: SnoozeStats }): { line1: string; line2: string; todo: boolean } {
  const usual = usualText(usualTimes(recentEntries(p.actuals, p.breakDays).entries.map(a => a.ts), p.gapH))
  const line1 = [frequencyText(p.actuals, p.now, p.breakDays), usual].filter(Boolean).join(' · ')
  if (p.durations?.typical) return { line1, line2: durationText(p.durations), todo: false }
  if (p.todo && p.todo.scheduled > 0) return { line1, line2: todoText(p.todo), todo: true }
  if (p.numbers) return { line1, line2: numbersText(p.numbers, p.numbersAs), todo: false }
  if (p.snoozes && p.snoozes.rang > 0) return { line1, line2: snoozeText(p.snoozes), todo: false }
  return { line1, line2: '', todo: false }
}

/** One day of the week strip: its actuals, and whether a plan for it was done. */
export interface DayCell { start: number; count: number; planned: number; plannedDone: number; future: boolean }

/** The 7 days ending today (oldest first). */
export function weekCells(actuals: readonly HabitEntry[], plans: readonly HabitPlan[], now: number): DayCell[] {
  const today = dispDayStart(now)
  const cells: DayCell[] = []
  for (let k = 6; k >= 0; k--) {
    const start = dispDayStart(today, -k)
    const end = dispDayStart(start, 1)
    const planned = plans.filter(p => { const t = p.plannedTs ?? p.ts; return t !== undefined && t >= start && t < end })
    cells.push({ start, count: actuals.filter(a => a.ts >= start && a.ts < end).length, planned: planned.length, plannedDone: planned.filter(p => p.status === 'done').length, future: false })
  }
  return cells
}
