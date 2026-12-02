// The name a saved span's label says, once (docs/prd_spans.md §2): see useSpanLabel.
import { useFrameValue } from '../../engine/hooks.ts'
import { chipName } from '../../domain/format.ts'
import type { ResolvedSpan } from '../../domain/spans.ts'
import { savedLayoutAt } from './savedLayout.ts'

/**
 * The name a saved span's label says (docs/prd_spans.md §2). Said once: while its start's chip
 * is on screen and carries the name (`carried`: it borrowed the span's name, or its own repeats
 * it), the label reads its length alone. Once that chip is off screen (or only a Mark), the label
 * says it again; and a span with no name of its own takes its start's name then (`implied`, shown
 * in italics), so "Oven on → … 1h 30m" still reads as Oven on's span.
 */
export function useSpanLabel(r: ResolvedSpan, carried: boolean): { name: string; implied: boolean } {
  const id = r.start.id
  const ts = r.start.tsEpochMs
  const startShown = useFrameValue(f => {
    if (ts < f.start || ts > f.end) return false
    const l = savedLayoutAt(f)
    return !l.marks[id] && (l.visibleIds.length === 0 || l.visibleIds.includes(id))
  })
  if (r.span.label) return { name: carried && startShown ? '' : r.span.label, implied: false }
  if (r.start.label && !r.span.endIsNow && !startShown) return { name: chipName(r.start.label), implied: true }
  return { name: '', implied: false }
}
