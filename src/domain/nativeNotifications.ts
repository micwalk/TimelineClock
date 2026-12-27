// What the Android app (docs/android.md) should have scheduled, ringing or showing, decided from
// the entities alone. services/native applies it: alarms through the app's Alarms plugin, the
// running timer and stopwatch through LiveNotifications.
import type { Names } from './names.ts'
import type { AlarmRecord, InstantRecord, SpanRecord } from './entities.ts'
import { alarmLabel, isSnooze, parseRingKey, ringKey, ringTime } from './alarms.ts'
import { formatClockCompact, formatDuration } from './format.ts'
import type { TodoAlarm } from './nativeRepeats.ts'
import type { AlarmSound } from './sounds.ts'
import { DEFAULT_TONE, soundOf } from './sounds.ts'
import type { StopwatchState } from './quickCreate.ts'
import { stopwatchPhase, stopwatchStartLabel } from './quickCreate.ts'

/** Android keeps at most 500 alarms per app; the soonest this many are plenty. */
export const MAX_NATIVE_ALARMS = 64
/**
 * The most native alarms one repeat every N minutes or hours takes (soonest first), so a chime
 * every minute can't push every other alarm out. The page tops them up as they ring while it
 * runs; with the app closed it rings this many more times and stops until the app is opened.
 */
export const MAX_NATIVE_PER_SUBDAILY = 12

/**
 * A stable positive 31-bit notification id for a key (an instant id): Android notification
 * ids are 32-bit ints. FNV-1a; never 0.
 */
export function notificationIdFor(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h & 0x7fffffff) || 1
}

/**
 * Ids for these keys, distinct even if two keys hash alike: keys are taken in sorted order
 * and a clash moves to the next free id, so the same set always gets the same ids.
 */
export function assignNotificationIds(keys: Iterable<string>): Map<string, number> {
  const ids = new Map<string, number>()
  const used = new Set<number>()
  for (const key of [...new Set(keys)].sort()) {
    let id = notificationIdFor(key)
    while (used.has(id)) id = id >= 0x7fffffff ? 1 : id + 1
    used.add(id)
    ids.set(key, id)
  }
  return ids
}

/** Notification ids for every alarm, past or future, by ring key. */
export const alarmNotificationIds = (instants: readonly InstantRecord[]) =>
  assignNotificationIds(instants.flatMap(i => (i.alarms ?? []).map(a => ringKey(i.id, a.id))))

/** A timer's end: an open (unanswered) alarm at the instant itself. */
const hasOpenAlarmAtInstant = (i: InstantRecord) => !!i.alarms?.some(a => !a.answered && a.offsetMs === 0)

/**
 * A live notification's id: stable for its kind and instant, so the native side can replace a
 * timer's countdown with its ringing alarm (AlarmSpec.liveId) without asking the page.
 */
export const liveIdFor = (kind: LiveNotification['kind'], instantId: string) => notificationIdFor(`${kind}:${instantId}`)

/**
 * The timer an instant ends: a saved span (not to Now) whose later end is this instant (what
 * the Timer button makes; also spans made by hand, and snoozes). One per instant: a named span
 * wins, then the latest start. Null when it ends none.
 */
export function timerSpanFor(
  endId: string,
  instants: readonly InstantRecord[],
  spans: readonly SpanRecord[],
): { span: SpanRecord; start: InstantRecord; end: InstantRecord } | null {
  const byId = new Map(instants.map(i => [i.id, i]))
  const end = byId.get(endId)
  if (!end) return null
  let best: { span: SpanRecord; start: InstantRecord; end: InstantRecord } | null = null
  for (const span of spans) {
    if (span.endIsNow) continue
    const otherId = span.endInstantId === endId ? span.startInstantId : span.startInstantId === endId ? span.endInstantId : null
    const start = otherId ? byId.get(otherId) : undefined
    if (!start || start.tsEpochMs > end.tsEpochMs) continue
    const better = !best
      || (!!span.label && !best.span.label)
      || (!!span.label === !!best.span.label && start.tsEpochMs > best.start.tsEpochMs)
    if (better) best = { span, start, end }
  }
  return best
}

