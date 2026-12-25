// Repeating blocks (docs/prd_week.md): a series with a length (`SeriesRecord.durationMs`), "Work,
// Mon–Fri 9–5". Its days are computed from the rule, for the past and ahead alike, and never stored:
// a year of work is one record. A day off is a skipped date, shown as an `off` block so it can be
// put back. Pure.
import type { SeriesRecord } from './series.ts'
import { MAX_BLOCK_MS, isBlockSeries, nextOccurrence, occurrenceTs, occurrencesBetween, occursOn } from './series.ts'
import { DAY } from './time.ts'
import { displayZone } from './zones.ts'

export interface RepeatBlock {
  /** `<series id>@<date>`. */
  key: string
  seriesId: string
  /** The date it is on ("YYYY-MM-DD", on the series' clock). */
  date: string
  start: number
  end: number
  label: string
  tag?: string
  /** A day taken off: not there, but can be put back. */
  off?: true
}

/** Blocks are worked out and kept this much time at a go, so a pan or zoom mostly finds them made. */
const CHUNK_MS = 64 * DAY

const chunks = new WeakMap<SeriesRecord, { zone: string; made: Map<number, RepeatBlock[]> }>()

/** The series' rule with its days off back in. */
const withoutSkips = (s: SeriesRecord): SeriesRecord => (({ skips: _s, ...rest }) => { void _s; return rest })(s)

function blockOf(s: SeriesRecord, date: string, start: number): RepeatBlock {
  return { key: `${s.id}@${date}`, seriesId: s.id, date, start, end: start + (s.durationMs ?? 0), label: s.label, ...(s.tag ? { tag: s.tag } : {}) }
}

function chunk(s: SeriesRecord, k: number): RepeatBlock[] {
  // A "wherever I am" repeat moves with the timeline's zone.
  const zone = displayZone()
  let mine = chunks.get(s)
  if (!mine || mine.zone !== zone) chunks.set(s, mine = { zone, made: new Map() })
  let list = mine.made.get(k)
  if (!list) {
    list = []
    const all = withoutSkips(s)
    const off = new Set(s.skips)
    for (const { key, ts } of occurrencesBetween(all, k * CHUNK_MS - 1, (k + 1) * CHUNK_MS - 1)) {
      list.push(off.has(key) ? { ...blockOf(s, key, ts), off: true } : blockOf(s, key, ts))
    }
    mine.made.set(k, list)
  }
  return list
}

/** The blocks of every running block series that reach into [from, to], days off among them (`off`), soonest first. */
export function blocksBetween(series: readonly SeriesRecord[], from: number, to: number): RepeatBlock[] {
  const out: RepeatBlock[] = []
  for (const s of series) {
    if (!isBlockSeries(s) || s.paused) continue
    // One that starts before `from` may still reach into it.
    for (let k = Math.floor((from - Math.min(MAX_BLOCK_MS, s.durationMs ?? 0)) / CHUNK_MS); k * CHUNK_MS <= to; k++) {
      for (const b of chunk(s, k)) if (b.end > from && b.start < to) out.push(b)
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end)
}

/** The block of `s` on `date` (a day off too), or null when its rule has none that day. */
export function blockOn(s: SeriesRecord, date: string): RepeatBlock | null {
  if (!isBlockSeries(s) || !occursOn(withoutSkips(s), date)) return null
  const b = blockOf(s, date, occurrenceTs(s, date))
  return s.skips?.includes(date) ? { ...b, off: true } : b
}

/** The block under way at `now`, else the next one, or null. */
export function currentOrNextBlock(s: SeriesRecord, now: number): RepeatBlock | null {
  const next = nextOccurrence(s, now - (s.durationMs ?? 0))
  return next ? blockOf(s, next.date, next.ts) : null
}

/** The days off of `s` that its rule would have a block on, from `since` on, soonest first. */
export function daysOff(s: SeriesRecord, since: string): string[] {
  const all = withoutSkips(s)
  return (s.skips ?? []).filter(d => d >= since && occursOn(all, d)).sort()
}
