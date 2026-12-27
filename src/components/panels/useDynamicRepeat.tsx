// A todo's dynamic interval in the repeat picker (owner 2026-12-27): its mode beside Interval, and its gaps. Picking it
// only shows them; the first gap added makes it one (act.setDynamicRepeat). Gaps left behind for
// Interval come back if Dynamic is picked again while the picker is open.
import { useState } from 'react'
import type { InstantRecord } from '../../domain/entities.ts'
import type { GapChoice } from '../../domain/choices.ts'
import type { SeriesRecord } from '../../domain/series.ts'
import { isDynamic, stepMs, takesGaps } from '../../domain/series.ts'
import { HOUR } from '../../domain/time.ts'
import * as act from '../../store/actions.ts'
import type { DynamicMode } from '../common/RepeatPicker.tsx'
import { DynamicGaps } from './RepeatChoices.tsx'

const NONE: readonly GapChoice[] = []

/** Undefined for what isn't a todo: nothing is done, so nothing sets its gaps. */
export function useDynamicRepeat(inst: InstantRecord, series: SeriesRecord | undefined): DynamicMode | undefined {
  const [picked, setPicked] = useState(false)
  const [left, setLeft] = useState<readonly GapChoice[]>(NONE)
  if (!(series ? series.todo : inst.todo?.role === 'at')) return undefined
  const is = !!series && isDynamic(series)
  const gaps = is ? series.todo!.gaps! : NONE
  return {
    on: is || picked,
    onPick: () => { setPicked(true); if (left.length > 0) act.setDynamicRepeat(inst.id, left) },
    onLeave: to => {
      setLeft(gaps)
      setPicked(false)
      if (is && to === 'interval') act.setSeriesGaps(series.id, [])
    },
    body: <DynamicGaps gaps={gaps} usualMs={series && takesGaps(series.repeat) ? stepMs(series.repeat) : gaps[0]?.ms ?? HOUR}
      onSet={(next, usual) => { setPicked(true); act.setDynamicRepeat(inst.id, next, usual) }} />,
  }
}
