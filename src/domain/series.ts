// Repeating alarm series (TLC-2): a group whose members are made from a rule. Pure.
//
// A series keeps a rule (a wall-clock time and which days), a template of alarms, and the dates
// it runs over. Its occurrences are ordinary instants (seriesId + occurrence date), made 14 days
// ahead (planOccurrences; the Android app gets their alarms that far ahead), so bells, snoozes,
// the Android app's alarms, the Agenda and navigation all work on them unchanged, and the future
// never fills up. Further ahead they are only computed, for the timeline (virtualOccurrences).
// Occurrences that pass stay as history. A rule change updates the untouched ones ahead in place
// (refreshOccurrence). Editing one occurrence edits that instant (it is marked seriesEdited, so
// rule changes leave it alone); "apply to all future" folds it back into the rule. Deleting one
// occurrence skips its date; deleting it and all later ones ends the series.
//
// Wall-clock time in a zone (#9): a series keeps the zone it was made in (`zone`, an IANA zone):
// "07:00" made in Los Angeles is 7:00 in Los Angeles wherever the phone is (10:00 in New York).
// Or `zone: 'local'` ("wherever I am"): 7:00 on the clock of the app's current zone (the zone the
// timeline reads in: domain/zones displayZone), planned again whenever that changes, by arrival or
// picked (services/zoneWatch → store/actions refreshLocalSeries). Across DST, 7:00 stays 7:00 (a time a jump
// skips lands an hour later, as Date puts it). Dates ("YYYY-MM-DD") are dates in the series' zone.
//
// Sun times (#11): a series with a `sun` anchor runs at each day's sunrise or sunset at a place
// instead of a clock time (`time` then only remembers roughly when, for sorting). Its occurrences
// carry the anchor too; a day the sun doesn't rise or set (polar) has none.
import type { InstantRecord } from './entities.ts'
import { readOwnName } from './entities.ts'
import type { AlarmSound } from './sounds.ts'
import { isSound } from './sounds.ts'
import type { SunAnchor } from './sunEvents.ts'
import { isAtSun, sanitizeSunAnchor } from './sunEvents.ts'
import { sunEventOnDay } from './sun.ts'
import { DAY, HOUR, MINUTE } from './time.ts'
import { formatDurationShort } from './format.ts'
import { displayZone, isValidZone, wallParts, wallToEpoch } from './zones.ts'
import { sanitizeTag } from './habits.ts'
import type { TodoRecord } from './todos.ts'
import type { GapChoice } from './choices.ts'
import { choiceIn, cleanGaps } from './choices.ts'

/**
 * Which days a series runs on:
 * - weekly: days of the week (0 = Sunday), every week, or every N weeks (alternating: 2);
 * - interval: every N days;
 * - monthly: on a day of the month (1–31; a shorter month's last day stands in), every N months;
 * - yearly: on a date (month 1–12 and day; Feb 29 is Feb 28 in other years), every N years.
 * `day` and `month` default to those of the series' first date (`from`). An every-N cadence counts
 * from `anchor` (a date it runs on), else from `from`, so a cadence changed on an occurrence keeps
 * that occurrence (owner 2026-12-03).
 */
export type Repeat =
  | { kind: 'weekly'; days: number[]; every?: number; anchor?: string }
  | { kind: 'interval'; every: number; anchor?: string }
  | { kind: 'monthly'; day?: number; every?: number; anchor?: string }
  | { kind: 'yearly'; month?: number; day?: number; every?: number; anchor?: string }
  | MinutesRepeat

/**
 * Every N minutes (hours are stored as minutes: 2 h = 120), 1–1440: a beat from the first one
 * (`from` at `time`), in elapsed time (every 20 minutes is every 20 real minutes, across midnight
 * and clock changes).
 * - `quiet` (owner 2026-12-24: say when not, rather than when): hours of the day none is due in. One
 *   that would be waits until they end, and the beat goes on from there: every 3 hours, quiet
 *   2:00a–8:00a, is 8a, 11a … 11p, 2a, 8a. Their two ends are not quiet themselves. A list, so more
 *   than one can be kept (the picker sets one).
 * - `days` (0 = Sunday; absent = every day): the others' are left out, the beat going on. The hours
 *   after midnight before the quiet ones belong to the evening before (beatDay).
 * Its occurrences are keyed by slot ("YYYY-MM-DDTHH:MM"), not by date (slotKey).
 */
export interface MinutesRepeat { kind: 'minutes'; every: number; quiet?: QuietHours[]; days?: number[] }

/** Hours of the day with no occurrences, "HH:MM" to "HH:MM" on the series' clock, over midnight when `to` is the earlier. */
export interface QuietHours { from: string; to: string }

/** Kinds of repeat and the most of their unit an every-N cadence takes. */
export const REPEAT_MAX_EVERY = { interval: 365, weekly: 52, monthly: 120, yearly: 100, minutes: 1440 } as const

/** The Repeat picker's minute stepper stops: getting to 20 in one-minute steps would take too many taps. */
export const MINUTE_STEPS = [1, 2, 5, 10, 15, 20, 30, 45] as const

/** The minute count after a − or + from `n` (past 45 it becomes an hour: 60). */
export function stepMinutes(n: number, dir: 1 | -1): number {
  if (dir > 0) return MINUTE_STEPS.find(s => s > n) ?? 60
  return [...MINUTE_STEPS].reverse().find(s => s < n) ?? 1
}

/** Whether a repeat runs more than once a day (every N minutes or hours). */
export const isMinutesRepeat = (r: Repeat | null | undefined): r is MinutesRepeat => r?.kind === 'minutes'

/** "Starting now" (no time given, a repeat every N minutes or hours): the first one is now plus the interval, on the minute, out of its quiet hours; null for other repeats. */
export const startNowTs = (repeat: Repeat | null, now: number, zone?: string): number | null =>
  isMinutesRepeat(repeat) ? holdQuiet(repeat, Math.ceil((now + repeat.every * MINUTE) / MINUTE) * MINUTE, zone) : null

export interface SeriesRecord {
  id: string
  /** Groups to come (TLC-9: hand-picked sets, TLC-6: sunrise and sunset) share this record shape. */
  kind: 'series'
  /** The name typed for it, '' when none (stored as `label`). What to call it: domain/names. */
  ownName: string
  /** Wall-clock time in `zone`, "HH:MM" (with `sun`, only roughly when). */
  time: string
  /**
   * Whose clock `time` is on: an IANA zone (fixed; by default the zone it was made in), or
   * 'local' (wherever I am: the app's current zone). Stored series without one get the phone's zone when loaded
   * (sanitizeGroups), so they keep the zone they were made in.
   */
  zone?: string
  /** Runs at each day's sunrise or sunset at a place, not at `time`. */
  sun?: SunAnchor
  repeat: Repeat
  /** The alarms every occurrence gets: how long before it each rings (0 = at it). */
  alarms: number[]
  /** What they sound like (domain/sounds); absent: the default tone. */
  sound?: AlarmSound
  /** First date ("YYYY-MM-DD", local). */
  from: string
  /** Last date, inclusive (the series was ended there). */
  until?: string
  /**
   * Last moment, inclusive (epoch ms): no occurrence after it ("after 12 times", "for 4h", "until
   * Dec 12 4:00p"). With or without `until`.
   */
  untilTs?: number
  /** First moment, inclusive (epoch ms): none before it (minutes repeats split before quiet hours, 0.16.0, may have one). */
  fromTs?: number
  /**
   * What its Ends options said, kept when Occurrences or Duration were ticked (they count from
   * `since`): `until`/`untilTs` above are the end they make, worked out again when its rule changes
   * (`recountEnds`). Counted from done, Occurrences makes no end moment (how long they take depends
   * on what is done): the ones made are counted (`chainOf` `left`). Gone once it is ended outright (ended, deleted from an occurrence on, split).
   */
  endsBy?: EndsBy
  /** Occurrences deleted on their own: their keys (dates; slots for a minutes repeat). */
  skips?: string[]
  /** Paused: no new occurrences are made, and those ahead are removed. */
  paused?: boolean
  /** The group its occurrences are in (domain/collections); absent = Default. */
  collectionId?: string
  /** A repeating todo (domain/todos): each occurrence made gets a todo record of its own, with this length. */
  todo?: SeriesTodo
  /**
   * Its habit (docs/prd_habits.md): one emoji for every occurrence, past and ahead (owner
   * 2026-12-14: a series never has different emoji per occurrence). A repeating todo keeps it in
   * `todo.tag` instead (its ✓s count, not its plans).
   */
  tag?: string
}

/**
 * A repeating todo's template. `after`, when its next one comes (owner 2026-12-12): absent, on the
 * schedule, whether or not the last was done (taking the bins out every Tuesday); 'done', one
 * step after the last was done or dropped (an air filter every 3 months): only one at a time,
 * made when the last closes (`restartAfterDone`), none planned ahead.
 */
export interface SeriesTodo {
  durationMs?: number
  after?: 'done'
  /** Each one made gets this tag (domain/habits). */
  tag?: string
  /**
   * After done: what may have been done, each with its own gap to the next (domain/choices;
   * docs/prd_reminders.md §2.2). The one a ✓'s name says is used; none: the repeat's own.
   */
  gaps?: GapChoice[]
  /** How long its Snooze is, minutes (owner 2026-12-27); absent: the usual (`SNOOZE_MINUTES`). */
  snoozeMin?: number
  /** Not answered, it snoozes itself: rings again that much later, until done, started or skipped (domain/reminders nagAt). */
  autoSnooze?: true
}

/** The usual snooze, minutes. */
export const SNOOZE_MINUTES = 5
/** The least and most minutes of a repeating todo's own (`SeriesTodo.snoozeMin`). */
export const SNOOZE_LEAST = 5
export const SNOOZE_MOST = 240

type MaybeSeries = Pick<SeriesRecord, 'todo'> | undefined
/** How long a repeat's Snooze is, minutes: its own, else the usual. */
export const snoozeMinOf = (s: MaybeSeries): number => s?.todo?.snoozeMin ?? SNOOZE_MINUTES
/** How long after an unanswered one it rings again by itself, minutes; none when it doesn't. */
export const autoSnoozeMin = (s: MaybeSeries): number | undefined => (s?.todo?.autoSnooze ? snoozeMinOf(s) : undefined)

/** A repeating todo whose next one is counted from when the last was done (none planned ahead). */
export const nextAfterDone = (s: Pick<SeriesRecord, 'todo'>): boolean => s.todo?.after === 'done'

export type GroupRecord = SeriesRecord

const randomId = () => Math.random().toString(36).slice(2, 11)
export const newGroupId = () => `g_${randomId()}`

// ---------------------------------------------------------------------------
// Dates and times (in a zone; the app's current one, the timeline's, when none is given)

const pad2 = (n: number) => String(n).padStart(2, '0')

/** A series' `zone` meaning "wherever I am": the app's current zone (the timeline's). */
export const LOCAL_ZONE = 'local'

/** The zone a series' clock is read in: its fixed zone, or undefined for the app's current one ('local'). */
export const seriesZone = (s: Pick<SeriesRecord, 'zone'>): string | undefined => (s.zone && s.zone !== LOCAL_ZONE ? s.zone : undefined)

/** A time's date in `zone` (the app's current one when omitted), "YYYY-MM-DD". */
export function dateKey(ts: number, zone?: string): string {
  const p = wallParts(ts, zone)
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
}

