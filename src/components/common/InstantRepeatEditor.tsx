// How an instant repeats: the RepeatPicker with its title ("Repeat at 7:00a", "Repeats daily at
// 7:00a"), its zone and, on an occurrence, Pause/Resume and End series. One editor for a chip's ⟳
// tool (components/timeline/InstantColumns RepeatTool) and an Agenda row (panels/InstantList).
import type { InstantRecord } from '../../domain/entities.ts'
import { formatClockCompact } from '../../domain/format.ts'
import { clockKey, dateKey, endsOf, isMinutesRepeat, seriesZone } from '../../domain/series.ts'
import { sunEventName } from '../../domain/sun.ts'
import { isAtSun } from '../../domain/sunEvents.ts'
import { useDynamicRepeat } from '../panels/useDynamicRepeat.tsx'
import { useLastOne } from '../../hooks/useLastOne.ts'
import { useInstantSeries } from '../../hooks/useInstantSeries.ts'
import * as act from '../../store/actions.ts'
import { RepeatPicker } from './RepeatPicker.tsx'
import { ZoneTimeChoice } from './ZoneTimeChoice.tsx'

export function InstantRepeatEditor({ inst, onDone }: { inst: InstantRecord; onDone: () => void }) {
  const { series, rule } = useInstantSeries(inst)
  const dynamic = useDynamicRepeat(inst, series)
  const lastOne = useLastOne(series, inst.tsEpochMs)
  // At a sunset it repeats at each day's sunset.
  const at = series?.sun ? sunEventName(series.sun.event).toLowerCase() : !series && isAtSun(inst) ? `each ${sunEventName(inst.sun!.event).toLowerCase()}` : formatClockCompact(inst.tsEpochMs, false)
  const minutes = isMinutesRepeat(series?.repeat)
  return (
    <>
      <div className="repeat-menu__title">{series ? `Repeats ${rule.charAt(0).toLowerCase()}${rule.slice(1)}${minutes ? '' : ` at ${at}`}` : isAtSun(inst) ? `Repeat this alarm at ${at}` : `Repeat at ${at}`}</div>
      {/* Once (picked while it doesn't repeat, owner 2026-12-11): on an occurrence, stop repeating (after this one). */}
      <RepeatPicker value={series?.repeat ?? null} allowOnce anchor={dateKey(inst.tsEpochMs, series ? seriesZone(series) : undefined)}
        onChange={r => (r ? act.repeatInstant(inst.id, r) : act.stopRepeating(inst.id))}
        time={series?.time ?? clockKey(inst.tsEpochMs)}
        ends={series ? endsOf(series) : undefined} onEnds={series ? e => act.setSeriesEnds(series.id, e, series.endsBy?.since ?? inst.tsEpochMs) : undefined}
        start={inst.tsEpochMs} from={series?.from} zone={series?.zone} dynamic={dynamic} lastOne={lastOne} />
      {series && !series.sun && <ZoneTimeChoice value={series.zone} onChange={z => act.setSeriesZone(series.id, z)} />}
      {series && (
        <div className="repeat-menu__actions">
          <button type="button" className="alarm-link glow-box" onClick={() => { act.setSeriesPaused(series.id, !series.paused); onDone() }}>
            {series.paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="alarm-link alarm-link--all glow-box" onClick={() => { act.endSeries(series.id); onDone() }}>End series</button>
        </div>
      )}
    </>
  )
}
