// An occurrence's series and the words for how it repeats ("Daily, 3 left").
import type { InstantRecord } from '../domain/entities.ts'
import { describeRepeat, endsText } from '../domain/series.ts'
import { useEntities } from '../store/entities.ts'

export function useInstantSeries(inst: InstantRecord) {
  const series = useEntities(s => (inst.seriesId ? s.groups?.find(g => g.id === inst.seriesId) : undefined))
  const rule = series ? [describeRepeat(series.repeat, series.from, series.time), endsText(series, Date.now())].filter(Boolean).join(', ') : ''
  return { series, rule }
}