/** What the native side rings (AlarmSpec.java). */
export interface NativeAlarm extends TodoAlarm {
  id: number
  /** The alarm's ring key (domain/alarms): the native side passes it back as is. */
  instantId: string
  /** When it rings (epoch ms). */
  at: number
  /** "5m timer", "Wake up". */
  title: string
  /** The line under the time while it rings. */
  ringText: string
  /** The timer's countdown notification, replaced when it rings (0: not a timer). */
  liveId: number
  /** Which channel sounds it (NotificationChannels.java): a tone rings until answered, the chime once. */
  sound: AlarmSound
  /**
   * An alarm of a repeat on local time (#9, "wherever I am"): its occurrence's date and time of day
   * and how long before it it rings, so the native side moves it to the same wall-clock time when
   * the phone changes zone with the app closed (Alarms.zoneChanged).
   */
  wallDate?: string
  wallTime?: string
  wallOffsetMs?: number
  /**
   * The todo it is for (its `at` or `was`): a todo ticked done on a widget with the app closed
   * stops its ringing alarms, takes down its notifications and keeps the rest from ringing
   * (Alarms.todoDone), before the page hears of it.
   */
  todoId?: string
  /** It rings again by itself for one not answered (a todo's auto snooze): that one's ring key, so answering that one's chime lets this go (Alarms.dropAgain). */
  againOf?: string
}

/**
 * Alarms as native alarms, soonest first: those ahead, and those that came due within `ringMs`
 * and are still unanswered (ringing, or about to). An alarm at a timer's end is named after the
 * timer's span; one before its instant says how long is left ("Wake up in 15m"). Each has its
 * own sound, else `defaultSound` (Settings › Alarms).
 */
export function desiredNativeAlarms(
  instants: readonly InstantRecord[],
  spans: readonly SpanRecord[],
  /** What each alarm's title calls its instant (domain/names; the store's namesIn). */
  names: Names,
  now: number,
  ringMs: number,
  defaultSound: AlarmSound = DEFAULT_TONE,
  localSeries: ReadonlyMap<string, string> = new Map(),
  subdaily: ReadonlySet<string> = new Set(),
  todoOf?: (inst: InstantRecord, alarm: AlarmRecord) => TodoAlarm,
): NativeAlarm[] {
  const byId = new Map(instants.map(i => [i.id, i]))
  return desiredNativeAlarmTexts(instants, spans, names, now, ringMs, subdaily).map(({ alarm, ...n }) => {
    const inst = byId.get(parseRingKey(n.instantId).instantId)
    const time = inst?.seriesId ? localSeries.get(inst.seriesId) : undefined
    const key = inst?.occurrence
    // A windowed minutes repeat's slot carries its own wall time ("YYYY-MM-DDTHH:MM").
    const at = time === SLOT_TIME ? (key && key[13] === ':' ? { date: key.slice(0, 10), time: key.slice(11, 16) } : null) : key && time ? { date: key, time } : null
    const wall = at && !inst?.seriesEdited && !alarm.snoozeOf ? { wallDate: at.date, wallTime: at.time, wallOffsetMs: alarm.offsetMs } : {}
    const todoId = inst?.todo && (inst.todo.role === 'at' || inst.todo.role === 'was') ? inst.todo.id : undefined
    return { ...n, sound: soundOf(alarm, defaultSound), ...wall, ...(todoId ? { todoId } : {}),
      ...(inst && alarm.snoozeOf && !isSnooze(alarm, inst.alarms) ? { againOf: ringKey(inst.id, alarm.snoozeOf) } : {}), ...(inst && todoOf ? todoOf(inst, alarm) : {}) }
  })
}

