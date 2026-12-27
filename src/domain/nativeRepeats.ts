// What the Android app needs to keep a repeating todo going while the page isn't running
// (docs/prd_reminders.md §2.4, docs/android.md): Done on a notification (one a choice), ringing
// again until done, and, done there, the next one's alarm, set natively until the page wakes, takes
// the ✓ in and makes the real one (Repeats.java works the time out the same way). Pure.
import type { Names } from './names.ts'
import { displayName } from './entities.ts'
import type { AlarmRecord, InstantRecord } from './entities.ts'
import { MINUTE } from './time.ts'
import { formatDuration } from './format.ts'
import type { GroupRecord, SeriesRecord } from './series.ts'
import { OCCURRENCE_HORIZON_MS, autoSnoozeMin, chainOf, dateKey, gapIn, nextAfterDone, nextDateKey, nextOccurrence, occurrenceTs, restartWithGap, seriesZone, stepMs, takesGaps } from './series.ts'
import { choiceIn } from './choices.ts'
import { phoneZone, displayZone, wallToEpoch } from './zones.ts'
import type { AlarmSound } from './sounds.ts'
import { soundOf } from './sounds.ts'
import type { TodoRecord } from './todos.ts'

/** A todo's alarm at (or after) its time: how its notification answers it, and whether it rings again. */
export interface TodoAlarm {
  /** Its notification has Done. */
  done?: true
  /** What may be done, a Done for each (one a line). */
  choices?: string
  /** How long its Snooze is, when it isn't the usual (the sync's `snoozeMinutes`). */
  snoozeMs?: number
  /** Not answered, it rings again this much later… */
  nagMs?: number
  /** …until this moment (the repeat's next one is there). */
  nagUntil?: number
  /** …out of these quiet hours ("23:00-08:00,…"), read in `zone` ("" or none: the phone's). */
  quiet?: string
  zone?: string
}

/** A repeat counted from done, for the app to set its next alarm (Repeats.java `next`, the page's planNext). Kept with the widgets' snapshot. */
export interface NativeRepeat {
  /** The todo to do now, and when it is. */
  todo: string
  at: number
  /** The choice picked for it ahead, when it is done with none said (a widget's box, a plain Done). */
  says?: string
  title: string
  sound: AlarmSound
  /** Its alarms, `ms` before each one (negative: after), with their words when not at its time; absent: one, at its time. */
  alarms?: { ms: number; title?: string; text?: string }[]
  /** Its usual gap, ms. */
  every: number
  gaps?: { choice: string; ms: number }[]
  /**
   * One counted in days or longer: when the next is, by the day it is done ("YYYY-MM-DD" in `zone`), for
   * each choice ("": none), so the calendar is only worked out here. One by the minute has none: it is
   * `every` (or its choice's gap) from the moment it is done.
   */
  turns?: Record<string, Record<string, number>>
  /** Those put ahead by hand (their todo, and the choice picked for them), or skipped: `slot` where they were forecast. */
  ahead?: { at: number; slot: number; todo?: string; says?: string; skipped?: true }[]
  /** The days of the week one by the minute runs on (0 = Sunday); absent: all. */
  days?: number[]
  /** Its end: none after it. */
  until?: number
  /** How many more its count of Occurrences allows after this one. */
  left?: number
  snoozeMs?: number
  nagMs?: number
  quiet?: string
  zone?: string
}

/** What a new one's alarms will be, worded as the page's own are (domain/nativeNotifications, alarms alarmLabel). */
function alarmsOf(s: SeriesRecord, title: string): Pick<NativeRepeat, 'alarms'> {
  if (s.alarms.length === 1 && s.alarms[0] === 0) return {}
  return { alarms: s.alarms.map(ms => {
    if (ms === 0) return { ms }
    const long = formatDuration(Math.abs(ms), { exact: true })
    return ms > 0 ? { ms, title: `${title} in ${long}`, text: `${long} to go` } : { ms, title: `${title}, ${long} ago`, text: `${long} after` }
  }) }
}

const snoozeOf = (s: SeriesRecord): { snoozeMs?: number } => (s.todo?.snoozeMin ? { snoozeMs: s.todo.snoozeMin * MINUTE } : {})

/** The zone the app reads its days and hours in: none for one on local time while the timeline is in the phone's zone (it follows the phone then). */
const zoneOf = (s: SeriesRecord): { zone?: string } => {
  const zone = seriesZone(s) ?? (displayZone() === phoneZone() ? undefined : displayZone())
  return zone ? { zone } : {}
}

const quietHours = (s: SeriesRecord): { quiet?: string } =>
  s.repeat.kind === 'minutes' && s.repeat.quiet?.length ? { quiet: s.repeat.quiet.map(q => `${q.from}-${q.to}`).join(',') } : {}

const quietOf = (s: SeriesRecord): { quiet?: string; zone?: string } => {
  const quiet = quietHours(s)
  return quiet.quiet ? { ...quiet, ...zoneOf(s) } : {}
}

/**
 * When the next one is, done on each of the days from `now` as far as repeats are planned ahead
 * (OCCURRENCE_HORIZON_MS): it only depends on the day. The days those are on too, for one whose turn is skipped.
 */
function turnsOf(s: SeriesRecord, now: number, gap?: number): Record<string, number> {
  const out: Record<string, number> = {}
  const zone = seriesZone(s)
  const add = (day: string, more: number) => {
    if (day in out) return
    const [y, m, d] = day.split('-').map(Number)
    const next = nextOccurrence(restartWithGap(s, wallToEpoch(y, m, d, 12, 0, 0, 0, zone), gap), wallToEpoch(y, m, d, 12, 0, 0, 0, zone))
    if (!next) return
    out[day] = next.ts
    if (more > 0) add(dateKey(next.ts, zone), more - 1)
  }
  const last = dateKey(now + OCCURRENCE_HORIZON_MS, zone)
  for (let day = dateKey(now, zone); day <= last; day = nextDateKey(day)) add(day, 0)
  for (const day of Object.keys(out)) add(dateKey(out[day], zone), SKIPS_AHEAD)
  return out
}
/** How many skipped in a row are looked past. */
const SKIPS_AHEAD = 3

