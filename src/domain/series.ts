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
import type { AlarmSound } from './sounds.ts'
import { isSound } from './sounds.ts'
import type { SunAnchor } from './sunEvents.ts'
import { isAtSun, sanitizeSunAnchor } from './sunEvents.ts'
import { sunEventOnDay } from './sun.ts'
import { DAY } from './time.ts'
import { displayZone, isValidZone, wallParts, wallToEpoch } from './zones.ts'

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

/** Kinds of repeat and the most of their unit an every-N cadence takes. */
export const REPEAT_MAX_EVERY = { interval: 365, weekly: 52, monthly: 120, yearly: 100 } as const

export interface SeriesRecord {
  id: string
  /** Groups to come (TLC-9: hand-picked sets, TLC-6: sunrise and sunset) share this record shape. */
  kind: 'series'
  label: string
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
  /** Dates whose occurrence was deleted on its own. */
  skips?: string[]
  /** Paused: no new occurrences are made, and those ahead are removed. */
  paused?: boolean
  /** The group its occurrences are in (domain/collections); absent = Default. */
  collectionId?: string
  /** A repeating todo (domain/todos): each occurrence made gets a todo record of its own, with this length. */
  todo?: { durationMs?: number }
}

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

/** When a series' occurrence on `date` is (NaN for a sun time on a day without one). */
export function occurrenceTs(s: Pick<SeriesRecord, 'time' | 'sun' | 'zone'>, date: string): number {
  const [y, m, d] = parseKey(date)
  const zone = seriesZone(s)
  if (s.sun) return sunEventOnDay(wallToEpoch(y, m, d, 12, 0, 0, 0, zone), s.sun, s.sun.event, zone) ?? NaN
  const [hh, mm] = s.time.split(':').map(Number)
  return wallToEpoch(y, m, d, hh, mm, 0, 0, zone)
}

/** A sun time exists on `date` (the sun rises or sets); a clock time always does. */
const hasTime = (s: SeriesRecord, date: string) => !s.sun || Number.isFinite(occurrenceTs(s, date))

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