/** localSeriesTimes' time for a windowed minutes repeat: each occurrence's own, from its slot key. */
export const SLOT_TIME = '*'

type SeriesLike = { id: string; zone?: string; time: string; sun?: unknown; repeat?: { kind: string; quiet?: readonly unknown[] } }

/**
 * The repeats on local time (#9), by id, with their time of day: what desiredNativeAlarms marks as
 * wall-clock alarms. A minutes repeat's with quiet hours is each slot's (SLOT_TIME); one without
 * runs in elapsed time, so its alarms stay where they are on a zone change (the page re-plans).
 */
export function localSeriesTimes(groups: readonly SeriesLike[]): Map<string, string> {
  return new Map(groups.filter(g => g.zone === 'local' && !g.sun && !(g.repeat?.kind === 'minutes' && !g.repeat.quiet?.length))
    .map(g => [g.id, g.repeat?.kind === 'minutes' ? SLOT_TIME : g.time]))
}

/** The repeats every N minutes or hours, by id: desiredNativeAlarms gives each at most MAX_NATIVE_PER_SUBDAILY. */
export const subdailySeriesIds = (groups: readonly SeriesLike[]): Set<string> => new Set(groups.filter(g => g.repeat?.kind === 'minutes').map(g => g.id))

function desiredNativeAlarmTexts(
  instants: readonly InstantRecord[],
  spans: readonly SpanRecord[],
  names: Names,
  now: number,
  ringMs: number,
  subdaily: ReadonlySet<string> = new Set(),
): (Omit<NativeAlarm, 'sound'> & { alarm: AlarmRecord })[] {
  const ids = alarmNotificationIds(instants)
  const taken = new Map<string, number>()
  const underCap = ({ inst }: { inst: InstantRecord }) => {
    if (!inst.seriesId || !subdaily.has(inst.seriesId)) return true
    const k = (taken.get(inst.seriesId) ?? 0) + 1
    taken.set(inst.seriesId, k)
    return k <= MAX_NATIVE_PER_SUBDAILY
  }
  return instants
    .flatMap(inst => (inst.alarms ?? []).filter(a => !a.answered && ringTime(inst, a) > now - ringMs).map(alarm => ({ inst, alarm, at: ringTime(inst, alarm) })))
    .sort((a, b) => a.at - b.at)
    .filter(underCap)
    .slice(0, MAX_NATIVE_ALARMS)
    .map(({ inst, alarm, at }) => {
      const key = ringKey(inst.id, alarm.id)
      const clock = formatClockCompact(inst.tsEpochMs, true)
      if (alarm.offsetMs > 0) {
        return { id: ids.get(key)!, instantId: key, at, title: alarmLabel(names, inst, alarm), ringText: `${formatDuration(alarm.offsetMs, { exact: true })} to go · ${clock}`, liveId: 0, alarm }
      }
      if (alarm.offsetMs < 0) {
        return { id: ids.get(key)!, instantId: key, at, title: alarmLabel(names, inst, alarm), ringText: alarm.snoozeOf ? (isSnooze(alarm, inst.alarms) ? `Snoozed · was due ${clock}` : `Due ${clock}`) : `${formatDuration(-alarm.offsetMs, { exact: true })} after · ${clock}`, liveId: 0, alarm }
      }
      const timer = timerSpanFor(inst.id, instants, spans)
      return {
        id: ids.get(key)!,
        instantId: key,
        at,
        title: timer ? timer.span.label || names.known(inst) || 'Timer' : names.known(inst) ?? 'Alarm',
        ringText: timer ? `Time's up · ${clock}` : `Due ${clock}`,
        liveId: timer ? liveIdFor('countdown', inst.id) : 0,
        alarm,
      }
    })
}

// ---------------------------------------------------------------------------
// Answers given from a ringing notification, replayed into the entities

