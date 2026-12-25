// What colours the sky (docs/prd_week.md): for each emoji with a sky colour (`TagRecord.sky`), its
// repeating blocks and the saved spans it starts, read from the store, and their runs over a
// stretch of time (domain/workSky).
import { useMemo } from 'react'
import { useEntities } from '../../store/entities.ts'
import { blocksBetween } from '../../domain/repeatBlocks.ts'
import type { SeriesRecord } from '../../domain/series.ts'
import { isBlockSeries } from '../../domain/series.ts'
import type { GeoPoint } from '../../domain/sun.ts'
import type { SkyRun, TimeStretch } from '../../domain/workSky.ts'
import { layerRuns, skyRuns } from '../../domain/workSky.ts'
import { displayZone } from '../../domain/zones.ts'

/** One colour's part of the sky: its repeats and its one-off spans. */
export interface SkySource { color: string; series: SeriesRecord[]; spans: TimeStretch[] }

const NONE: SkySource[] = []

/** The colours' sources, the first emoji made first (where two overlap, it shows). A new list only when something in it may have changed. */
export function useSkyRunSource(): SkySource[] {
  const tags = useEntities(s => s.tags)
  const series = useShownBlockSeries()
  // Instants and spans change often; they matter only while an emoji has a sky colour.
  const coloured = useMemo(() => (tags ?? []).filter(t => t.sky).sort((a, b) => a.createdAt - b.createdAt), [tags])
  const instants = useEntities(s => (coloured.length > 0 ? s.instants : null))
  const spans = useEntities(s => (coloured.length > 0 ? s.spans : null))
  return useMemo(() => {
    if (!instants || !spans) return NONE
    const byId = new Map(instants.map(i => [i.id, i]))
    return coloured.map(t => ({
      color: t.sky!,
      series: series.filter(g => g.tag === t.id),
      spans: spans.flatMap((sp): TimeStretch[] => {
        const a = byId.get(sp.startInstantId)
        const b = byId.get(sp.endInstantId)
        return a?.tag === t.id && !sp.endIsNow && b && b.tsEpochMs > a.tsEpochMs ? [{ start: a.tsEpochMs, end: b.tsEpochMs }] : []
      }),
    })).filter(x => x.series.length + x.spans.length > 0)
  }, [coloured, series, instants, spans])
}

/** The runs that reach into [from, to]. */
export function runsBetween(sources: readonly SkySource[], loc: GeoPoint | null, from: number, to: number): SkyRun[] {
  if (sources.length === 0) return []
  const where = `${loc?.lat}|${loc?.lon}|${displayZone()}`
  return layerRuns(sources.map(s => skyRuns(
    [...blocksBetween(s.series, from, to).filter(b => !b.off), ...s.spans.filter(x => x.end > from && x.start < to)], s.color, loc, where)))
}

/** The repeating blocks that show: running, in no group that is switched off. */
export function useShownBlockSeries(): SeriesRecord[] {
  const groups = useEntities(s => s.groups)
  const collections = useEntities(s => s.collections)
  return useMemo(() => {
    const off = new Set((collections ?? []).filter(c => c.hidden).map(c => c.id))
    return (groups ?? []).filter(g => isBlockSeries(g) && !g.paused && !off.has(g.collectionId ?? 'default'))
  }, [groups, collections])
}
