// Pure formatting/parsing helpers for times and durations.
import { MARKS } from '../config/labels.ts'
import { DAY, HOUR, MINUTE, SECOND, WEEK } from './time.ts'
import { displayName } from './entities.ts'
import { parseSnoozeLabel } from './alarms.ts'
import { dispParts, dispTime, sameDispDay, wallParts, zoneFmt } from './zones.ts'

const pad2 = (n: number) => n.toString().padStart(2, '0')

/** "hh:mm:ss AM" in the display zone. */
export function formatClock12h(ts: number): string {
  const d = dispParts(ts)
  const h = d.hour
  const displayHour = h === 0 ? 12 : h > 12 ? h - 12 : h
  return `${pad2(displayHour)}:${pad2(d.minute)}:${pad2(d.second)} ${h >= 12 ? 'PM' : 'AM'}`
}

/** Compact clock for chips and tags: "6:00p", or "6:04:13p" with seconds; in the display zone, or `zone`. */
export function formatClockCompact(ts: number, withSeconds: boolean, zone?: string): string {
  const d = zone ? wallParts(ts, zone) : dispParts(ts)
  const h = d.hour
  const hour = h % 12 === 0 ? 12 : h % 12
  const seconds = withSeconds ? `:${pad2(d.second)}` : ''
  return `${hour}:${pad2(d.minute)}${seconds}${h >= 12 ? 'p' : 'a'}`
}

/**
 * A time in a second zone, for the Now and Cursor tags (#9): "4:50p LA", with that zone's weekday
 * when its day isn't the phone's ("2:00a Sun NY"); `withSeconds` as the tag's own clock has them.
 */
export function formatZoneClock(ts: number, zone: string, short: string, withSeconds = false): string {
  const there = wallParts(ts, zone)
  const here = wallParts(ts)
  const day = there.day !== here.day ? ` ${zoneFmt('fmt.weekday', { weekday: 'short' }, zone).format(ts)}` : ''
  return `${formatClockCompact(ts, withSeconds, zone)}${day} ${short}`
}

/**
 * How long ago or until, for chips: "now", "45s ago", "in 6m", "2h 5m ago", "3d 4h ago".
 * `deltaMs` is the event's time minus now (negative = past). Units are floored.
 */
export function formatRelativeShort(deltaMs: number, units?: LengthUnits): string {
  const abs = Math.abs(deltaMs)
  if (abs < SECOND) return 'now'
  const text = formatDurationShort(abs, units)
  return deltaMs < 0 ? `${text} ago` : `in ${text}`
}

/** How a length of a week or more is counted, when not the usual way (days, then months, then years): SpanRecord.units. */
export type LengthUnits = 'weeks'

/** "12w 3d", "40w": weeks and days, floored, however long (a pregnancy, a baby's age). */
function formatWeeks(abs: number): string {
  const w = Math.floor(abs / WEEK)
  const d = Math.floor((abs % WEEK) / DAY)
  return d ? `${w}w ${d}d` : `${w}w`
}

/** Average month and year, for lengths (a length has no calendar: "6mo" is about 182 days). */
const MONTH_MS = 30.4375 * DAY
const YEAR_MS = 365.25 * DAY

/**
 * A length in its two largest units, floored: "45s", "26m", "1h 5m", "2d 3h"; from 60 days months
 * ("6mo 12d") and from a year years ("1y 2mo", "12y"). For tight spots like live-lane chips.
 * `units` 'weeks': from a week, weeks and days instead ("12w 3d").
 */
