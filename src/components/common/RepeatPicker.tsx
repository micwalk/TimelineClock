// How something repeats (domain/series Repeat), in three modes (owner 2026-12-10):
// - Once (when offered): it doesn't.
// - Calendar: on days of the week (Daily, Weekdays, Weekends, or the letters), Monthly on its day
//   or Yearly on its date, with an optional Every N weeks, months or years (alternating weeks: 2).
// - Interval: every N minutes, hours or days of elapsed time. Minutes and hours run All day
//   (around the clock from the first one) or Between two times, Only on the days ticked (days
//   ticked turn Between on: a window from the start time). The minute stepper goes 1, 2, 5, 10,
//   15, 20, 30, 45 (a tap on the number types one); whole hours read as hours.
// Ends (every repeat, with `onEnds`): Occurrences, Duration and Until, any together, the first
// one reached ending it (domain/series RepeatEnds, endsFrom); a line under them says where.
// Used by a chip's Repeat tool, a todo's panel and the Alarm button's picker. `anchor` is the
// date it repeats from (the instant's, or the alarm's first): a monthly repeat takes its day of
// the month, a yearly one its date, and an every-N cadence counts from it (domain/series
// anchorRepeat), so the instant being repeated is always one of its dates.
import { useMemo, useState } from 'react'
import { REPEAT_UI } from '../../config/labels.ts'
import type { MinutesRepeat, Repeat, RepeatEnds, SeriesRecord } from '../../domain/series.ts'
import {
  EVERY_DAY, MAX_ENDS_COUNT, REPEAT_MAX_EVERY, WEEKDAYS, WEEKENDS, anchorRepeat, clockKey, clockWords, countOccurrences, dateKey, endsFrom, endsLengthText, hasEnds,
  isIntervalRepeat, minutesOfDay, nthOccurrenceTs, ordinal, parseEndsLength, repeatEvery, seriesZone, stepMinutes,
} from '../../domain/series.ts'
import { formatClockCompact, formatMonthDay } from '../../domain/format.ts'
import { parseAlarmTime } from '../../domain/alarmPicker.ts'
import { wallToEpoch } from '../../domain/zones.ts'

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Week order Monday first, as the letters read. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

const sameDays = (a: readonly number[], b: readonly number[]) => a.length === b.length && b.every(d => a.includes(d))

type Mode = 'once' | 'calendar' | 'interval'
/** An interval's unit: minutes and hours are a minutes repeat, days an interval one. */
type Unit = 'min' | 'hours' | 'days'
const UNITS: { unit: Unit; label: string }[] = [
  { unit: 'min', label: REPEAT_UI.units.min }, { unit: 'hours', label: REPEAT_UI.units.hours }, { unit: 'days', label: REPEAT_UI.units.days },
]

/** A repeat's mode. */
const modeOf = (r: Repeat | null): Mode => (r === null ? 'once' : isIntervalRepeat(r) ? 'interval' : 'calendar')

const parse = (date: string) => date.split('-').map(Number) as [number, number, number]

/** "HH:MM" from a typed time ("10", "10p", "1730"); an ambiguous 1–12 takes the first after `after` (minutes), else as typed. */
function readClock(text: string, after?: number): string | null {
  const t = parseAlarmTime(text)
  if (!t) return null
  let h = t.meridiem ? (t.h % 12) + (t.meridiem === 'pm' ? 12 : 0) : t.h
  if (!t.meridiem && t.h >= 1 && t.h <= 12 && after !== undefined && h * 60 + t.m <= after && (h + 12) * 60 + t.m > after) h += 12
  return `${String(h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`
}

/** The default end of a window that starts at `time`: 10:00p, or the day's last minute when it starts later. */
const defaultEnd = (time: string) => (minutesOfDay(time) < 22 * 60 ? '22:00' : '23:59')

/** Interval's first pick: every hour (often enough to be an interval, not so often it chimes). */
const FIRST_INTERVAL: MinutesRepeat = { kind: 'minutes', every: 60 }

