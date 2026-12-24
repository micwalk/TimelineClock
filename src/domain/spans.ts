// Pure span logic: label text, on-screen geometry, and which saved spans get a lane.
import type { InstantRecord, SpanRecord } from './entities.ts'
import type { LengthUnits } from './format.ts'
import { chipName, durationStep, formatClockCompact, formatDuration } from './format.ts'
import { SECOND } from './time.ts'
import { formatPercent, percentTicksFast } from './spanPercent.ts'
import type { TimeMode } from './spanReading.ts'

/**
 * A time that may be fixed or follow the live clock / the view center (cursor). `{ center }`: that
 * far from the cursor (an instant riding along with one being moved: MoveMode riders).
 */
export type TimeRef = number | 'now' | 'center' | { center: number }

export function resolveTimeRef(ref: TimeRef, now: number, center: number): number {
  return ref === 'now' ? now : ref === 'center' ? center : typeof ref === 'object' ? center + ref.center : ref
}

/**
 * Moving a span keeps every length (owner 2026-12-01, option 2): everything chained to its ends
 * through saved spans moves with it (a stopwatch's laps move as one). Spans to Now don't chain.
 * The instant ids reached from `from`, `from` included.
 */
export function spanChain(spans: readonly SpanRecord[], from: readonly string[]): Set<string> {
  const next = new Map<string, string[]>()
  const link = (a: string, b: string) => next.set(a, [...(next.get(a) ?? []), b])
  for (const sp of spans) {
    if (sp.endIsNow) continue
    link(sp.startInstantId, sp.endInstantId)
    link(sp.endInstantId, sp.startInstantId)
  }
  const seen = new Set<string>(from)
  const queue = [...from]
  while (queue.length > 0) {
    for (const n of next.get(queue.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n) }
  }
  return seen
}

export interface SpanGeometry {
  /** Clamped to the screen. */
  left: number
  right: number
  /** Midpoint of the visible segment, where the chip sits. */
  mid: number
  leftOffscreen: boolean
  rightOffscreen: boolean
  onScreen: boolean
}

/** Visible part of a span between main-axis positions `posA` and `posB`, clamped to the axis. */
export function spanGeometry(posA: number, posB: number, mainSize: number): SpanGeometry {
  const lo = Math.min(posA, posB)
  const hi = Math.max(posA, posB)
  const left = Math.max(0, lo)
  const right = Math.min(mainSize, hi)
  const onScreen = hi >= 0 && lo <= mainSize && posA !== posB
  return { left, right, mid: (left + right) / 2, leftOffscreen: lo < 0, rightOffscreen: hi > mainSize, onScreen }
}

export interface ResolvedSpan {
  span: SpanRecord
  start: InstantRecord
  /** Undefined when the span ends at Now. */
  end?: InstantRecord
}

export function resolveSpan(span: SpanRecord, byId: Map<string, InstantRecord>): ResolvedSpan | null {
  const start = byId.get(span.startInstantId)
  if (!start) return null
  if (span.endIsNow) return { span, start }
  const end = byId.get(span.endInstantId)
  return end ? { span, start, end } : null
}

export const spanEndTs = (r: ResolvedSpan, now: number) => (r.end ? r.end.tsEpochMs : now)

/** Favorite instants own a span to Now; its chip leads with a star. */
export const isFavoriteNowSpan = (r: ResolvedSpan) => !!r.span.endIsNow && !!r.start.favorite

/**
 * A favorite's span to Now can be stopped (pinned to a new instant at Now, a saved span) while
 * it counts up; a countdown to a favorite ahead has nothing to stop yet.
 */
export const canStopNowSpan = (r: ResolvedSpan, now: number) => isFavoriteNowSpan(r) && r.start.tsEpochMs <= now

/** A span's name, when it has one (a favorite's span to Now too, once renamed). */
export const spanHeader = (r: ResolvedSpan): string | undefined => r.span.label || undefined

/** An instant's name wherever it is named in text (lane chips, the Agenda, menus): its name, else its compact time ("8:53a"), never "?". */
export const endpointName = (i: InstantRecord): string => (i.label ? chipName(i.label) : formatClockCompact(i.tsEpochMs, false))

export const spanEndName = (r: ResolvedSpan) => (r.span.endIsNow || !r.end ? 'Now' : endpointName(r.end))

/** 0 = involves the focused instant, 1 = involves the selected instant, 2 = merely visible. */
export type SpanPriority = 0 | 1 | 2

export interface LaneSpan extends ResolvedSpan {
  priority: SpanPriority
  /** The focused saved span (span focus mode); drawn first and emphasized. */
  focused: boolean
}

/**
 * Saved spans that get a lane below the timeline, in display order. Mirrors the
 * original renderer: spans tied to the focused (instant mode) or selected instant
 * are always included; others only when marked visible.
 */
