// When a repeat counted from done ends with given Ends options, for the RepeatPicker to say: worked
// out from what was done so far and its forecasts, not from its usual gap.
import type { LastOne } from '../components/common/RepeatPicker.tsx'
import type { SeriesRecord } from '../domain/series.ts'
import { lastAfterDone, madeBefore, nextAfterDone, withEnds } from '../domain/series.ts'
import { storedInstants } from '../domain/entities.ts'
import { useEntities } from '../store/entities.ts'

/** `since`: the occurrence Occurrences and Duration count from while the series has none. */
export function useLastOne(series: SeriesRecord | undefined, since: number): LastOne | undefined {
  const instants = useEntities(s => s.instants)
  const todos = useEntities(s => s.todos)
  if (!series || !nextAfterDone(series)) return undefined
  return ends => {
    const stored = storedInstants(instants)
    const from = series.endsBy?.since ?? since
    return lastAfterDone(withEnds(series, ends, from, series.endsBy?.before ?? madeBefore(series, stored, from)), stored, todos ?? [], Date.now())
  }
}