export function RepeatPicker({ value, onChange, allowOnce = false, anchor = dateKey(Date.now()), time, onTime, ends, onEnds, start, from, zone, daysOnly = false }: {
  /** null: once (no repeat). */
  value: Repeat | null
  onChange: (r: Repeat | null) => void
  allowOnce?: boolean
  /** The date it repeats from ("YYYY-MM-DD"); today when not given. */
  anchor?: string
  /** Its time of day ("HH:MM"): a minutes repeat's window starts there. */
  time?: string
  /** The window's start typed (absent: shown, not editable). */
  onTime?: (time: string) => void
  /** How it ends now (the Ends options). */
  ends?: RepeatEnds
  /** Shows the Ends options (with a repeat picked). */
  onEnds?: (ends: RepeatEnds) => void
  /** The occurrence Occurrences and Duration count from (the first one). */
  start?: number
  /** The series' first date (its beat counts from it); `anchor` when not given. */
  from?: string
  /** The series' zone (fixed, or 'local'). */
  zone?: string
  /** No minutes or hours: something with a length of its own repeats (a block). */
  daysOnly?: boolean
}) {
  const [ay, am, ad] = parse(anchor)
  const pick = (r: Repeat) => onChange(anchorRepeat(r, anchor))
  const mode = modeOf(value)
  const minutes = value?.kind === 'minutes' ? value : null
  const n = value ? repeatEvery(value) : 1
  const startTime = time ?? '09:00'
  const [typing, setTyping] = useState(false)
  const chip = (label: string, on: boolean, act: () => void, title?: string, disabled = false) => (
    <button type="button" className={`repeat-chip glow-box${on ? ' is-on' : ''}`} aria-pressed={on} title={title} disabled={disabled} onClick={act}>{label}</button>
  )

  // --- Mode ---------------------------------------------------------------------------------
  const toMode = (m: Mode) => {
    if (m === mode) return
    if (m === 'once') { onChange(null); return }
    // To Calendar: daily, or the days a window ran on.
    if (m === 'calendar') { pick({ kind: 'weekly', days: minutes?.end && minutes.days ? [...minutes.days] : [...EVERY_DAY] }); return }
    if (daysOnly) pick({ kind: 'interval', every: 2 })
    else onChange(FIRST_INTERVAL)
  }

  // --- Calendar -----------------------------------------------------------------------------
  const weekDays = value?.kind === 'weekly' ? value.days : []
  const preset = (p: readonly number[]) => value?.kind === 'weekly' && sameDays(value.days, p)
  const setWeek = (days: number[]) => pick({ kind: 'weekly', days, ...(value?.kind === 'weekly' && n > 1 ? { every: n } : {}) })
  const toggleWeekDay = (d: number) => {
    const next = weekDays.includes(d) ? weekDays.filter(x => x !== d) : [...weekDays, d]
    if (next.length > 0) setWeek(next)
  }
  const calUnit = value?.kind === 'monthly' ? REPEAT_UI.units.months : value?.kind === 'yearly' ? REPEAT_UI.units.years : REPEAT_UI.units.weeks
  const calMax = value?.kind === 'monthly' ? REPEAT_MAX_EVERY.monthly : value?.kind === 'yearly' ? REPEAT_MAX_EVERY.yearly : REPEAT_MAX_EVERY.weekly
  /** Every N weeks, months or years (1: every one). */
  const calEvery = (k: number) => {
    if (!value || mode !== 'calendar') return
    const c = Math.min(calMax, Math.max(1, k))
    const { every: _e, anchor: _a, ...plain } = value as Exclude<Repeat, MinutesRepeat | { kind: 'interval' }>
    void _e
    void _a
    pick(c > 1 ? { ...plain, every: c } as Repeat : plain as Repeat)
  }
  const monthName = new Date(ay, am - 1, ad, 12).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  // --- Interval -----------------------------------------------------------------------------
  const unit: Unit = minutes ? (minutes.every % 60 === 0 ? 'hours' : 'min') : 'days'
  const count = minutes ? (unit === 'hours' ? minutes.every / 60 : minutes.every) : n
  /** A minutes repeat every `every` minutes, keeping its window and days. */
  const minutesOf = (every: number): MinutesRepeat => {
    const e = Math.min(REPEAT_MAX_EVERY.minutes, Math.max(1, every))
    return { kind: 'minutes', every: e, ...(minutes?.end ? { end: minutes.end } : {}), ...(minutes?.end && minutes.days ? { days: minutes.days } : {}) }
  }
  const setCount = (v: number) => {
    if (unit === 'min') onChange(minutesOf(v))
    else if (unit === 'hours') onChange(minutesOf(Math.min(24, Math.max(1, v)) * 60))
    else pick({ kind: 'interval', every: Math.min(REPEAT_MAX_EVERY.interval, Math.max(1, v)) })
  }
  const step = (dir: 1 | -1) => {
    if (unit === 'min') onChange(minutesOf(stepMinutes(minutes!.every, dir)))
    else if (unit === 'hours') { const h = minutes!.every / 60 + dir; onChange(minutesOf(h < 1 ? 45 : Math.min(24, h) * 60)) }
    else setCount(count + dir)
  }
  const pickUnit = (u: Unit) => {
    if (u === unit) return
    if (u === 'min') onChange(minutesOf(15))
    else if (u === 'hours') onChange(minutesOf(60))
    else pick({ kind: 'interval', every: 2 })
  }
  // Only on: a window's days (none ticked off: every day).
  const windowDays = minutes ? minutes.days ?? [...EVERY_DAY] : []
  const toggleWindowDay = (d: number) => {
    if (!minutes) return
    const next = windowDays.includes(d) ? windowDays.filter(x => x !== d) : [...windowDays, d]
    if (next.length === 0) return
    const all = sameDays(next, EVERY_DAY)
    // Days are a window's: ticking some off turns Between on.
    const end = minutes.end ?? (all ? undefined : defaultEnd(startTime))
    onChange({ kind: 'minutes', every: minutes.every, ...(end ? { end } : {}), ...(end && !all ? { days: next } : {}) })
  }

  return (
    <div className="repeat-picker" role="group" aria-label="Repeat">
      <div className="repeat-units repeat-modes" role="group" aria-label="Repeats">
        {(['once', 'calendar', 'interval'] as const).filter(m => m !== 'once' || allowOnce).map(m => (
          <button key={m} type="button" className={`repeat-unit${mode === m ? ' is-on' : ''}`} aria-pressed={mode === m} onClick={() => toMode(m)}>{REPEAT_UI.modes[m]}</button>
        ))}
      </div>
      {mode === 'calendar' && value && (
        <>
          <div className="repeat-picker__row">
            {chip('Daily', preset(EVERY_DAY), () => setWeek([...EVERY_DAY]))}
            {chip('Weekdays', preset(WEEKDAYS), () => setWeek([...WEEKDAYS]))}
            {chip('Weekends', preset(WEEKENDS), () => setWeek([...WEEKENDS]))}
            {chip('Monthly', value.kind === 'monthly', () => pick({ kind: 'monthly', ...(value.kind === 'monthly' && n > 1 ? { every: n } : {}) }), `On the ${ordinal(ad)}`)}
            {chip('Yearly', value.kind === 'yearly', () => pick({ kind: 'yearly', ...(value.kind === 'yearly' && n > 1 ? { every: n } : {}) }), `On ${monthName}`)}
          </div>
          {value.kind === 'weekly' && (
            <div className="repeat-picker__days">
              {WEEK.map(d => (
                <button key={d} type="button" className={`repeat-day glow-box${weekDays.includes(d) ? ' is-on' : ''}`} aria-pressed={weekDays.includes(d)}
                  aria-label={DAY_LABELS[d]} onClick={() => toggleWeekDay(d)}>{LETTERS[d]}</button>
              ))}
            </div>
          )}
          <div className="repeat-picker__every">
            {chip(REPEAT_UI.every, n > 1, () => calEvery(n > 1 ? 1 : 2), REPEAT_UI.everyCalendarHint)}
            {n > 1 && (
              <>
                <Stepper value={n} onChange={calEvery} label={calUnit} />
                <span className="repeat-picker__unit">{calUnit}</span>
              </>
            )}
          </div>
        </>
      )}
      {mode === 'interval' && value && (
        <>
          <div className="repeat-picker__every">
            <span className="repeat-picker__label">{REPEAT_UI.every}</span>
            <button type="button" className="repeat-step" aria-label="Fewer" onClick={() => step(-1)}>−</button>
            {typing
              ? <CountBox value={count} onDone={v => { setTyping(false); if (v !== null) setCount(v) }} />
              : <button type="button" className="repeat-every repeat-every--tap mono" aria-live="polite" aria-label={`${count}: type a number`} onClick={() => setTyping(true)}>{count}</button>}
            <button type="button" className="repeat-step" aria-label="More" onClick={() => step(1)}>+</button>
            <span className="repeat-units" role="group" aria-label="Unit">
              {UNITS.filter(u => !daysOnly || u.unit === 'days').map(u => (
                <button key={u.unit} type="button" className={`repeat-unit${unit === u.unit ? ' is-on' : ''}`} aria-pressed={unit === u.unit}
                  onClick={() => pickUnit(u.unit)}>{u.label}</button>
              ))}
            </span>
          </div>
          {minutes && (
            <>
              <HoursRow repeat={minutes} time={startTime} onTime={onTime} onChange={onChange} />
              <div className="repeat-picker__hours" role="group" aria-label={REPEAT_UI.onlyOn}>
                <span className="repeat-picker__label">{REPEAT_UI.onlyOn}</span>
                <span className="repeat-picker__days">
                  {WEEK.map(d => (
                    <button key={d} type="button" className={`repeat-day glow-box${windowDays.includes(d) ? ' is-on' : ''}`} aria-pressed={windowDays.includes(d)}
                      aria-label={DAY_LABELS[d]} onClick={() => toggleWindowDay(d)}>{LETTERS[d]}</button>
                  ))}
                </span>
              </div>
            </>
          )}
        </>
      )}
      {value && onEnds && (
        <EndsRows ends={ends ?? {}} onEnds={onEnds} start={start}
          probe={{ id: '', kind: 'series', label: '', time: startTime, ...(zone ? { zone } : {}), repeat: value, alarms: [], from: from ?? anchor }} />
      )}
    </div>
  )
}