const parseKey = (key: string): [number, number, number] => key.split('-').map(Number) as [number, number, number]

/** A date's key from calendar fields that may overflow (day 0, day 32). */
const keyOfUtc = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`
}

/** The date after `key`. */
export function nextDateKey(key: string): string {
  const [y, m, d] = parseKey(key)
  return keyOfUtc(y, m, d + 1)
}

/** The date before `key`. */
export function prevDateKey(key: string): string {
  const [y, m, d] = parseKey(key)
  return keyOfUtc(y, m, d - 1)
}

/** Whole days from `a` to `b` (calendar days, DST-proof). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parseKey(a)
  const [by, bm, bd] = parseKey(b)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY)
}

/** A time's wall-clock time in `zone` (the app's current one when omitted), "HH:MM". */
export function clockKey(ts: number, zone?: string): string {
  const p = wallParts(ts, zone)
  return `${pad2(p.hour)}:${pad2(p.minute)}`
}

/**
 * When a series' occurrence `key` is: a date's at the series' time (NaN for a sun time on a day
 * without one), or a minutes repeat's slot (NaN when it isn't on its beat).
 */
export function occurrenceTs(s: Pick<SeriesRecord, 'time' | 'sun' | 'zone'> & Partial<Pick<SeriesRecord, 'repeat' | 'from' | 'fromTs'>>, key: string): number {
  const [y, m, d] = parseKey(key.slice(0, 10))
  const zone = seriesZone(s)
  if (isSlotKey(key)) {
    const [hh, mm] = key.slice(11, 16).split(/[:~]/).map(Number)
    const wall = wallToEpoch(y, m, d, hh, mm, 0, 0, zone)
    if (s.repeat?.kind !== 'minutes' || !s.from) return wall
    // The moment on its beat with this key (a wall time that comes round twice: "~").
    const beat = { time: s.time, zone: s.zone, from: s.from, fromTs: s.fromTs }
    for (const dt of [0, -HOUR, HOUR, -HOUR / 2, HOUR / 2]) {
      const t = wall + dt
      if (slotKey(t, zone) === key && onBeat(beat, s.repeat, t)) return t
    }
    return NaN
  }
  if (s.sun) return sunEventOnDay(wallToEpoch(y, m, d, 12, 0, 0, 0, zone), s.sun, s.sun.event, zone) ?? NaN
  const [hh, mm] = s.time.split(':').map(Number)
  return wallToEpoch(y, m, d, hh, mm, 0, 0, zone)
}

/** A sun time exists on `date` (the sun rises or sets); a clock time always does. */
const hasTime = (s: SeriesRecord, date: string) => !s.sun || Number.isFinite(occurrenceTs(s, date))

// ---------------------------------------------------------------------------
// Slots: a minutes repeat's occurrences

/** An occurrence key with a time of day: a minutes repeat's slot ("YYYY-MM-DDTHH:MM", "…THH~MM"). */
export const isSlotKey = (key: string) => key.length > 10 && key[10] === 'T'

/** The date an occurrence key is on ("YYYY-MM-DD"). */
export const occurrenceDate = (key: string) => key.slice(0, 10)

/**
 * A slot's key: its wall date and time in `zone` ("2026-12-10T14:20"). The second time a wall time
 * comes round (the hour the clocks go back) reads "01~20": "~" sorts after ":", so keys stay unique
 * and sort in time order (every "01:xx" of the first pass, then "01~xx", then "02:00").
 */
export function slotKey(ts: number, zone?: string): string {
  const wall = (t: number) => `${dateKey(t, zone)}T${clockKey(t, zone)}`
  const key = wall(ts)
  return [HOUR, HOUR / 2].some(dt => wall(ts - dt) === key) ? `${key.slice(0, 13)}~${key.slice(14)}` : key
}

/** Minutes since midnight of "HH:MM". */
export const minutesOfDay = (clock: string) => { const [h, m] = clock.split(':').map(Number); return h * 60 + m }

type Beat = Pick<SeriesRecord, 'time' | 'zone' | 'from' | 'fromTs'>

/** A minutes repeat's first moment: its first date at its time; the second time the clock reads it (the hour the clocks go back), when its `fromTs` says so. */
export function firstSlotTs(s: Beat): number {
  const [y, m, d] = parseKey(s.from)
  const [hh, mm] = s.time.split(':').map(Number)
  const zone = seriesZone(s)
  const ts = wallToEpoch(y, m, d, hh, mm, 0, 0, zone)
  const again = s.fromTs !== undefined && [HOUR, HOUR / 2].some(dt => s.fromTs === ts + dt) && dateKey(s.fromTs, zone) === s.from && clockKey(s.fromTs, zone) === s.time
  return again ? s.fromTs! : ts
}

/** Quiet hours as moments over [from, to] (a day more either side), joined where they overlap. */
export function quietWindows(quiet: readonly QuietHours[], from: number, to: number, zone?: string): { start: number; end: number }[] {
  const at = (date: string, clock: string) => {
    const [y, m, d] = parseKey(date)
    const [hh, mm] = clock.split(':').map(Number)
    return wallToEpoch(y, m, d, hh, mm, 0, 0, zone)
  }
  const all: { start: number; end: number }[] = []
  const last = addDaysToKey(dateKey(to, zone), 2)
  for (let date = addDaysToKey(dateKey(from, zone), -2); date <= last; date = nextDateKey(date)) {
    for (const q of quiet) {
      const span = { start: at(date, q.from), end: at(minutesOfDay(q.to) <= minutesOfDay(q.from) ? nextDateKey(date) : date, q.to) }
      if (span.end > span.start) all.push(span)
    }
  }
  const out: { start: number; end: number }[] = []
  for (const x of all.sort((a, b) => a.start - b.start)) {
    const before = out.at(-1)
    if (before && x.start < before.end) before.end = Math.max(before.end, x.end)
    else out.push(x)
  }
  return out
}

/** Its quiet hours around a time, a few days loaded at once. */
function quietClock(quiet: readonly QuietHours[], zone: string | undefined) {
  let lo = 1
  let hi = 0
  let spans: { start: number; end: number }[] = []
  const load = (ts: number) => {
    if (ts >= lo && ts <= hi) return
    lo = ts
    hi = ts + DAY
    spans = quietWindows(quiet, lo, hi, zone)
  }
  return {
    /** `ts`, or the end of the quiet hours it falls in. */
    hold: (ts: number): number => { load(ts); return spans.find(q => q.start < ts && ts < q.end)?.end ?? ts },
    /** When the next quiet hours after `ts` begin. */
    nextStart: (ts: number): number => { load(ts); return spans.find(q => q.start >= ts)?.start ?? Infinity },
    /** The latest end of quiet hours up to `ts` that began at `since` or later and last `min` at least. */
    opening: (ts: number, since: number, min: number): number | undefined => { load(ts); return spans.filter(q => q.end <= ts && q.start >= since && q.end - q.start >= min).at(-1)?.end },
  }
}

/** `ts`, or, in a minutes repeat's quiet hours, when they end. */
export const holdQuiet = (r: MinutesRepeat, ts: number, zone?: string): number => (r.quiet?.length ? quietClock(r.quiet, zone).hold(ts) : ts)

/** Places on beats that have to be walked (an interval longer than the quiet hours), one a week, so each is walked once. */
const walked = new Map<string, number[]>()
const WALK_MARK_MS = 7 * DAY

/**
 * A minutes repeat's beat after `after`: its first one, then every N minutes, one due in quiet hours
 * waiting until they end. The first is where it was put, in quiet hours or not. It never walks from
 * its start: without quiet hours the beat is arithmetic; with some at least as long as the interval, one
 * is always held in them, so it goes on from when they last ended; else it skips a day at a time, from
 * the last place it was this far (`walked`).
 */
function* beatAfter(s: Beat, r: MinutesRepeat, after: number): Generator<number, never> {
  const first = firstSlotTs(s)
  const step = Math.max(1, r.every) * MINUTE
  if (!r.quiet?.length) for (let k = Math.max(0, Math.floor((after - first) / step) + 1); ; k++) yield first + k * step
  const q = quietClock(r.quiet, seriesZone(s))
  const opening = after > first ? q.opening(after, first, step) : undefined
  let t = opening ?? first
  let marks: number[] | undefined
  if (opening === undefined && after - first > WALK_MARK_MS) {
    const key = `${first}|${step}|${seriesZone(s) ?? displayZone()}|${r.quiet.map(x => `${x.from}-${x.to}`).join()}`
    marks = walked.get(key)
    if (!marks) { if (walked.size > 50) walked.clear(); walked.set(key, marks = [first]) }
    for (let k = marks.length - 1; k >= 0; k--) if (marks[k] <= after) { t = marks[k]; break }
  }
  while (t <= after) {
    if (marks && t - marks[marks.length - 1] >= WALK_MARK_MS) marks.push(t)
    const next = q.hold(t + step)
    t = next !== t + step ? next : Math.max(next, t + Math.floor((Math.min(after, q.nextStart(t)) - t) / step) * step)
  }
  for (;;) { yield t; t = q.hold(t + step) }
}

/** Whether `ts` is on a minutes repeat's beat. */
const onBeat = (s: Beat, r: MinutesRepeat, ts: number) => beatAfter(s, r, ts - 1).next().value === ts

/**
 * How far back the beat that runs through `ts` goes without changing: whole steps back to `since`, or
 * to the end of the quiet hours before it.
 */
export function beatStart(r: MinutesRepeat, ts: number, since: number, zone?: string): number {
  const step = Math.max(1, r.every) * MINUTE
  const q = r.quiet?.length ? quietClock(r.quiet, zone) : null
  const from = q && q.hold(ts) !== ts ? ts : Math.max(since, q?.opening(ts, -Infinity, 0) ?? -Infinity)
  return ts - Math.max(0, Math.floor((ts - from) / step)) * step
}

/**
 * Whether a minutes repeat runs on the day `ts` is in (its `days`). A day goes from the end of its quiet
 * hours in the morning, if it has any, to the next morning's: with quiet 2:00a–8:00a, Friday's last one
 * may be at 1:00a on Saturday.
 */
function beatDay(r: MinutesRepeat, ts: number, zone: string | undefined): boolean {
  if (!r.days || r.days.length === 0) return true
  const starts = (r.quiet ?? []).map(q => minutesOfDay(q.to)).filter(m => m <= 12 * 60)
  const date = dateKey(ts, zone)
  const early = starts.length > 0 && minutesOfDay(clockKey(ts, zone)) < Math.min(...starts)
  return r.days.includes(weekdayOf(early ? prevDateKey(date) : date))
}

const weekdayOf = (date: string) => { const [y, m, d] = parseKey(date); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() }

/** Whether slot `key` is one of a minutes repeat's occurrences (its rule, dates, skips and end). */
function slotOccurs(s: SeriesRecord, r: MinutesRepeat, key: string): boolean {
  if (!isSlotKey(key)) return false
  const date = occurrenceDate(key)
  if (date < s.from || (s.until && date > s.until) || s.skips?.includes(key)) return false
  const ts = occurrenceTs(s, key)
  if (!Number.isFinite(ts) || (s.untilTs !== undefined && ts > s.untilTs) || (s.fromTs !== undefined && ts < s.fromTs)) return false
  return beatDay(r, ts, seriesZone(s))
}

/** Days in a month (`month` 1–12; 13 is next January). */
const daysIn = (year: number, month: number) => new Date(year, month, 0, 12).getDate()
const keyOf = (y: number, m: number, d: number) => dateKey(new Date(y, m - 1, d, 12).getTime())
/** A whole number in phase: `n` a multiple of `every` (negative too). */
const inPhase = (n: number, every: number | undefined) => !every || every <= 1 || ((n % every) + every) % every === 0
/** Monday of `date`'s week, as a date. */
const mondayOf = (date: string) => {
  const [y, m, d] = parseKey(date)
  const day = new Date(y, m - 1, d, 12).getDay()
  return keyOf(y, m, d - ((day + 6) % 7))
}

/** The day of the month a monthly repeat runs on in `year`/`month` (clamped to the month), or a yearly one's date in `year`. */
function monthlyDay(r: { day?: number }, from: string, year: number, month: number): number {
  return Math.min(r.day ?? parseKey(from)[2], daysIn(year, month))
}
function yearlyDate(r: { month?: number; day?: number }, from: string, year: number): [number, number] {
  const [, fm, fd] = parseKey(from)
  const month = r.month ?? fm
  return [month, Math.min(r.day ?? fd, daysIn(year, month))]
}

/** Whether the rule alone (not its dates or skips) runs on `date`. */
export function repeatOn(r: Repeat, from: string, date: string): boolean {
  if (r.kind === 'minutes') return !r.days || r.days.length === 0 || r.days.includes(weekdayOf(date))
  const anchor = r.anchor ?? from
  const [y, m, d] = parseKey(date)
  switch (r.kind) {
    case 'interval': return inPhase(daysBetween(anchor, date), Math.max(1, r.every))
    case 'weekly': return r.days.includes(new Date(y, m - 1, d, 12).getDay()) && inPhase(daysBetween(mondayOf(anchor), mondayOf(date)) / 7, r.every)
    case 'monthly': {
      const [ay, am] = parseKey(anchor)
      return d === monthlyDay(r, from, y, m) && inPhase((y - ay) * 12 + (m - am), r.every)
    }
    case 'yearly': {
      const [mm, dd] = yearlyDate(r, from, y)
      return m === mm && d === dd && inPhase(y - parseKey(anchor)[0], r.every)
    }
  }
}

/**
 * Whether the series has occurrence `key`: a date it runs on (inside its dates, not skipped, on
 * its days, not after its end), or, for a minutes repeat, one of its slots.
 */
export function occursOn(s: SeriesRecord, key: string): boolean {
  if (s.repeat.kind === 'minutes') return slotOccurs(s, s.repeat, key)
  if (isSlotKey(key)) return false
  const date = key
  if (date < s.from || (s.until && date > s.until) || s.skips?.includes(date)) return false
  if (!(repeatOn(s.repeat, s.from, date) && hasTime(s, date))) return false
  return s.untilTs === undefined || occurrenceTs(s, date) <= s.untilTs
}

/**
 * The next date after `date` the series might run on: the next day, but for a monthly or yearly
 * repeat the next of its days (so looking months or years ahead doesn't walk every day).
 */
export function nextCandidate(s: Pick<SeriesRecord, 'repeat' | 'from'>, date: string): string {
  const r = s.repeat
  const [y, m, d] = parseKey(date)
  if (r.kind === 'monthly') {
    const here = monthlyDay(r, s.from, y, m)
    if (d < here) return keyOf(y, m, here)
    const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1]
    return keyOf(ny, nm, monthlyDay(r, s.from, ny, nm))
  }
  if (r.kind === 'yearly') {
    const [mm, dd] = yearlyDate(r, s.from, y)
    const here = keyOf(y, mm, dd)
    if (here > date) return here
    const [nm, nd] = yearlyDate(r, s.from, y + 1)
    return keyOf(y + 1, nm, nd)
  }
  return nextDateKey(date)
}

/**
 * The first date whose occurrence may still be ahead of `now`: today, or for a sun time the day
 * before (a sunset at the place can fall after midnight here).
 */
function firstDateAhead(s: SeriesRecord, now: number): string {
  const today = dateKey(now, seriesZone(s))
  const d = s.sun ? prevDateKey(today) : today
  return d < s.from ? s.from : d
}

/** Days looked through when nothing bounds a search ahead (a little over a year of a daily one). */
const MAX_DAYS_AHEAD = 400

/**
 * Each occurrence of `s` with `from` < ts ≤ `to`, soonest first (key and time; keys are dates, or
 * slots for a minutes repeat), at most `max`. Honours its dates, `untilTs`, skips and pause. With
 * `to` = Infinity a day-based repeat looks 400 days ahead, and a minutes one goes on: take what
 * you need (it jumps to its first slot after `from`: beatAfter).
 */
export function* occurrencesBetween(s: SeriesRecord, from: number, to: number, max = Infinity): Generator<{ key: string; ts: number }> {
  if (s.paused || max <= 0) return
  let n = 0
  const r = s.repeat
  const zone = seriesZone(s)
  if (r.kind === 'minutes') {
    for (const ts of beatAfter(s, r, from)) {
      if (ts > to || (s.untilTs !== undefined && ts > s.untilTs)) return
      const key = slotKey(ts, zone)
      if (s.until && occurrenceDate(key) > s.until) return
      if (s.skips?.includes(key) || (s.fromTs !== undefined && ts < s.fromTs) || !beatDay(r, ts, zone)) continue
      yield { key, ts }
      if (++n >= max) return
    }
  }
  const last = Number.isFinite(to) ? dateKey(to, zone) : null
  let date = firstDateAhead(s, from)
  for (let k = 0; last ? date <= last : k < MAX_DAYS_AHEAD; k++, date = nextCandidate(s, date)) {
    if (s.until && date > s.until) return
    if (!occursOn(s, date)) continue
    const ts = occurrenceTs(s, date)
    if (ts <= from || ts > to) continue
    yield { key: date, ts }
    if (++n >= max) return
  }
}

/**
 * A repeat counted again from `doneTs` (a repeating todo done or dropped then, after done): its
 * next one is one step on, every N minutes from that moment, else N days, weeks, months or years
 * from that date at its time of day (a weekly one on several days, as daily and weekdays are, on the
 * next of them; on one day, the first of it a week on or later; a monthly or yearly one on that date's day, a short month's last day standing in), its cadence counting from
 * there. Its occurrences before then are history and keep their keys.
 */
export function restartAfterDone(s: SeriesRecord, doneTs: number): SeriesRecord {
  const zone = seriesZone(s)
  const r = s.repeat
  const { fromTs: _f, ...rest } = s
  void _f
  if (r.kind === 'minutes') {
    // Its beat starts there, on the nearest minute (done at 8:50:10, two minutes on is 8:52; Repeats.java
    // rounds the same), or when the quiet hours it falls in end.
    const ts = holdQuiet(r, Math.round((doneTs + Math.max(1, r.every) * MINUTE) / MINUTE) * MINUTE, zone)
    const next = { ...rest, from: dateKey(ts, zone), time: clockKey(ts, zone) }
    // In the hour the clocks go back to, its time comes round twice: this is the second.
    return firstSlotTs(next) === ts ? next : { ...next, fromTs: ts }
  }
  const [y, m, d] = parseKey(dateKey(doneTs, zone))
  const n = repeatEvery(r)
  const phase = (date: string) => (n > 1 ? { every: n, anchor: date } : {})
  switch (r.kind) {
    case 'interval': { const date = keyOfUtc(y, m, d + n); return { ...rest, from: date, repeat: { kind: 'interval', every: r.every } } }
    case 'weekly': {
      // Several days: the next of them, the rest of this week's first, then `every` weeks on.
      if (r.days.length > 1) return { ...rest, from: keyOfUtc(y, m, d + 1), repeat: { kind: 'weekly', days: r.days, ...phase(keyOfUtc(y, m, d)) } }
      const date = keyOfUtc(y, m, d + 7 * n)
      return { ...rest, from: date, repeat: { kind: 'weekly', days: r.days, ...phase(date) } }
    }
    case 'monthly': {
      const [ty, tm] = parseKey(keyOfUtc(y, m + n, 1))
      const date = keyOfUtc(ty, tm, Math.min(d, daysIn(ty, tm)))
      return { ...rest, from: date, repeat: { kind: 'monthly', day: d, ...phase(date) } }
    }
    case 'yearly': {
      const date = keyOfUtc(y + n, m, Math.min(d, daysIn(y + n, m)))
      return { ...rest, from: date, repeat: { kind: 'yearly', month: m, day: d, ...phase(date) } }
    }
  }
}

/**
 * An interval repeat (every N minutes, hours or days: the repeat picker's Interval), not one on
 * the calendar. Moving one of its occurrences moves the later ones too by default (owner 2026-12-12).
 */
export const isIntervalRepeat = (r: Repeat): boolean => r.kind === 'minutes' || r.kind === 'interval'

/** The series' next occurrence after `now` (searching a little over a year), or null. `date` is its key (a date, or a minutes repeat's slot). */
export function nextOccurrence(s: SeriesRecord, now: number): { date: string; ts: number } | null {
  for (const o of occurrencesBetween(s, now, Infinity, 1)) return { date: o.key, ts: o.ts }
  return null
}

// ---------------------------------------------------------------------------
// Occurrences as instants

/** An occurrence: an instant made by a series. */
export const isOccurrence = (i: InstantRecord): i is InstantRecord & { seriesId: string; occurrence: string } => !!i.seriesId && !!i.occurrence

/** How far ahead occurrences are made (stored): as far as the Android app gets alarms ahead of time. */
export const OCCURRENCE_HORIZON_MS = 14 * DAY

/** Most occurrences computed for the timeline at once, per series (a year of a daily one, zoomed right out). */
export const MAX_VIRTUAL_OCCURRENCES = 400

/** A computed occurrence's id: "v:<series>@<key>" (a date, or a minutes repeat's slot). */
export const virtualId = (seriesId: string, date: string) => `v:${seriesId}@${date}`

/** An occurrence's key: a date ("YYYY-MM-DD") or a minutes repeat's slot ("YYYY-MM-DDTHH:MM", a repeated wall time "THH~MM"). */
export const OCCURRENCE_KEY = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3])[:~][0-5]\d)?$/

/** The series and occurrence key (`date`) a computed occurrence's id names (one ending in "~" where a stored one has that id), or null. */
export function parseVirtualId(id: string): { seriesId: string; date: string } | null {
  const m = /^v:(.+)@(\d{4}-\d{2}-\d{2}(?:T\d{2}[:~]\d{2})?)~*$/.exec(id)
  return m ? { seriesId: m[1], date: m[2] } : null
}

/**
 * Occurrences between `from` and `to` that aren't stored (past the horizon), computed for the
 * timeline: for each running series, every date it runs on whose occurrence is still ahead of
 * `now` and has no instant yet. Shown only (`virtual`); never stored unless tapped.
 */
export function virtualOccurrences(groups: readonly GroupRecord[], instants: readonly InstantRecord[], now: number, from: number, to: number, todos: readonly TodoRecord[] = []): InstantRecord[] {
  const have = new Set(instants.filter(isOccurrence).map(i => `${i.seriesId}@${i.occurrence}`))
  const ids = new Map(instants.map(i => [i.id, i]))
  const out: InstantRecord[] = []
  for (const s of groups) {
    if (s.kind !== 'series' || s.paused) continue
    const chain = nextAfterDone(s) ? chainOf(s, instants, todos) : null
    // After done with nothing made yet (or none left to make): nothing to count from.
    if (nextAfterDone(s) && (!chain || chain.left <= 0)) continue
    const most = Math.min(chain?.left ?? Infinity, MAX_VIRTUAL_OCCURRENCES)
    const start = out.length
    // Ahead of now, and from `from` on (inclusive); after done, past the one to do.
    const after = Math.max(now, from - 1)
    for (const { key: date, ts } of chain ? forecasts(s, chain, after, to, now) : occurrencesBetween(s, after, to)) {
      if (out.length - start >= most) break
      // After done, the walk knows which are taken: one that left its slot (the next one, moved a gap
      // sooner; one done before its time) leaves it free, as it is once that is done (actions makeNext).
      if (!chain && have.has(`${s.id}@${date}`)) continue
      let id = virtualId(s.id, date)
      // A stored one keeps the id it had as a virtual one: after done, that one may be somewhere else now.
      while (chain && ids.has(id) && !ids.get(id)!.virtual) id += '~'
      if (ids.has(id)) continue
      out.push({
        id,
        tsEpochMs: ts,
        ownName: s.ownName,
        ...(s.alarms.length > 0 ? { alarms: s.alarms.map((offsetMs, k) => ({ id: `${id}#${k}`, offsetMs, ...soundPart(s) })) } : {}),
        seriesId: s.id,
        occurrence: date,
        ...(s.sun ? { sun: s.sun } : {}),
        ...tagPart(s),
        virtual: true,
      })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// After done, ahead (docs/prd_reminders.md §2.3): the next one, and those after it as if each is
