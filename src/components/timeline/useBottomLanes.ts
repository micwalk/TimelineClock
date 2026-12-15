// Which lanes appear below the timeline, in order, with vertical positions.
import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { shallowArrayEqual, useFrameValue } from '../../engine/hooks.ts'
import type { Frame } from '../../engine/viewportEngine.ts'
import type { InstantRecord } from '../../domain/entities.ts'
import type { LaneSpan, ResolvedSpan, TimeRef } from '../../domain/spans.ts'
import { endpointName, resolveSpan, resolveTimeRef, savedSpanLanes, spanEndName, spanGeometry, spanHeader } from '../../domain/spans.ts'
import { useEntities, useShownInstants } from '../../store/entities.ts'
import { useView } from '../../store/view.ts'
import { useUi } from '../../store/ui.ts'
import type { Orientation } from '../../domain/layoutMode.ts'
import { lanesTop, liveLaneTop } from './geometry.ts'
import { boxDepths, packSlots, stableSlots } from '../../domain/laneSlots.ts'
import { spanLook } from '../../domain/spanNames.ts'
import { autoLaneShown, laneShownAt } from '../../domain/laneZoom.ts'
import { useQuick } from '../../store/quick.ts'
import { stopwatchPhase } from '../../domain/quickCreate.ts'
import type { TimeBlock } from '../../domain/blocks.ts'
import { instantsByTodo, plannedBlocks } from '../../domain/todos.ts'
import { getTunables, useSettings } from '../../store/settings.ts'
import { tagFilterHidden } from '../../domain/habits.ts'

const LANE_HEIGHT = 40
const LANES_BOTTOM_PAD = 18

interface LaneBase {
  key: string
  a: TimeRef
  b: TimeRef
  /** Vertical center in px (horizontal); set once the lane is placed. Live lanes: from the top of the live band. */
  top: number
  /** Lane number within its side: from the bottom / right edge for saved lanes, from the top / left edge for live lanes; set once placed. */
  index: number
  /** A box's inset from the axis, in nesting steps (domain/laneSlots boxDepths); set once placed. */
  depth?: number
}

export type BottomLane = LaneBase & (
  | { kind: 'selected-now'; selected: InstantRecord }
  | { kind: 'selected-cursor'; selected: InstantRecord }
  /** Move mode: from where the moving instant was (its ghost) to where it is going (the cursor). */
  | { kind: 'moving'; selected: InstantRecord }
  | { kind: 'secondary'; selected: InstantRecord; secondary: InstantRecord }
  /** `box`: drawn as a box from the axis to its bar (docs/prd_spans.md): a span between two saved instants, unless its look is a line. */
  | { kind: 'saved'; span: LaneSpan; box?: boolean }
  /** A block (domain/blocks): a todo's planned block, computed, never stored. */
  | { kind: 'block'; block: TimeBlock }
)

/**
 * Implied spans for the selection (Selected→Now, Previous→Selected, Selected→Cursor) followed by
 * saved spans, keeping only those on screen (unplaced: see placeLanes). Re-renders only when that set changes.
 */
