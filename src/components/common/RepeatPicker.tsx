// How something repeats (domain/series Repeat), in three modes (owner 2026-12-10):
// - Once (when offered): it doesn't.
// - Calendar: on days of the week (Daily, Weekdays, Weekends, or the letters), Monthly on its day
//   or Yearly on its date, with an optional Every N weeks, months or years (alternating weeks: 2).
// - Interval: every N minutes, hours or days of elapsed time. Minutes and hours run around the clock
//   but in their Quiet hours (over midnight too; one due then waits until they end), Only on the
//   days ticked. The quiet hours shown before any are set are only hints: nothing changes until both
//   times are typed (owner 2026-12-24). The minute stepper goes 1, 2, 5, 10, 15, 20, 30, 45 (a tap
//   on the number types one); whole hours read as hours.
// - Dynamic (a todo's, with `dynamic`; owner 2026-12-27): an interval set by what was done, always
//   from when it was done. Its gaps (panels/RepeatChoices) stand where Every does.
// Ends (every repeat, with `onEnds`): Occurrences, Duration and Date on one line, any together, the
// first one reached ending it (domain/series RepeatEnds, endsFrom); what a ticked one needs shows
// under them, and beside the title where it ends.
// Used by a chip's Repeat tool, a todo's panel and the Alarm button's picker. `anchor` is the
// date it repeats from (the instant's, or the alarm's first): a monthly repeat takes its day of
// the month, a yearly one its date, and an every-N cadence counts from it (domain/series
// anchorRepeat), so the instant being repeated is always one of its dates.
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { REPEAT_UI } from '../../config/labels.ts'
import type { MinutesRepeat, QuietHours, Repeat, RepeatEnds, SeriesRecord } from '../../domain/series.ts'
import {
  EVERY_DAY, MAX_ENDS_COUNT, REPEAT_MAX_EVERY, WEEKDAYS, WEEKENDS, anchorRepeat, clockKey, clockWords, countOccurrences, dateKey, endsFrom, endsLengthText, hasEnds,
  isIntervalRepeat, nthOccurrenceTs, ordinal, parseEndsLength, repeatEvery, seriesZone, stepMinutes,
} from '../../domain/series.ts'
import { formatClockCompact, formatMonthDay } from '../../domain/format.ts'
import { parseAlarmTime, readQuietEnd } from '../../domain/alarmPicker.ts'
import { wallToEpoch } from '../../domain/zones.ts'

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Week order Monday first, as the letters read. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

const sameDays = (a: readonly number[], b: readonly number[]) => a.length === b.length && b.every(d => a.includes(d))

export type RepeatMode = 'once' | 'calendar' | 'interval' | 'dynamic'
/** A todo's dynamic interval (panels/useDynamicRepeat): whether it is one, picking it, leaving it for another mode, and its gaps. */
export interface DynamicMode { on: boolean; onPick: () => void; onLeave: (to: RepeatMode) => void; body: ReactNode }
/** An interval's unit: minutes and hours are a minutes repeat, days an interval one. */
type Unit = 'min' | 'hours' | 'days'
const UNITS: { unit: Unit; label: string }[] = [
  { unit: 'min', label: REPEAT_UI.units.min }, { unit: 'hours', label: REPEAT_UI.units.hours }, { unit: 'days', label: REPEAT_UI.units.days },
]

/** A repeat's mode. */
const modeOf = (r: Repeat | null): RepeatMode => (r === null ? 'once' : isIntervalRepeat(r) ? 'interval' : 'calendar')

const parse = (date: string) => date.split('-').map(Number) as [number, number, number]

/** "HH:MM" from a typed time ("10", "10p", "1730"), as typed. */
function readClock(text: string): string | null {
  const t = parseAlarmTime(text)
  if (!t) return null
  const h = t.meridiem ? (t.h % 12) + (t.meridiem === 'pm' ? 12 : 0) : t.h
  return `${String(h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`
}

/** The quiet hours hinted at while there are none. */
const QUIET_HINT = { from: '22:00', to: '07:00' }