export function formatDurationShort(ms: number, units?: LengthUnits): string {
  const abs = Math.abs(ms)
  if (units === 'weeks' && abs >= WEEK) return formatWeeks(abs)
  if (abs >= 10 * YEAR_MS) return `${Math.floor(abs / YEAR_MS)}y`
  if (abs >= YEAR_MS) {
    const y = Math.floor(abs / YEAR_MS)
    const mo = Math.floor((abs - y * YEAR_MS) / MONTH_MS)
    return mo ? `${y}y ${mo}mo` : `${y}y`
  }
  if (abs >= 60 * DAY) {
    const mo = Math.floor(abs / MONTH_MS)
    const d = Math.floor((abs - mo * MONTH_MS) / DAY)
    return d ? `${mo}mo ${d}d` : `${mo}mo`
  }
  if (abs < MINUTE) return `${Math.floor(abs / SECOND)}s`
  if (abs < HOUR) return `${Math.floor(abs / MINUTE)}m`
  if (abs < DAY) {
    const h = Math.floor(abs / HOUR)
    const m = Math.floor((abs % HOUR) / MINUTE)
    return m ? `${h}h ${m}m` : `${h}h`
  }
  const d = Math.floor(abs / DAY)
  const h = Math.floor((abs % DAY) / HOUR)
  return h ? `${d}d ${h}h` : `${d}d`
}

/** Text cut to `max` characters with an ellipsis: "Cooking" stays, "Making dinner" becomes "Making…" at 8. */
export const truncateText = (text: string, max: number): string =>
  (text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text)

/**
 * Duration as "D days, hh:mm:ss", "hh:mm:ss", "mm:ss", or "00:ss" (under a minute). Never shows milliseconds.
 * Negative input is treated as zero; callers handle the sign.
 */
export function formatDurationHMS(ms: number): string {
  let rest = Math.max(0, Math.floor(ms))
  const days = Math.floor(rest / DAY); rest -= days * DAY
  const hours = Math.floor(rest / HOUR); rest -= hours * HOUR
  const minutes = Math.floor(rest / MINUTE); rest -= minutes * MINUTE
  const seconds = Math.floor(rest / SECOND); rest -= seconds * SECOND
  if (days > 0) return `${days} day${days !== 1 ? 's' : ''}, ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  if (hours > 0) return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  if (minutes > 0) return `${pad2(minutes)}:${pad2(seconds)}`
  return `00:${pad2(seconds)}`
}

/** "+01:05:30", "-2 days, 03:00:00"; from 2 days the short form ("+45d 3h", "-6mo 12d"): seconds stop mattering. */
export function formatSignedDuration(ms: number): string {
  const abs = Math.abs(ms)
  return `${ms >= 0 ? '+' : '-'}${abs >= 2 * DAY ? formatDurationShort(abs) : formatDurationHMS(abs)}`
}

/** Coarser duration used in lists: never shows milliseconds; from 60 days months and years ("6mo 12d"). */
export function formatDurationCoarse(ms: number, units?: LengthUnits): string {
  const abs = Math.abs(ms)
  if (units === 'weeks' && abs >= WEEK) return formatWeeks(abs)
  if (abs >= 60 * DAY) return formatDurationShort(abs)
  const days = Math.floor(abs / DAY)
  const rest = abs - days * DAY
  const hours = Math.floor(rest / HOUR)
  const minutes = Math.floor((rest % HOUR) / MINUTE)
  const seconds = Math.floor((rest % MINUTE) / SECOND)
  if (days > 0) return `${days} day${days !== 1 ? 's' : ''}, ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  if (hours > 0) return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  return `${pad2(minutes)}:${pad2(seconds)}`
}

export function formatRelativeCoarse(ms: number): string {
  return `${ms >= 0 ? '+' : '-'}${formatDurationCoarse(ms)}`
}