// done on time, with what was done last. One you changed (moved, its choice, skipped) is stored and
// stays put; the rest are worked out from the one before, so they follow it.

/** The fewest days between two of a week's `days` (more than one), around the weekend too. */
function closestDays(days: readonly number[]): number {
  const sorted = [...days].sort((a, b) => a - b)
  return Math.min(...sorted.map((x, i) => (sorted[i + 1] ?? sorted[0] + 7) - x))
}

/** How long after one of a repeat the next is, at least about: `gap` when what was done has its own. */
export function stepMs(r: Repeat, gap?: number): number {
  if (gap !== undefined) return gap
  if (r.kind === 'minutes') return Math.max(1, r.every) * MINUTE
  if (r.kind === 'weekly' && r.days.length > 1) return closestDays(r.days) * DAY
  return repeatEvery(r) * { interval: 1, weekly: 7, monthly: 28, yearly: 365 }[r.kind] * DAY
}

/** The kinds of repeat whose gap can depend on what was done: every N minutes, hours or days. */
export const takesGaps = (r: Repeat | null | undefined): boolean => !!r && isIntervalRepeat(r)

/** A dynamic interval (owner 2026-12-27): what was done sets how long until the next one, so always counted from done. */
export const isDynamic = (s: Pick<SeriesRecord, 'todo' | 'repeat'>): boolean => nextAfterDone(s) && takesGaps(s.repeat) && !!s.todo?.gaps?.length

