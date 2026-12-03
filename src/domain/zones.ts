// Time zones (#9, docs/prd_world_clock.md). Pure apart from reading the phone's zone.
//
// The display zone is the app's current zone: the timeline reads in it, "today" is its day, a
// repeat on "Wherever I am" rings on its clock and the sun is its place's. It is the phone's
// unless the user picked another (Settings › Places, the zone pill); the phone's zone only sets
// it, on first open and when the phone changes zone (Android does on arrival, services/zoneWatch).
// Every wall-clock reading goes through `wallParts`/`wallToEpoch`/`offsetMin`: with no zone, the
// display zone's (Date's local methods when that is the phone's, the fast common case); with one,
// that zone's (a repeat fixed to the zone it was made in, a second zone's labels), from its UTC
// offsets (Intl; cached in 15-minute buckets, the finest step any zone changes on).
import { MINUTE } from './time.ts'

// ---------------------------------------------------------------------------
// The phone's zone

let phone: string | null = null

/** The phone's IANA zone ("America/Los_Angeles"), as of the last `refreshPhoneZone`. */
export function phoneZone(): string {
  return phone ?? refreshPhoneZone()
}

/** Reads the phone's zone again (services/zoneWatch, on resume and every minute). Returns it. */
export function refreshPhoneZone(): string {
  phone = readPhoneZone()
  return phone
}

const readPhoneZone = (): string => {
  try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
}

let view: string | null = null

/** Picks the zone the timeline reads in (null: the phone's). Set from settings (`zones.view`). */
export function setViewZone(zone: string | null): void {
  view = zone && isValidZone(zone) ? zone : null
}

/** The zone the timeline reads in: the one picked, else the phone's. */
export function displayZone(): string {
  return view ?? phoneZone()
}

/** The display zone as `wallParts`/`wallToEpoch` take it: undefined when it is the phone's. */
const dispArg = (): string | undefined => (view && view !== phoneZone() ? view : undefined)

/** Whether `zone` is a zone Intl knows. */
export function isValidZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true } catch { return false }
}

// ---------------------------------------------------------------------------
// Formatters that follow the phone

const localFmts = new Map<string, Intl.DateTimeFormat>()

/**
 * A formatter for the display zone (or `timeZone`). One made with no zone keeps the zone
 * it was made in, so module-level formatters went stale when the phone changed zone; these are
 * cached per zone instead.
 */
export function zoneFmt(key: string, options: Intl.DateTimeFormatOptions, timeZone?: string): Intl.DateTimeFormat {
  const zone = timeZone ?? displayZone()
  const k = `${key}|${zone}`
  let f = localFmts.get(k)
  if (!f) { f = new Intl.DateTimeFormat(undefined, { ...options, timeZone: zone }); localFmts.set(k, f) }
  return f
}

// ---------------------------------------------------------------------------
// Offsets and wall-clock parts

const partsFmts = new Map<string, Intl.DateTimeFormat>()
const offsets = new Map<string, number>()
const BUCKET = 15 * MINUTE

const rawOffsetMin = (ts: number, zone: string): number => {
  let f = partsFmts.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', era: 'short' })
    partsFmts.set(zone, f)
  }
  const p: Record<string, number> = {}
  let bc = false
  for (const part of f.formatToParts(ts)) {
    if (part.type === 'era') bc = part.value.startsWith('B')
    else if (part.type !== 'literal') p[part.type] = Number(part.value)
  }
  const year = bc ? 1 - p.year : p.year
  const wall = Date.UTC(year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return Math.round((wall - Math.floor(ts / 1000) * 1000) / MINUTE)
}

/** Minutes ahead of UTC at `ts` in `zone`: -480 for PST. Without a zone, the display zone's. */
export function offsetMin(ts: number, zone: string | undefined = dispArg()): number {
  if (!zone) return -new Date(ts).getTimezoneOffset()
  const k = `${zone}@${Math.floor(ts / BUCKET)}`
  let off = offsets.get(k)
  if (off === undefined) {
    // An offset changes on a 15-minute boundary at the finest, so the bucket's start speaks for it.
    off = rawOffsetMin(Math.floor(ts / BUCKET) * BUCKET, zone)
    if (offsets.size > 20000) offsets.clear()
    offsets.set(k, off)
  }
  return off
}

