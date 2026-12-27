// Pure alarm logic. Scheduling and side effects live in services/AlarmScheduler.
//
// An instant holds its alarms (entities AlarmRecord): each rings `offsetMs` before the
// instant, so it moves with it. One alarm is named by a ring key, "<instant id>|<alarm id>":
// the ringing list, notifications and the Android app's alarms all use it.
import type { AlarmRecord, InstantRecord } from './entities.ts'
import { legacyAlarmId } from './entities.ts'
import type { Names } from './names.ts'
import { formatDuration } from './format.ts'
import { MINUTE, SECOND } from './time.ts'

export interface RingingAlarm {
  instantId: string
  alarmId: string
  /** What the alarm says: "Wake up", "Wake up in 15m". */
  label: string
  /** The instant's time. */
  tsEpochMs: number
  triggeredAt: number
}

/**
 * The name of one alarm, for the ringing list, notifications and the Android app. An alarm
 * from before offset alarms keeps the bare instant id it had, so the Android app's alarms
 * carry over unchanged.
 */
export const ringKey = (instantId: string, alarmId: string) =>
  alarmId === legacyAlarmId(instantId) ? instantId : `${instantId}|${alarmId}`

/** The instant and alarm a ring key names (a bare instant id: the instant's alarm from before offset alarms). */
export function parseRingKey(key: string): { instantId: string; alarmId: string } {
  const k = key.indexOf('|')
  return k < 0 ? { instantId: key, alarmId: legacyAlarmId(key) } : { instantId: key.slice(0, k), alarmId: key.slice(k + 1) }
}

/** When an alarm rings. */
export const ringTime = (inst: InstantRecord, a: AlarmRecord) => inst.tsEpochMs - a.offsetMs

/** An alarm still to ring: not answered, and its time is ahead. */
export const isArmed = (inst: InstantRecord, a: AlarmRecord, now: number) => !a.answered && ringTime(inst, a) > now

export const hasArmedAlarm = (inst: InstantRecord, now: number) => !!inst.alarms?.some(a => isArmed(inst, a, now))

/** Alarms not answered yet (ahead, ringing, or missed). */
export const openAlarms = (inst: InstantRecord) => inst.alarms?.filter(a => !a.answered) ?? []

export const findAlarm = (inst: InstantRecord | undefined, alarmId: string) => inst?.alarms?.find(a => a.id === alarmId)

/**
 * Whether an alarm on the same instant as another (`snoozeOf`) is a snooze you asked for, not a
 * todo's ringing again by itself because nobody answered (store/actions nagElsewhere: the one
 * before was let go, not snoozed).
 */
export function isSnooze(a: AlarmRecord, alarms: readonly AlarmRecord[] = []): boolean {
  if (!a.snoozeOf) return false
  const from = alarms.find(x => x.id === a.snoozeOf)?.answered
  return from !== 'dismissed' && from !== 'chimed'
}

/**
 * "Wake up" for an alarm at its instant; "Wake up in 15m" for a warning before it; "Wake up
 * (snoozed)" for a snooze after it; "Rice, 10m ago" for an alarm set after it. An unnamed instant
 * says its habit, its span or its time (domain/names); at its time, '' for one with only that.
 */
export function alarmLabel(names: Pick<Names, 'known' | 'of'>, inst: InstantRecord, a: AlarmRecord): string {
  if (a.offsetMs === 0) return names.known(inst) ?? ''
  const name = names.of(inst)
  if (a.offsetMs > 0) return `${name} in ${formatDuration(a.offsetMs, { exact: true })}`
  if (a.snoozeOf && !isSnooze(a, inst.alarms)) return name
  return a.snoozeOf ? `${name} (snoozed)` : `${name}, ${formatDuration(-a.offsetMs, { exact: true })} ago`
}

// ---------------------------------------------------------------------------
// Snoozing and skipping. A snooze is another alarm on the same instant, never a new instant.

