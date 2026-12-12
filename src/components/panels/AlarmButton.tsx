// The Alarm button (TLC-3), beside Stopwatch and Timer, and its picker (also opened by L). Like
// them it only makes ordinary things: an instant with alarms, or a repeating series.
//
//   NEW ALARM                                             ✕
//   [Wake Up 7:00a · Weekdays] [6:15a · Once]              ← recent: one tap fills the form in from it
//   [  7:00         ]  ( AM | PM )                         ← AM/PM only when ambiguous
//   (Sunrise)(Sunset)                                      ← with a location (Settings › Sky); or type "sunset"
//   DATE  [ next ▾ ]                                       ← once only: empty = today or tomorrow
//   Tue 7:00a · in 7h 34m                                  ← where it lands, plainly (TLC-7)
//   REPEAT   (Once)(Daily)(Weekdays)(Weekends) / M T W T F S S / Every − 2 + days
//   RINGS    [On time][−5m][−15m][−30m][−1h][other]        ← at the time and/or before it; "20" in
//                                                            other adds a −20m (and a fresh box)
//   SOUND    (Classic)(Beacon)(Marimba)(Klaxon)(Glass · chime) ← its alarms' sound (domain/sounds)
//   NAME     [ optional ]
//   TODO     [Todo]  Takes [ 20m ]                         ← a todo (docs/prd_todos.md): it asks Done when it rings
//   [            Set alarm · Tue 7:00a            ]
//
// On a wide screen it opens from the button. On a phone (vertical, or a narrow window), or opened
// from the Alarms tab, it is a sheet at the top of what is visible, so the keyboard never pushes
// it off screen, over a scrim that closes it. From the Alarms tab it also edits a series: filled
// in from it, saved with updateSeries (its untouched occurrences ahead follow), with Pause /
// Resume and End series.
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BellAlertIcon } from '@heroicons/react/24/solid'
import { useLongPress } from '../../hooks/useLongPress.ts'
import { XMarkIcon } from '@heroicons/react/20/solid'
import type { RecentAlarm } from '../../domain/alarmPicker.ts'
import { clockText, hour24, isAmbiguous, nextAt, offsetChipOrder, offsetChipText, onceAt, parseAlarmTime, parseSunWord, parseWarning, pickerOffsets, soonerIsPm, warnText } from '../../domain/alarmPicker.ts'
import type { Repeat } from '../../domain/series.ts'
import type { RepeatEnds } from '../../domain/series.ts'
import { LOCAL_ZONE, anchorRepeat, clockKey, dateKey, describeRepeat, endsFrom, endsLengthText, endsOf, endsText, hasEnds, isDatedRepeat, isMinutesRepeat, nextOccurrence, seriesZone, startNowTs } from '../../domain/series.ts'
import { defaultSoundFor } from '../../domain/sounds.ts'

import type { GeoPoint, SunEvent } from '../../domain/sun.ts'
import { SUN_EVENTS, nextSunEvent, sunEventName, sunEventOnDay } from '../../domain/sun.ts'
import { formatClockCompact, formatDuration, formatRelativeShort } from '../../domain/format.ts'
import { parseTimerInput } from '../../domain/quickCreate.ts'
import { useLayout } from '../../store/layout.ts'
import { useQuick } from '../../store/quick.ts'
import { useSettings } from '../../store/settings.ts'
import { useEntities } from '../../store/entities.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { useAnchoredMenu } from '../../hooks/useAnchoredMenu.ts'
import { RepeatPicker } from '../common/RepeatPicker.tsx'
import { ZoneTimeChoice } from '../common/ZoneTimeChoice.tsx'
import { SoundChips, SoundSettingsButton } from '../common/SoundPicker.tsx'
import { TodoBoxIcon } from '../common/TodoIcons.tsx'
import { HourglassIcon } from '../common/HourglassIcon.tsx'
import type { AlarmSound } from '../../domain/sounds.ts'
import { CtlButton } from './CtlButton.tsx'
import { dispParts, dispTime, displayZone, zoneFmt } from '../../domain/zones.ts'

