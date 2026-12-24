// Time entry popovers: one hh:mm:ss box you type digits into (filling from the right; a clock
// time starts with the hour; see domain/timeDigits), as a clock time, an offset, or either
// with a switch between them. A clock time has a date too (the phone's own date picker), and an
// offset or a length a days box, so either reaches months or years away. With more than one zone
// about (second labels, saved places), a clock time can be typed in any of them (#9): a row of
// their short names at the bottom, the timeline's first and picked; another one says where it
// lands here.
// Rendered inside the tag or chip it edits, so it moves with the timeline.
import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen.ts'
import type { DigitMode, TimeParts } from '../../domain/timeDigits.ts'
import { cleanDigits, clockFromParts, clockInZone, digitDisplay, digitsToParts, msToParts, partsDisplay, partsToMs } from '../../domain/timeDigits.ts'
import { DAY } from '../../domain/time.ts'
import { displayZone, wallParts, zoneCity, zoneFmt } from '../../domain/zones.ts'
import { useSettings } from '../../store/settings.ts'
import { placeForZone, timelineZone, zoneChoices, zoneShort } from '../../domain/places.ts'
import { formatClockCompact } from '../../domain/format.ts'

const UNITS = ['h', 'm', 's'] as const

/**
 * The hh:mm:ss box. Shows `initial` until the first digit is typed; then typed digits fill
 * from the right and the untyped places stay dim. A real (invisible) input on top takes the
 * keys, so phones bring up the number pad.
 */
function DigitField({ digits, mode, onDigits, initial, label, invalid, onSubmit, onCancel }: {
  digits: string
  mode: DigitMode
  onDigits: (digits: string) => void
  initial: TimeParts
  label: string
  invalid: boolean
  onSubmit: () => void
  onCancel: () => void
}) {
  const [focused, setFocused] = useState(false)
  const shown = digits ? digitDisplay(digits, mode) : partsDisplay(initial)
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); onCancel() }
    else if (e.key === 'Enter') { e.preventDefault(); onSubmit() }
  }
  return (
    <label className={`time-digits glow-box${focused ? ' is-focused' : ''}${digits ? '' : ' is-initial'}${invalid ? ' is-invalid' : ''}`}>
      <input
        className="time-digits__input"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        aria-label={`${label} (hh:mm:ss; type digits, e.g. ${mode === 'clock' ? '9 for 9:00, ' : ''}930 for 9:30)`}
        aria-invalid={invalid}
        value={digits}
        onChange={e => onDigits(cleanDigits(e.target.value))}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      <span className="time-digits__display" aria-hidden>
        {UNITS.map((unit, pair) => (
          <span key={unit} className="time-digits__group">
            {pair > 0 && <span className="time-digits__sep">:</span>}
            <span className="time-digits__pair">
              <span className="time-digits__num">
                {[0, 1].map(k => {
                  const i = pair * 2 + k
                  return <span key={k} className={shown.typed[i] ? 'is-typed' : ''}>{shown.chars[i]}</span>
                })}
              </span>
              <span className="time-digits__unit">{unit}</span>
            </span>
          </span>
        ))}
        {focused && <span className="time-digits__caret" />}
      </span>
    </label>
  )
}

const stopAll = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onClick: (e: React.MouseEvent) => e.stopPropagation(),
  onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  onWheel: (e: React.WheelEvent) => e.stopPropagation(),
}

/** 12-hour parts of a timestamp in `zone`. */
function clockParts(ts: number, zone: string): { parts: TimeParts; pm: boolean } {
  const d = wallParts(ts, zone)
  const h = d.hour
  return { parts: { h: h % 12 === 0 ? 12 : h % 12, m: d.minute, s: d.second }, pm: h >= 12 }
}

type Mode = 'clock' | 'offset'

/**
 * A button pressed while typing (±, AM/PM, a zone) leaves the focus in the field: a phone's
 * keyboard stays up (owner 2026-12-04). The press still taps; only the focus doesn't move.
 */
const keepFocus = (e: React.MouseEvent) => e.preventDefault()

