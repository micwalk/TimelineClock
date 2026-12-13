// An Agenda row's alarm chips (components/panels/RowAlarms): the Alarm picker's Rings choices
// ("On time", "−5m", "−15m", …) as switches on one instant, each lit while an alarm still to ring
// sits at that offset; the instant's own other offsets join them. Several can be on at once.
import type { InstantRecord } from './entities.ts'
import { offsetChipOrder, offsetChipText } from './alarmPicker.ts'

export interface AlarmChip {
  /** How long before the instant it rings (0: at it; negative: after). */
  offsetMs: number
  /** "On time", "−15m", "+10m". */
  text: string
  /** An alarm still to ring is there. */
  on: boolean
  /** Off, and it would ring in the past: nothing to set. */
  gone: boolean
}

/** The chips for `inst`: On time, then the `choices` and its own offsets, before (nearest first), then after. */
export function alarmChips(inst: InstantRecord, choices: readonly number[], now: number, onTimeText = 'On time'): AlarmChip[] {
  const live = new Set((inst.alarms ?? []).filter(a => !a.answered).map(a => a.offsetMs))
  const offsets = [...new Set([...choices.filter(ms => ms !== 0), ...[...live].filter(ms => ms !== 0)])].sort(offsetChipOrder)
  return [0, ...offsets].map(ms => {
    const on = live.has(ms)
    return { offsetMs: ms, text: ms === 0 ? onTimeText : offsetChipText(ms), on, gone: !on && inst.tsEpochMs - ms <= now }
  })
}

/** "on time, −15m": an instant's alarms still to ring, nearest first, for its row; "" when the only one is at its time (or none). */
export function alarmOffsetsText(inst: InstantRecord, onTimeText = 'on time'): string {
  const offs = [...new Set((inst.alarms ?? []).filter(a => !a.answered).map(a => a.offsetMs))].sort((a, b) => Math.abs(a) - Math.abs(b))
  if (offs.length === 0 || (offs.length === 1 && offs[0] === 0)) return ''
  return offs.map(ms => (ms === 0 ? onTimeText : offsetChipText(ms))).join(', ')
}