export function useVisibleLanes(): BottomLane[] {
  // A span with an end in a group you switched off has no lane (resolveSpan finds no end).
  const shownAll = useShownInstants()
  const spans = useEntities(s => s.spans)
  // A plan shows while its todo is scheduled, waiting or counting: what changes that is the data, not the clock.
  const todos = useEntities(s => s.todos)
  // The tag filter (docs/prd_habits.md §3.4): a span goes when an end goes (as for a group switched off).
  const filter = useSettings(s => s.timelineFilter)
  const keepKey = useView(s => [s.currentSelectedInstantId, s.focusedInstantId, s.editingInstantId, s.moveMode?.instantId].filter(Boolean).join(','))
  const instants = useMemo(() => {
    const hide = tagFilterHidden(filter, todos ?? [], new Set(keepKey.split(',')))
    return hide ? shownAll.filter(i => !hide(i)) : shownAll
  }, [shownAll, filter, todos, keepKey])
  const v = useView(useShallow(s => ({
    mode: s.viewFocusMode,
    focusedInstantId: s.focusedInstantId,
    focusedSpanId: s.focusedSpanId,
    selectedId: s.currentSelectedInstantId,
    secondaryId: s.secondarySelectedInstantId,
    showNow: s.showImpliedSelectedNow,
    showPrev: s.showImpliedSelectedPrev,
    moving: s.moveMode?.instantId ?? null,
    riders: s.moveMode?.riders ?? null,
    inMove: !!s.moveMode,
  })))

  const cursorHidden = useUi(s => s.cursorHidden)

  const candidates = useMemo(() => {
    // An instant being moved follows the cursor, and so do its spans; a moved span's chain rides
    // along at its distance (MoveMode riders).
    const offsetOf = (id: string): number | undefined => (id === v.moving ? 0 : v.riders?.[id])
    const ref = (i: InstantRecord): TimeRef => {
      const off = offsetOf(i.id)
      return off === undefined ? i.tsEpochMs : off === 0 ? 'center' : { center: off }
    }
    const byId = new Map(instants.map(i => [i.id, i]))
    const resolved = spans.map(sp => resolveSpan(sp, byId)).filter((r): r is ResolvedSpan => !!r)
    const saved = savedSpanLanes({
      resolved,
      focusMode: v.mode,
      focusedInstantId: v.focusedInstantId,
      focusedSpanId: v.focusedSpanId,
      selectedInstantId: v.selectedId,
      now: Date.now(),
    })
    const out: BottomLane[] = []
    const selected = byId.get(v.selectedId ?? '')
    const secondary = byId.get(v.secondaryId ?? '')
    if (selected && v.showNow && !saved.some(s => s.span.startInstantId === selected.id && s.span.endIsNow)) {
      out.push({ key: 'implied-now', kind: 'selected-now', selected, a: ref(selected), b: 'now', top: 0, index: 0 })
    }
    if (selected && secondary && v.showPrev) {
      const exists = resolved.some(r => !r.span.endIsNow &&
        ((r.span.startInstantId === secondary.id && r.span.endInstantId === selected.id) ||
          (r.span.startInstantId === selected.id && r.span.endInstantId === secondary.id)))
      if (!exists) {
        out.push({ key: 'implied-secondary', kind: 'secondary', selected, secondary, a: ref(secondary), b: ref(selected), top: 0, index: 0 })
      }
    }
    // Free cursor with a selection: the live lane from the selection to the cursor (hidden by
    // geometry while they coincide). A hidden cursor takes its lane with it.
    if (selected && v.mode === 'cursor' && !v.inMove && !cursorHidden) {
      out.push({ key: 'implied-cursor', kind: 'selected-cursor', selected, a: ref(selected), b: 'center', top: 0, index: 0 })
    }
    // Moving an instant: how far it has gone from where it was (typed from its chip, act.moveInstantBy).
    const movingInst = v.moving ? byId.get(v.moving) : undefined
    if (movingInst) out.push({ key: 'implied-move', kind: 'moving', selected: movingInst, a: movingInst.tsEpochMs, b: 'center', top: 0, index: 0 })
    for (const s of saved) {
      out.push({
        key: s.span.id,
        kind: 'saved',
        span: s,
        box: !!s.end && spanLook(s.span) === 'box',
        a: ref(s.start),
        b: s.end ? ref(s.end) : 'now',
        top: 0,
        index: 0,
      })
    }
    // Todos' planned blocks (domain/todos): on the saved side, packed with the span lanes.
    if (todos && todos.length > 0) {
      for (const b of plannedBlocks(todos, instantsByTodo(instants), Date.now())) {
        // A todo being moved takes its plan with it.
        const off = b.instantId ? offsetOf(b.instantId) : undefined
        const a: TimeRef = off === undefined ? b.start : { center: off }
        const end: TimeRef = off === undefined ? b.end : { center: off + (b.end - b.start) }
        out.push({ key: b.key, kind: 'block', block: b, a, b: end, top: 0, index: 0 })
      }
    }
    return out
  }, [instants, spans, todos, v, cursorHidden])

  // A favorite's lane may show only at some zooms (domain/laneZoom: a countdown zoomed out); with no
  // range (Auto) while it starts within `countdownScreens` screens of Now, or runs (a stopwatch's
  // marks, a todo counting, a countdown with its alarm still to ring). One the selection or focus is
  // about always shows, and so does one whose tools are open (its range is being set there: it never
  // vanishes under the finger).
  const toolsOpen = useUi(s => s.laneTools)
  const swMarks = useQuick(s => (stopwatchPhase(s.stopwatch) === 'running' ? s.stopwatch.marks : null))
  const running = useMemo(() => {
    const ids = new Set<string>(swMarks ?? [])
    for (const t of todos ?? []) if (t.startedId && t.status === 'open') ids.add(t.startedId)
    for (const i of instants) if (i.alarms?.some(a => !a.answered)) ids.add(i.id)
    return ids
  }, [swMarks, todos, instants])
  const onScreenKeys = useFrameValue((f: Frame) => {
    const visibleMs = f.end - f.start
    const screens = getTunables().countdownScreens
    return candidates
      .filter(c => !(c.kind === 'saved' && c.span.priority === 2 && c.key !== toolsOpen && !laneShownAt(c.span.span.zoom, visibleMs,
        !c.span.span.endIsNow || running.has(c.span.start.id) || autoLaneShown(c.span.start.tsEpochMs, f.now, visibleMs, screens))))
      .filter(c => spanGeometry(f.pos(resolveTimeRef(c.a, f.now, f.center)), f.pos(resolveTimeRef(c.b, f.now, f.center)), f.mainSize).onScreen)
      .map(c => c.key)
  }, shallowArrayEqual)
  // A box longer than `spanLineScreens` screens draws as a line (its look left to the default: a
  // 'box' picked stays a box): a week's span on an hour's view would only wash the whole screen.
  const lineKeys = useFrameValue((f: Frame) => {
    const max = getTunables().spanLineScreens * (f.end - f.start)
    if (!(max > 0)) return [] as string[]
    return candidates
      .filter(c => c.kind === 'saved' && c.box && c.span.span.look === undefined && c.span.end && Math.abs(c.span.end.tsEpochMs - c.span.start.tsEpochMs) > max)
      .map(c => c.key)
  }, shallowArrayEqual)

  return useMemo(() => {
    const keys = new Set(onScreenKeys)
    const lines = new Set(lineKeys)
    return candidates.filter(c => keys.has(c.key)).map(c => (c.kind === 'saved' && lines.has(c.key) ? { ...c, box: false } : c))
  }, [candidates, onScreenKeys, lineKeys])
}