/**
 * The repeat under a dynamic interval: `usualMs` (else the interval it had, else its first choice's
 * gap) apart, keeping its quiet hours and days. In days only when every gap is whole days, so a gap
 * in hours is never rounded to a day.
 */
export function dynamicRepeat(r: Repeat | null, gaps: readonly GapChoice[], usualMs?: number): Repeat {
  const had = r && isIntervalRepeat(r) ? r : null
  const usual = usualMs ?? (had ? stepMs(had) : gaps[0]?.ms ?? 60 * MINUTE)
  const wholeDays = [usual, ...gaps.map(g => g.ms)].every(ms => ms >= DAY && ms % DAY === 0)
  if (wholeDays && (had?.kind !== 'minutes' || usual > DAY)) {
    const every = Math.min(REPEAT_MAX_EVERY.interval, usual / DAY)
    return had?.kind === 'interval' && had.every === every ? had : { kind: 'interval', every }
  }
  return { ...(had?.kind === 'minutes' ? had : {}), kind: 'minutes', every: Math.min(REPEAT_MAX_EVERY.minutes, Math.max(1, Math.round(usual / MINUTE))) }
}

/** A repeat with `gap` for its interval. */
function withGap(s: SeriesRecord, gap: number | undefined): SeriesRecord {
  if (gap === undefined) return s
  if (s.repeat.kind === 'minutes') return { ...s, repeat: { ...s.repeat, every: Math.max(1, Math.round(gap / MINUTE)) } }
  if (s.repeat.kind === 'interval') return { ...s, repeat: { ...s.repeat, every: Math.max(1, Math.round(gap / DAY)) } }
  return s
}

/** restartAfterDone with what was done setting the first gap; those after keep the repeat's own. */
export function restartWithGap(s: SeriesRecord, doneTs: number, gap?: number): SeriesRecord {
  const next = restartAfterDone(withGap(s, gap), doneTs)
  return gap === undefined || !takesGaps(s.repeat) ? next : { ...next, repeat: { ...next.repeat, every: (s.repeat as MinutesRepeat).every } as Repeat }
}

/** The gap the choice in a name asks for (undefined: the repeat's own). */
export const gapIn = (s: SeriesRecord, label: string | undefined): number | undefined =>
  takesGaps(s.repeat) ? choiceIn(label, s.todo?.gaps)?.ms : undefined

/** One stored ahead: put where it is by hand, or skipped (its todo dropped, its instant kept to say so). */
export interface PlannedAhead {
  inst: InstantRecord
  skipped: boolean
  /** Where it was forecast, before it was put anywhere (its key's time). */
  slot: number
}

/** Where an occurrence's key says it was (a slot's wall time, whatever the beat is by now); its own time when it says nothing. */
export function slotOf(s: SeriesRecord, inst: InstantRecord): number {
  const key = inst.occurrence
  if (!key) return inst.tsEpochMs
  if (!isSlotKey(key)) { const ts = s.repeat.kind === 'minutes' ? NaN : occurrenceTs(s, key); return Number.isFinite(ts) ? ts : inst.tsEpochMs }
  const [y, m, d] = parseKey(key.slice(0, 10))
  const [hh, mm] = key.slice(11, 16).split(/[:~]/).map(Number)
  const zone = seriesZone(s)
  const wall = wallToEpoch(y, m, d, hh, mm, 0, 0, zone)
  // The second time round ("01~20").
  return key[13] === '~' ? [HOUR, HOUR / 2].map(dt => wall + dt).find(t => slotKey(t, zone) === key) ?? wall : wall
}

export interface Chain {
  /** The one to do next (else, with none open, the latest there was). */
  head: InstantRecord
  /** Those stored after it, in time order. */
  ahead: PlannedAhead[]
  /**
   * Those skipped before it, in time order: the head is one put ahead by hand, or the next came past
   * them. Still times let go for whatever is counted from before them (planNext).
   */
  before: PlannedAhead[]
  /** What was done last says how far apart the forecasts are. */
  gap?: number
  /** How many more its count of Occurrences allows. */
  left: number
}

/** The gap of what was done last in a repeat (its latest ✓). */
export function lastGap(s: SeriesRecord, instants: readonly InstantRecord[], own: ReadonlySet<string>): number | undefined {
  let last: InstantRecord | undefined
  for (const i of instants) if (i.todo?.role === 'done' && own.has(i.todo.id) && (!last || i.tsEpochMs > last.tsEpochMs)) last = i
  return gapIn(s, last?.ownName)
}

/** How many of a repeat's occurrences there were before `since` (their todos: a plan, or the ✓ that took its place). */
export function madeBefore(s: SeriesRecord, instants: readonly InstantRecord[], since: number): number {
  const at = new Map<string, number>()
  for (const i of instants) if (i.seriesId === s.id && i.occurrence && i.todo && !i.virtual) at.set(i.todo.id, Math.max(at.get(i.todo.id) ?? -Infinity, i.tsEpochMs))
  return [...at.values()].filter(ts => ts < since).length
}

/** Where a repeat after done stands, from what is stored; null with nothing made yet. */
export function chainOf(s: SeriesRecord, instants: readonly InstantRecord[], todos: readonly TodoRecord[]): Chain | null {
  const status = new Map<string, TodoRecord['status']>()
  for (const t of todos) if (t.seriesId === s.id) status.set(t.id, t.status)
  const made = new Set<string>()
  let latest: InstantRecord | undefined
  let latestRank = 0
  const open: InstantRecord[] = []
  const skipped: InstantRecord[] = []
  const own = new Set<string>(status.keys())
  for (const i of instants) {
    if (i.seriesId !== s.id || !i.occurrence || i.virtual) continue
    if (i.todo) { made.add(i.todo.id); own.add(i.todo.id) }
    const st = i.todo ? status.get(i.todo.id) ?? (i.todo.role === 'at' ? 'open' : 'done') : 'open'
    // One skipped is only counted from with nothing else there.
    const rank = st === 'dropped' ? 0 : 1
    if (!latest || rank > latestRank || (rank === latestRank && i.tsEpochMs > latest.tsEpochMs)) { latest = i; latestRank = rank }
    if (i.todo && i.todo.role !== 'at') continue
    if (st === 'open') open.push(i)
    else if (st === 'dropped') skipped.push(i)
  }
  if (!latest) return null
  open.sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  const head = open[0] ?? latest
  const inOrder = (a: PlannedAhead, b: PlannedAhead) => a.inst.tsEpochMs - b.inst.tsEpochMs
  const letGo = skipped.filter(i => i !== head).map(inst => ({ inst, skipped: true, slot: slotOf(s, inst) }))
  const ahead = [...open.slice(1).map(inst => ({ inst, skipped: false, slot: slotOf(s, inst) })), ...letGo.filter(a => a.inst.tsEpochMs > head.tsEpochMs)].sort(inOrder)
  const before = letGo.filter(a => a.inst.tsEpochMs <= head.tsEpochMs).sort(inOrder)
  return { head, ahead, before, gap: lastGap(s, instants, own), left: s.endsBy?.count !== undefined ? s.endsBy.count + (s.endsBy.before ?? 0) - made.size : Infinity }
}

/**
 * Whether the stored one stands for the forecast at `first`: it was put there in its place (its
 * slot has come), or another would come less than a step before it.
 */
const standsFor = (at: PlannedAhead, first: number, step: number) => first >= at.slot || first > at.inst.tsEpochMs - step

/** The shortest a repeat's gaps get: its own, or a choice's. */
const shortestGap = (s: SeriesRecord): number => Math.min(stepMs(s.repeat), ...(takesGaps(s.repeat) ? s.todo?.gaps ?? [] : []).map(g => g.ms))

/**
 * Which of those stored ahead (in time order) takes the turn that would come at `first`; -1: none,
 * it is a new one. One put there by hand: `standsFor`. One skipped is a time let go, so it only
 * takes a turn that comes about then (less than the shortest gap from it, either way): with another
 * choice the turn is somewhere else, and comes as it would with nothing skipped.
 */
function takesTurn(s: SeriesRecord, ahead: readonly PlannedAhead[], first: number, step: number): number {
  const near = shortestGap(s)
  for (let k = 0; k < ahead.length; k++) {
    if (!ahead[k].skipped) return standsFor(ahead[k], first, step) ? k : -1
    if (Math.abs(first - ahead[k].inst.tsEpochMs) < near) return k
  }
  return -1
}

/** Steps looked through between stored ones (a guard: past the last, the rule is worked out at once). */
const MAX_CHAIN_STEPS = 2000