/** − N + with the number tappable to type one. */
function Stepper({ value, onChange, label, max = MAX_ENDS_COUNT }: { value: number; onChange: (n: number) => void; label: string; max?: number }) {
  const [typing, setTyping] = useState(false)
  return (
    <span className="repeat-picker__count">
      <button type="button" className="repeat-step" aria-label={`Fewer ${label}`} onClick={() => onChange(Math.max(1, value - 1))}>−</button>
      {typing
        ? <CountBox value={value} onDone={v => { setTyping(false); if (v !== null) onChange(Math.min(max, v)) }} />
        : <button type="button" className="repeat-every repeat-every--tap mono" aria-label={`${value} ${label}: type a number`} onClick={() => setTyping(true)}>{value}</button>}
      <button type="button" className="repeat-step" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </span>
  )
}

/**
 * A small box for a number (the Every count). The old one shows dim until a digit is typed, which
 * replaces it (3 over 2 is 3, not 23). Enter or leaving it takes it; untyped or Escape keeps the old one.
 */
function CountBox({ value, onDone }: { value: number; onDone: (v: number | null) => void }) {
  const [text, setText] = useState('')
  const done = () => { const v = Number(text); onDone(Number.isInteger(v) && v >= 1 ? v : null) }
  return (
    <input className="repeat-every repeat-every--box mono" inputMode="numeric" aria-label="How many" autoFocus value={text} placeholder={String(value)}
      onChange={e => setText(e.target.value.replace(/\D/g, '').slice(0, 4))} onBlur={done}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); done() } else if (e.key === 'Escape') onDone(null) }} />
  )
}