/**
 * A live lane has an endpoint at Now or the cursor: the implied Selected→Now and Selected→Cursor lanes and saved spans ending at Now.
 * A span whose endpoint is merely the instant being moved (it rides the cursor) is not live: it stays on the saved side.
 */
export const isLiveLane = (lane: BottomLane): boolean =>
  lane.kind === 'selected-now' || lane.kind === 'selected-cursor' || lane.kind === 'moving' || (lane.kind === 'saved' && lane.b === 'now')

/** Live lanes take Now's accent (red) or the cursor's. */
export const liveLaneVariant = (lane: BottomLane): 'now' | 'cursor' => (lane.kind === 'selected-cursor' || lane.kind === 'moving' ? 'cursor' : 'now')

/** Splits lanes into the live side (endpoint at Now or the cursor) and the saved side (between saved instants), keeping order. */
export function partitionLanes(lanes: BottomLane[]): { live: BottomLane[]; saved: BottomLane[] } {
  const live: BottomLane[] = []
  const saved: BottomLane[] = []
  for (const l of lanes) (isLiveLane(l) ? live : saved).push(l)
  return { live, saved }
}

/** The slots lanes held last time, per side, so placeLanes can keep them (domain/laneSlots), and the orientation they were for. */
export interface LaneSlots { live: Record<string, number>; saved: Record<string, number>; orientation?: Orientation }
export const NO_LANE_SLOTS: LaneSlots = { live: {}, saved: {} }