/**
 * The forecasts of a repeat after done with `from` < ts ≤ `to`: between the stored ones, and after
 * them. None once the first of them has come (`now`) with the one before it still not done: it can't
 * come then, nor the ones after it, and none of them would ring. One put ahead by hand still does.
 */
function* forecasts(s: SeriesRecord, chain: Chain, from: number, to: number, now: number): Generator<{ key: string; ts: number }> {
  let ts = chain.head.tsEpochMs
  // The last choice there is goes on for those after it, done or only picked ahead (owner 2026-12-27),
  // so they are where they will be once it is done.
  let gap = gapIn(s, chain.head.ownName) ?? chain.gap
  let ahead = chain.ahead
  let late = (nextOccurrence(restartWithGap(s, ts, gap), ts)?.ts ?? Infinity) <= now
  for (let n = 0; ahead.length > 0 && n < MAX_CHAIN_STEPS; n++) {
    const first = nextOccurrence(restartWithGap(s, ts, gap), ts)
    if (!first || first.ts > to) return
    const k = takesTurn(s, ahead, first.ts, stepMs(s.repeat, gap))
    if (k >= 0) {
      const { inst: at, skipped } = ahead[k]
      ahead = ahead.slice(k + 1)
      // One skipped lets that turn go by, and the rest keep the beat: they follow the one before it
      // wherever it goes, not the time that was skipped.
      ts = skipped ? first.ts : Math.max(ts, at.tsEpochMs)
      if (!skipped) { gap = gapIn(s, at.ownName) ?? gap; late = false }
      continue
    }
    ahead = ahead.filter(a => !a.skipped || a.inst.tsEpochMs > first.ts)
    // One put ahead, further on, may still have its slot.
    if (first.ts > from && !late && !ahead.some(a => !a.skipped && a.inst.occurrence === first.date)) yield { key: first.date, ts: first.ts }
    ts = first.ts
  }
  // Past the last stored one: on and on.
  const first = nextOccurrence(restartWithGap(s, ts, gap), ts)
  if (!first || first.ts > to || late) return
  if (first.ts > from) yield { key: first.date, ts: first.ts }
  yield* occurrencesBetween(restartAfterDone(withGap(s, gap), first.ts), Math.max(from, first.ts), to)
}

/**
 * The last one of a repeat after done, as its forecasts go (each done on time, with what was done
 * last), and how many there are in all with it. Null when it runs on; no `ts` when that can't be
 * told (one is overdue, or it is too far off).
 */
export function lastAfterDone(s: SeriesRecord, instants: readonly InstantRecord[], todos: readonly TodoRecord[], now: number): { ts?: number; count: number } | null {
  if (s.endsBy?.count === undefined && s.untilTs === undefined && !s.until) return null
  const chain = chainOf(s, instants, todos)
  if (!chain) return null
  const made = new Set(instants.filter(i => i.seriesId === s.id && i.occurrence && i.todo && !i.virtual).map(i => i.todo!.id)).size - (s.endsBy?.before ?? 0)
  const stored = chain.ahead[chain.ahead.length - 1]?.inst.tsEpochMs ?? chain.head.tsEpochMs
  const most = Math.min(chain.left, MAX_ENDS_COUNT + 1 - made)
  let ts = stored
  let n = 0
  if (most > 0) for (const f of forecasts(s, chain, -Infinity, Infinity, now)) { ts = Math.max(ts, f.ts); if (++n >= most) break }
  const all = s.endsBy?.count
  // None ahead though its count allows more: one is overdue, or another end comes first.
  const open = s.untilTs === undefined && !s.until
  return all !== undefined && open ? { count: all, ...(n >= chain.left ? { ts } : {}) } : { count: made + n, ts }
}

/** Whether a repeat after done has had all its Occurrences: as many as it counts to, none of them left to do. */
export function allDone(s: SeriesRecord, instants: readonly InstantRecord[], todos: readonly TodoRecord[]): boolean {
  if (!nextAfterDone(s) || s.endsBy?.count === undefined) return false
  const chain = chainOf(s, instants, todos)
  return !!chain && chain.left <= 0 && todos.find(t => t.id === chain.head.todo?.id)?.status !== 'open'
}

/** What a repeat after done does next, once one was done (or let go) at `ts`. */
export interface NextPlan {
  /** The series counting again from there. */
  rule: SeriesRecord
  /** A new one to make, at its key. */
  make?: { date: string; ts: number }
  /** Or the one put there by hand that is next; `to`: it would come sooner than the gap asks for, so it moves there (`date`: the slot it then stands for). */
  keep?: { inst: InstantRecord; to?: number; date?: string }
  /** With `to`, those put ahead after it that would then come too soon in their turn: where they move, the one before done on time. */
  then?: { inst: InstantRecord; to: number; date: string }[]
}

/**
 * The next one after `ts`, `gap` on (undefined: the repeat's own), out of quiet hours. One stored
 * ahead that stands for it is it; one skipped about then lets that turn go by (`takesTurn`): the
 * next is as far on again from it. Null: the repeat is over.
 */
export function planNext(s: SeriesRecord, ts: number, gap: number | undefined, ahead: readonly PlannedAhead[], usual?: number): NextPlan | null {
  let rest = [...ahead].sort((a, b) => a.inst.tsEpochMs - b.inst.tsEpochMs)
  let t = ts
  for (;;) {
    const rule = restartWithGap(s, t, gap)
    const first = nextOccurrence(rule, t)
    const k = first ? takesTurn(s, rest, first.ts, stepMs(s.repeat, usual)) : rest.findIndex(a => !a.skipped)
    if (k >= 0) {
      const at = rest[k]
      if (!at.skipped) {
        // Done late, it would come too soon: it moves as far as it must (sooner than its gap on purpose, it stays that much sooner).
        const least = first ? first.ts + Math.min(0, at.inst.tsEpochMs - at.slot) : -Infinity
        if (!first || least <= at.inst.tsEpochMs) return { rule, keep: { inst: at.inst } }
        // Those after it keep their gaps too: else two would come at once, or this one after them.
        const next = gapIn(s, at.inst.ownName) ?? usual
        const after = planNext(s, least, next, rest.slice(k + 1).filter(a => a.inst.tsEpochMs > least || !a.skipped), next)
        const moved = after?.keep?.to === undefined ? [] : [{ inst: after.keep.inst, to: after.keep.to, date: after.keep.date! }, ...(after.then ?? [])]
        return { rule, keep: { inst: at.inst, to: least, date: first.date }, ...(moved.length > 0 ? { then: moved } : {}) }
      }
      rest = rest.slice(k + 1)
      t = first!.ts
      continue
    }
    return first ? { rule, make: first } : null
  }
}

/** A series' habit emoji: a plain one's, or a repeating todo's (its template's). */
export const seriesTag = (g: GroupRecord | undefined): string | undefined =>
  g?.kind === 'series' ? g.tag ?? g.todo?.tag : undefined

/** The tag an occurrence gets from its series (a repeating todo's is on its todos instead). */
const tagPart = (s: SeriesRecord): { tag?: string } => (s.tag && !s.todo ? { tag: s.tag } : {})

/** The `sound` an occurrence's alarms get from their series (none: the default tone). */
const soundPart = (s: SeriesRecord): { sound?: AlarmSound } => (s.sound ? { sound: s.sound } : {})

/** A new occurrence instant for `date`, with the series' alarms. */
export function newOccurrence(s: SeriesRecord, date: string, ids: { instant: () => string; alarm: () => string }): InstantRecord {
  return {
    id: ids.instant(),
    tsEpochMs: occurrenceTs(s, date),
    ownName: s.ownName,
    favorite: false,
    ...(s.alarms.length > 0 ? { alarms: s.alarms.map(offsetMs => ({ id: ids.alarm(), offsetMs, ...soundPart(s) })) } : {}),
    seriesId: s.id,
    occurrence: date,
    ...(s.sun ? { sun: s.sun } : {}),
    ...tagPart(s),
  }
}

/** How far ahead a minutes repeat's occurrences are stored (owner 2026-12-10: short bursts, not overnight with the app closed). */
export const SUBDAILY_HORIZON_MS = 2 * DAY
/** The most of a minutes repeat's occurrences stored ahead of now (every minute: 1.6 hours). */
export const SUBDAILY_MAX_STORED = 96

/**
 * The occurrences to make: for each running series, every date it runs on from now (never
 * before: no back-filling the past) to `until`, that has no occurrence yet. A minutes repeat
 * stops sooner: `SUBDAILY_HORIZON_MS` from now, or at its `SUBDAILY_MAX_STORED`th slot ahead.
 */
export function planOccurrences(
  groups: readonly GroupRecord[],
  instants: readonly InstantRecord[],
  now: number,
  until: number,
  ids: { instant: () => string; alarm: () => string },
): InstantRecord[] {
  const have = new Set(instants.filter(isOccurrence).map(i => `${i.seriesId}@${i.occurrence}`))
  const out: InstantRecord[] = []
  for (const s of groups) {
    // After done: its next one is made when the last is done (restartAfterDone), never ahead.
    if (s.kind !== 'series' || s.paused || nextAfterDone(s)) continue
    const sub = s.repeat.kind === 'minutes'
    const to = sub ? Math.min(until, now + SUBDAILY_HORIZON_MS) : until
    for (const { key } of occurrencesBetween(s, now, to, sub ? SUBDAILY_MAX_STORED : Infinity)) {
      if (!have.has(`${s.id}@${key}`)) out.push(newOccurrence(s, key, ids))
    }
  }
  return out
}

/** The most occurrences filled in before now when a series begins at an instant in the past: the latest ones. */
export const BACKFILL_MAX = 500
/** How far back filling in looks at most. */
const BACKFILL_SPAN_MS = 400 * DAY

/** How many minutes of a day are quiet. */
function quietMinutes(quiet: readonly QuietHours[]): number {
  const on = new Set<number>()
  for (const q of quiet) for (let m = minutesOfDay(q.from); m !== minutesOfDay(q.to); m = (m + 1) % 1440) on.add(m)
  return on.size
}

/** How far back `BACKFILL_MAX` of a series' occurrences reach, about (so a minute's repeat begun long ago isn't walked slot by slot). */
function backfillSpan(s: SeriesRecord): number {
  const r = s.repeat
  if (r.kind !== 'minutes') return BACKFILL_SPAN_MS
  const every = Math.max(1, r.every)
  if (!r.quiet?.length) return Math.min(BACKFILL_SPAN_MS, (BACKFILL_MAX + 1) * every * MINUTE)
  const perDay = Math.max(1, Math.floor((1440 - quietMinutes(r.quiet)) / every))
  return Math.min(BACKFILL_SPAN_MS, (Math.ceil(BACKFILL_MAX / perDay) + 1) * DAY)
}

/**
 * The occurrences a series would have had after `start` (the instant it began at, in the past) up
 * to `now` (inclusive) that it has none for yet (owner 2026-12-11: a repeat made on an instant
 * takes effect on the past too). They are history, made after the fact (`filled`): no alarms,
 * which would have rung unheard. At most the latest `BACKFILL_MAX`. Not for a repeating todo
 * (each occurrence a todo to do, not one passed by already) or a paused series.
 */