/**
 * Where snoozing an alarm until `at` lands:
 * - `{ offsetMs }`: a new alarm, that far before its instant (negative: after it).
 * - `{ joins }`: nothing new; the instant's own alarm (that id) still rings and covers it.
 * Snoozes land on whole seconds ("+5:00", not "+5:04.815"), and the instant rules apply to
 * that rounded time, so rounding can never make a second alarm at the instant or move one
 * across it:
 * - A warning (before its instant) that would land past the instant, or within `joinMs` before
 *   it (a moment before the instant's own alarm), lands on the instant: it joins the alarm
 *   already there, or becomes it (offset exactly 0).
 * - A snooze of the alarm at (or after) its instant stays after it: at least a second.
 * `exact` (a typed snooze length): it lands exactly then, past the instant or not; it only
 * joins the instant's alarm when it lands on the very same second.
 */
export type SnoozeLanding = { offsetMs: number; ringTs: number } | { joins: string; ringTs: number }

/** How close before its instant a snoozed warning joins the instant (a tunable overrides it: Settings > Advanced). */
export const SNOOZE_JOIN_MS = 60 * SECOND

export function snoozeLanding(inst: InstantRecord, alarm: AlarmRecord, at: number, joinMs = SNOOZE_JOIN_MS, exact = false): SnoozeLanding {
  const ts = inst.tsEpochMs
  let offsetMs = Math.round((ts - at) / SECOND) * SECOND
  // Any unanswered alarm at the instant covers it: still to ring, ringing, or due (the instant
  // passed while the warning rang, or a snooze from the Android notification replayed late).
  // Never a second alarm at 0: both would ring, a card each.
  const atInstant = () => inst.alarms?.find(a => a.id !== alarm.id && a.offsetMs === 0 && !a.answered)
  if (exact) {
    const there = offsetMs === 0 ? atInstant() : undefined
    return there ? { joins: there.id, ringTs: ts } : { offsetMs, ringTs: ts - offsetMs }
  }
  if (alarm.offsetMs > 0 && offsetMs < Math.max(SECOND, joinMs)) {
    const there = atInstant()
    return there ? { joins: there.id, ringTs: ts } : { offsetMs: 0, ringTs: ts }
  }
  if (alarm.offsetMs <= 0) offsetMs = Math.min(offsetMs, -SECOND)
  return { offsetMs, ringTs: ts - offsetMs }
}

/**
 * An instant's alarms after it moved: an answered alarm (not a snooze) whose ring time is ahead
 * again rings again, and the snoozes that answered it go (it rang too early to count). Others
 * stay as they were. Never two live alarms at one offset: one answered where a live one already
 * is (an alarm added again after it rang, the chip's bell) stays history, and of several answered
 * at one offset only the latest rings again; else both would ring, a card each. Null when nothing
 * changes.
 */
export function rearmAfterMove(inst: InstantRecord, now: number): AlarmRecord[] | null {
  const alarms = inst.alarms ?? []
  const held = new Set(alarms.filter(a => !a.answered && !a.snoozeOf).map(a => a.offsetMs))
  const rearmed = new Set<string>()
  for (const a of [...alarms].reverse()) {
    if (!a.answered || a.snoozeOf || ringTime(inst, a) <= now || held.has(a.offsetMs)) continue
    held.add(a.offsetMs)
    rearmed.add(a.id)
  }
  if (rearmed.size === 0) return null
  const byId = new Map(alarms.map(a => [a.id, a]))
  /** The alarm a snooze chain started from. */
  const root = (a: AlarmRecord) => {
    let r = a
    for (let k = 0; r.snoozeOf && byId.has(r.snoozeOf) && k < alarms.length; k++) r = byId.get(r.snoozeOf)!
    return r
  }
  return alarms.flatMap(a => {
    if (rearmed.has(a.id)) { const { answered: _a, ...rest } = a; void _a; return [rest] }
    return a.snoozeOf && rearmed.has(root(a).id) ? [] : [a]
  })
}

/** How far apart "Add another alarm" places a new alarm from those already set (owner 2026-12-20). */
export const ANOTHER_ALARM_STEP_MS = 5 * MINUTE

/**
 * Where "Add another alarm" (a bell's tools) puts the new one, so no two live alarms ever share a
 * time: the first free step before the instant (at it, then 5m, 10m… before) that still rings
 * ahead, else the first free step after it (5m, 10m… after). A live alarm (not answered) holds its step.
 */
