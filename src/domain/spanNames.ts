// Borrowed names (docs/prd_spans.md §2): an instant you didn't name borrows its span's name.
// On its chip, an unnamed start says the name of the span it starts ("Turkey reheat"; several:
// "Stopwatch, Lap 1", longest first) and an unnamed end keeps its time. In references (the
// Agenda, the Cursor tag, alarms) both ends say which span they bound: "start of Drive to
// airport", "end of Drive to airport". A span whose name a chip already says shows only its
// length in its label box. Pure.
import { MARKS, SPAN_NAMES } from '../config/labels.ts'
import type { InstantRecord, SpanRecord } from './entities.ts'
import { endpointName } from './spans.ts'

/** How a saved span is drawn (SpanRecord.look); absent = the default, a box (useBottomLanes draws one longer than `spanLineScreens` screens as a line; 'box' picked keeps it a box). */
export type SpanLook = 'box' | 'line'

/** A saved span's draw style: a box unless you picked a line. Spans to Now are always lines. */
export const spanLook = (sp: Pick<SpanRecord, 'look' | 'endIsNow'>): SpanLook => (sp.endIsNow || sp.look === 'line' ? 'line' : 'box')

export interface SpanNames {
  /** Instant id → the name its chip borrows (an unnamed start of named spans). */
  borrowed: ReadonlyMap<string, string>
  /** Span ids whose name a chip already says: borrowed by its start, or the start's own name repeats it. */
  carried: ReadonlySet<string>
  /** Instant id → its name in references, for unnamed ends of named spans: "start of X", "end of X". */
  reference: ReadonlyMap<string, string>
  /** Ends of spans drawn as boxes: their chips take the span's colour. */
  boxEnds: ReadonlySet<string>
}

/** Glyphs the app puts before a todo's instants' names ("▶ Laundry", "✓ Laundry"). */
const LEADING_MARKS = [MARKS.todoStart, MARKS.todoPause, MARKS.todoDoneName, MARKS.todoDone]

const bare = (s: string) => {
  let t = s.trim()
  for (const m of LEADING_MARKS) if (t.startsWith(m)) t = t.slice(m.length).trim()
  return t.toLowerCase()
}

/** An instant's own name only repeats its span's: the same words, maybe after ▶, ⏸ or ✓, ignoring case. */
export function repeatsSpanName(instantLabel: string, spanLabel: string): boolean {
  const s = bare(spanLabel)
  return s.length > 0 && bare(instantLabel) === s
}

/**
 * The borrowed names for a set of instants and spans. Only named spans between two saved
 * instants that are shown (`visible`) lend names; a span to Now lends none.
 */
export function spanNames(instants: readonly InstantRecord[], spans: readonly SpanRecord[]): SpanNames {
  const byId = new Map(instants.map(i => [i.id, i]))
  const borrowed = new Map<string, string>()
  const carried = new Set<string>()
  const reference = new Map<string, string>()
  const boxEnds = new Set<string>()
  // Named spans each instant starts and ends, with their lengths.
  const starts = new Map<string, { sp: SpanRecord; len: number }[]>()
  const ends = new Map<string, { sp: SpanRecord; len: number }[]>()
  for (const sp of spans) {
    if (sp.endIsNow || sp.visible === false) continue
    const a = byId.get(sp.startInstantId)
    const b = byId.get(sp.endInstantId)
    if (!a || !b) continue
    if (spanLook(sp) === 'box') { boxEnds.add(a.id); boxEnds.add(b.id) }
    if (!sp.label.trim()) continue
    const len = Math.abs(b.tsEpochMs - a.tsEpochMs)
    const [lo, hi] = a.tsEpochMs <= b.tsEpochMs ? [a, b] : [b, a]
    starts.set(lo.id, [...(starts.get(lo.id) ?? []), { sp, len }])
    ends.set(hi.id, [...(ends.get(hi.id) ?? []), { sp, len }])
  }
  const longestFirst = (xs: { sp: SpanRecord; len: number }[]) => [...xs].sort((p, q) => q.len - p.len || p.sp.id.localeCompare(q.sp.id))
  for (const [id, list] of starts) {
    const inst = byId.get(id)!
    const sorted = longestFirst(list)
    if (inst.label) {
      for (const { sp } of sorted) if (repeatsSpanName(inst.label, sp.label)) carried.add(sp.id)
      continue
    }
    const names: string[] = []
    for (const { sp } of sorted) {
      carried.add(sp.id)
      if (!names.includes(sp.label.trim())) names.push(sp.label.trim())
    }
    borrowed.set(id, names.join(SPAN_NAMES.join))
    reference.set(id, SPAN_NAMES.startOf(names[0]))
  }
  for (const [id, list] of ends) {
    const inst = byId.get(id)!
    if (inst.label || reference.has(id)) continue
    reference.set(id, SPAN_NAMES.endOf(longestFirst(list)[0].sp.label.trim()))
  }
  return { borrowed, carried, reference, boxEnds }
}

const cache = new WeakMap<readonly SpanRecord[], WeakMap<readonly InstantRecord[], SpanNames>>()

/** spanNames, memoized on the two arrays' identities (they change only when the data does). */
export function spanNamesOf(instants: readonly InstantRecord[], spans: readonly SpanRecord[]): SpanNames {
  let inner = cache.get(spans)
  if (!inner) { inner = new WeakMap(); cache.set(spans, inner) }
  let names = inner.get(instants)
  if (!names) { names = spanNames(instants, spans); inner.set(instants, names) }
  return names
}

/** An instant's name in references (the Agenda, the Cursor tag, menus): its own, else the span it bounds ("end of Drive"), else its time. */
export const referenceName = (names: SpanNames, i: InstantRecord): string => (i.label ? endpointName(i) : names.reference.get(i.id) ?? endpointName(i))
