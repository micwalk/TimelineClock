// The Alarm button's picker (TLC-3). Pure: reading a typed time, which day it lands on, and
// recently set alarms. Everything it makes is ordinary instants or a series (store/actions setAlarm).
//
// AM/PM mistakes (TLC-7): "7" alone is ambiguous on a 12-hour reading, so the picker takes the
// sooner of 7:00 AM and 7:00 PM, shows which it took ("Tue 7:00 AM · in 7h 34m") and offers the
// other; typing "7p", "7am" or "19" settles it.
import type { Repeat, RepeatEnds } from './series.ts'
import { CLOCK_RE, sanitizeRepeat } from './series.ts'
import { formatTimerLength, parseTimerInput } from './quickCreate.ts'
import { DAY, MINUTE } from './time.ts'
import type { SunEvent } from './sun.ts'
import type { AlarmSound } from './sounds.ts'
import { DEFAULT_FREQUENT_SOUND, DEFAULT_TONE, isSound } from './sounds.ts'
import { dispParts, dispTime } from './zones.ts'

export interface AlarmTime {
  h: number
  m: number
  /** Typed with the time ("7p", "7:30am"); null when not. */
  meridiem: 'am' | 'pm' | null
}

/** A typed alarm time: "7", "730", "7:30", "1730", "7p", "7:30 am". Null when it isn't one. */
export function parseAlarmTime(text: string): AlarmTime | null {
  const t = text.trim().toLowerCase()
  if (!t) return null
  const meridiem = /p/.test(t) ? 'pm' : /a/.test(t) ? 'am' : null
  const body = t.replace(/[apm.\s]/g, '')
  let h: number
  let m: number
  if (body.includes(':')) {
    const [a, b, ...rest] = body.split(':')
    if (rest.length > 0 || !/^\d{1,2}$/.test(a) || !/^\d{2}$/.test(b)) return null
    h = Number(a)
    m = Number(b)
  } else {
    if (!/^\d{1,4}$/.test(body)) return null
    h = Number(body.length <= 2 ? body : body.slice(0, -2))
    m = body.length <= 2 ? 0 : Number(body.slice(-2))
  }
  if (m > 59 || h > 23 || (meridiem && (h < 1 || h > 12))) return null
  return { h, m, meridiem }
}

/**
 * "sunrise" or "sunset" typed for the time (from four letters, "sunr" / "suns"; or "rise" /
 * "set"): the alarm follows the sun (#11). Null when it isn't one.
 */
export function parseSunWord(text: string): SunEvent | null {
  const t = text.trim().toLowerCase()
  if (t === 'rise' || (t.length >= 4 && 'sunrise'.startsWith(t))) return 'sunrise'
  if (t === 'set' || (t.length >= 4 && 'sunset'.startsWith(t))) return 'sunset'
  return null
}

/** A time that could be AM or PM: 1–12 with no AM/PM typed. */
export const isAmbiguous = (t: AlarmTime) => t.meridiem === null && t.h >= 1 && t.h <= 12

/** The hour (0–23): AM/PM as typed, else `pm` for an ambiguous one, else as typed (24-hour). */
export function hour24(t: AlarmTime, pm: boolean): number {
  const usePm = t.meridiem ? t.meridiem === 'pm' : isAmbiguous(t) ? pm : null
  if (usePm === null) return t.h
  return (t.h % 12) + (usePm ? 12 : 0)
}

/** The next time the clock reads h:m after `now`: today, or tomorrow. */
export function nextAt(h24: number, m: number, now: number): number {
  const d = dispParts(now)
  const today = dispTime(d.year, d.month, d.day, h24, m)
  if (today > now) return today
  return dispTime(d.year, d.month, d.day + 1, h24, m)
}

/** h:m on a date ("YYYY-MM-DD") in the display zone. */
export function atOnDate(h24: number, m: number, date: string): number {
  const [y, mo, d] = date.split('-').map(Number)
  return dispTime(y, mo, d, h24, m)
}

/** When a one-off alarm rings: h:m on `date` if one is picked, else the next time today or tomorrow; null once that date's time has passed. */
export function onceAt(h24: number, m: number, now: number, date?: string | null): number | null {
  if (!date) return nextAt(h24, m, now)
  const t = atOnDate(h24, m, date)
  return Number.isFinite(t) && t > now ? t : null
}

/** For an ambiguous time, whether PM comes sooner than AM (on `date`, if picked: whichever is still ahead, AM first). */
export function soonerIsPm(t: AlarmTime, now: number, date?: string | null): boolean {
  const am = onceAt(hour24(t, false), t.m, now, date)
  const pm = onceAt(hour24(t, true), t.m, now, date)
  return pm !== null && (am === null || pm < am)
}