/** Whether the series runs on `date` (inside its dates, not skipped, and on its days). */
export function occursOn(s: SeriesRecord, date: string): boolean {
  if (date < s.from || (s.until && date > s.until) || s.skips?.includes(date)) return false
  return repeatOn(s.repeat, s.from, date) && hasTime(s, date)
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

/** The series' next occurrence after `now` (searching a little over a year), or null. */
export function nextOccurrence(s: SeriesRecord, now: number): { date: string; ts: number } | null {
  if (s.paused) return null
  let date = firstDateAhead(s, now)
  for (let k = 0; k < 400; k++, date = nextCandidate(s, date)) {
    if (s.until && date > s.until) return null
    if (!occursOn(s, date)) continue
    const ts = occurrenceTs(s, date)
    if (ts > now) return { date, ts }
  }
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

/** A computed occurrence's id: "v:<series>@<date>". */
export const virtualId = (seriesId: string, date: string) => `v:${seriesId}@${date}`

/** The series and date a computed occurrence's id names, or null. */
export function parseVirtualId(id: string): { seriesId: string; date: string } | null {
  const m = /^v:(.+)@(\d{4}-\d{2}-\d{2})$/.exec(id)
  return m ? { seriesId: m[1], date: m[2] } : null
}

/**
 * Occurrences between `from` and `to` that aren't stored (past the horizon), computed for the
 * timeline: for each running series, every date it runs on whose occurrence is still ahead of
 * `now` and has no instant yet. Shown only (`virtual`); never stored unless tapped.
 */
export function virtualOccurrences(groups: readonly GroupRecord[], instants: readonly InstantRecord[], now: number, from: number, to: number): InstantRecord[] {
  const have = new Set(instants.filter(isOccurrence).map(i => `${i.seriesId}@${i.occurrence}`))
  const ids = new Set(instants.map(i => i.id))
  const out: InstantRecord[] = []
  for (const s of groups) {
    if (s.kind !== 'series' || s.paused) continue
    const last = dateKey(to, seriesZone(s))
    const first = from > now ? dateKey(from, seriesZone(s)) : firstDateAhead(s, now)
    const start = out.length
    for (let date = first < s.from ? s.from : first; date <= last && out.length - start < MAX_VIRTUAL_OCCURRENCES; date = nextCandidate(s, date)) {
      if (s.until && date > s.until) break
      if (have.has(`${s.id}@${date}`) || !occursOn(s, date)) continue
      const ts = occurrenceTs(s, date)
      if (ts <= now || ts < from || ts > to) continue
      const id = virtualId(s.id, date)
      // A stored one keeps the id it had as a virtual one.
      if (ids.has(id)) continue
      out.push({
        id,
        tsEpochMs: ts,
        label: s.label,
        ...(s.alarms.length > 0 ? { alarms: s.alarms.map((offsetMs, k) => ({ id: `${id}#${k}`, offsetMs, ...soundPart(s) })) } : {}),
        seriesId: s.id,
        occurrence: date,
        ...(s.sun ? { sun: s.sun } : {}),
        virtual: true,
      })
    }
  }
  return out
}

/** The `sound` an occurrence's alarms get from their series (none: the default tone). */
const soundPart = (s: SeriesRecord): { sound?: AlarmSound } => (s.sound ? { sound: s.sound } : {})

/** A new occurrence instant for `date`, with the series' alarms. */
export function newOccurrence(s: SeriesRecord, date: string, ids: { instant: () => string; alarm: () => string }): InstantRecord {
  return {
    id: ids.instant(),
    tsEpochMs: occurrenceTs(s, date),
    label: s.label,
    favorite: false,
    ...(s.alarms.length > 0 ? { alarms: s.alarms.map(offsetMs => ({ id: ids.alarm(), offsetMs, ...soundPart(s) })) } : {}),
    seriesId: s.id,
    occurrence: date,
    ...(s.sun ? { sun: s.sun } : {}),
  }
}

/**
 * The occurrences to make: for each running series, every date it runs on from now (never
 * before: no back-filling the past) to `until`, that has no occurrence yet.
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
    if (s.kind !== 'series' || s.paused) continue
    const last = dateKey(until, seriesZone(s))
    for (let date = firstDateAhead(s, now); date <= last; date = nextCandidate(s, date)) {
      if (s.until && date > s.until) break
      if (have.has(`${s.id}@${date}`) || !occursOn(s, date)) continue
      const ts = occurrenceTs(s, date)
      if (ts <= now || ts > until) continue
      out.push(newOccurrence(s, date, ids))
    }
  }
  return out
}

/**
 * Spare copies of an occurrence (the same series and date more than once): all but the one to
 * keep (edited on its own, else with an alarm answered, else the first stored), and only copies
 * nothing was done to, so nothing anyone touched is ever lost.
 */
export function duplicateOccurrences(instants: readonly InstantRecord[]): string[] {
  const byKey = new Map<string, InstantRecord[]>()
  for (const i of instants) {
    if (!isOccurrence(i)) continue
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
  return { ...rest, tsEpochMs: ts, label: s.label, ...(alarms.length > 0 ? { alarms } : {}), ...(s.sun ? { sun: s.sun } : {}) }
}

/**
 * The rule parts an occurrence carries: its name, time of day and alarms (not its snoozes), and
 * its sun anchor while it still sits on its sunrise or sunset (`sun` is then undefined: moved off
 * it, the rule becomes that clock time).
 */
export function ruleFromOccurrence(inst: InstantRecord, zone?: string): Pick<SeriesRecord, 'label' | 'time' | 'alarms' | 'sun' | 'sound'> {
  const own = (inst.alarms ?? []).filter(a => !a.snoozeOf)
  return {
    label: inst.label,
    time: clockKey(inst.tsEpochMs, zone),
    alarms: own.map(a => a.offsetMs).sort((a, b) => b - a),
    sun: isAtSun(inst) ? inst.sun : undefined,
    // A series has one sound for its alarms: the one at the instant's, else the first.
    sound: (own.find(a => a.offsetMs === 0) ?? own[0])?.sound,
  }
}

/** Whether the series still rings before `date`: an occurrence on an earlier date that is ahead of `now`. */
export function occursAheadBefore(s: SeriesRecord, date: string, now: number): boolean {
  if (s.paused) return false
  for (let d = firstDateAhead(s, now); d < date; d = nextCandidate(s, d)) {
    if (s.until && d > s.until) return false
    if (occursOn(s, d) && occurrenceTs(s, d) > now) return true
  }
  return false
}

/**
 * A series split at `date` ("apply to all future" on an occurrence while earlier ones are still
 * ahead): the old one ends the day before, keeping its rule; the new one runs from `date` with
 * `rule`. Skipped dates go with the part they fall in.
 */
export function splitSeries(s: SeriesRecord, date: string, rule: Partial<Pick<SeriesRecord, 'label' | 'time' | 'alarms' | 'repeat' | 'sun' | 'sound'>>, id = newGroupId()): [SeriesRecord, SeriesRecord] {
  const prev = prevDateKey(date)
  const before = s.skips?.filter(d => d < date) ?? []
  const after = s.skips?.filter(d => d >= date) ?? []
  const { skips: _s, until: _u, ...base } = s
  void _s
  void _u
  const old: SeriesRecord = { ...base, until: s.until && s.until < prev ? s.until : prev, ...(before.length > 0 ? { skips: before } : {}) }
  const next: SeriesRecord = { ...base, ...rule, id, from: date, ...(s.until ? { until: s.until } : {}), ...(after.length > 0 ? { skips: after } : {}) }
  return [old, next]
}

/**
 * A new series that `inst` starts (it becomes the first occurrence; at a sunset, it repeats at
 * each sunset), on the clock of `zone`: by default the app's current zone, the zone it is made in.
 */
export function seriesFromInstant(inst: InstantRecord, repeat: Repeat, id = newGroupId(), zone: string = displayZone()): SeriesRecord {
  const z = seriesZone({ zone })
  const { sun, sound, ...rule } = ruleFromOccurrence(inst, z)
  return { id, kind: 'series', ...rule, zone, ...(sun ? { sun } : {}), ...(sound ? { sound } : {}), repeat, from: dateKey(inst.tsEpochMs, z), ...(inst.collectionId ? { collectionId: inst.collectionId } : {}) }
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

/**
 * "Daily", "Weekdays", "Weekends", "Mon, Wed, Fri", "Every 3 days", "Every 2 weeks: Mon, Thu",
 * "Monthly on the 3rd", "Every 3 months on the 3rd", "Yearly on Dec 3". `from` (the series' first
 * date) fills in a monthly or yearly day the rule leaves to it.
 */
export function describeRepeat(r: Repeat, from?: string): string {
  switch (r.kind) {
    case 'interval': return r.every <= 1 ? 'Daily' : `Every ${r.every} days`
    case 'weekly': return r.every && r.every > 1
      ? (r.days.length === 0 ? every(r.every, 'week') : `${every(r.every, 'week')}: ${sameDays(r.days, EVERY_DAY) ? 'every day' : weekDays(r.days)}`)
      : weekDays(r.days)
    case 'monthly': return joined(every(r.every, 'month') || 'Monthly', monthDayText(r, from))
    case 'yearly': return joined(every(r.every, 'year') || 'Yearly', yearDayText(r, from))
  }
}

/** The same, short, for tight spots: "Daily", "Wkdays", "Wkends", "MWF", "Every 3d", "2wk MTh", "Monthly", "3mo", "Yearly". */
export function describeRepeatShort(r: Repeat): string {
  const letters = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
  const short = (days: readonly number[]) =>
    days.length === 0 ? 'Weekly' : sameDays(days, EVERY_DAY) ? 'Daily' : sameDays(days, WEEKDAYS) ? 'Wkdays' : sameDays(days, WEEKENDS) ? 'Wkends'
      : [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => letters[d]).join('')
  switch (r.kind) {
    case 'interval': return r.every <= 1 ? 'Daily' : `Every ${r.every}d`
    case 'weekly': return r.every && r.every > 1 ? (r.days.length === 0 ? `Every ${r.every}wk` : `${r.every}wk ${short(r.days)}`) : short(r.days)
    case 'monthly': return r.every && r.every > 1 ? `${r.every}mo` : 'Monthly'
    case 'yearly': return r.every && r.every > 1 ? `${r.every}y` : 'Yearly'
  }
}

/** How many units apart an every-N repeat's dates are (1 when it runs every week, month or year; a day count for interval). */
export const repeatEvery = (r: Repeat): number => (r.kind === 'interval' ? r.every : r.every ?? 1)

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

export function sanitizeRepeat(raw: unknown): Repeat | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined)
  const anchor = typeof r.anchor === 'string' && DATE_KEY.test(r.anchor) ? { anchor: r.anchor } : {}
  const everyOf = (max: number) => { const n = int(r.every, 2, max); return n ? { every: n, ...anchor } : {} }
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

const sanitizeSeriesTodo = (t: Record<string, unknown>): { durationMs?: number } =>
  (typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) && t.durationMs > 0 ? { durationMs: t.durationMs } : {})

/**
 * The well-formed groups in untrusted JSON (storage or an imported file). A series without a
 * zone (from before zones, #9) gets `defaultZone`, the app's current one: the zone it was most likely made in.
 */
export function sanitizeGroups(data: unknown, defaultZone: string = displayZone()): GroupRecord[] {
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  return data.flatMap((x): GroupRecord[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    const repeat = sanitizeRepeat(r.repeat)
    if (r.kind !== 'series' || typeof r.id !== 'string' || seen.has(r.id) || !repeat) return []
    if (typeof r.time !== 'string' || !CLOCK_RE.test(r.time) || typeof r.from !== 'string' || !DATE_KEY.test(r.from)) return []
    seen.add(r.id)
    const alarms = Array.isArray(r.alarms) ? r.alarms.filter((a): a is number => typeof a === 'number' && Number.isFinite(a)) : []
    const skips = Array.isArray(r.skips) ? r.skips.filter((d): d is string => typeof d === 'string' && DATE_KEY.test(d)) : []
    const sun = sanitizeSunAnchor(r.sun)
    return [{
      id: r.id,
      kind: 'series',
      label: typeof r.label === 'string' ? r.label : '',
      time: r.time,
      zone: r.zone === LOCAL_ZONE || isValidZone(r.zone) ? r.zone as string : defaultZone,
      repeat,
      alarms,
      from: r.from,
      ...(typeof r.until === 'string' && DATE_KEY.test(r.until) ? { until: r.until } : {}),
      ...(skips.length > 0 ? { skips } : {}),
      ...(r.paused === true ? { paused: true } : {}),
      ...(sun ? { sun } : {}),
      ...(isSound(r.sound) ? { sound: r.sound } : {}),
      ...(typeof r.collectionId === 'string' && r.collectionId && r.collectionId !== 'default' ? { collectionId: r.collectionId } : {}),
      ...(r.todo && typeof r.todo === 'object' ? { todo: sanitizeSeriesTodo(r.todo as Record<string, unknown>) } : {}),
    }]
  })
}
