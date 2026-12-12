// An Agenda row's alarms: what a chip's bells and their tools do, as a list. Each alarm still to
// ring reads when it rings ("15m before · 6:45p"), with its offset typed (the time box, inline),
// its sound and its trash; under them Add alarm (the next one opens to type), Cancel all, and
// Make it a todo. Answered alarms are history, shown faint.
import { useState } from 'react'
import { MusicalNoteIcon, PlusIcon, TrashIcon } from '@heroicons/react/20/solid'
import type { AlarmRecord, InstantRecord } from '../../domain/entities.ts'
import { displayName } from '../../domain/entities.ts'
import { openAlarms, ringTime } from '../../domain/alarms.ts'
import { isFixedTime } from '../../domain/dst.ts'
import { formatClockCompact, formatDuration } from '../../domain/format.ts'
import { soundOf } from '../../domain/sounds.ts'
import { endpointName } from '../../domain/spans.ts'
import { useSettings } from '../../store/settings.ts'
import { useFrameValue } from '../../engine/hooks.ts'
import * as act from '../../store/actions.ts'
import { ALARM_ROW_UI, TODO_COPY } from '../../config/labels.ts'
import { IconButton } from '../common/IconButton.tsx'
import { OffsetIcon } from '../common/OffsetIcon.tsx'
import { SoundIcon } from '../common/BellIcons.tsx'
import { SoundChips } from '../common/SoundPicker.tsx'
import { TodoBoxIcon } from '../common/TodoIcons.tsx'
import { TimeEntry } from '../timeline/TimeEntryPopover.tsx'

const bellColor = 'var(--c-alarm)'

/** "15m before", "At its time", "5m after". */
function offsetWords(offsetMs: number): string {
  if (offsetMs === 0) return ALARM_ROW_UI.atTime
  const len = formatDuration(Math.abs(offsetMs), { exact: true })
  return offsetMs > 0 ? ALARM_ROW_UI.before(len) : ALARM_ROW_UI.after(len)
}

function AlarmLine({ inst, alarm, typing, onType }: { inst: InstantRecord; alarm: AlarmRecord; typing: boolean; onType: (on: boolean) => void }) {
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
          offset={{ initialMs: -alarm.offsetMs, from: endpointName(inst), before: true, onSubmit: ms => { act.setAlarmOffset(inst.id, alarm.id, -ms); onType(false) } }}
          onCancel={() => onType(false)} />
      )}
      {sounds && !answered && <SoundChips value={sound} onChange={s => { act.setAlarmSound(inst.id, alarm.id, s); setSounds(false) }} />}
    </li>
  )
}

export function RowAlarms({ inst }: { inst: InstantRecord }) {
  const [typing, setTyping] = useState<string | null>(null)
  const past = useFrameValue(f => inst.tsEpochMs <= f.now)
  const open = openAlarms(inst)
  // Still to ring, nearest its instant first; then history.
  const alarms = [...(inst.alarms ?? [])].sort((a, b) => Number(!!a.answered) - Number(!!b.answered) || Math.abs(a.offsetMs) - Math.abs(b.offsetMs))
  const canTodo = !inst.todo && open.length > 0 && !isFixedTime(inst)
  const add = () => {
    const had = open.length > 0
    const id = act.addAlarm(inst.id)
    // A second alarm at the same time says little: it opens to type when it rings.
    if (id && had) setTyping(id)
  }
  return (
    <div className="row-alarms">
      {alarms.length === 0 && <p className="row-alarms__none">{past ? ALARM_ROW_UI.nonePast : ALARM_ROW_UI.none}</p>}
      {alarms.length > 0 && (
        <ul className="row-alarms__list">
          {alarms.map(a => <AlarmLine key={a.id} inst={inst} alarm={a} typing={typing === a.id} onType={on => setTyping(on ? a.id : null)} />)}
        </ul>
      )}
      <div className="row-alarms__actions">
        {!past && (
          <button type="button" className="alarm-link glow-box row-alarms__add" onClick={add}>
            <PlusIcon aria-hidden className="row-alarms__btn-icon" />{open.length > 0 ? ALARM_ROW_UI.addAnother : ALARM_ROW_UI.add}
          </button>
        )}
        {open.length > 1 && <button type="button" className="alarm-link glow-box" onClick={() => act.cancelAlarms(inst.id)}>{ALARM_ROW_UI.cancelAll(open.length)}</button>}
        {canTodo && (
          <button type="button" className="alarm-link glow-box row-alarms__todo" onClick={() => act.makeInstantTodo(inst.id)}>
            <TodoBoxIcon aria-hidden className="row-alarms__btn-icon" />{TODO_COPY.makeTodo(inst.seriesId ? displayName(inst.label, 'occurrence') : null)}
          </button>
        )}
      </div>
    </div>
  )
}
