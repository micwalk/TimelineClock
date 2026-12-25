// The timeline: ticks, axis, span lanes and instant columns as plain DOM.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { engine } from '../../engine/viewportEngine.ts'
import { usePanZoom } from '../../hooks/usePanZoom.ts'
import { useView } from '../../store/view.ts'
import { useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { TickLayer } from './TickLayer.tsx'
import { SavedInstantColumns } from './InstantColumns.tsx'
import { CursorTag, NowTag } from './LiveTags.tsx'
import { AgendaButton } from '../panels/AgendaButton.tsx'
import { RotateButton } from './RotateButton.tsx'
import { PlusMorphLayer } from './PlusMorphLayer.tsx'
import { Toast } from '../common/Toast.tsx'
import { PlaceModal } from '../panels/PlaceModal.tsx'
import { ZonePill } from './ZonePill.tsx'
import { BottomLanes } from './Lanes.tsx'
import { NowFlags } from './NowFlags.tsx'
import { NO_LANE_SLOTS, isLiveLane, placeLanes, useVisibleLanes } from './useBottomLanes.ts'
import type { LaneSlots } from './useBottomLanes.ts'
import { useSavedLayoutSource } from './savedLayout.ts'
import { useLayout } from '../../store/layout.ts'
import { GEOMETRY, GEOMETRY_VERTICAL, geometryStyleFor, liveBandPush } from './geometry.ts'
import { ContextHeader } from './ContextHeader.tsx'
import { SkyLayer } from './SkyLayer.tsx'
import { BlockMenu, RepeatBlocks } from './RepeatBlocks.tsx'

const INTERACTIVE = 'button, input, textarea, a, [role="button"], [role="menu"], [role="menuitem"], [role="dialog"], [data-no-pan]'

export function Timeline() {
  const ref = useRef<HTMLElement>(null)
  const orientation = useLayout(s => s.orientation)
  const visibleLanes = useVisibleLanes()
  // Only saved-side lanes take width from the vertical chips; live lanes are on the left.
  const rowsUsed = useSavedLayoutSource(useMemo(() => visibleLanes.filter(l => !isLiveLane(l)).length, [visibleLanes]))
  // Lanes keep their slots from one placement to the next, so on-screen spans don't jump.
  const lastSlots = useRef<LaneSlots>(NO_LANE_SLOTS)
  const placed = useMemo(() => placeLanes(visibleLanes, rowsUsed, orientation, lastSlots.current), [visibleLanes, rowsUsed, orientation])
  useEffect(() => { lastSlots.current = placed.slots }, [placed])
  const { lanes, height, liveCount } = placed
  // Vertical: a span box's ends' lines stop at its bar (the outermost one they reach), not the screen's edge.
  const lineEnds = useMemo(() => {
    const out: Record<string, number> = {}
    if (orientation !== 'vertical') return out
    const put = (id: string, index: number) => {
      const px = GEOMETRY_VERTICAL.laneEdge + index * GEOMETRY_VERTICAL.laneGap
      out[id] = Math.min(out[id] ?? Infinity, px)
    }
    for (const l of lanes) {
      if (l.kind === 'saved' && l.box) { put(l.span.start.id, l.index); if (l.span.end) put(l.span.end.id, l.index) }
      else if (l.kind === 'block' && l.block.instantId) put(l.block.instantId, l.index)
    }
    return out
  }, [lanes, orientation])
  const nowFocused = useView(s => s.viewFocusMode === 'now')
  const popoverOpen = useUi(s => s.timeInput !== null)
  usePanZoom(ref)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      engine.setSize(el.clientWidth, el.clientHeight)
      // Span boxes in vertical reach from the axis to their bar at the right edge (timeline.css).
      el.style.setProperty('--tl-width', `${el.clientWidth}px`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <section
      ref={ref}
      className={`timeline${popoverOpen ? ' has-popover' : ''}`}
      data-orientation={orientation}
      style={{ ...geometryStyleFor(orientation, liveCount), height }}
      aria-label={`Timeline${nowFocused ? ', following Now' : ''}`}
      onClick={e => {
        // A tap on empty space deselects; clicks ending a drag never get here (usePanZoom swallows them).
        if (e.target instanceof Element && e.target.closest(INTERACTIVE)) return
        act.clearSelection()
      }}
    >
      <SkyLayer />
      <TickLayer axis={orientation === 'vertical' ? GEOMETRY_VERTICAL.axis : GEOMETRY.axis + liveBandPush(liveCount)} />
      <AgendaButton />
      <ContextHeader />
      <ZonePill />
      <div className="tl-axis" />
      <RepeatBlocks />
      <SavedInstantColumns lineEnds={lineEnds} />
      <NowTag />
      <CursorTag />
      <BottomLanes lanes={lanes} />
      {orientation === 'vertical' && <NowFlags lanes={lanes} />}
      <RotateButton />
      <PlusMorphLayer />
      <BlockMenu />
      <Toast />
      <PlaceModal />
    </section>
  )
}