export function backfillOccurrences(
  s: SeriesRecord,
  start: number,
  now: number,
  instants: readonly InstantRecord[],
  ids: { instant: () => string; alarm: () => string },
): InstantRecord[] {
  if (s.paused || s.todo || !(start < now)) return []
  const have = new Set(instants.filter(i => i.seriesId === s.id).map(i => i.occurrence))
  const slots = [...occurrencesBetween(s, Math.max(start, now - backfillSpan(s)), now)].filter(o => !have.has(o.key)).slice(-BACKFILL_MAX)
  return slots.map(({ key }) => {
    const { alarms: _a, ...made } = newOccurrence(s, key, ids)
    void _a
    return { ...made, filled: true as const }
  })
}

/** A filled-in occurrence nothing was done to (no edit, note, alarm, favorite, visibility or span): a rule change makes it again. */
export function untouchedFill(i: InstantRecord, spanEnds: ReadonlySet<string>): boolean {
  return !!i.filled && !i.seriesEdited && !i.note && !i.alarms?.length && !i.favorite && !i.hidden && !i.visibility && !i.todo && !spanEnds.has(i.id)
}

/** Filled-in occurrences to make again after a series' rule changed: its untouched filled ones after `after` and up to `now`, but `keep`. */
export function staleFills(seriesId: string, instants: readonly InstantRecord[], after: number, now: number, spanEnds: ReadonlySet<string>, keep?: string): string[] {
  return instants.filter(i => i.seriesId === seriesId && i.id !== keep && i.tsEpochMs > after && i.tsEpochMs <= now && untouchedFill(i, spanEnds)).map(i => i.id)
}

/**
 * Spare copies of an occurrence (the same series and date more than once): all but the one to
 * keep (edited on its own, else with an alarm answered, else the first stored), and only copies
 * nothing was done to, so nothing anyone touched is ever lost. A todo's ✓ is no copy: counted from
 * done, one done early leaves its date to the next one too.
 */
export function duplicateOccurrences(instants: readonly InstantRecord[]): string[] {
  const byKey = new Map<string, InstantRecord[]>()
  for (const i of instants) {
    if (!isOccurrence(i) || i.todo?.role === 'done') continue
    const key = `${i.seriesId}@${i.occurrence}`
    byKey.set(key, [...(byKey.get(key) ?? []), i])
  }
  const touched = (i: InstantRecord) => !!i.seriesEdited || !!i.alarms?.some(a => a.answered)
  const out: string[] = []
  for (const list of byKey.values()) {
    if (list.length < 2) continue
    const keep = list.find(i => i.seriesEdited) ?? list.find(touched) ?? list[0]
    for (const i of list) if (i !== keep && !touched(i)) out.push(i.id)
  }
  return out
}

/**
 * The series' occurrences that a rule change remakes: those still ahead, never edited on their
 * own, and with no alarm answered yet (anything touched stays as it is).
 */
export function remakeable(s: SeriesRecord, instants: readonly InstantRecord[], now: number): InstantRecord[] {
  return instants.filter(i => i.seriesId === s.id && i.tsEpochMs > now && !i.seriesEdited && !i.alarms?.some(a => a.answered))
}

/**
 * An untouched occurrence after its series' rule changed: its new time, name and alarms (alarms
 * at an offset it already had keep their ids), or null when it should go (the series no longer
 * runs on its date, is paused, or its new time has already passed).
 */
export function refreshOccurrence(s: SeriesRecord, inst: InstantRecord, now: number, newAlarmId: () => string): InstantRecord | null {
  if (s.paused || !inst.occurrence || !occursOn(s, inst.occurrence)) return null
  const ts = occurrenceTs(s, inst.occurrence)
  if (ts <= now) return null
  const old = [...(inst.alarms ?? [])]
  const alarms = s.alarms.map(offsetMs => {
    const k = old.findIndex(a => a.offsetMs === offsetMs && !a.snoozeOf)
    const keep = k >= 0 ? old.splice(k, 1)[0] : null
    return { id: keep?.id ?? newAlarmId(), offsetMs, ...soundPart(s) }
  })
  const { alarms: _drop, sun: _sun, ...rest } = inst
  void _drop
  void _sun
  return { ...rest, tsEpochMs: ts, ownName: s.ownName, ...(alarms.length > 0 ? { alarms } : {}), ...(s.sun ? { sun: s.sun } : {}) }
}

/**
 * The rule parts an occurrence carries: its name, time of day and alarms (not its snoozes), and
 * its sun anchor while it still sits on its sunrise or sunset (`sun` is then undefined: moved off
 * it, the rule becomes that clock time).
 */
export function ruleFromOccurrence(inst: InstantRecord, zone?: string): Pick<SeriesRecord, 'ownName' | 'time' | 'alarms' | 'sun' | 'sound'> {
  const own = (inst.alarms ?? []).filter(a => !a.snoozeOf)
  return {
    ownName: inst.ownName,
    time: clockKey(inst.tsEpochMs, zone),
    alarms: own.map(a => a.offsetMs).sort((a, b) => b - a),
    sun: isAtSun(inst) ? inst.sun : undefined,
    // A series has one sound for its alarms: the one at the instant's, else the first.
    sound: (own.find(a => a.offsetMs === 0) ?? own[0])?.sound,
  }
}

/** Whether the series still rings before occurrence `date` (a key): an earlier occurrence that is ahead of `now`. */
export function occursAheadBefore(s: SeriesRecord, date: string, now: number): boolean {
  for (const o of occurrencesBetween(s, now, Infinity, 1)) return o.key < date
  return false
}

/**
 * A series split at `date` ("apply to all future" on an occurrence while earlier ones are still
 * ahead): the old one ends the day before, keeping its rule; the new one runs from `date` with
 * `rule`. Skipped dates go with the part they fall in.
 */
export function splitSeries(s: SeriesRecord, date: string, rule: Partial<Pick<SeriesRecord, 'ownName' | 'time' | 'alarms' | 'repeat' | 'sun' | 'sound'>>, id = newGroupId(), atTs?: number): [SeriesRecord, SeriesRecord] {
  const before = s.skips?.filter(d => d < date) ?? []
  const after = s.skips?.filter(d => d >= date) ?? []
  // Both parts keep the end it had as it is: what Ends said counted from where it began.
  const { skips: _s, until: _u, untilTs: _t, endsBy: _e, ...base } = s
  void _s
  void _u
  void _t
  void _e
  const skipsOf = (list: string[]) => (list.length > 0 ? { skips: list } : {})
  const ends = { ...(s.until ? { until: s.until } : {}), ...(s.untilTs !== undefined ? { untilTs: s.untilTs } : {}) }
  if (isSlotKey(date)) {
    // A minutes repeat: the old part ends just before the slot, the new one starts at it (`atTs`
    // when the occurrence was moved earlier), where its beat starts.
    const ts = Math.min(occurrenceTs(s, date), atTs ?? Infinity)
    const old: SeriesRecord = { ...base, ...ends, untilTs: s.untilTs !== undefined && s.untilTs < ts - 1 ? s.untilTs : ts - 1, ...skipsOf(before) }
    const { fromTs: _f, ...rest } = base
    void _f
    const next: SeriesRecord = { ...rest, time: clockKey(ts, seriesZone(s)), ...rule, id, from: occurrenceDate(date), ...ends, ...skipsOf(after) }
    return [old, next]
  }
  const prev = prevDateKey(date)
  const old: SeriesRecord = { ...base, ...ends, until: s.until && s.until < prev ? s.until : prev, ...skipsOf(before) }
  const next: SeriesRecord = { ...base, ...rule, id, from: date, ...ends, ...skipsOf(after) }
  return [old, next]
}

/** `key` (a date), `n` days on. */
export function addDaysToKey(key: string, n: number): string {
  const [y, m, d] = parseKey(key)
  return keyOfUtc(y, m, d + n)
}

/** How many days `inst` was moved off its occurrence's date, on its series' clock (0 for a minutes repeat or a sun time: their keys aren't dates to move). */
export function daysMoved(s: SeriesRecord, inst: Pick<InstantRecord, 'occurrence' | 'tsEpochMs'>): number {
  if (!inst.occurrence || isMinutesRepeat(s.repeat) || s.sun) return 0
  return daysBetween(inst.occurrence, dateKey(inst.tsEpochMs, seriesZone(s)))
}

/**
 * A series whose occurrence `date` was moved `n` days, with all later ones: it runs from there, its
 * days, cadence, skips and last date all `n` days on (Tuesdays become Wednesdays; daily at 11:58p,
 * 30 minutes on, is daily at 12:28a from the day after). A month's or year's day is the new date's.
 */
export function moveSeriesDays(s: SeriesRecord, date: string, n: number): SeriesRecord {
  if (n === 0 || isMinutesRepeat(s.repeat)) return s
  const to = addDaysToKey(date, n)
  const [, m, d] = parseKey(to)
  const r = s.repeat
  const phase = r.anchor ? { anchor: to } : {}
  const repeat: Repeat = r.kind === 'weekly' ? { ...r, days: r.days.map(x => (((x + n) % 7) + 7) % 7).sort((a, b) => a - b), ...phase }
    : r.kind === 'monthly' ? { ...r, day: d, ...phase }
      : r.kind === 'yearly' ? { ...r, month: m, day: d, ...phase }
        : { ...r, ...phase }
  const { skips, ...rest } = s
  const ahead = (skips ?? []).filter(k => k >= date).map(k => addDaysToKey(k, n))
  return { ...rest, repeat, from: to, ...(s.until ? { until: addDaysToKey(s.until, n) } : {}), ...(ahead.length > 0 ? { skips: ahead } : {}) }
}

/**
 * A new series that `inst` starts (it becomes the first occurrence; at a sunset, it repeats at
 * each sunset), on the clock of `zone`: by default the app's current zone, the zone it is made in.
 */
export function seriesFromInstant(inst: InstantRecord, repeat: Repeat, id = newGroupId(), zone: string = displayZone()): SeriesRecord {
  const z = seriesZone({ zone })
  const { sun, sound, ...rule } = ruleFromOccurrence(inst, z)
  return { id, kind: 'series', ...rule, zone, ...(sun ? { sun } : {}), ...(sound ? { sound } : {}), repeat, from: dateKey(inst.tsEpochMs, z), ...(inst.collectionId ? { collectionId: inst.collectionId } : {}), ...(inst.tag ? { tag: inst.tag } : {}) }
}

// ---------------------------------------------------------------------------
// Reading a rule

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const WEEKDAYS = [1, 2, 3, 4, 5]
export const WEEKENDS = [0, 6]
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

const sameDays = (a: readonly number[], b: readonly number[]) => a.length === b.length && b.every(d => a.includes(d))

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "1st", "2nd", "3rd", "11th", "22nd". */
export function ordinal(n: number): string {
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${suffix ?? 'th'}`
}

/** Which days of the week, in words: "Daily", "Weekdays", "Weekends", "Mon, Wed, Fri". */
function weekDays(days: readonly number[]): string {
  // None yet ("biweekly" typed, before its first date gives it one).
  if (days.length === 0) return 'Weekly'
  if (sameDays(days, EVERY_DAY)) return 'Daily'
  if (sameDays(days, WEEKDAYS)) return 'Weekdays'
  if (sameDays(days, WEEKENDS)) return 'Weekends'
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DAY_NAMES[d]).join(', ')
}

/** A monthly repeat's day, or a yearly one's date, in words ("the 3rd", "Dec 3"); `from` fills in what it leaves out. */
const monthDayText = (r: { day?: number }, from?: string) => {
  const day = r.day ?? (from ? parseKey(from)[2] : undefined)
  return day ? `on the ${ordinal(day)}` : ''
}
const yearDayText = (r: { month?: number; day?: number }, from?: string) => {
  const [, fm, fd] = from ? parseKey(from) : [0, undefined, undefined]
  const month = r.month ?? fm
  const day = r.day ?? fd
  return month && day ? `on ${MONTH_NAMES[month - 1]} ${day}` : ''
}
const every = (n: number | undefined, unit: string) => (n && n > 1 ? `Every ${n} ${unit}s` : '')
const joined = (...parts: string[]) => parts.filter(Boolean).join(' ')

/** "10:00a" from "10:00" (`short`: "10a", "10:30a"). */
export function clockWords(clock: string, short = false): string {
  const [h, m] = clock.split(':').map(Number)
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}${short && m === 0 ? '' : `:${pad2(m)}`}${h >= 12 ? 'p' : 'a'}`
}