// Formatters follow the phone's zone (domain/zones zoneFmt: one made once would keep the zone it was made in).
const dateTimeFmt = () => zoneFmt('fmt.dateTime', { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
export const formatDateTime = (ts: number) => dateTimeFmt().format(ts)

const shortDateFmt = () => zoneFmt('fmt.shortDate', { weekday: 'short', month: 'short', day: 'numeric' })
export const formatShortDate = (ts: number) => shortDateFmt().format(ts)

const yearFmt = () => zoneFmt('fmt.year', { year: 'numeric' })
const monthDayFmt = () => zoneFmt('fmt.monthDay', { month: 'short', day: 'numeric' })

/** Half a year or more on screen: dates say their year even this year. */
export const YEAR_ZOOM_MS = 180 * DAY

/** "Sat, Oct 24", with the year when it isn't `now`'s or `withYear` ("Sat, Apr 3, 2027"). */
export function formatDayLabel(ts: number, now: number, withYear = false): string {
  const other = dispParts(ts).year !== dispParts(now).year
  return formatShortDate(ts) + (other || withYear ? `, ${yearFmt().format(ts)}` : '')
}

/** "Oct 24", with the year when it isn't `now`'s or `withYear` ("Oct 24, 2027"). */
export function formatMonthDay(ts: number, now: number, withYear = false): string {
  const other = dispParts(ts).year !== dispParts(now).year
  return monthDayFmt().format(ts) + (other || withYear ? `, ${yearFmt().format(ts)}` : '')
}

/** "4:20p", with its date when it isn't today: "Jan 3 12:00a". */
export const formatClockOnDay = (ts: number, now: number): string =>
  (sameDispDay(ts, now) ? '' : `${formatMonthDay(ts, now)} `) + formatClockCompact(ts, false)

/**
 * How a chip states its time at a zoom (`visibleMs` on screen): the time ("7:20a"); with the date
 * from 2 days on screen ("Oct 24 7:20a"); only the date from 2 months ("Oct 24"); the year when it
 * isn't this year's or from half a year on screen ("Oct 24, 2027").
 */
export function formatChipTime(ts: number, now: number, visibleMs: number, withSeconds: boolean): string {
  if (visibleMs < 2 * DAY) return formatClockCompact(ts, withSeconds)
  const date = formatMonthDay(ts, now, visibleMs >= YEAR_ZOOM_MS)
  return visibleMs >= 60 * DAY ? date : `${date} ${formatClockCompact(ts, withSeconds)}`
}

/** Calendar days covered by [start, end], e.g. "Thu, Oct 2" or "Thu, Oct 2 – Sat, Oct 4". */
export function formatDateRange(start: number, end: number, now: number): string {
  const sameDay = sameDispDay(start, end)
  const yearSuffix = (t: number) => (dispParts(t).year !== dispParts(now).year ? `, ${yearFmt().format(t)}` : '')
  const fa = formatShortDate(start) + yearSuffix(start)
  return sameDay ? fa : `${fa} – ${formatShortDate(end)}${yearSuffix(end)}`
}

// --- Time entry ---

/** "±hh:mm:ss" with a leading "-" only for negative values. */
export function formatDurationForInput(ms: number): string {
  const abs = Math.abs(ms)
  const h = Math.floor(abs / HOUR)
  const m = Math.floor((abs % HOUR) / MINUTE)
  const s = Math.floor((abs % MINUTE) / SECOND)
  return `${ms < 0 ? '-' : ''}${pad2(h)}:${pad2(m)}:${pad2(s)}`
}

/** Parses "[+-]hh:mm:ss" (hours up to 99) into signed milliseconds. Throws on bad input. */
export function parseDurationInput(text: string): number {
  const negative = text.trim().startsWith('-')
  const parts = text.trim().replace(/^[+-]/, '').split(':')
  if (parts.length !== 3) throw new Error('Expected hh:mm:ss')
  const [h, m, s] = parts.map(p => Number.parseInt(p, 10))
  if ([h, m, s].some(Number.isNaN)) throw new Error('Invalid time values')
  if (h > 99 || m > 59 || s > 59 || h < 0 || m < 0 || s < 0) throw new Error('Time values out of range')
  const total = h * HOUR + m * MINUTE + s * SECOND
  return negative ? -total : total
}

/** Converts a 12h clock reading into 24h hours. */
export function to24h(hour12: number, pm: boolean): number {
  const h = hour12 % 12
  return pm ? h + 12 : h
}

/** Same calendar day as `dayOf`, at the given wall-clock time in the display zone. */
export function atClockTimeOnDay(dayOf: number, hours24: number, minutes: number, seconds: number): number {
  const d = dispParts(dayOf)
  return dispTime(d.year, d.month, d.day, hours24, minutes, seconds)
}

/** Marks a snooze in short names: "Test Alarm ⟲2" (config/labels). */
export const SNOOZE_MARK = MARKS.snooze

/** An instant's name as shown on its timeline chip; snoozes become "Base ⟲N". */
export function chipName(label: string): string {
  const snooze = parseSnoozeLabel(label)
  return snooze ? `${displayName(snooze.base)} ${SNOOZE_MARK}${snooze.count}` : displayName(label)
}

/** Saved chips show seconds only when the finest visible tick is shorter than `thresholdMs`. */
export const showsSeconds = (finestTickMs: number, thresholdMs: number): boolean => finestTickMs < thresholdMs


// ---------------------------------------------------------------------------
// Durations at the granularity that matters. One rule for every length the timeline shows
// (span readings, live lanes, alarm offsets, the stopwatch): the finest of
//   - what the zoom can resolve: a unit spanning at least DURATION_UNIT_PX on screen;
//   - what the length calls for: under a minute shows ms (a stopwatch's first lap), under an
//     hour seconds, so short spans never read as a bare "1m";
//   - for a snapped or typed value (an alarm's offset: `exact`), what the value holds, so 1m 30s
//     never reads "1m". Exact values skip the length rule: 15 minutes stays "15m".

/** Units a duration is shown to, coarsest first: minutes ("26m"), seconds, tenths, ms. */
export type DurationStep = typeof MINUTE | typeof SECOND | 100 | 1

/** How many px of the time axis one unit should span before the zoom shows it. */
const DURATION_UNIT_PX = 30

/** The finest unit the zoom resolves (no zoom: minutes). */
function zoomStep(msPerPx: number | undefined): DurationStep {
  if (msPerPx === undefined) return MINUTE
  const unit = msPerPx * DURATION_UNIT_PX
  return unit >= MINUTE ? MINUTE : unit >= SECOND ? SECOND : unit >= 100 ? 100 : 1
}

/** The finest unit a value holds: 90s holds seconds, 1.5s tenths. */
function exactStep(abs: number): DurationStep {
  const t = Math.round(abs)
  return t % 100 ? 1 : t % SECOND ? 100 : t % MINUTE ? SECOND : MINUTE
}

/** The finest unit a duration is shown to (see above). `msPerPx`: the zoom; `exact`: a snapped or typed value. */
export function durationStep(ms: number, o: { msPerPx?: number; exact?: boolean } = {}): DurationStep {
  const abs = Math.abs(ms)
  const byValue: DurationStep = o.exact ? exactStep(abs) : abs < MINUTE ? 1 : abs < HOUR ? SECOND : MINUTE
  return Math.min(zoomStep(o.msPerPx), byValue) as DurationStep
}

/**
 * A length to a unit: "26m" / "1h 5m" (minutes), "26:13" / "1:05:13" (seconds), "26:13.4", "0:04.050".
 * In weeks (`units`), from a week: "12w 3d", and "12w 3d 4:05:13" at a finer unit.
 */
export function formatDurationTo(ms: number, step: DurationStep, units?: LengthUnits): string {
  const abs = Math.abs(ms)
  if (step >= MINUTE) return formatDurationShort(abs, units)
  const t = Math.floor(abs / step) * step
  const weeks = units === 'weeks' && t >= WEEK
  const rest = weeks ? t % DAY : t
  const h = Math.floor(rest / HOUR)
  const m = Math.floor((rest % HOUR) / MINUTE)
  const s = Math.floor((rest % MINUTE) / SECOND)
  const frac = step === SECOND ? '' : step === 100 ? `.${Math.floor((rest % SECOND) / 100)}` : `.${(rest % SECOND).toString().padStart(3, '0')}`
  const clock = h > 0 || weeks ? `${h}:${pad2(m)}:${pad2(s)}${frac}` : `${m}:${pad2(s)}${frac}`
  return weeks ? `${formatWeeks(t)} ${clock}` : clock
}

/** A length at the granularity that matters (durationStep). */
export const formatDuration = (ms: number, o: { msPerPx?: number; exact?: boolean; units?: LengthUnits } = {}): string =>
  formatDurationTo(ms, durationStep(ms, o), o.units)

/** A live span's length at this zoom (formatDuration): "1h 5m" zoomed out, "26:13", "26:13.4", "26:13.457". */
export const formatLiveSpan = (ms: number, msPerPx: number): string => formatDuration(ms, { msPerPx })