/** A clock time typed in a small box ("10", "10p", "22:00"), shown as "10:00p"; read on Enter or leaving it. */
function ClockBox({ value, onChange, label, after, disabled }: { value: string; onChange: (t: string) => void; label: string; after?: number; disabled?: boolean }) {
  const [text, setText] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const done = () => {
    if (text === null) return
    const t = readClock(text, after)
    setText(null)
    setBad(!t)
    if (t && t !== value) onChange(t)
  }
  return (
    <input className={`repeat-clock mono glow-box${bad ? ' is-bad' : ''}`} aria-label={label} title={bad ? REPEAT_UI.badTime : label} disabled={disabled}
      value={text ?? clockWords(value)} size={6}
      onFocus={e => { setText(clockWords(value)); e.currentTarget.select() }}
      onChange={e => setText(e.target.value)} onBlur={done}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur() } else if (e.key === 'Escape') { setText(null); (e.currentTarget as HTMLInputElement).blur() } }} />
  )
}

/** Between: All day, or a window from its start to an end. */
function HoursRow({ repeat, time, onTime, onChange }: { repeat: MinutesRepeat; time: string; onTime?: (t: string) => void; onChange: (r: Repeat) => void }) {
  const allDay = !repeat.end
  const setEnd = (end: string) => {
    // A window ends after it starts (none across midnight).
    if (minutesOfDay(end) <= minutesOfDay(time)) return
    onChange({ ...repeat, end })
  }
  const setStart = (t: string) => {
    if (repeat.end && minutesOfDay(repeat.end) <= minutesOfDay(t)) onChange({ ...repeat, end: defaultEnd(t) })
    onTime?.(t)
  }
  return (
    <div className="repeat-picker__hours" role="group" aria-label={REPEAT_UI.between}>
      <span className="repeat-picker__label">{REPEAT_UI.between}</span>
      <button type="button" className={`repeat-chip glow-box${allDay ? ' is-on' : ''}`} aria-pressed={allDay}
        onClick={() => { const { end: _e, days: _d, ...rest } = repeat; void _e; void _d; onChange(rest) }}>{REPEAT_UI.allDay}</button>
      <span className={`repeat-picker__window${allDay ? ' is-off' : ''}`} onFocusCapture={() => { if (allDay) onChange({ ...repeat, end: defaultEnd(time) }) }}>
        <ClockBox value={time} onChange={setStart} label="Starts at" disabled={!onTime} />
        <span aria-hidden>–</span>
        <ClockBox value={repeat.end ?? defaultEnd(time)} onChange={setEnd} label="Ends at" after={minutesOfDay(time)} />
      </span>
    </div>
  )
}