/** Interval's first pick: every hour (often enough to be an interval, not so often it chimes). */
const FIRST_INTERVAL: MinutesRepeat = { kind: 'minutes', every: 60 }

export type LastOne = (ends: RepeatEnds) => { ts?: number; count: number } | null

export function RepeatPicker({ value, onChange, allowOnce = false, anchor = dateKey(Date.now()), time, ends, onEnds, start, from, zone, dynamic, next, lastOne }: {
  /** null: once (no repeat). */
  value: Repeat | null
  onChange: (r: Repeat | null) => void
  allowOnce?: boolean
  /** The date it repeats from ("YYYY-MM-DD"); today when not given. */
  anchor?: string
  /** Its time of day ("HH:MM"), for where Ends says it ends. */
  time?: string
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
  /** Offers Dynamic. */
  dynamic?: DynamicMode
  /** Under how often (not for Dynamic): what a todo's next one counts from. */
  next?: ReactNode
  /** Counted from done: the last one with these ends, and how many there are (domain/series lastAfterDone). */
  lastOne?: LastOne
}) {
  const [ay, am, ad] = parse(anchor)
  const pick = (r: Repeat) => onChange(anchorRepeat(r, anchor))
  const mode = dynamic?.on ? 'dynamic' : modeOf(value)
  const minutes = value?.kind === 'minutes' ? value : null
  const n = value ? repeatEvery(value) : 1
  const startTime = time ?? '09:00'
  const [typing, setTyping] = useState(false)
  const chip = (label: string, on: boolean, act: () => void, title?: string, disabled = false) => (
    <button type="button" className={`repeat-chip glow-box${on ? ' is-on' : ''}`} aria-pressed={on} title={title} disabled={disabled} onClick={act}>{label}</button>
  )

  // --- Mode ---------------------------------------------------------------------------------
  const toMode = (m: RepeatMode) => {
    if (m === mode) return
    if (m === 'dynamic') { dynamic?.onPick(); return }
    if (mode === 'dynamic') {
      dynamic?.onLeave(m)
      if (m === modeOf(value)) return
    }
    if (m === 'once') { onChange(null); return }
    // To Calendar: daily, or the days it ran on.
    if (m === 'calendar') { pick({ kind: 'weekly', days: minutes?.days ? [...minutes.days] : [...EVERY_DAY] }); return }
    onChange(FIRST_INTERVAL)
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
  /** A minutes repeat every `every` minutes, keeping its quiet hours and days. */
  const minutesOf = (every: number): MinutesRepeat => {
    const e = Math.min(REPEAT_MAX_EVERY.minutes, Math.max(1, every))
    return { ...minutes, kind: 'minutes', every: e }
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
  // Only on: its days (none ticked off: every day).
  const onDays = minutes ? minutes.days ?? [...EVERY_DAY] : []
  const toggleOnDay = (d: number) => {
    if (!minutes) return
    const next = onDays.includes(d) ? onDays.filter(x => x !== d) : [...onDays, d]
    if (next.length === 0) return
    const { days: _d, ...rest } = minutes
    void _d
    onChange(sameDays(next, EVERY_DAY) ? rest : { ...rest, days: next })
  }

  return (
    <div className="repeat-picker" role="group" aria-label="Repeat">
      <div className="repeat-units repeat-modes" role="group" aria-label="Repeats">
        {(['once', 'calendar', 'interval', 'dynamic'] as const).filter(m => (m === 'once' ? allowOnce : m !== 'dynamic' || !!dynamic)).map(m => (
          <button key={m} type="button" className={`repeat-unit${mode === m ? ' is-on' : ''}`} aria-pressed={mode === m} title={m === 'dynamic' ? REPEAT_UI.dynamicTitle : undefined} onClick={() => toMode(m)}>{REPEAT_UI.modes[m]}</button>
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
          {next}
        </>
      )}
      {mode === 'dynamic' && dynamic!.body}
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
              {UNITS.map(u => (
                <button key={u.unit} type="button" className={`repeat-unit${unit === u.unit ? ' is-on' : ''}`} aria-pressed={unit === u.unit}
                  onClick={() => pickUnit(u.unit)}>{u.label}</button>
              ))}
            </span>
          </div>
          {next}
        </>
      )}
      {(mode === 'interval' || mode === 'dynamic') && minutes && (
        <>
          <QuietRow repeat={minutes} onChange={onChange} />
          <div className="repeat-picker__hours" role="group" aria-label={REPEAT_UI.onlyOn}>
            <span className="repeat-picker__label">{REPEAT_UI.onlyOn}</span>
            <span className="repeat-picker__days">
              {WEEK.map(d => (
                <button key={d} type="button" className={`repeat-day glow-box${onDays.includes(d) ? ' is-on' : ''}`} aria-pressed={onDays.includes(d)}
                  aria-label={DAY_LABELS[d]} onClick={() => toggleOnDay(d)}>{LETTERS[d]}</button>
              ))}
            </span>
          </div>
        </>
      )}
      {value && onEnds && (
        <EndsRows ends={ends ?? {}} onEnds={onEnds} start={start} lastOne={lastOne}
          probe={{ id: '', kind: 'series', ownName: '', time: startTime, ...(zone ? { zone } : {}), repeat: value, alarms: [], from: from ?? anchor }} />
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

/** One end of the quiet hours, typed ("10", "10p", "22:00") and shown as "10:00p"; `hint` dim while it is empty. Read on Enter or leaving it; emptied, it is gone. */
function QuietBox({ value, hint, read, onChange, label }: { value: string | undefined; hint: string; read: (text: string) => string | null; onChange: (t: string | undefined) => void; label: string }) {
  const [text, setText] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const shown = value ? clockWords(value) : ''
  const done = () => {
    if (text === null) return
    const t = text.trim() ? read(text) : undefined
    setText(null)
    setBad(t === null)
    if (t !== null && t !== value && text !== shown) onChange(t)
  }
  return (
    <input className={`repeat-clock mono glow-box${bad ? ' is-bad' : ''}`} aria-label={label} title={bad ? REPEAT_UI.badTime : label} placeholder={clockWords(hint)}
      value={text ?? shown} size={6} autoComplete="off" enterKeyHint="done"
      onFocus={e => { setText(shown); e.currentTarget.select() }}
      onChange={e => setText(e.target.value)} onBlur={done}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } else if (e.key === 'Escape') { e.stopPropagation(); setText(null) } }} />
  )
}

/**
 * Quiet hours: from and until. Set once both are typed (owner 2026-12-24: the times shown first are
 * hints, never set by themselves, and one alone changes nothing); emptying one, or ✕, takes them off.
 */
function QuietRow({ repeat, onChange }: { repeat: MinutesRepeat; onChange: (r: Repeat) => void }) {
  const { quiet, ...plain } = repeat
  const set = quiet?.[0]
  /** One typed while the other isn't. */
  const [half, setHalf] = useState<Partial<QuietHours>>({})
  const from = set?.from ?? half.from
  const to = set?.to ?? half.to
  const take = (next: Partial<QuietHours>) => {
    if (next.from && next.to && next.from !== next.to) { setHalf({}); onChange({ ...plain, quiet: [{ from: next.from, to: next.to }, ...(quiet ?? []).slice(1)] }); return }
    setHalf(next)
    if (quiet) onChange(plain)
  }
  return (<>
    <div className="repeat-picker__hours" role="group" aria-label={REPEAT_UI.quiet}>
      <span className="repeat-picker__label">{REPEAT_UI.quiet}</span>
      <span className="repeat-picker__window">
        <QuietBox value={from} hint={QUIET_HINT.from} label={REPEAT_UI.quietFrom} read={x => readQuietEnd(x, to ?? QUIET_HINT.to, 'from')} onChange={v => take({ from: v, to })} />
        <span aria-hidden>–</span>
        <QuietBox value={to} hint={QUIET_HINT.to} label={REPEAT_UI.quietTo} read={x => readQuietEnd(x, from ?? QUIET_HINT.from, 'to')} onChange={v => take({ from, to: v })} />
        {(from || to) && <button type="button" className="repeat-step" aria-label={REPEAT_UI.quietClear} title={REPEAT_UI.quietClear} onClick={() => take({})}>✕</button>}
      </span>
    </div>
    {(from || to) && <p className="repeat-picker__note">{set ? REPEAT_UI.quietHolds(clockWords(set.to)) : REPEAT_UI.quietHalf}</p>}
  </>)
}

/**
 * Ends: Occurrences, Duration and Date on one line, each ticked on its own (owner 2026-12-27); the
 * first one reached ends it, none ticked runs on. What the ticked ones need shows under them, and
 * where it ends beside the title ("Last one Sat 9:40p · 10 times").
 */
function EndsRows({ ends, onEnds, start, probe, lastOne }: { ends: RepeatEnds; onEnds: (e: RepeatEnds) => void; start?: number; probe: SeriesRecord; lastOne?: LastOne }) {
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
  const after = has ? lastOne?.(ends) : null
  const note = !has ? REPEAT_UI.never
    : after ? REPEAT_UI.lastAbout(after.ts !== undefined ? whenText(after.ts) : '', after.count)
    : count === 0 ? REPEAT_UI.noneLeft
    : last !== null ? REPEAT_UI.lastOne(whenText(last), count)
    : REPEAT_UI.lastOne(effective.untilTs !== undefined ? whenText(effective.untilTs) : effective.until ? endDay(effective.until) : '', count)
  return (
    <div className="repeat-picker__ends" role="group" aria-label={REPEAT_UI.ends}>
      <div className="repeat-picker__ends-head">
        <span className="repeat-picker__label">{REPEAT_UI.ends}</span>
        {[countOn, lengthOn, untilOn].filter(Boolean).length > 1 && <span className="repeat-picker__hint">{REPEAT_UI.endsHint}</span>}
        <span className="repeat-picker__note">{note}</span>
      </div>
      <div className="repeat-picker__ends-line">
        {tick(countOn, REPEAT_UI.occurrences, () => set({ count: countOn ? undefined : 10 }))}
        {tick(lengthOn, REPEAT_UI.duration, () => { if (lengthOn) { setLengthOpen(false); setLengthText(null); set({ lengthMs: undefined }) } else setLengthOpen(true) })}
        {tick(untilOn, REPEAT_UI.until, () => (untilOn ? set({ until: undefined, untilTs: undefined }) : set({ until: dateKey(first + 7 * 86_400_000, zone) })))}
      </div>
      {(countOn || lengthOn || untilOn) && (
        <div className="repeat-picker__ends-set">
          {countOn && (
            <span className="repeat-picker__inline">
              <Stepper value={ends.count!} onChange={k => set({ count: k })} label={REPEAT_UI.occurrences.toLowerCase()} /> {REPEAT_UI.endsTimes}
            </span>
          )}
          {lengthOn && (
            <span className="repeat-picker__inline">
              {REPEAT_UI.endsFor}
              <input className={`repeat-clock mono glow-box${lengthBad ? ' is-bad' : ''}`} aria-label="Duration" placeholder={REPEAT_UI.durationPlaceholder} size={6}
                autoFocus={ends.lengthMs === undefined} title={lengthBad ? REPEAT_UI.badLength : undefined}
                value={lengthText ?? (ends.lengthMs !== undefined ? endsLengthText(ends.lengthMs) : '')}
                onFocus={e => { setLengthText(e.currentTarget.value); e.currentTarget.select() }}
                onChange={e => setLengthText(e.target.value)} onBlur={() => { if (lengthText !== null) takeLength(lengthText) }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur() } }} />
            </span>
          )}
          {untilOn && (
            <span className="repeat-picker__inline">
              {REPEAT_UI.endsOn}
              <input type="date" className="repeat-date glow-box" aria-label="Last day" value={dateValue}
                onChange={e => setUntil(e.target.value, ends.untilTs !== undefined ? timeValue : null)} />
              <OptionalClock value={timeValue} onChange={t => setUntil(dateValue || dateKey(first, zone), t)} />
            </span>
          )}
        </div>
      )}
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