/** Recorded by the native side (Alarms.java) while the page may have been frozen. A chime answers itself as it sounds. */
export interface NativeAlarmAction {
  type: 'dismiss' | 'snooze' | 'chime' | 'nag'
  /** The alarm's ring key (NativeAlarm.instantId). */
  instantId: string
  /** Snooze, or nag (nobody answered a todo that rings until done): when it rings again. */
  at?: number
  /** What it is known by (services/native/handled). */
  key?: string
}

/** Untrusted actions from the native side, with junk dropped. */
export function sanitizeAlarmActions(raw: unknown): NativeAlarmAction[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((x): NativeAlarmAction[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    if ((r.type !== 'dismiss' && r.type !== 'snooze' && r.type !== 'chime' && r.type !== 'nag') || typeof r.instantId !== 'string') return []
    const at = typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : undefined
    return [{ type: r.type, instantId: r.instantId, ...(at !== undefined ? { at } : {}), ...(typeof r.key === 'string' && r.key ? { key: r.key } : {}) }]
  })
}

/**
 * Replays answers in order, by ring key. The native side keeps naming an alarm by its first
 * key even after snoozing it, so a snooze's new alarm takes over that name for the later
 * answers. An answer for an alarm that is already off (answered in the app too) is skipped.
 */
export function replayAlarmActions(
  actions: readonly NativeAlarmAction[],
  ops: {
    isOn: (key: string) => boolean
    /** A todo's chime, sounded (so answered) but still open: its notification's Snooze and Dismiss count. */
    chimeOpen?: (key: string) => boolean
    dismiss: (key: string) => void
    /** It chimed (answered as it sounded). */
    chimed: (key: string) => void
    /** Returns the snooze's new alarm's key. */
    snooze: (key: string, at: number | undefined) => string | undefined
    /** Rings again at `at`; returns the new alarm's key. */
    nag: (key: string, at: number | undefined) => string | undefined
    /** The key of the alarm the app set by itself ("next:…"), once the page has it. */
    find?: (key: string) => string | undefined
  },
): void {
  const now = new Map<string, string>()
  for (const a of actions) {
    const id = now.get(a.instantId) ?? ops.find?.(a.instantId) ?? a.instantId
    if (!ops.isOn(id) && !((a.type === 'snooze' || a.type === 'dismiss') && ops.chimeOpen?.(id))) continue
    if (a.type === 'dismiss') ops.dismiss(id)
    else if (a.type === 'chime') ops.chimed(id)
    else {
      const next = a.type === 'nag' ? ops.nag(id, a.at) : ops.snooze(id, a.at)
      if (next) now.set(a.instantId, next)
    }
  }
}

// ---------------------------------------------------------------------------
// Live notifications: the running timer and stopwatch

export interface LiveNotification {
  id: number
  /** countdown: to `whenMs`; stopwatch: up from `whenMs`. */
  kind: 'countdown' | 'stopwatch'
  title: string
  text: string
  whenMs: number
  /** The instant a tap is about (see liveTapTarget). */
  instantId: string
}

/**
 * Running timers and the stopwatch:
 * - a countdown for each future instant with an alarm at it that ends a timer span (timerSpanFor) that has
 *   started, named after the span (else the alarm). At zero the native side replaces it with
 *   the ringing alarm.
 * - the stopwatch while it runs, counting up from its start.
 * `nextChangeAt` is the next moment this list changes by itself (a timer's start passing).
 */