/** How a todo's alarm answers from its notification; only its snooze for a warning, none for an alarm that isn't an open todo's. */
export function todoAlarm(
  inst: InstantRecord, alarm: AlarmRecord,
  d: { todos: ReadonlyMap<string, TodoRecord>; series: ReadonlyMap<string, GroupRecord>; instants: readonly InstantRecord[] },
): TodoAlarm {
  const todo = inst.todo?.role === 'at' ? d.todos.get(inst.todo.id) : undefined
  if (!todo || todo.status !== 'open') return {}
  const g = todo.seriesId ? d.series.get(todo.seriesId) : undefined
  const s = g?.kind === 'series' ? g : undefined
  if (alarm.offsetMs > 0) return s ? snoozeOf(s) : {}
  const gaps = s && nextAfterDone(s) && takesGaps(s.repeat) ? s.todo?.gaps : undefined
  const nag = s && !s.paused && !todo.startedId ? autoSnoozeMin(s) : undefined
  const later = s && nag && !nextAfterDone(s)
    ? Math.min(...d.instants.filter(i => i.seriesId === s.id && i.todo?.role === 'at' && i.tsEpochMs > inst.tsEpochMs).map(i => i.tsEpochMs)) : Infinity
  return {
    done: true,
    ...(s ? snoozeOf(s) : {}),
    ...(gaps?.length ? { choices: gaps.map(c => c.choice).join('\n') } : {}),
    ...(s && nag ? { nagMs: nag * MINUTE, ...(Number.isFinite(later) ? { nagUntil: later } : {}), ...quietOf(s) } : {}),
  }
}

/** The repeats counted from done whose next alarm the app can set, by series. */
export function nativeRepeats(groups: readonly GroupRecord[], instants: readonly InstantRecord[], todos: readonly TodoRecord[], defaultSound: AlarmSound, names: Pick<Names, 'series'>, now = Date.now()): Record<string, NativeRepeat> {
  const out: Record<string, NativeRepeat> = {}
  for (const s of groups) {
    if (s.kind !== 'series' || s.paused || !nextAfterDone(s)) continue
    const chain = chainOf(s, instants, todos)
    const head = chain?.head
    if (!chain || head?.todo?.role !== 'at' || todos.find(t => t.id === head.todo!.id)?.status !== 'open') continue
    const gaps = takesGaps(s.repeat) ? s.todo?.gaps : undefined
    const minutes = s.repeat.kind === 'minutes' ? s.repeat : undefined
    const until = endOf(s)
    const says = (i: InstantRecord) => { const said = gapIn(s, i.ownName) === undefined ? undefined : choiceIn(i.ownName, gaps)?.choice; return said ? { says: said } : {} }
    const ahead = [...chain.before, ...chain.ahead]
    const title = displayName(names.series(s), 'Alarm')
    out[s.id] = {
      todo: head.todo.id,
      at: head.tsEpochMs,
      ...says(head),
      title,
      sound: soundOf(s, defaultSound),
      ...alarmsOf(s, title),
      every: stepMs(s.repeat),
      ...(gaps?.length ? { gaps: gaps.map(g => ({ choice: g.choice, ms: g.ms })) } : {}),
      ...(minutes ? {} : { turns: Object.fromEntries([['', turnsOf(s, now)], ...(gaps ?? []).map(g => [g.choice, turnsOf(s, now, g.ms)])]) }),
      ...(ahead.length > 0 ? { ahead: ahead.map(a => ({ at: a.inst.tsEpochMs, slot: a.slot, ...(a.skipped ? { skipped: true as const } : { ...(a.inst.todo ? { todo: a.inst.todo.id } : {}), ...says(a.inst) }) })) } : {}),
      ...(minutes?.days?.length ? { days: [...minutes.days] } : {}),
      ...(until !== undefined ? { until } : {}),
      ...(Number.isFinite(chain.left) ? { left: Math.max(0, chain.left) } : {}),
      ...(autoSnoozeMin(s) ? { nagMs: autoSnoozeMin(s)! * MINUTE } : {}),
      ...snoozeOf(s),
      ...quietHours(s),
      ...zoneOf(s),
    }
  }
  return out
}

/** The last moment a series runs to: its end moment, else its last date's end. */
function endOf(s: SeriesRecord): number | undefined {
  const [y, m, d] = s.until ? nextDateKey(s.until).split('-').map(Number) : []
  const byDate = s.until ? (s.repeat.kind === 'minutes' ? wallToEpoch(y, m, d, 0, 0, 0, 0, seriesZone(s)) - 1 : occurrenceTs(s, s.until)) : undefined
  return s.untilTs === undefined ? byDate : byDate === undefined ? s.untilTs : Math.min(s.untilTs, byDate)
}

/**
 * The next one the app set by itself: "next:<series>:<when>", its todo's id and the key of its alarm at its
 * time until the page has the real one; another alarm of it says how long before (`offsetMs`): "…#<ms>".
 */
export function parseNativeNext(key: string): { seriesId: string; at: number; offsetMs: number } | null {
  const m = /^next:(.+):(\d+)(?:#(-?\d+))?$/.exec(key)
  return m ? { seriesId: m[1], at: Number(m[2]), offsetMs: Number(m[3] ?? 0) } : null
}
