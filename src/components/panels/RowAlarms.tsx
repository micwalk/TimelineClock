// An Agenda row's alarms: what a chip's bells and their tools do. On top, the Alarm picker's Rings
// choices as switches (On time, −5m, −15m, …, and "other"): each tap sets or takes away one alarm,
// so several are set in a few taps. Under them each alarm reads its offset and when it rings
// ("15m before / rings 6:45p"), with its offset typed (the time box, inline), its sound and its
// trash; then Cancel all. Answered alarms are history, shown faint.
import { useState } from 'react'
import { MusicalNoteIcon, TrashIcon } from '@heroicons/react/20/solid'
import type { AlarmRecord, InstantRecord } from '../../domain/entities.ts'
import { openAlarms, ringTime } from '../../domain/alarms.ts'
import { parseWarning } from '../../domain/alarmPicker.ts'
import { alarmChips } from '../../domain/rowAlarms.ts'
import { formatClockCompact, formatDuration } from '../../domain/format.ts'
import { soundOf } from '../../domain/sounds.ts'
import { useInstantName } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { useFrameValue } from '../../engine/hooks.ts'
import * as act from '../../store/actions.ts'
import { ALARM_ROW_UI } from '../../config/labels.ts'
import { IconButton } from '../common/IconButton.tsx'
import { OffsetIcon } from '../common/OffsetIcon.tsx'
import { SoundIcon } from '../common/BellIcons.tsx'
import { SoundChips } from '../common/SoundPicker.tsx'
import { TimeEntry } from '../timeline/TimeEntryPopover.tsx'

const bellColor = 'var(--c-alarm)'

/** "15m before", "At its time", "5m after". */
function offsetWords(offsetMs: number): string {
  if (offsetMs === 0) return ALARM_ROW_UI.atTime
  const len = formatDuration(Math.abs(offsetMs), { exact: true })
  return offsetMs > 0 ? ALARM_ROW_UI.before(len) : ALARM_ROW_UI.after(len)
}

function AlarmLine({ inst, alarm, typing, onType }: { inst: InstantRecord; alarm: AlarmRecord; typing: boolean; onType: (on: boolean) => void }) {
  const name = useInstantName(inst)
  const [sounds, setSounds] = useState(false)
  const fallback = useSettings(s => s.alarmRings.sound)
  const sound = soundOf(alarm, fallback)
  const answered = !!alarm.answered
  return (
    <li className={`row-alarm${answered ? ' is-answered' : ''}`}>
      <div className="row-alarm__line">
        <SoundIcon sound={sound} hollow={answered} className="row-alarm__icon" />
        <span className="row-alarm__when">
          {offsetWords(alarm.offsetMs)}{alarm.snoozeOf ? ` ${ALARM_ROW_UI.snooze}` : ''}
          <span className="row-alarm__at">
            {ALARM_ROW_UI.rings(formatClockCompact(ringTime(inst, alarm), false))}
            {answered && <span className="row-alarm__answer"> · {ALARM_ROW_UI.answered(alarm.answered!)}</span>}
          </span>
        </span>
        {!answered && (
          <>
            <IconButton icon={OffsetIcon} label={ALARM_ROW_UI.type} color={bellColor} bare pressed={typing} onClick={() => onType(!typing)} />
            <IconButton icon={MusicalNoteIcon} label={ALARM_ROW_UI.sound} color={bellColor} bare pressed={sounds} onClick={() => setSounds(o => !o)} />
          </>
        )}
        <IconButton icon={TrashIcon} label={ALARM_ROW_UI.remove} color="var(--c-danger)" bare onClick={() => act.removeAlarm(inst.id, alarm.id)} />
      </div>
      {typing && (
        <TimeEntry inline title={ALARM_ROW_UI.type} className="row-edit__entry"
          offset={{ initialMs: -alarm.offsetMs, from: name, before: true, onSubmit: ms => { act.setAlarmOffset(inst.id, alarm.id, -ms); onType(false) } }}
          onCancel={() => onType(false)} />
      )}
      {sounds && !answered && <SoundChips value={sound} onChange={s => { act.setAlarmSound(inst.id, alarm.id, s); setSounds(false) }} />}
    </li>
  )
}

export function RowAlarms({ inst }: { inst: InstantRecord }) {
  const [typing, setTyping] = useState<string | null>(null)
  const [other, setOther] = useState('')
  const choices = useSettings(s => s.alarmRings.choices)
  // Which offsets would ring in the past changes with the minute at most.
  const minute = useFrameValue(f => Math.floor(f.now / 60_000))
  const past = useFrameValue(f => inst.tsEpochMs <= f.now)
  const open = openAlarms(inst)
  const chips = alarmChips(inst, choices, minute * 60_000, ALARM_ROW_UI.onTime)
  // Still to ring, nearest its instant first; then history.
  const alarms = [...(inst.alarms ?? [])].sort((a, b) => Number(!!a.answered) - Number(!!b.answered) || Math.abs(a.offsetMs) - Math.abs(b.offsetMs))
  const otherMs = parseWarning(other)
  const addOther = () => {
    if (otherMs === null) return
    act.addAlarmAt(inst.id, otherMs)
    setOther('')
  }
  return (
    <div className="row-alarms">
      {/* The Alarm picker's Rings choices, as switches: several at once, each one alarm. */}
      {!past && (
        <div className="alarm-pick__row row-alarms__chips" role="group" aria-label={ALARM_ROW_UI.chips}>
          {chips.map(c => (
            <button key={c.offsetMs} type="button" className={`repeat-chip glow-box${c.on ? ' is-on' : ''}`} aria-pressed={c.on} disabled={c.gone}
              aria-label={ALARM_ROW_UI.chipLabel(offsetWords(c.offsetMs))}
              onClick={() => (c.on ? act.removeAlarmsAt(inst.id, c.offsetMs) : act.addAlarmAt(inst.id, c.offsetMs))}>{c.text}</button>
          ))}
          <input className={`repeat-chip alarm-pick__other mono${other && otherMs === null ? ' is-invalid' : ''}`} aria-label={ALARM_ROW_UI.other}
            aria-invalid={!!other && otherMs === null} placeholder="other" value={other} onChange={e => setOther(e.target.value)} onBlur={addOther}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); addOther() } }} enterKeyHint="done" autoComplete="off" />
        </div>
      )}
      {alarms.length === 0 && past && <p className="row-alarms__none">{ALARM_ROW_UI.nonePast}</p>}
      {alarms.length > 0 && (
        <ul className="row-alarms__list">
          {alarms.map(a => <AlarmLine key={a.id} inst={inst} alarm={a} typing={typing === a.id} onType={on => setTyping(on ? a.id : null)} />)}
        </ul>
      )}
      {open.length > 1 && (
        <div className="row-alarms__actions">
          <button type="button" className="alarm-link glow-box" onClick={() => act.cancelAlarms(inst.id)}>{ALARM_ROW_UI.cancelAll(open.length)}</button>
        </div>
      )}
    </div>
  )
}