/**
 * Places the lanes. Live lanes (index 0.. from the top of the horizontal live band, or from the left edge in vertical) come first;
 * saved lanes stack below the chip rows (horizontal, below the band) or from the right edge (vertical).
 * A lane already on screen keeps its slot (`prev`, from the last call) when others come and go; new lanes take free slots;
 * saved spans that don't overlap in time share a slot; a saved span that contains another moves outward past it.
 * `height` is the horizontal timeline's height; `liveCount` sizes the live band.
 */
export function placeLanes(visible: BottomLane[], rowsUsed: number, orientation: Orientation, prevSlots: LaneSlots = NO_LANE_SLOTS):
  { lanes: BottomLane[]; height: number | undefined; liveCount: number; slots: LaneSlots } {
  const { live, saved } = partitionLanes(visible)
  // Slots from the other orientation mean nothing here (nesting runs the other way).
  const prev = prevSlots.orientation && prevSlots.orientation !== orientation ? NO_LANE_SLOTS : prevSlots
  // A span that holds others sits further from the axis, so its box holds theirs: a lower slot
  // in vertical (slot 0 is the right edge), a higher one in horizontal (slot 0 is nearest the chips).
  const outer = orientation === 'vertical' ? 'low' : 'high'
  // Saved lanes: stable and packed; a span containing another sits further out.
  const ranges = Object.fromEntries(saved.map(l => [l.key, typeof l.a === 'number' && typeof l.b === 'number'
    ? { lo: Math.min(l.a, l.b), hi: Math.max(l.a, l.b) } : undefined]))
  const slots: LaneSlots = {
    live: stableSlots(prev.live, live.map(l => l.key)),
    // Spans that don't overlap in time share a track (a stopwatch's laps), so many spans
    // don't mean many lanes.
    saved: packSlots(prev.saved, saved.map(l => l.key), ranges, outer),
    orientation,
  }
  // Todos' plans are boxes too (dashed), so a plan and a stretch worked beside it are offset.
  const depths = boxDepths(slots.saved, ranges, saved.filter(l => (l.kind === 'saved' && l.box) || l.kind === 'block').map(l => l.key), outer)
  const span = (m: Record<string, number>) => Math.max(0, ...Object.values(m).map(v => v + 1))
  const liveCount = orientation === 'vertical' ? 0 : span(slots.live)
  const placedLive = live.map(c => ({ ...c, index: slots.live[c.key], top: liveLaneTop(slots.live[c.key]) }))
  const y0 = lanesTop(rowsUsed, liveCount)
  const placedSaved = saved.map(c => ({ ...c, index: slots.saved[c.key], top: y0 + slots.saved[c.key] * LANE_HEIGHT + LANE_HEIGHT / 2, depth: depths[c.key] ?? 0 }))
  const height = orientation === 'vertical' ? undefined : y0 + span(slots.saved) * LANE_HEIGHT + LANES_BOTTOM_PAD
  return { lanes: [...placedLive, ...placedSaved], height, liveCount, slots }
}

/** A saved-side lane's colour: the focused span, the selection's spans, or plain. */
export function savedLaneVariant(r: LaneSpan): 'span' | 'focused' | 'selected' {
  return r.focused ? 'span' : r.priority === 0 ? 'focused' : r.priority === 1 ? 'selected' : 'span'
}

/**
 * Lanes with controls show a chip with tools: the focused span, the selected span, an implied
 * selection span (its pin saves it). A saved span that only ends at the selected or focused
 * instant takes its colour but keeps its label (owner 2026-12-01: one selection's tools at a time).
 */
export const laneHasControls = (lane: BottomLane, selectedSpanId: string | null): boolean =>
  lane.kind === 'block' ? false : lane.kind !== 'saved' || lane.span.focused || selectedSpanId === lane.span.span.id

/** What a lane is called where its own chip isn't shown (an "N spans" chip's list). */
export function laneName(lane: BottomLane): string {
  if (lane.kind === 'block') return lane.block.label
  if (lane.kind === 'saved') return spanHeader(lane.span) ?? `${endpointName(lane.span.start)} → ${spanEndName(lane.span)}`
  if (lane.kind === 'secondary') return `${endpointName(lane.secondary)} → ${endpointName(lane.selected)}`
  return endpointName(lane.selected)
}