/** "HH:MM" for a 24-hour hour and minute. */
export const clockText = (h24: number, m: number) => `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`

/**
 * One end of quiet hours typed ("2", "10p", "22:00"), "HH:MM" or null: without a or p, the reading that
 * makes them the shorter with `other`, the end already there (2 to 8:00a is 2:00a, 10 to 7:00a is 10:00p).
 */
export function readQuietEnd(text: string, other: string, which: 'from' | 'to'): string | null {
  const t = parseAlarmTime(text)
  if (!t) return null
  const [oh, om] = other.split(':').map(Number)
  const length = (clock: string) => {
    const [h, m] = clock.split(':').map(Number)
    const d = (oh * 60 + om) - (h * 60 + m)
    return (((which === 'from' ? d : -d) + 1439) % 1440) + 1
  }
  const [am, pm] = [clockText(hour24(t, false), t.m), clockText(hour24(t, true), t.m)]
  return length(pm) < length(am) ? pm : am
}

/** Warnings the picker offers (how long before the alarm), unless Settings say otherwise. */
export const WARN_CHOICES_MS = [5, 15, 30, 60].map(m => m * MINUTE)

/** Settings > Alarms: the warnings the picker offers, and what a new alarm starts with. */
export interface AlarmRingDefaults {
  /** Warning lengths offered as chips, ms. */
  choices: number[]
  /** Rings at the time itself to start with. */
  onTime: boolean
  /** Warnings picked to start with, ms (offered too). */
  warnings: number[]
  /** What alarms sound like unless set on their own (domain/sounds). */
  sound: AlarmSound
  /** What a new repeat under an hour apart starts with (domain/sounds defaultSoundFor). */
  frequentSound: AlarmSound
}

export const DEFAULT_RING_DEFAULTS: AlarmRingDefaults = { choices: WARN_CHOICES_MS, onTime: true, warnings: [], sound: DEFAULT_TONE, frequentSound: DEFAULT_FREQUENT_SOUND }

const warningList = (raw: unknown): number[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((w): w is number => typeof w === 'number' && w > 0 && w < DAY))].sort((a, b) => a - b).slice(0, 8) : []

export function sanitizeRingDefaults(raw: unknown): AlarmRingDefaults {
  if (!raw || typeof raw !== 'object') return DEFAULT_RING_DEFAULTS
  const r = raw as Record<string, unknown>
  const warnings = warningList(r.warnings)
  // Starting with no ring at all would make every new alarm need fixing: then it rings on time.
  return {
    choices: Array.isArray(r.choices) ? warningList(r.choices) : WARN_CHOICES_MS,
    onTime: r.onTime !== false || warnings.length === 0,
    warnings,
    sound: isSound(r.sound) ? r.sound : DEFAULT_TONE,
    frequentSound: isSound(r.frequentSound) ? r.frequentSound : DEFAULT_FREQUENT_SOUND,
  }
}

/** "5m, 15m, 1h 30m" read back as lengths (each like a typed warning); null when any part isn't one. */
export function parseWarningList(text: string): number[] | null {
  const parts = text.split(',').map(p => p.trim()).filter(Boolean)
  const out = parts.map(parseWarning)
  return out.every((w): w is number => w !== null) ? warningList(out) : null
}

/** "5m", "1h", "1h 30m". */
export const warnText = (ms: number) => formatTimerLength(ms)

/**
 * A typed offset ("20", "20m", "1h30", "1:30", "−20": that long before; "+20": that long after),
 * under a day, as an alarm offset (before positive, after negative); null when it isn't one.
 */
export function parseWarning(text: string): number | null {
  const m = /^\s*([+\-−]?)\s*(.*)$/.exec(text)!
  const ms = parseTimerInput(m[2])
  if (ms === null || ms <= 0 || ms >= DAY) return null
  return m[1] === '+' ? -ms : ms
}

/** A picker chip for an alarm offset: "−15m" (before), "+10m" (after). */
export const offsetChipText = (offsetMs: number) => (offsetMs > 0 ? `−${warnText(offsetMs)}` : `+${warnText(-offsetMs)}`)

/** Picker chips' order: before (nearest first), then after (nearest first). */
export const offsetChipOrder = (a: number, b: number) => (a > 0 ? a : 2 * DAY - a) - (b > 0 ? b : 2 * DAY - b)