export interface WallParts {
  year: number
  /** 1–12. */
  month: number
  day: number
  hour: number
  minute: number
  second: number
  ms: number
  /** 0 = Sunday. */
  weekday: number
}

/** The wall clock at `ts` in `zone` (the display zone's when omitted). */
export function wallParts(ts: number, zone: string | undefined = dispArg()): WallParts {
  if (!zone) {
    const d = new Date(ts)
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), ms: d.getMilliseconds(), weekday: d.getDay() }
  }
  const d = new Date(ts + offsetMin(ts, zone) * MINUTE)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds(), ms: d.getUTCMilliseconds(), weekday: d.getUTCDay() }
}

/**
 * The moment a wall-clock time happens in `zone` (the display zone's when omitted), as `new Date(y,
 * m-1, d, h, mi)` does for the phone's: a time the clocks skip lands an hour later (read on the old
 * offset), and a time they repeat is the first of the two. Fields may overflow (day 32, hour 25),
 * as Date's do. `month` is 1–12.
 */
export function wallToEpoch(year: number, month: number, day: number, hour = 0, minute = 0, second = 0, ms = 0, zone: string | undefined = dispArg()): number {
  if (!zone) return new Date(year, month - 1, day, hour, minute, second, ms).getTime()
  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day)
  d.setUTCHours(hour, minute, second, ms)
  const utc = d.getTime()
  // The offsets a day either side: the same unless the clocks change near this time.
  const before = offsetMin(utc - 36 * 60 * MINUTE, zone)
  const after = offsetMin(utc + 36 * 60 * MINUTE, zone)
  const early = utc - before * MINUTE
  const late = utc - after * MINUTE
  const fits = (t: number, off: number) => offsetMin(t, zone) === off
  const a = fits(early, before)
  const b = fits(late, after)
  if (a && b) return Math.min(early, late)
  if (a) return early
  if (b) return late
  // Skipped (clocks went forward): read on the old offset, which lands an hour later.
  return early
}

/** The wall clock at `ts` in the display zone. */
export function dispParts(ts: number): WallParts {
  return wallParts(ts)
}

/**
 * The moment of a wall-clock time in the display zone, as `new Date(y, m-1, d, h, mi)` (fields may
 * overflow). `month` is 1–12.
 */
export function dispTime(year: number, month: number, day: number, hour = 0, minute = 0, second = 0, ms = 0): number {
  return wallToEpoch(year, month, day, hour, minute, second, ms)
}

/** Minutes ahead of UTC at `ts` in the display zone. */
export function dispOffsetMin(ts: number): number {
  return offsetMin(ts)
}

/** Midnight starting the display zone's day that holds `ts`, plus `days` days. */
export function dispDayStart(ts: number, days = 0): number {
  const d = dispParts(ts)
  return dispTime(d.year, d.month, d.day + days)
}

/** Whether two moments fall on the same day in the display zone. */
export function sameDispDay(a: number, b: number): boolean {
  const x = dispParts(a)
  const y = dispParts(b)
  return x.year === y.year && x.month === y.month && x.day === y.day
}

// ---------------------------------------------------------------------------
// Names

/** The city an IANA zone is named for: "America/New_York" → "New York", "UTC" → "UTC". */
export function zoneCity(zone: string): string {
  const last = zone.split('/').pop() ?? zone
  return last.replace(/_/g, ' ')
}

/**
 * A short name for labels: the initials of a name of several words ("Los Angeles" → "LA", "New
 * York" → "NY"), else its first three letters ("Chicago" → "Chi"); a name of three letters or
 * fewer as it is.
 */
export function shortPlaceName(name: string): string {
  const words = name.trim().split(/[\s,]+/).filter(Boolean)
  if (words.length === 0) return ''
  if (words.length > 1) return words.slice(0, 3).map(w => w[0].toUpperCase()).join('')
  const w = words[0]
  return w.length <= 3 ? w : w.slice(0, 3)
}

/** A zone's everyday name: "Eastern Time", "India Standard Time"; its city when the locale has none. */
export function zoneLongName(zone: string, ts = Date.now()): string {
  try {
    const name = zoneFmt('zones.long', { timeZoneName: 'longGeneric' }, zone).formatToParts(ts).find(p => p.type === 'timeZoneName')?.value
    if (name && !/^GMT[+-]/.test(name)) return name
  } catch { /* an old engine without longGeneric */ }
  return `${zoneCity(zone)} time`
}