export function desiredLiveNotifications(
  instants: readonly InstantRecord[],
  spans: readonly SpanRecord[],
  names: Names,
  stopwatch: StopwatchState,
  now: number,
): { items: LiveNotification[]; nextChangeAt: number | null } {
  const byId = new Map(instants.map(i => [i.id, i]))
  let nextChangeAt: number | null = null
  const items: LiveNotification[] = []

  const ends = instants.filter(i => hasOpenAlarmAtInstant(i) && i.tsEpochMs > now).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  for (const end of ends) {
    const timer = timerSpanFor(end.id, instants, spans)
    if (!timer) continue
    if (timer.start.tsEpochMs > now) {
      if (nextChangeAt === null || timer.start.tsEpochMs < nextChangeAt) nextChangeAt = timer.start.tsEpochMs
      continue
    }
    items.push({
      id: liveIdFor('countdown', end.id),
      kind: 'countdown',
      title: timer.span.label || names.known(end) || 'Timer',
      text: `Rings at ${formatClockCompact(end.tsEpochMs, true)}`,
      whenMs: end.tsEpochMs,
      instantId: end.id,
    })
  }

  const marks = stopwatchPhase(stopwatch) === 'running' ? stopwatch.marks.map(id => byId.get(id)) : []
  const start = marks[0]
  const last = marks[marks.length - 1]
  if (start && last) {
    items.push({
      id: liveIdFor('stopwatch', start.id),
      kind: 'stopwatch',
      title: stopwatchStartLabel,
      text: marks.length > 1
        ? `Lap ${marks.length} since ${formatClockCompact(last.tsEpochMs, true)}`
        : `Started ${formatClockCompact(start.tsEpochMs, true)}`,
      whenMs: start.tsEpochMs,
      instantId: start.id,
    })
  }
  return { items, nextChangeAt }
}

/** What a notification is about, from its tap: a live notification's kind, or a ringing alarm. */
export type NotificationKind = LiveNotification['kind'] | 'alarm'

/**
 * Where a tap on a notification goes:
 * - the stopwatch: its run so far, the start's span to Now;
 * - a timer or alarm still ahead: the timer's span (else the instant);
 * - one that has come due: its overtime, the instant's span to Now (else the instant).
 */
export function liveTapTarget(
  kind: NotificationKind,
  instantId: string,
  instants: readonly InstantRecord[],
  spans: readonly SpanRecord[],
  now: number,
): { spanId: string } | { instantId: string } | null {
  const inst = instants.find(i => i.id === instantId)
  if (!inst) return null
  const nowSpan = spans.find(sp => sp.startInstantId === instantId && sp.endIsNow)
  if (kind === 'stopwatch') return nowSpan ? { spanId: nowSpan.id } : { instantId }
  if (now < inst.tsEpochMs) {
    const timer = timerSpanFor(instantId, instants, spans)
    return timer ? { spanId: timer.span.id } : { instantId }
  }
  return nowSpan ? { spanId: nowSpan.id } : { instantId }
}

// ---------------------------------------------------------------------------
// What Android allows, shown in Settings inside the Android app

export interface ShellStatus {
  notifications: boolean
  /** No alarm tone's channel ("Alarm tone 1"…) is turned off. */
  alarmChannel: boolean
  exactAlarms: boolean
  /**
   * Live Updates: the timer, stopwatch and ringing alarm pinned on the lock screen and as a
   * status-bar chip. Missing from early test builds of the app.
   */
  liveUpdates?: boolean
  /** Android's version ("16"). Missing from early test builds of the app. */
  android?: string
}

/** Settings' checklist, with what to do about anything that's off. */
export function shellStatusItems(status: ShellStatus): { label: string; ok: boolean; fix?: string }[] {
  const items = [
    { label: 'Notifications', ok: status.notifications, fix: 'Allow notifications for TimelineClock in Android Settings › Apps.' },
    { label: 'Alarm sound', ok: status.alarmChannel, fix: 'Turn on the “Alarm tone 1” to “Alarm tone 4” notification categories.' },
    { label: 'Exact alarms', ok: status.exactAlarms, fix: 'Allow “Alarms & reminders” in the app’s Android settings.' },
  ]
  if (status.liveUpdates !== undefined) {
    items.push({ label: 'Live Updates', ok: status.liveUpdates, fix: 'Allow Live Updates in the app’s notification settings, to pin timers to the lock screen.' })
  }
  return items.map(item => (item.ok ? { label: item.label, ok: true } : item))
}
