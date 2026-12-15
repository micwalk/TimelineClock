// The name a saved span's label says, once (docs/prd_spans.md §2): see useSpanLabel.
import { useFrameValue } from '../../engine/hooks.ts'
import { chipName } from '../../domain/format.ts'
import { endpointName, type ResolvedSpan } from '../../domain/spans.ts'
import { SPAN_NAMES } from '../../config/labels.ts'
import { savedLayoutAt } from './savedLayout.ts'
import { useEntities } from '../../store/entities.ts'

/**
 * The name a saved span's label says (docs/prd_spans.md §2). Said once: while its start's chip
 * is on screen and carries the name (`carried`: it borrowed the span's name, or its own repeats
 * it), the label reads its length alone. Once that chip is off screen (or only a Mark), the label
 * says it again; and a span with no name of its own takes its start's name then (`implied`, shown
 * in italics), so "Oven on → … 1h 30m" still reads as Oven on's span; with no names at all, where
 * it started ("from 8:15p": an unnamed instant reads as its time). An unnamed tagged start lends
 * its habit ("🏋️ Gym"), as its chip reads: a stopwatch tagged gym reads as the gym.
 */
export function useSpanLabel(r: ResolvedSpan, carried: boolean): { name: string; implied: boolean } {
  const id = r.start.id
  const ts = r.start.tsEpochMs
  const startShown = useFrameValue(f => {
    if (ts < f.start || ts > f.end) return false
    const l = savedLayoutAt(f)
    return !l.marks[id] && (l.visibleIds.length === 0 || l.visibleIds.includes(id))
  })
  const tag = r.start.label ? undefined : r.start.tag
  const habit = useEntities(s => (tag ? s.tags?.find(t => t.id === tag)?.name : undefined))
  if (r.span.label) return { name: carried && startShown ? '' : r.span.label, implied: false }
  if (r.span.endIsNow || startShown) return { name: '', implied: false }
  if (tag) return { name: [tag, habit].filter(Boolean).join(' '), implied: true }
  return { name: r.start.label ? chipName(r.start.label) : SPAN_NAMES.from(endpointName(r.start)), implied: true }
}