/** "YYYY-MM-DD" in `zone` for a date input. */
const dateValue = (ts: number, zone: string) => {
  const d = wallParts(ts, zone)
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`
}
/** A date input's year, month and day (null when empty or malformed). */
const dateParts = (value: string): [number, number, number] | null => {
  const m = /^(\d{4,})-(\d{2})-(\d{2})$/.exec(value)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export interface TimeEntryProps {
  title: string
  /** A wall-clock time on a day; `onSubmit` gets 24-hour parts and the moment (both as the timeline's zone reads it, whatever zone it was typed in). */
  clock?: { initialTs: number; onSubmit: (t: TimeParts, dayTs: number) => void }
  /**
   * A signed offset from `from` ("Now", an instant's name); `unsigned`: a length, with no
   * before/after switch; `before`: the switch starts on − (before) when `initialMs` is 0; `tab`:
   * its switch's name in place of "From …" ("Move by").
   */
  offset?: { initialMs: number; from: string; unsigned?: boolean; before?: boolean; onSubmit: (ms: number) => void; tab?: string }
  initialMode?: Mode
  onCancel: () => void
  className?: string
  /** In the flow of what holds it (an Agenda row), not a popover: never nudged, never dismissed by a press elsewhere. */
  inline?: boolean
}

/** The popover: one or both modes (with a Time / From … switch when both are given). */
export function TimeEntry({ title, clock, offset, initialMode, onCancel, className, inline = false }: TimeEntryProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<Mode>(initialMode ?? (clock ? 'clock' : 'offset'))
  const [digits, setDigits] = useState('')
  const [invalid, setInvalid] = useState(false)
  // The zone a clock time is typed in: the timeline's unless another is picked.
  const zones = useSettings(s => s.zones)
  const places = useSettings(s => s.places)
  const here = displayZone()
  const choices = zoneChoices(zones, places)
  const [zone, setZone] = useState(here)
  const [dateTouched, setDateTouched] = useState(false)
  const initialTs = clock?.initialTs ?? Date.now()
  const startClock = clock ? clockParts(initialTs, zone) : null
  const [pm, setPm] = useState(startClock?.pm ?? false)
  const [negative, setNegative] = useState((offset?.initialMs ?? 0) < 0 || (offset?.initialMs === 0 && !!offset.before))
  const [date, setDate] = useState(() => dateValue(initialTs, here))
  // An offset's whole days, in their own box; the hh:mm:ss box takes the rest. As there, the starting
  // days show dim until a digit is typed, which replaces them ('' = untyped): 3 over 0 is 3, not 30.
  const startAbs = Math.abs(offset?.initialMs ?? 0)
  const startDays = Math.floor(startAbs / DAY)
  const [days, setDays] = useState('')
  usePopoverDismiss(ref, onCancel, !inline)
  // Beside a chip near an edge (a span's chip at the right edge in vertical), nudged back on screen.
  useKeepOnScreen(ref, !inline)

  const initial = mode === 'clock' && startClock ? startClock.parts : msToParts(startAbs % DAY)
  const switchTo = (m: Mode) => { setMode(m); setDigits(''); setInvalid(false) }
  /** Another zone picked: the time typed so far reads there (untyped, the start time in it). */
  const pickZone = (z: string) => {
    setZone(z)
    setInvalid(false)
    if (!dateTouched) setDate(dateValue(initialTs, z))
    if (!digits) setPm(clockParts(initialTs, z).pm)
  }
  /** The clock time as typed, in the picked zone, as the timeline's zone reads it; null when invalid. */
  const typedClock = (): { t: TimeParts; ts: number } | null => {
    const t = clockFromParts(digits ? digitsToParts(digits, 'clock') : initial, pm)
    const day = dateParts(date)
    return t && day ? clockInZone(day[0], day[1], day[2], t, zone) : null
  }
  const submit = () => {
    const parts = digits ? digitsToParts(digits, mode === 'clock' ? 'clock' : 'duration') : initial
    if (mode === 'clock' && clock) {
      const typed = typedClock()
      if (!typed) { setInvalid(true); return }
      clock.onSubmit(typed.t, typed.ts)
    } else if (offset) {
      const d = days === '' ? startDays : Number(days)
      if (!Number.isInteger(d) || d < 0) { setInvalid(true); return }
      offset.onSubmit((negative ? -1 : 1) * (d * DAY + partsToMs(parts)))
    }
  }

  return (
    <div ref={ref} className={`${inline ? 'time-entry-inline' : 'popover popover--below time-entry-pop glow-box'}${className ? ` ${className}` : ''}`} data-no-pan role="dialog" aria-label={title} {...stopAll}>
      {clock && offset && (
        <div className="time-entry__modes" role="tablist" aria-label="Enter as">
          <button type="button" role="tab" aria-selected={mode === 'clock'} className={`time-entry__mode${mode === 'clock' ? ' is-on' : ''}`} onClick={() => switchTo('clock')}>Time</button>
          <button type="button" role="tab" aria-selected={mode === 'offset'} className={`time-entry__mode${mode === 'offset' ? ' is-on' : ''}`} onClick={() => switchTo('offset')}>{offset.tab ?? `From ${offset.from}`}</button>
        </div>
      )}
      <div className="time-entry">
        {mode === 'offset' && !offset?.unsigned && (
          <button type="button" className={`time-entry__toggle glow-box${negative ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => setNegative(n => !n)}
            aria-label={negative ? `Before ${offset?.from} (tap for after)` : `After ${offset?.from} (tap for before)`}>
            {negative ? '−' : '+'}
          </button>
        )}
        {mode === 'offset' && (
          <label className="time-entry__days glow-box">
            <input inputMode="numeric" autoComplete="off" aria-label="Days" value={days} placeholder={String(startDays)}
              onChange={e => { setDays(e.target.value.replace(/\D/g, '').slice(0, 6)); setInvalid(false) }}
              onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submit() } else if (e.key === 'Escape') { e.preventDefault(); onCancel() } }} />
            <span className="time-digits__unit">d</span>
          </label>
        )}
        <DigitField
          key={mode}
          digits={digits}
          mode={mode === 'clock' ? 'clock' : 'duration'}
          onDigits={d => { setDigits(d); setInvalid(false) }}
          initial={initial}
          label={mode === 'clock' ? 'Time' : offset?.unsigned ? 'Length' : `Offset from ${offset?.from}`}
          invalid={invalid}
          onSubmit={submit}
          onCancel={onCancel}
        />
        {mode === 'clock' && (
          <button type="button" className={`time-entry__toggle glow-box${pm ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => setPm(p => !p)} aria-label="Toggle AM/PM">
            {pm ? 'PM' : 'AM'}
          </button>
        )}
      </div>
      {mode === 'clock' && clock && (
        <label className="time-entry__date">
          <span>Date</span>
          <input type="date" value={date} onChange={e => { setDate(e.target.value); setDateTouched(true); setInvalid(false) }}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submit() } else if (e.key === 'Escape') { e.preventDefault(); onCancel() } }} />
        </label>
      )}
      {mode === 'clock' && clock && zone !== here && <ZoneLanding typed={typedClock()} typedDay={dateParts(date)?.[2]} short={zoneShort(places, timelineZone(zones))} />}
      <p className="time-entry__hint">
        {mode === 'clock' ? '9 → 9:00 · 930 → 9:30 · 1730 → 5:30 PM · 6 digits add seconds' : '13 → 13 min · 130 → 1h 30m · 6 digits add seconds'}
      </p>
      <div className="time-entry__actions">
        <button type="button" className="time-entry__btn glow-box" style={{ '--accent': 'var(--ink-faint)' } as React.CSSProperties} onClick={onCancel}>Cancel</button>
        <button type="button" className="time-entry__btn time-entry__btn--primary glow-box" onClick={submit}>OK</button>
      </div>
      {mode === 'clock' && clock && choices.length > 1 && (
        <div className="time-entry__zones" role="radiogroup" aria-label="Time in">
          {choices.map(z => (
            <button key={z} type="button" role="radio" aria-checked={zone === z} aria-label={placeForZone(places, z)?.name ?? zoneCity(z)} className={`time-entry__zone${zone === z ? ' is-on' : ''}`} onMouseDown={keepFocus} onClick={() => pickZone(z)}>
              {zoneShort(places, z)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Where a time typed in another zone lands in the timeline's: "= 4:00p Fri LA". */
function ZoneLanding({ typed, typedDay, short }: { typed: { t: TimeParts; ts: number } | null; typedDay: number | undefined; short: string }) {
  if (!typed) return null
  const day = wallParts(typed.ts).day !== typedDay ? ` ${zoneFmt('fmt.weekday', { weekday: 'short' }).format(typed.ts)}` : ''
  return <p className="time-entry__landing mono">= {formatClockCompact(typed.ts, typed.t.s !== 0)}{day} {short}</p>
}

/** Signed offset editor (days and hh:mm:ss). `initialMs` seeds the fields; onSubmit gets ms. */
export function DurationPopover({ initialMs, onSubmit, onCancel, title, from = 'Now' }: {
  initialMs: number
  onSubmit: (ms: number) => void
  onCancel: () => void
  title: string
  from?: string
}) {
  return <TimeEntry title={title} offset={{ initialMs, from, onSubmit }} onCancel={onCancel} />
}

/** Wall-clock editor with a date; onSubmit gets 12-hour parts and any time on the chosen day. */
export function ClockPopover({ initialTs, onSubmit, onCancel }: {
  initialTs: number
  onSubmit: (hour12: number, minutes: number, seconds: number, pm: boolean, dayTs: number) => void
  onCancel: () => void
}) {
  return (
    <TimeEntry
      title="Set cursor time"
      clock={{ initialTs, onSubmit: (t, day) => onSubmit(t.h % 12 === 0 ? 12 : t.h % 12, t.m, t.s, t.h >= 12, day) }}
      onCancel={onCancel}
    />
  )
}