const dayFmt = () => zoneFmt('ab.day', { weekday: 'short' })
/** Further than a week out, the weekday alone is ambiguous: the date too ("Tue, Mar 9"). */
const dateFmt = () => zoneFmt('ab.date', { weekday: 'short', month: 'short', day: 'numeric' })
const yearFmt = () => zoneFmt('ab.year', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const dayText = (ts: number, now: number) =>
  (ts - now < 6 * 86_400_000 ? dayFmt : dispParts(ts).year !== dispParts(now).year ? yearFmt : dateFmt)().format(ts)

/**
 * When an alarm at `time` ("HH:MM"), or at sunrise/sunset at `sun.loc`, first rings: once, on
 * `date` if picked, else the next time today or tomorrow (the next sunset); null if that has
 * passed. Repeating, the series' next occurrence (from `date`, for a monthly or yearly one).
 */
function firstRing(time: string, repeat: Repeat | null, now: number, sun: { event: SunEvent; loc: GeoPoint } | null = null, date: string | null = null, zone?: string): number | null {
  const anchor = sun ? { event: sun.event, lat: sun.loc.lat, lon: sun.loc.lon } : undefined
  if (!repeat) {
    if (anchor) {
      if (!date) return nextSunEvent(now, anchor, anchor.event)
      const [y, mo, d] = date.split('-').map(Number)
      const t = sunEventOnDay(dispTime(y, mo, d, 12), anchor, anchor.event)
      return t !== null && t > now ? t : null
    }
    const [h, m] = time.split(':').map(Number)
    return onceAt(h, m, now, date)
  }
  // A monthly or yearly one may start on a picked date.
  return nextOccurrence({ id: '', kind: 'series', label: '', time, ...(zone ? { zone } : {}), repeat, alarms: [], from: date ?? dateKey(now, zone && zone !== LOCAL_ZONE ? zone : displayZone()), ...(anchor ? { sun: anchor } : {}) }, now)?.ts ?? null
}

const recentText = (r: RecentAlarm) => {
  const [h, m] = r.time.split(':').map(Number)
  const when = r.startsNow ? '' : r.sun ? sunEventName(r.sun) : formatClockCompact(nextAt(h, m, act.nowTime()), false)
  const ends = `${r.ends?.lengthMs ? ` for ${endsLengthText(r.ends.lengthMs)}` : ''}${r.ends?.count ? `, ${r.ends.count}×` : ''}`
  return `${r.label ? `${r.label} ` : ''}${when ? `${when} · ` : ''}${r.repeat ? describeRepeat(r.repeat, undefined, r.time) : 'Once'}${ends}`
}


/** A narrow screen (or the vertical layout, a phone's): the picker is a sheet. */
const useSheet = () => {
  const vertical = useLayout(s => s.orientation === 'vertical')
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640)
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 640)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return vertical || narrow
}

/** What is visible (the keyboard shrinks it on phones): the sheet sits inside it. */
function useVisibleArea(active: boolean): { top: number; height: number } | null {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null)
  useEffect(() => {
    if (!active) return
    const vv = window.visualViewport
    const update = () => setArea({ top: vv?.offsetTop ?? 0, height: vv?.height ?? window.innerHeight })
    update()
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [active])
  return active ? area : null
}