/** The alarms an alarm set from the picker gets, earliest first: warnings before it, the one at its time unless left out, those after. */
export const pickerOffsets = (warnings: readonly number[], onTime: boolean) =>
  [...new Set([...warnings.filter(w => w !== 0), ...(onTime ? [0] : [])])].sort((a, b) => b - a)

// ---------------------------------------------------------------------------
// Recently set alarms: one tap sets the same again.

export interface RecentAlarm {
  /** "HH:MM", 24-hour. */
  time: string
  /** null: once. */
  repeat: Repeat | null
  /** Warnings before it, ms. */
  warnings: number[]
  label: string
  /** False: only the warnings ring, not the time itself. */
  onTime?: false
  /** At sunrise or sunset (then `time` is only roughly when). */
  sun?: SunEvent
  /** Its own sound (absent: the default tone). */
  sound?: AlarmSound
  /** A todo (the Todo switch), with its length if it has one. */
  todo?: { durationMs?: number }
  /** A repeat's Occurrences and Duration (they count from its first one, so they mean the same set again; an Until date doesn't). */
  ends?: RecentEnds
  /** A repeat every N minutes or hours set with no time ("starting now"): set again, it starts now again. */
  startsNow?: true
}

export const MAX_RECENT_ALARMS = 3

const sameRecent = (a: RecentAlarm, b: RecentAlarm) =>
  (a.startsNow ? !!b.startsNow : a.time === b.time && !b.startsNow) && a.label === b.label && a.sun === b.sun && a.sound === b.sound && !a.onTime === !b.onTime && JSON.stringify(a.repeat) === JSON.stringify(b.repeat) && JSON.stringify(a.warnings) === JSON.stringify(b.warnings)
  && JSON.stringify(a.todo ?? null) === JSON.stringify(b.todo ?? null) && JSON.stringify(a.ends ?? null) === JSON.stringify(b.ends ?? null)

/** The Ends options a recent alarm keeps: Occurrences and Duration. */
export type RecentEnds = Pick<RepeatEnds, 'count' | 'lengthMs'>

/** The Ends options that mean the same set again (Occurrences, Duration), or null when there are none. */
export function relativeEnds(e: RepeatEnds): RecentEnds | null {
  const r = { ...(e.count ? { count: e.count } : {}), ...(e.lengthMs ? { lengthMs: e.lengthMs } : {}) }
  return r.count || r.lengthMs ? r : null
}

export function pushRecentAlarm(list: readonly RecentAlarm[], a: RecentAlarm): RecentAlarm[] {
  return [a, ...list.filter(x => !sameRecent(x, a))].slice(0, MAX_RECENT_ALARMS)
}

export function sanitizeRecentAlarms(raw: unknown): RecentAlarm[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((x): RecentAlarm[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    if (typeof r.time !== 'string' || !CLOCK_RE.test(r.time)) return []
    const repeat = r.repeat === null ? null : sanitizeRepeat(r.repeat, typeof r.time === 'string' && CLOCK_RE.test(r.time) ? r.time : undefined)
    if (repeat === null && r.repeat !== null) return []
    const warnings = Array.isArray(r.warnings) ? r.warnings.filter((w): w is number => typeof w === 'number' && w !== 0 && Math.abs(w) < DAY) : []
    const onTime = r.onTime === false && warnings.length > 0 ? { onTime: false as const } : {}
    const sun = r.sun === 'sunrise' || r.sun === 'sunset' ? { sun: r.sun as SunEvent } : {}
    const sound = isSound(r.sound) ? { sound: r.sound } : {}
    const t = r.todo && typeof r.todo === 'object' ? (r.todo as Record<string, unknown>) : null
    const todo = t ? { todo: typeof t.durationMs === 'number' && t.durationMs > 0 && t.durationMs < DAY ? { durationMs: t.durationMs } : {} } : {}
    // `endsFor` (0.12.0 before Ends were combined) was a Duration.
    const e = r.ends && typeof r.ends === 'object' ? (r.ends as Record<string, unknown>) : {}
    const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)
    const kept = repeat ? relativeEnds({ count: pos(e.count) && Math.min(999, Math.round(pos(e.count)!)), lengthMs: pos(e.lengthMs) ?? pos(r.endsFor) }) : null
    const endsFor = kept ? { ends: kept } : {}
    const startsNow = repeat?.kind === 'minutes' && r.startsNow === true ? { startsNow: true as const } : {}
    return [{ time: r.time, repeat, warnings, label: typeof r.label === 'string' ? r.label : '', ...onTime, ...sun, ...sound, ...todo, ...endsFor, ...startsNow }]
  }).slice(0, MAX_RECENT_ALARMS)
}