/** "Every 20 min", "Every 2 hours", "Hourly", "Every minute"; short: "20m", "2h", "Hourly", "90m". */
function minutesText(every: number, short: boolean): string {
  if (every === 60) return 'Hourly'
  if (every % 60 === 0) return short ? `${every / 60}h` : `Every ${every / 60} hours`
  if (every === 1 && !short) return 'Every minute'
  return short ? `${every}m` : `Every ${every} min`
}

/** A minutes repeat in words: "Every 20 min", "Every 2 hours, not 10:00p–10:00a, weekdays"; `head` instead of how often. */
function describeMinutes(r: MinutesRepeat, short: boolean, head = minutesText(r.every, short)): string {
  const parts = [head]
  if (r.quiet?.length) parts.push(`not ${r.quiet.map(q => `${clockWords(q.from, short)}–${clockWords(q.to, short)}`).join(short ? ', ' : ' or ')}`)
  if (r.days && r.days.length > 0 && !sameDays(r.days, EVERY_DAY)) parts.push(short ? shortDays(r.days) : weekDays(r.days).toLowerCase())
  return parts.join(short ? ' ' : ', ')
}

/**
 * "Daily", "Weekdays", "Weekends", "Mon, Wed, Fri", "Every 3 days", "Every 2 weeks: Mon, Thu",
 * "Monthly on the 3rd", "Every 3 months on the 3rd", "Yearly on Dec 3", "Every 20 min",
 * "Every 2 hours, not 10:00p–10:00a". `from` (the series' first date) fills in a monthly or yearly
 * day the rule leaves to it.
 */
export function describeRepeat(r: Repeat, from?: string): string {
  switch (r.kind) {
    case 'minutes': return describeMinutes(r, false)
    case 'interval': return r.every <= 1 ? 'Daily' : `Every ${r.every} days`
    case 'weekly': return r.every && r.every > 1
      ? (r.days.length === 0 ? every(r.every, 'week') : `${every(r.every, 'week')}: ${sameDays(r.days, EVERY_DAY) ? 'every day' : weekDays(r.days)}`)
      : weekDays(r.days)
    case 'monthly': return joined(every(r.every, 'month') || 'Monthly', monthDayText(r, from))
    case 'yearly': return joined(every(r.every, 'year') || 'Yearly', yearDayText(r, from))
  }
}

const LETTERS = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
const shortDays = (days: readonly number[]) =>
  days.length === 0 ? 'Weekly' : sameDays(days, EVERY_DAY) ? 'Daily' : sameDays(days, WEEKDAYS) ? 'Wkdays' : sameDays(days, WEEKENDS) ? 'Wkends'
    : [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => LETTERS[d]).join('')

/** The same, short, for tight spots: "Daily", "Wkdays", "Wkends", "MWF", "Every 3d", "2wk MTh", "Monthly", "3mo", "Yearly", "20m", "2h not 10p–10a". */
export function describeRepeatShort(r: Repeat): string {
  const short = shortDays
  switch (r.kind) {
    case 'minutes': return describeMinutes(r, true)
    case 'interval': return r.every <= 1 ? 'Daily' : `Every ${r.every}d`
    case 'weekly': return r.every && r.every > 1 ? (r.days.length === 0 ? `Every ${r.every}wk` : `${r.every}wk ${short(r.days)}`) : short(r.days)
    case 'monthly': return r.every && r.every > 1 ? `${r.every}mo` : 'Monthly'
    case 'yearly': return r.every && r.every > 1 ? `${r.every}y` : 'Yearly'
  }
}

/**
 * How a series repeats, in words: its rule, or for a dynamic one what sets its gaps ("Dynamic:
 * 4 → 3h, 8 → 6h, not 10:00p–8:00a"; `short`: "Dynamic not 10p–8a").
 */
export function describeSeries(s: Pick<SeriesRecord, 'repeat' | 'todo'> & { from?: string }, short = false): string {
  if (!isDynamic(s)) return short ? describeRepeatShort(s.repeat) : describeRepeat(s.repeat, s.from)
  const head = short ? 'Dynamic' : `Dynamic: ${s.todo!.gaps!.map(g => `${g.choice} → ${formatDurationShort(g.ms)}`).join(', ')}`
  return s.repeat.kind === 'minutes' ? describeMinutes(s.repeat, short, head) : head
}

// ---------------------------------------------------------------------------
// Ends: never, after N times, for a while, on a date (and time)

/** Most occurrences counted for "N times". */
export const MAX_ENDS_COUNT = 999

/** The `n`th occurrence (1 = the first) from `start` on, as its rule schedules them: ignoring its end, skips and pause. Null if none. */
export function nthOccurrenceTs(s: SeriesRecord, n: number, start: number): number | null {
  const { until: _u, untilTs: _t, skips: _s, paused: _p, endsBy: _e, ...open } = s
  void _u
  void _t
  void _s
  void _p
  void _e
  let last: number | null = null
  let k = 0
  for (const o of occurrencesBetween(open, start - 1, Infinity, n)) { last = o.ts; k++ }
  return k === n ? last : null
}

/**
 * Whether a series has ended: none of its occurrences is still to come (paused or not), its end
 * (a date, or a moment: deleting an interval repeat's occurrences from one on ends it there)
 * reached. An end far ahead never counts (a repeat every few years may have none within the
 * look-ahead).
 */
export function seriesEnded(s: SeriesRecord, now: number): boolean {
  if (s.untilTs === undefined && !s.until) return false
  if (s.untilTs !== undefined && s.untilTs < now) return true
  if (s.until && s.until < dateKey(now, seriesZone(s))) return true
  const end = Math.min(s.untilTs ?? Infinity, s.until ? Date.parse(`${s.until}T00:00:00Z`) + 2 * DAY : Infinity)
  if (end - now > 300 * DAY) return false
  const { paused: _p, ...open } = s
  void _p
  return occurrencesBetween(open, now, Infinity, 1).next().done === true
}

/** How many occurrences there are from `start` on, up to its end (at most MAX_ENDS_COUNT + 1). */
export function countOccurrences(s: SeriesRecord, start: number): number {
  if (s.untilTs === undefined && !s.until) return Infinity
  let k = 0
  for (const _ of occurrencesBetween(s, start - 1, Infinity, MAX_ENDS_COUNT + 1)) { void _; k++ }
  return k
}

/**
 * What the Ends options say (owner 2026-12-10): any of them together, the first one reached ends
 * it; none, it runs on. Occurrences and Duration count from the occurrence it is set from.
 */
export interface RepeatEnds {
  /** Occurrences: how many, the first one included. */
  count?: number
  /** Duration: how long it runs from the first one (ms). */
  lengthMs?: number
  /** Until: a last date (inclusive), or a last moment. */
  until?: string
  untilTs?: number
}

/** A series' Ends options and the occurrence (epoch ms) Occurrences and Duration count from. */
export interface EndsBy extends RepeatEnds {
  since: number
  /** Counted from done: how many there were before `since`, which its Occurrences don't count. */
  before?: number
}

/** Just the options given (no empty fields). */
function cleanEnds(e: RepeatEnds): RepeatEnds {
  return {
    ...(e.count !== undefined && e.count >= 1 ? { count: Math.min(MAX_ENDS_COUNT, Math.round(e.count)) } : {}),
    ...(e.lengthMs !== undefined && e.lengthMs > 0 ? { lengthMs: e.lengthMs } : {}),
    ...(e.until ? { until: e.until } : {}),
    ...(e.untilTs !== undefined ? { untilTs: e.untilTs } : {}),
  }
}

/** Whether any end is given. */
export const hasEnds = (e: RepeatEnds): boolean => Object.keys(cleanEnds(e)).length > 0

/**
 * The end `ends` make for `s` counted from `since`: whichever comes first, as a last date (Until a
 * date) or a last moment. Counted from done, Occurrences makes none: what is done sets how far apart
 * they are, so a moment worked out from its usual gap would end it early or late (`chainOf` counts them).
 */
export function endsFrom(s: SeriesRecord, ends: RepeatEnds, since: number): Pick<SeriesRecord, 'until' | 'untilTs'> {
  const e = cleanEnds(ends)
  const zone = seriesZone(s)
  const at: { ts: number; date?: string }[] = []
  if (e.count !== undefined && !nextAfterDone(s)) { const ts = nthOccurrenceTs(s, e.count, since); if (ts !== null) at.push({ ts }) }
  if (e.lengthMs !== undefined) at.push({ ts: since + e.lengthMs })
  if (e.untilTs !== undefined) at.push({ ts: e.untilTs })
  if (e.until) { const [y, m, d] = parseKey(nextDateKey(e.until)); at.push({ ts: wallToEpoch(y, m, d, 0, 0, 0, 0, zone) - 1, date: e.until }) }
  if (at.length === 0) return {}
  const first = at.reduce((a, b) => (b.ts < a.ts ? b : a))
  return first.date ? { until: first.date } : { untilTs: first.ts }
}

/** `s` ending as `ends` say (from `since`); Occurrences or Duration ticked are kept (`endsBy`) to count again when its rule changes. */
export function withEnds(s: SeriesRecord, ends: RepeatEnds, since: number, before?: number): SeriesRecord {
  const { until: _u, untilTs: _t, endsBy: _e, ...rest } = s
  void _u
  void _t
  void _e
  const e = cleanEnds(ends)
  const counts = e.count !== undefined || e.lengthMs !== undefined
  return { ...rest, ...endsFrom(rest, e, since), ...(counts ? { endsBy: { ...e, since, ...(before ? { before } : {}) } } : {}) }
}

/** Its end worked out again (its rule, time or zone changed) when Occurrences or Duration set it. */
export const recountEnds = (s: SeriesRecord): SeriesRecord => (s.endsBy ? withEnds(s, s.endsBy, s.endsBy.since, s.endsBy.before) : s)

/** Its end set outright (ended, deleted from an occurrence on): what its Ends options said goes. */
export function fixEnds(s: SeriesRecord): SeriesRecord {
  const { endsBy: _e, ...rest } = s
  void _e
  return rest
}

/** What its Ends options show: what was ticked, else its end as it is. */
export function endsOf(s: Pick<SeriesRecord, 'until' | 'untilTs' | 'endsBy'>): RepeatEnds {
  if (s.endsBy) return cleanEnds(s.endsBy)
  return { ...(s.until ? { until: s.until } : {}), ...(s.untilTs !== undefined ? { untilTs: s.untilTs } : {}) }
}