export function savedSpanLanes(opts: {
  resolved: ResolvedSpan[]
  focusMode: string
  focusedInstantId: string | null
  focusedSpanId: string | null
  selectedInstantId: string | null
  now: number
}): LaneSpan[] {
  const { resolved, focusMode, focusedInstantId, focusedSpanId, selectedInstantId, now } = opts
  const out: LaneSpan[] = []
  const focused: LaneSpan[] = []
  for (const r of resolved) {
    if (focusMode === 'span' && focusedSpanId === r.span.id) {
      focused.push({ ...r, priority: 0, focused: true })
      continue
    }
    const involves = (id: string | null) => !!id && (r.span.startInstantId === id || r.span.endInstantId === id)
    let priority: SpanPriority | -1 = -1
    if (focusMode === 'instant' && focusedInstantId) priority = involves(focusedInstantId) ? 0 : r.span.visible ? 2 : -1
    else if (selectedInstantId) priority = involves(selectedInstantId) ? 1 : r.span.visible ? 2 : -1
    else if (r.span.visible) priority = 2
    if (priority === -1) continue
    out.push({ ...r, priority, focused: false })
  }
  const mid = (s: LaneSpan) => (s.start.tsEpochMs + spanEndTs(s, now)) / 2
  return [...focused, ...out.sort((x, y) => x.priority - y.priority || mid(x) - mid(y))]
}

/** The span's ends in time order (an endpoint may be Now or the cursor). */
const orderedEnds = (a: TimeRef, b: TimeRef, now: number, center: number): [number, number] => {
  const ta = resolveTimeRef(a, now, center)
  const tb = resolveTimeRef(b, now, center)
  return ta <= tb ? [ta, tb] : [tb, ta]
}

type ReadingFrame = { now: number; center: number; pxPerMs: number }

/**
 * A saved span's reading (components/timeline/SpanReading): the time left while it contains
 * Now ("1:58"), else its length, each at the granularity that matters (format durationStep).
 */
export function spanReadingValue(a: TimeRef, b: TimeRef, f: ReadingFrame, units?: LengthUnits): string {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return formatDuration(start <= f.now && f.now <= end ? end - f.now : end - start, { msPerPx: 1 / f.pxPerMs, units })
}

/** Whether the reading changes within a second (time left shown to tenths or ms): it then wants every frame. */
export function spanReadingTicks(a: TimeRef, b: TimeRef, f: ReadingFrame): boolean {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return start <= f.now && f.now <= end && durationStep(end - f.now, { msPerPx: 1 / f.pxPerMs }) < SECOND
}

/** Whether the span contains Now: only then do its time remaining and elapsed read apart. */
export function spanRuns(a: TimeRef, b: TimeRef, f: Pick<ReadingFrame, 'now' | 'center'>): boolean {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return start <= f.now && f.now <= end
}

/** A span read as the time gone by: "12w 3d" while it contains Now, else its length. */
export function spanElapsedValue(a: TimeRef, b: TimeRef, f: ReadingFrame, units?: LengthUnits): string {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return formatDuration(start <= f.now && f.now <= end ? f.now - start : end - start, { msPerPx: 1 / f.pxPerMs, units })
}

/** Whether the time gone by changes within a second (shown to tenths or ms): it then wants every frame. */
export function spanElapsedTicks(a: TimeRef, b: TimeRef, f: ReadingFrame): boolean {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return start <= f.now && f.now <= end && durationStep(f.now - start, { msPerPx: 1 / f.pxPerMs }) < SECOND
}

/** A span read as a percent (#27), remaining or elapsed: "62%", as many decimals as the zoom calls for (domain/spanPercent). */
export function spanPercentValue(a: TimeRef, b: TimeRef, f: ReadingFrame, mode: TimeMode): string {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return formatPercent(start, end, f.now, 1 / f.pxPerMs, mode)
}

/** Whether a percent reading changes within a second (a short span read finely): it then wants every frame. */
export function spanPercentTicks(a: TimeRef, b: TimeRef, f: ReadingFrame): boolean {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return percentTicksFast(start, end, f.now, 1 / f.pxPerMs)
}

/** Beside a percent, its whole length small ("/80y"), always: the percent alone doesn't say it. */
export function spanPercentTotal(a: TimeRef, b: TimeRef, f: ReadingFrame, units?: LengthUnits): string {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return `/${formatDuration(end - start, { msPerPx: 1 / f.pxPerMs, units })}`
}

/** Beside the time left (or gone by), the whole length small ("/3:00"); nothing when the span doesn't contain Now. */
export function spanReadingTotal(a: TimeRef, b: TimeRef, f: ReadingFrame, units?: LengthUnits): string {
  const [start, end] = orderedEnds(a, b, f.now, f.center)
  return start <= f.now && f.now <= end ? `/${formatDuration(end - start, { msPerPx: 1 / f.pxPerMs, units })}` : ''
}