export function AlarmButton({ style }: { style?: CSSProperties }) {
  const open = useUi(s => s.alarmMenuOpen)
  const fromList = useUi(s => s.alarmMenuFromList)
  const editId = useUi(s => s.alarmEditSeries)
  const editing = useEntities(s => (editId ? s.groups?.find(g => g.id === editId) : undefined))
  const recent = useQuick(s => s.recentAlarms ?? [])
  const ringDefaults = useSettings(s => s.alarmRings)
  const loc = useSettings(s => s.skyLocation)
  const sheet = useSheet() || fromList
  const [text, setText] = useState('')
  const [pm, setPm] = useState<boolean | null>(null)
  const [repeat, setRepeat] = useState<Repeat | null>(null)
  const [warnings, setWarnings] = useState<number[]>([])
  /** Whether it rings at the time itself (else only its warnings do). */
  const [onTime, setOnTime] = useState(true)
  /** Warning lengths typed in "other" (they stay as choices while the picker is open). */
  const [extras, setExtras] = useState<number[]>([])
  const [other, setOther] = useState('')
  const [label, setLabel] = useState('')
  /** A one-off alarm's day ("YYYY-MM-DD"); empty = today or tomorrow, whichever comes first. */
  const [date, setDate] = useState('')
  /** Its sound once picked (or filled in); until then it follows the repeat (domain/sounds defaultSoundFor). */
  const [picked, setSound] = useState<AlarmSound | null>(null)
  /** How a repeat ends (the Ends options: Occurrences and Duration count from its first one, so they follow its time). */
  const [ends, setEnds] = useState<RepeatEnds>({})
  /** A todo (the Todo switch, off by default), and how long it takes (optional). */
  const [todo, setTodo] = useState(false)
  const [takes, setTakes] = useState('')
  /** A repeat's zone (#9, "Time in"): undefined is the phone's now, the zone it is made in. */
  const [zone, setZone] = useState<string | undefined>(undefined)
  const seeded = useRef<string | null>(null)
  const close = () => {
    ui.setAlarmMenu(false); setText(''); setPm(null); setRepeat(null); setWarnings([]); setOnTime(true); setExtras([]); setOther(''); setLabel(''); setDate(''); setSound(null)
    setTodo(false); setTakes(''); setZone(undefined); setEnds({})
    seeded.current = null
  }
  /** Fills the form in: a series being edited, or a recent alarm. */
  const fill = (a: { time: string; repeat: Repeat | null; warnings: number[]; onTime: boolean; label: string; sun?: SunEvent; sound?: AlarmSound; todo?: { durationMs?: number }; zone?: string; ends?: RepeatEnds; startsNow?: true }) => {
    setZone(a.zone)
    const [h, m] = a.time.split(':').map(Number)
    setText(a.startsNow ? '' : a.sun ? sunEventName(a.sun) : `${h % 12 || 12}:${String(m).padStart(2, '0')}`)
    setEnds(a.ends ?? {})
    setPm(h >= 12)
    setRepeat(a.repeat)
    setWarnings(a.warnings)
    setExtras(a.warnings)
    setOnTime(a.onTime)
    setLabel(a.label)
    setDate('')
    setSound(a.sound ?? null)
    setTodo(!!a.todo)
    setTakes(a.todo?.durationMs ? formatDuration(a.todo.durationMs, { exact: true }) : '')
  }
  // Start from what is being edited, else from the defaults (Settings > Alarms), once per opening.
  const seedKey = editing?.id ?? 'new'
  if (open && seeded.current !== seedKey) {
    seeded.current = seedKey
    if (editing) {
      fill({ ...editing, warnings: editing.alarms.filter(o => o !== 0), onTime: editing.alarms.includes(0), sun: editing.sun?.event, ends: endsOf(editing) })
    } else {
      setWarnings(ringDefaults.warnings)
      setOnTime(ringDefaults.onTime)
      setSound(null)
    }
  }
  const { wrapRef, menuRef, menuStyle, above } = useAnchoredMenu(open && !sheet, close)
  // A tap opens the picker; a long-press (or right-click) the Agenda's Alarms tab, every alarm.
  const press = useLongPress(() => { if (open) close(); act.openAlarms() }, () => (open ? close() : ui.setAlarmMenu(true)))
  const area = useVisibleArea(open && sheet)

  // The time box takes the keyboard as the picker opens (after it has been placed).
  const timeRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => timeRef.current?.focus(), 0)
    return () => clearTimeout(t)
  }, [open])
  // The sheet closes on Escape too (the menu's own hook does it for the menu).
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open || !sheet) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, sheet])

  const now = act.nowTime()
  const sunWord = parseSunWord(text)
  // A sun time needs to know where (Settings › Sky); editing a sun series keeps its own place.
  const sunLoc = sunWord ? (loc ?? editing?.sun ?? null) : null
  const sun = sunWord && sunLoc ? { event: sunWord, loc: sunLoc } : null
  const typed = sunWord ? null : parseAlarmTime(text)
  const ambiguous = !!typed && isAmbiguous(typed)
  // A date for a one-off alarm, or the first of a monthly or yearly one (its day of the month or year).
  const datedRepeat = isDatedRepeat(repeat)
  const onDate = !editing && date && (!repeat || datedRepeat) ? date : null
  const usePm = pm ?? (typed ? soonerIsPm(typed, now, onDate) : false)
  // The date it repeats from (domain/series anchorRepeat): the picked date, else when it would first ring once.
  const onceRing = sun ? firstRing('00:00', null, now, sun, onDate) : typed ? firstRing(clockText(hour24(typed, usePm), typed.m), null, now, null, onDate) : null
  const anchorDate = onDate ?? dateKey(onceRing ?? now)
  // A recent monthly or yearly alarm keeps its own day until a date is picked; others follow the anchor.
  const ownDay = !onDate && (repeat?.kind === 'monthly' || repeat?.kind === 'yearly') && repeat.day !== undefined
  const shown = repeat && !editing && !ownDay ? anchorRepeat(repeat, anchorDate) : repeat
  const editAnchor = editing ? dateKey(nextOccurrence(editing, now)?.ts ?? now) : anchorDate
  const sunRing = sun ? firstRing('00:00', shown, now, sun, onDate) : null
  // No time typed, repeating every N minutes or hours: it starts now (owner 2026-12-10), the first one an interval from now.
  const startNow = !text.trim() && !editing ? startNowTs(shown, now) : null
  const startZone = seriesZone({ zone: zone ?? displayZone() })
  const time = typed ? clockText(hour24(typed, usePm), typed.m) : sunRing !== null ? clockKey(sunRing, displayZone()) : startNow !== null ? clockKey(startNow, startZone) : null
  const startFrom = startNow !== null ? dateKey(startNow, startZone) : onDate
  const ring = sun ? sunRing : time ? firstRing(time, shown, now, null, startFrom, shown ? zone : undefined) : null
  // Where it ends, as it would be set now (the first of the Ends options reached, counted from its first one).
  const endZone = zone ?? editing?.zone ?? displayZone()
  const endsNow = shown && time && ring !== null && hasEnds(ends)
    ? endsFrom({ id: '', kind: 'series', label: '', time, zone: endZone, repeat: shown, alarms: [], from: startFrom ?? editing?.from ?? dateKey(ring, seriesZone({ zone: endZone })) }, ends, ring)
    : {}
  const sound = picked ?? (editing?.sound ?? defaultSoundFor(shown ?? editing?.repeat, ringDefaults))
  const when = ring !== null ? `${dayText(ring, now)} ${formatClockCompact(ring, false)}` : ''
  const otherMs = parseWarning(other)
  // A length still in "other" counts as picked (Set may be tapped without leaving the box).
  const allWarnings = otherMs !== null && !warnings.includes(otherMs) ? [...warnings, otherMs] : warnings
  const rings = pickerOffsets(allWarnings, onTime)
  const takesMs = takes.trim() ? parseTimerInput(takes) : null
  const todoPart = todo ? { durationMs: takesMs ?? undefined } : undefined

  const set = (e?: FormEvent) => {
    e?.preventDefault()
    // A repeat may have no alarm (made with the ⟳ tool); a new alarm must ring.
    if (!time || ring === null || (!editing && rings.length === 0)) return
    const sunPlace = loc ? loc.name : editing?.sun?.place
    const anchor = sun ? { event: sun.event, lat: sun.loc.lat, lon: sun.loc.lon, ...(sunPlace ? { place: sunPlace } : {}) } : undefined
    if (editing) {
      act.updateSeries(editing.id, { label: label.trim(), time, repeat: repeat ?? editing.repeat, alarms: rings, sun: anchor, sound, todo: todoPart, ...(zone ? { zone } : {}) })
      if (JSON.stringify(ends) !== JSON.stringify(endsOf(editing))) act.setSeriesEnds(editing.id, ends, editing.endsBy?.since ?? ring)
    } else {
      act.setAlarm({
        time, at: ring, repeat: shown, ...(shown && startFrom ? { from: startFrom } : {}), warnings: allWarnings, label: label.trim(), onTime, sound, ...(sun ? { sun: sun.event } : {}), ...(todoPart ? { todo: todoPart } : {}), ...(zone ? { zone } : {}),
        ...(shown && hasEnds(ends) ? { ends } : {}), ...(startNow !== null ? { startsNow: true as const } : {}),
      })
    }
    close()
  }
  /** A recent alarm fills the form in (nothing is set until Set): change what you like first. */
  const again = (r: RecentAlarm) => {
    fill({ ...r, onTime: r.onTime !== false })
    if (!r.startsNow) timeRef.current?.focus()
  }
  const toggleWarn = (ms: number) => setWarnings(w => (w.includes(ms) ? w.filter(x => x !== ms) : [...w, ms]))
  /** "Other": the typed length becomes a picked choice of its own, and the box is free for another. */
  const addOther = () => {
    if (otherMs === null) return
    setExtras(x => (x.includes(otherMs) ? x : [...x, otherMs]))
    setWarnings(w => (w.includes(otherMs) ? w : [...w, otherMs]))
    setOther('')
  }
  const section = (title: string, body: ReactNode, extra?: ReactNode) => (
    <div className="alarm-pick__section">
      <div className="alarm-pick__label">{title}{extra}</div>
      {body}
    </div>
  )

  const form = (
    <form className="alarm-pick" onSubmit={set}>
      <header className="alarm-pick__head">
        <span className="alarm-pick__title">{editing ? (editing.alarms.length > 0 ? 'Edit alarm' : 'Edit repeat') : 'New alarm'}</span>
        <button type="button" className="alarm-pick__close" aria-label="Close" onClick={close}><XMarkIcon aria-hidden /></button>
      </header>
      {!editing && recent.length > 0 && (
        <div className="alarm-pick__recent" aria-label="Recent alarms (fill the form in)">
          {recent.map(r => (
            <button key={`${r.time}|${r.label}|${JSON.stringify(r.repeat)}|${r.warnings.join()}`} type="button" className="alarm-pick__again glow-box" onClick={() => again(r)}>
              {recentText(r)}
            </button>
          ))}
        </div>
      )}
      <div className="alarm-pick__time">
        <input
          ref={timeRef}
          className={`alarm-pick__input mono${text && !typed && !sunWord ? ' is-invalid' : ''}`}
          aria-label="Time (7, 730, 7:30, 1730, 7p, or sunrise / sunset)"
          aria-invalid={!!text && !typed && !sunWord}
          placeholder={isMinutesRepeat(shown) ? 'now' : '7:00'}
          value={text}
          onChange={e => { setText(e.target.value); setPm(null) }}
          // A phone opens its number pad (owner 2026-12-12): "730", "1730"; AM/PM and Sunrise/Sunset are buttons.
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
        />
        <div className={`alarm-pick__ampm${ambiguous ? '' : ' is-idle'}`} role="group" aria-label="AM or PM">
          <button type="button" className={!usePm ? 'is-on' : ''} aria-pressed={ambiguous && !usePm} disabled={!ambiguous} onClick={() => setPm(false)}>AM</button>
          <button type="button" className={usePm ? 'is-on' : ''} aria-pressed={ambiguous && usePm} disabled={!ambiguous} onClick={() => setPm(true)}>PM</button>
        </div>
      </div>
      {(loc || sunWord) && (
        <div className="alarm-pick__row alarm-pick__sun" role="group" aria-label="At sunrise or sunset">
          {SUN_EVENTS.map(e => (
            <button key={e} type="button" className={`repeat-chip glow-box${sunWord === e ? ' is-on' : ''}`} aria-pressed={sunWord === e}
              onClick={() => { setText(sunWord === e ? '' : sunEventName(e)); setPm(null) }}>{sunEventName(e)}</button>
          ))}
        </div>
      )}
      {(!repeat || datedRepeat) && !editing && (
        <label className="alarm-pick__date">
          <span className="alarm-pick__label">{repeat ? 'First' : 'Date'}</span>
          <input type="date" aria-label={repeat ? 'First date (its day of the month or year; empty: the next one)' : 'Date (empty: today or tomorrow)'} min={dateKey(now, displayZone())} value={date} onChange={e => setDate(e.target.value)} />
          {date && <button type="button" className="alarm-link glow-box" onClick={() => setDate('')}>Next</button>}
        </label>
      )}
      <div className={`alarm-pick__lands${ring === null ? ' is-hint' : ''}`} aria-live="polite">
        {ring !== null
          ? `${shown ? `${[describeRepeat(shown, undefined, time ?? undefined), endsText({ ...endsNow, zone: endZone }, now)].filter(Boolean).join(', ')} · first ` : ''}${when} · ${formatRelativeShort(ring - now)}`
          : sunWord && !sunLoc ? 'Set where you are in Settings › Places and zones for sunrise and sunset'
          : onDate && (typed || sunWord) ? 'That has passed: pick a later date or time'
          : typed || sunWord ? 'Never, on these days' : 'Type a time: 7, 730, 7:30, 1730 or 7p'}
      </div>
      {/* Editing a series it always repeats (no Once); otherwise Once is null. */}
      {section('Repeat', <>
        <RepeatPicker value={shown} anchor={startFrom ?? editAnchor} onChange={r => setRepeat(editing ? r ?? repeat : r)} allowOnce={!editing}
          time={time ?? undefined} onTime={t => { setText(t); setPm(null) }}
          ends={ends} onEnds={setEnds}
          start={ring ?? undefined} from={editing?.from ?? startFrom ?? undefined} zone={zone ?? editing?.zone} />
        {(repeat || editing) && !sun && <ZoneTimeChoice value={zone} onChange={setZone} />}
      </>)}
      {section('Rings', (
        <div className="alarm-pick__row" role="group" aria-label="When it rings">
          <button type="button" className={`repeat-chip glow-box${onTime ? ' is-on' : ''}`} aria-pressed={onTime}
            aria-label="Ring at the time" onClick={() => setOnTime(o => !o)}>On time</button>
          {[...new Set([...ringDefaults.choices, ...extras, ...warnings])].sort(offsetChipOrder).map(ms => (
            <button key={ms} type="button" className={`repeat-chip glow-box${warnings.includes(ms) ? ' is-on' : ''}`} aria-pressed={warnings.includes(ms)}
              aria-label={ms > 0 ? `Warn ${warnText(ms)} before` : `Ring ${warnText(-ms)} after`} onClick={() => toggleWarn(ms)}>{offsetChipText(ms)}</button>
          ))}
          <input className={`repeat-chip alarm-pick__other mono${other && otherMs === null ? ' is-invalid' : ''}`} aria-label="Another: how long before (20, 1h30), or after (+20)"
            aria-invalid={!!other && otherMs === null} placeholder="other" value={other} onChange={e => setOther(e.target.value)} onBlur={addOther}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addOther() } }} enterKeyHint="done" autoComplete="off" />
        </div>
      ))}
      {section('Sound', <SoundChips value={sound} onChange={setSound} label="What it sounds like" />, <SoundSettingsButton onLeave={close} />)}
      {section('Name', <input className="alarm-pick__name" aria-label="Name (optional)" placeholder="Optional" value={label} onChange={e => setLabel(e.target.value)} autoComplete="off" />)}
      {section('Todo', (
        <div className="alarm-pick__row" role="group" aria-label="A todo">
          <button type="button" className={`repeat-chip glow-box${todo ? ' is-on' : ''}`} aria-pressed={todo} onClick={() => setTodo(t => !t)}
            title="A todo asks Done when it rings; dismissed, it counts until you tap ✓"><TodoBoxIcon aria-hidden className="alarm-pick__todo-box" /> Todo</button>
          {todo && (
            <label className="alarm-pick__takes">
              <HourglassIcon aria-hidden className="todo-dur__icon" />
              <input className={`repeat-chip alarm-pick__other mono${takes && takesMs === null ? ' is-invalid' : ''}`} aria-label="Duration (optional: 20, 1h30)"
                placeholder="20m" value={takes} onChange={e => setTakes(e.target.value)} autoComplete="off" />
            </label>
          )}
        </div>
      ))}
      <button type="submit" className="alarm-pick__set glow-box" disabled={ring === null || (!editing && rings.length === 0)}>
        {editing
          ? (ring === null || !time ? 'Save' : `Save · ${describeRepeat(repeat ?? editing.repeat, editing.from, time)} ${sun ? sunEventName(sun.event).toLowerCase() : formatClockCompact(ring, false)}`)
          : ring === null ? 'Set alarm' : rings.length === 0 ? 'Pick when it rings' : `Set alarm · ${when}`}
      </button>
      {editing && (
        <div className="alarm-pick__manage">
          <button type="button" className="alarm-link glow-box" onClick={() => { act.setSeriesPaused(editing.id, !editing.paused); close() }}>
            {editing.paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="alarm-link alarm-link--all glow-box" onClick={() => { act.endSeries(editing.id); close() }}>End series</button>
        </div>
      )}
    </form>
  )

  return (
    <div ref={wrapRef} className="ctl-anchor" style={style}>
      <CtlButton icon={BellAlertIcon} className="ctl-btn--quick" label="Set an alarm (L; long-press: all alarms)" title="Set an alarm (L) · long-press: all alarms"
        aria-expanded={open} aria-haspopup="dialog" {...press}>
        Alarm
      </CtlButton>
      {open && !sheet && (
        <div ref={menuRef} className={`menu alarm-menu glow-box${above ? ' menu--above' : ''}`} role="dialog" aria-label="Set an alarm" style={menuStyle}>
          {form}
        </div>
      )}
      {open && sheet && createPortal(
        <div className="alarm-sheet__scrim" onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
          <div className="alarm-sheet glow-box" role="dialog" aria-modal="true" aria-label="Set an alarm"
            style={area ? { top: area.top + 10, maxHeight: area.height - 20 } : undefined}>
            {form}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