/** A Duration typed: "4h", "90m", "1h30", "3d", "2w" (a bare number is minutes). Null if unreadable. */
export function parseEndsLength(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '')
  const big = /^(\d+)(d|days?|w|wks?|weeks?)$/.exec(t)
  if (big) { const n = Number(big[1]); return n > 0 ? n * (big[2].startsWith('d') ? DAY : 7 * DAY) : null }
  if (/^\d+$/.test(t)) { const n = Number(t); return n > 0 ? n * MINUTE : null }
  let u = t.replace(/(hours?|hrs?)/g, 'h').replace(/(minutes?|mins?)/g, 'm')
  if (/h\d+$/.test(u)) u += 'm'
  const m = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(u)
  if (!m || (!m[1] && !m[2])) return null
  const ms = Number(m[1] ?? 0) * HOUR + Number(m[2] ?? 0) * MINUTE
  return ms > 0 ? ms : null
}

/** A Duration for its box: "4h", "1h 30m", "3d", "2w". */
export function endsLengthText(ms: number): string {
  if (ms % (7 * DAY) === 0) return `${ms / (7 * DAY)}w`
  if (ms % DAY === 0) return `${ms / DAY}d`
  const h = Math.floor(ms / HOUR)
  const m = Math.round((ms % HOUR) / MINUTE)
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`
}

/** "Dec 12" for a date key. */
const dayText = (date: string) => { const [, m, d] = parseKey(date); return `${MONTH_NAMES[m - 1]} ${d}` }

/**
 * When a series ends, in words: "until 2:00p" (today), "until Dec 12 4:00p", "until Dec 12"; '' when
 * it doesn't. Counted from done with Occurrences, how many: "8 times", "8 times, until 2:00p".
 */
export function endsText(s: Pick<SeriesRecord, 'until' | 'untilTs' | 'zone' | 'endsBy' | 'todo'>, now: number): string {
  const count = nextAfterDone(s) ? s.endsBy?.count : undefined
  return [count === undefined ? '' : count === 1 ? 'once' : `${count} times`, untilText(s, now)].filter(Boolean).join(', ')
}

function untilText(s: Pick<SeriesRecord, 'until' | 'untilTs' | 'zone'>, now: number): string {
  const zone = seriesZone(s)
  if (s.untilTs !== undefined) {
    const date = dateKey(s.untilTs, zone)
    const clock = clockWords(clockKey(s.untilTs, zone))
    return `until ${date === dateKey(now, zone) ? '' : `${dayText(date)} `}${clock}`
  }
  return s.until ? `until ${dayText(s.until)}` : ''
}

/** How many units apart an every-N repeat's dates are (1 when it runs every week, month or year; a day count for interval). */
export const repeatEvery = (r: Repeat): number => (r.kind === 'interval' || r.kind === 'minutes' ? r.every : r.every ?? 1)

/**
 * A repeat set going from `date` (a date it runs on: the instant being repeated, or the Alarm
 * picker's first one): a monthly one on its day of the month, a yearly one on its date, a weekly
 * one with no days on its day of the week, and an every-N cadence counted from it. Every-week,
 * -month and -year ones need no anchor.
 */
export function anchorRepeat(r: Repeat, date: string): Repeat {
  const [y, m, d] = parseKey(date)
  const n = repeatEvery(r)
  const phase = n > 1 ? { anchor: date } : {}
  switch (r.kind) {
    case 'minutes': return r
    case 'interval': return { kind: 'interval', every: r.every, ...phase }
    // No days given ("every other week" typed): the anchor's.
    case 'weekly': return { kind: 'weekly', days: r.days.length > 0 ? r.days : [new Date(y, m - 1, d, 12).getDay()], ...(n > 1 ? { every: n, anchor: date } : {}) }
    case 'monthly': return { kind: 'monthly', day: d, ...(n > 1 ? { every: n, anchor: date } : {}) }
    case 'yearly': return { kind: 'yearly', month: m, day: d, ...(n > 1 ? { every: n, anchor: date } : {}) }
  }
}

/** Whether a repeat runs on a day of the month or year (the Alarm picker then asks for its first date). */
export const isDatedRepeat = (r: Repeat | null): boolean => r?.kind === 'monthly' || r?.kind === 'yearly'

// ---------------------------------------------------------------------------
// Storage

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/
/** "HH:MM", 24-hour. */
export const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** Well-formed quiet hours in untrusted JSON, leaving some of the day. */
function sanitizeQuiet(v: unknown): QuietHours[] {
  if (!Array.isArray(v)) return []
  const list = v.flatMap((q): QuietHours[] => {
    const { from, to } = (q ?? {}) as Record<string, unknown>
    return typeof from === 'string' && typeof to === 'string' && CLOCK_RE.test(from) && CLOCK_RE.test(to) && from !== to ? [{ from, to }] : []
  }).slice(0, 8)
  return quietMinutes(list) < 1440 ? list : []
}

/**
 * `time`, the series' or recent alarm's: before quiet hours (0.16.0) a minutes repeat had a window
 * from it to `end` each day, read as quiet from `end` to `time`.
 */
export function sanitizeRepeat(raw: unknown, time?: string): Repeat | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined)
  const anchor = typeof r.anchor === 'string' && DATE_KEY.test(r.anchor) ? { anchor: r.anchor } : {}
  const everyOf = (max: number) => { const n = int(r.every, 2, max); return n ? { every: n, ...anchor } : {} }
  if (r.kind === 'minutes') {
    const n = int(r.every, 1, REPEAT_MAX_EVERY.minutes)
    if (!n) return null
    const quiet = sanitizeQuiet(r.quiet ?? (time && r.end ? [{ from: r.end, to: time }] : []))
    const days = Array.isArray(r.days) ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))] : []
    return { kind: 'minutes', every: n, ...(quiet.length > 0 ? { quiet } : {}), ...(days.length > 0 && days.length < 7 ? { days } : {}) }
  }
  if (r.kind === 'interval') {
    const n = int(r.every, 1, REPEAT_MAX_EVERY.interval)
    return n ? { kind: 'interval', every: n, ...(n > 1 ? anchor : {}) } : null
  }
  if (r.kind === 'weekly' && Array.isArray(r.days)) {
    const days = [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))]
    return days.length > 0 ? { kind: 'weekly', days, ...everyOf(REPEAT_MAX_EVERY.weekly) } : null
  }
  if (r.kind === 'monthly') {
    const day = int(r.day, 1, 31)
    return { kind: 'monthly', ...(day ? { day } : {}), ...everyOf(REPEAT_MAX_EVERY.monthly) }
  }
  if (r.kind === 'yearly') {
    const month = int(r.month, 1, 12)
    const day = int(r.day, 1, 31)
    // A date both ways or not at all (then its first date's).
    const date = month && day && day <= daysIn(2024, month) ? { month, day } : {}
    return { kind: 'yearly', ...date, ...everyOf(REPEAT_MAX_EVERY.yearly) }
  }
  return null
}

/** Its snooze. `nagMin`: how 0.16.0's previews kept "ring again until done", both in one. */
const cleanSnooze = (t: Record<string, unknown>): Pick<SeriesTodo, 'snoozeMin' | 'autoSnooze'> => {
  const min = [t.snoozeMin, t.nagMin].find((m): m is number => typeof m === 'number' && m >= SNOOZE_LEAST && m <= SNOOZE_MOST)
  return {
    ...(min !== undefined && Math.round(min) !== SNOOZE_MINUTES ? { snoozeMin: Math.round(min) } : {}),
    ...(t.autoSnooze === true || (min !== undefined && min === t.nagMin) ? { autoSnooze: true as const } : {}),
  }
}

const sanitizeSeriesTodo = (t: Record<string, unknown>): SeriesTodo => ({
  ...(typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) && t.durationMs > 0 ? { durationMs: t.durationMs } : {}),
  ...(t.after === 'done' ? { after: 'done' as const } : {}),
  ...(sanitizeTag(t.tag) ? { tag: sanitizeTag(t.tag)! } : {}),
  ...(cleanGaps(t.gaps) ? { gaps: cleanGaps(t.gaps)! } : {}),
  ...cleanSnooze(t),
})

/**
 * The well-formed groups in untrusted JSON (storage or an imported file). A series without a
 * zone (from before zones, #9) gets `defaultZone`, the app's current one: the zone it was most likely made in.
 */
/** A stored `endsBy`, or null: a finite `since` and at least Occurrences or Duration. */
function sanitizeEndsBy(v: unknown): EndsBy | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
  const since = num(r.since)
  if (since === undefined) return null
  const e = cleanEnds({
    count: num(r.count), lengthMs: num(r.lengthMs), untilTs: num(r.untilTs),
    until: typeof r.until === 'string' && DATE_KEY.test(r.until) ? r.until : undefined,
  })
  const before = num(r.before)
  return e.count !== undefined || e.lengthMs !== undefined ? { ...e, since, ...(before !== undefined && before > 0 ? { before: Math.round(before) } : {}) } : null
}

export function sanitizeGroups(data: unknown, defaultZone: string = displayZone()): GroupRecord[] {
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  return data.flatMap((x): GroupRecord[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    if (r.kind !== 'series' || typeof r.id !== 'string' || seen.has(r.id)) return []
    if (typeof r.time !== 'string' || !CLOCK_RE.test(r.time) || typeof r.from !== 'string' || !DATE_KEY.test(r.from)) return []
    const time = r.time
    const repeat = sanitizeRepeat(r.repeat, time)
    if (!repeat) return []
    seen.add(r.id)
    const alarms = Array.isArray(r.alarms) ? r.alarms.filter((a): a is number => typeof a === 'number' && Number.isFinite(a)) : []
    const skips = Array.isArray(r.skips) ? r.skips.filter((d): d is string => typeof d === 'string' && OCCURRENCE_KEY.test(d)) : []
    // Sun times are daily: a minutes repeat has none.
    const sun = repeat.kind === 'minutes' ? null : sanitizeSunAnchor(r.sun)
    const ms = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
    const untilTs = ms(r.untilTs)
    const fromTs = ms(r.fromTs)
    const endsBy = sanitizeEndsBy(r.endsBy)
    const made: SeriesRecord = {
      id: r.id,
      kind: 'series',
      ownName: readOwnName(r),
      time,
      zone: r.zone === LOCAL_ZONE || isValidZone(r.zone) ? r.zone as string : defaultZone,
      repeat,
      alarms,
      from: r.from,
      ...(typeof r.until === 'string' && DATE_KEY.test(r.until) ? { until: r.until } : {}),
      ...(untilTs !== undefined ? { untilTs } : {}),
      ...(fromTs !== undefined ? { fromTs } : {}),
      ...(endsBy ? { endsBy } : {}),
      ...(skips.length > 0 ? { skips } : {}),
      ...(r.paused === true ? { paused: true } : {}),
      ...(sun ? { sun } : {}),
      ...(isSound(r.sound) ? { sound: r.sound } : {}),
      ...(typeof r.collectionId === 'string' && r.collectionId && r.collectionId !== 'default' ? { collectionId: r.collectionId } : {}),
      ...(r.todo && typeof r.todo === 'object' ? { todo: sanitizeSeriesTodo(r.todo as Record<string, unknown>) } : {}),
      ...(sanitizeTag(r.tag) ? { tag: sanitizeTag(r.tag) } : {}),
    }
    // Counted from done, one saved before 0.16.0 may have an end moment made from its Occurrences.
    return [nextAfterDone(made) ? recountEnds(made) : made]
  })
}