export function nextFreeOffset(inst: InstantRecord, now: number, stepMs = ANOTHER_ALARM_STEP_MS): number {
  const taken = new Set((inst.alarms ?? []).filter(a => !a.answered).map(a => a.offsetMs))
  for (let off = 0; inst.tsEpochMs - off > now; off += stepMs) if (!taken.has(off)) return off
  let off = -stepMs
  while (taken.has(off)) off -= stepMs
  return off
}

/** A warning: an alarm before its instant. */
export const isWarning = (a: AlarmRecord) => a.offsetMs > 0

/** The alarms cancelling covers: every unanswered one. */
export const alarmsToCancel = (inst: InstantRecord) => (inst.alarms ?? []).filter(a => !a.answered)

/** What a ringing alarm's card offers (components/panels/RingingAlarms). */
export interface RingingChoices {
  /** Snooze 5 minutes: shown for a warning only while 5 minutes still lands before its instant. */
  snooze: { ringTs: number } | null
  /** A warning: snooze until its instant starts. */
  untilStart: { ringTs: number } | null
  /** The instant's other alarms still to answer ("Dismiss all" when there are any). */
  others: number
}

export function ringingChoices(inst: InstantRecord, alarm: AlarmRecord, now: number, snoozeMs: number, joinMs = SNOOZE_JOIN_MS): RingingChoices {
  const five = snoozeLanding(inst, alarm, now + snoozeMs, joinMs)
  const warning = isWarning(alarm)
  const lands = !warning || ('offsetMs' in five && five.offsetMs > 0)
  return {
    snooze: lands ? { ringTs: five.ringTs } : null,
    untilStart: warning ? { ringTs: inst.tsEpochMs } : null,
    others: (inst.alarms ?? []).filter(a => a.id !== alarm.id && !a.answered).length,
  }
}

export interface DueAlarm {
  inst: InstantRecord
  alarm: AlarmRecord
}

/**
 * Alarms that should start ringing at `now`: not answered, due, not already ringing (by ring
 * key), and not older than `graceMs` (so long-closed tabs don't ring stale alarms). Using a
 * window instead of an exact match means throttled background timers can't skip an alarm.
 */
export function findDueAlarms(instants: readonly InstantRecord[], now: number, ringingKeys: Set<string>, graceMs: number): DueAlarm[] {
  const out: DueAlarm[] = []
  for (const inst of instants) {
    for (const alarm of inst.alarms ?? []) {
      const at = ringTime(inst, alarm)
      if (!alarm.answered && at <= now && now - at <= graceMs && !ringingKeys.has(ringKey(inst.id, alarm.id))) out.push({ inst, alarm })
    }
  }
  return out
}

export function nextAlarmTime(instants: readonly InstantRecord[], now: number): number | null {
  let best: number | null = null
  for (const inst of instants) {
    for (const a of inst.alarms ?? []) {
      const at = ringTime(inst, a)
      if (!a.answered && at > now && (best === null || at < best)) best = at
    }
  }
  return best
}

/**
 * An alarm still to ring is never hidden: an instant with one can't be hidden. Shows any hidden
 * instant that has one (data from before the rule). Returns the input when it already follows it.
 */
export function syncAlarmVisibility(instants: InstantRecord[], now: number): InstantRecord[] {
  const breaks = (i: InstantRecord) => !!i.hidden && hasArmedAlarm(i, now)
  return instants.some(breaks) ? instants.map(i => (breaks(i) ? { ...i, hidden: false } : i)) : instants
}

const SNOOZE_PREFIX = /^(?:Snooze\s+\d+:\s*)+/i

export function snoozeBaseLabel(label: string): string {
  return label.replace(SNOOZE_PREFIX, '')
}

const LATEST_SNOOZE = /^Snooze\s+(\d+):/i

/** "Snooze 3: Snooze 2: Wake up" → { base: 'Wake up', count: 3 }; null for other labels. */
export function parseSnoozeLabel(label: string): { base: string; count: number } | null {
  const m = LATEST_SNOOZE.exec(label)
  return m ? { base: snoozeBaseLabel(label), count: Number(m[1]) } : null
}

export function snoozeLabel(baseLabel: string, count: number): string {
  return `Snooze ${count}: ${snoozeBaseLabel(baseLabel)}`
}
