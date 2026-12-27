// What the Android app needs to keep a repeating todo going while the page isn't running
// (docs/prd_reminders.md §2.4, docs/android.md): Done on a notification (one a choice), ringing
// again until done, and, done there, the next one's alarm, set natively until the page wakes, takes
// the ✓ in and makes the real one (Repeats.java works the time out the same way). Pure.
import type { Names } from './names.ts'
import { displayName } from './entities.ts'
import type { AlarmRecord, InstantRecord } from './entities.ts'
import { MINUTE } from './time.ts'
import type { GroupRecord, SeriesRecord } from './series.ts'
import { autoSnoozeMin, chainOf, nextAfterDone, nextDateKey, occurrenceTs, planNext, seriesZone, stepMs, takesGaps } from './series.ts'
import { wallToEpoch } from './zones.ts'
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

/** A repeat counted from done, for the app to set its next alarm (Repeats.java). Kept with the widgets' snapshot. */
export interface NativeRepeat {
  /** The todo to do now. */
  todo: string
  title: string
  sound: AlarmSound
  /** Its usual gap, ms: a minutes repeat's, counted from the moment it is done. */
  every?: number
  /** One counted in days or longer: when its next is, done on the day it was planned. */
  at?: number
  gaps?: { choice: string; ms?: number; at?: number }[]
  /** Those put ahead by hand, or skipped: `slot` where they were forecast. */
  ahead?: { at: number; slot: number; skipped?: true }[]
  /** Its end: none after it. */
  until?: number
  /** How many more its count of Occurrences allows after this one. */
  left?: number
  snoozeMs?: number
  nagMs?: number
  quiet?: string
  zone?: string
}

const snoozeOf = (s: SeriesRecord): { snoozeMs?: number } => (s.todo?.snoozeMin ? { snoozeMs: s.todo.snoozeMin * MINUTE } : {})

const quietOf = (s: SeriesRecord): { quiet?: string; zone?: string } => {
  if (s.repeat.kind !== 'minutes' || !s.repeat.quiet?.length) return {}
  const zone = seriesZone(s)
  return { quiet: s.repeat.quiet.map(q => `${q.from}-${q.to}`).join(','), ...(zone ? { zone } : {}) }
}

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
export function nativeRepeats(groups: readonly GroupRecord[], instants: readonly InstantRecord[], todos: readonly TodoRecord[], defaultSound: AlarmSound, names: Pick<Names, 'series'>): Record<string, NativeRepeat> {
  const out: Record<string, NativeRepeat> = {}
  for (const s of groups) {
    if (s.kind !== 'series' || s.paused || !nextAfterDone(s) || !s.alarms.includes(0)) continue
    const chain = chainOf(s, instants, todos)
    const head = chain?.head
    if (!chain || head?.todo?.role !== 'at' || chain.left <= 0 || todos.find(t => t.id === head.todo!.id)?.status !== 'open') continue
    const gaps = takesGaps(s.repeat) ? s.todo?.gaps : undefined
    // One counted in days: its next is the same whatever the time of day it is done.
    const next = (gap?: number) => { const p = planNext(s, head.tsEpochMs, gap, chain.ahead, gap); return p?.make?.ts }
    const minutes = s.repeat.kind === 'minutes'
    const at = minutes ? undefined : next()
    if (!minutes && at === undefined) continue
    const until = endOf(s)
    out[s.id] = {
      todo: head.todo.id,
      title: displayName(names.series(s), 'Alarm'),
      sound: soundOf(s, defaultSound),
      ...(minutes ? { every: stepMs(s.repeat) } : { at }),
      ...(gaps?.length ? { gaps: gaps.map(g => (minutes ? { choice: g.choice, ms: g.ms } : { choice: g.choice, at: next(g.ms) ?? at })) } : {}),
      ...(minutes && chain.ahead.length > 0 ? { ahead: chain.ahead.map(a => ({ at: a.inst.tsEpochMs, slot: a.slot, ...(a.skipped ? { skipped: true as const } : {}) })) } : {}),
      ...(until !== undefined ? { until } : {}),
      ...(Number.isFinite(chain.left) ? { left: chain.left } : {}),
      ...(autoSnoozeMin(s) ? { nagMs: autoSnoozeMin(s)! * MINUTE } : {}),
      ...snoozeOf(s),
      ...quietOf(s),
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

/** The next one the app set by itself: "next:<series>:<when>", its alarm's key and its todo's id until the page has the real one. */
export function parseNativeNext(key: string): { seriesId: string; at: number } | null {
  const m = /^next:(.+):(\d+)$/.exec(key)
  return m ? { seriesId: m[1], at: Number(m[2]) } : null
}