/**
 * Ends: Occurrences, Duration and Until, each ticked on its own; the first one reached ends it,
 * none ticked runs on. A line under them says where it ends ("Last one Sat 9:40p · 10 times").
 */
function EndsRows({ ends, onEnds, start, probe }: { ends: RepeatEnds; onEnds: (e: RepeatEnds) => void; start?: number; probe: SeriesRecord }) {
  const zone = seriesZone(probe)
  const first = start ?? nthOccurrenceTs(probe, 1, Date.now()) ?? Date.now()
  // Duration ticked with nothing typed yet: its box shows, nothing ends it.
  const [lengthOpen, setLengthOpen] = useState(false)
  const [lengthText, setLengthText] = useState<string | null>(null)
  const [lengthBad, setLengthBad] = useState(false)
  const has = hasEnds(ends)
  const effective = useMemo(() => ({ ...probe, ...endsFrom(probe, ends, first) }), [probe, ends, first])
  const count = useMemo(() => (has ? countOccurrences(effective, first) : null), [effective, first, has])
  const last = useMemo(() => (count !== null && count > 0 && count <= MAX_ENDS_COUNT ? nthOccurrenceTs(effective, count, first) : null), [effective, count, first])
  const set = (patch: Partial<RepeatEnds>) => {
    const next: RepeatEnds = { ...ends, ...patch }
    for (const k of Object.keys(next) as (keyof RepeatEnds)[]) if (next[k] === undefined) delete next[k]
    onEnds(next)
  }
  const countOn = ends.count !== undefined
  const lengthOn = ends.lengthMs !== undefined || lengthOpen
  const untilOn = !!ends.until || ends.untilTs !== undefined
  const takeLength = (text: string) => {
    const ms = parseEndsLength(text)
    setLengthBad(!!text.trim() && ms === null)
    if (ms !== null) { setLengthText(null); set({ lengthMs: ms }) }
  }
  const dateValue = ends.untilTs !== undefined ? dateKey(ends.untilTs, zone) : ends.until ?? ''
  const timeValue = ends.untilTs !== undefined ? clockKey(ends.untilTs, zone) : ''
  const setUntil = (date: string, clock: string | null) => {
    if (!date) return
    if (!clock) { set({ until: date, untilTs: undefined }); return }
    const [y, m, d] = parse(date)
    const [hh, mm] = clock.split(':').map(Number)
    set({ until: undefined, untilTs: wallToEpoch(y, m, d, hh, mm, 0, 0, zone) })
  }
  const tick = (on: boolean, label: string, toggle: () => void) => (
    <button type="button" className={`repeat-chip repeat-chip--tick glow-box${on ? ' is-on' : ''}`} aria-pressed={on} onClick={toggle}>{label}</button>
  )
  const now = Date.now()
  const whenText = (ts: number) => `${dateKey(ts, zone) === dateKey(now, zone) ? '' : `${formatMonthDay(ts, now)} `}${formatClockCompact(ts, false, zone)}`
  const endDay = (date: string) => { const [y, m, d] = parse(date); return formatMonthDay(wallToEpoch(y, m, d, 12, 0, 0, 0, zone), now) }
  const note = !has ? REPEAT_UI.never
    : count === 0 ? REPEAT_UI.noneLeft
    : last !== null ? REPEAT_UI.lastOne(whenText(last), count)
    : REPEAT_UI.lastOne(effective.untilTs !== undefined ? whenText(effective.untilTs) : effective.until ? endDay(effective.until) : '', count)
  return (
    <div className="repeat-picker__ends" role="group" aria-label={REPEAT_UI.ends}>
      <div className="repeat-picker__label">{REPEAT_UI.ends} <span className="repeat-picker__hint">{REPEAT_UI.endsHint}</span></div>
      <div className="repeat-picker__end">
        {tick(countOn, REPEAT_UI.occurrences, () => set({ count: countOn ? undefined : 10 }))}
        {countOn && <Stepper value={ends.count!} onChange={k => set({ count: k })} label={REPEAT_UI.occurrences.toLowerCase()} />}
      </div>
      <div className="repeat-picker__end">
        {tick(lengthOn, REPEAT_UI.duration, () => { if (lengthOn) { setLengthOpen(false); setLengthText(null); set({ lengthMs: undefined }) } else setLengthOpen(true) })}
        {lengthOn && (
          <input className={`repeat-clock mono glow-box${lengthBad ? ' is-bad' : ''}`} aria-label="Duration" placeholder={REPEAT_UI.durationPlaceholder} size={6}
            autoFocus={ends.lengthMs === undefined} title={lengthBad ? REPEAT_UI.badLength : undefined}
            value={lengthText ?? (ends.lengthMs !== undefined ? endsLengthText(ends.lengthMs) : '')}
            onFocus={e => { setLengthText(e.currentTarget.value); e.currentTarget.select() }}
            onChange={e => setLengthText(e.target.value)} onBlur={() => { if (lengthText !== null) takeLength(lengthText) }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur() } }} />
        )}
      </div>
      <div className="repeat-picker__end">
        {tick(untilOn, REPEAT_UI.until, () => (untilOn ? set({ until: undefined, untilTs: undefined }) : set({ until: dateKey(first + 7 * 86_400_000, zone) })))}
        {untilOn && (
          <span className="repeat-picker__inline">
            <input type="date" className="repeat-date glow-box" aria-label="Last day" value={dateValue}
              onChange={e => setUntil(e.target.value, ends.untilTs !== undefined ? timeValue : null)} />
            <OptionalClock value={timeValue} onChange={t => setUntil(dateValue || dateKey(first, zone), t)} />
          </span>
        )}
      </div>
      <p className="repeat-picker__note">{note}</p>
    </div>
  )
}

/** A time box that may be left empty (a date alone ends at that day's end). */
function OptionalClock({ value, onChange }: { value: string; onChange: (t: string | null) => void }) {
  const [text, setText] = useState<string | null>(null)
  const done = () => {
    if (text === null) return
    const t = text.trim() ? readClock(text) : null
    setText(null)
    if (t !== value) onChange(t)
  }
  return (
    <input className="repeat-clock mono glow-box" aria-label="Last time (optional)" placeholder={REPEAT_UI.onTimePlaceholder} size={6}
      value={text ?? (value ? clockWords(value) : '')}
      onFocus={e => { setText(value ? clockWords(value) : ''); e.currentTarget.select() }}
      onChange={e => setText(e.target.value)} onBlur={done}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur() } }} />
  )
}
