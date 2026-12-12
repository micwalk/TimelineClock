// Which tools an instant offers, wherever its tools show (a chip on the timeline, an Agenda row).
import type { InstantRecord } from './entities.ts'
import { openAlarms } from './alarms.ts'
import { isAtDstShift } from './dst.ts'
import { isAtSeason } from './seasons.ts'
import { isAtSun } from './sunEvents.ts'

/**
 * Whether an instant offers ⟳: an occurrence always; a clock change or a season never; a sunrise
 * or sunset only with an alarm still to ring (the chips already show every one: repeating one
 * means a repeating sun alarm).
 */
export function canRepeat(inst: InstantRecord): boolean {
  if (inst.seriesId) return true
  if (isAtDstShift(inst) || isAtSeason(inst)) return false
  return !isAtSun(inst) || openAlarms(inst).length > 0
}
