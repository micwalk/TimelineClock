// One span lane (a horizontal line, or a vertical bar at the right or, for live lanes, left edge): a glowing line between two times, off-screen chevrons,
// endpoint arrows for its ends off screen (half stars at the ends in view), and a chip centered on the visible part of the line with tools on either side.
// Geometry is written per frame; React only re-renders when content changes.
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon } from '@heroicons/react/20/solid'
import { useFrameListener, useFrameValue } from '../../engine/hooks.ts'
import type { TimeRef } from '../../domain/spans.ts'
import { resolveTimeRef, spanGeometry } from '../../domain/spans.ts'
import { IconButton } from '../common/IconButton.tsx'
import { useLayout } from '../../store/layout.ts'
import { focusInstant, focusNow } from '../../store/actions.ts'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { observeLaneChip, rightSideLayout } from './rightSideLayout.ts'
import { laneChipLayout } from './laneChipLayout.ts'
import { followLaneFlow, playLaneFlow, registerLaneLayers } from '../../engine/laneFlow.ts'

/** `now` and `cursor` are the live lanes' accents (red, cursor colour); the rest are saved-side lanes (`planned`: a todo's plan, domain/blocks). */
export type LaneVariant = 'now' | 'cursor' | 'selected' | 'secondary' | 'focused' | 'span' | 'planned'

/** What an endpoint arrow jumps to. Cursor endpoints get no arrow. */
export type EndTarget = { kind: 'instant'; id: string } | { kind: 'now' } | { kind: 'cursor' }

export interface SpanLaneProps {
  /** Vertical center of the lane in px, or a CSS length. */
  top: number | string
  /**
   * A live lane (an endpoint at Now or the cursor): drawn on the live side, above the tags (horizontal) or at the left edge (vertical).
   * Its arrows and tools stay hidden until the chip is tapped (`toolsOpen`); an outside tap or Escape calls `onDismissTools`.
   */
  live?: boolean
  toolsOpen?: boolean
  onDismissTools?: () => void
  /** Vertical: draw only the bar, no chip or tools. */
  barOnly?: boolean
  /** Vertical: lane number from the right edge. */
  index?: number
  variant: LaneVariant
  a: TimeRef
  b: TimeRef
  aTarget?: EndTarget
  bTarget?: EndTarget
  /** Show endpoint arrows (focus jump buttons). */
  arrows?: boolean
  emphasis?: boolean
  hot?: boolean
  chip: ReactNode
  onChipClick?: () => void
  onChipDoubleClick?: () => void
  chipLabel?: string
  /** Extra tools; `startIsLeft` tells which side each endpoint is on right now. */
  tools?: (order: { aIsLeft: boolean }) => { left?: ReactNode; right?: ReactNode }
  /** Content rendered below the chip (e.g. a popover). */
  below?: ReactNode
  /** A button drawn at the chip's right end, inside its box (e.g. the favorite star). */
  chipEnd?: ReactNode
  /** Selected or focused: its chip, tools and endpoint arrows draw over everything else. */
  selected?: boolean
  /** Vertical: key in the shared lane layout (rightSideLayout), which places the chip clear of other lane chips. */
  layoutKey?: string
  /** A tap on the bar itself (a saved span's: it selects it), for a span whose chip has no room or isn't drawn. */
  onBarClick?: () => void
  onBarDoubleClick?: () => void
  /** What the bar's tap does, for its title. */
  barLabel?: string
  /** Its bar draws over the chips (a focused todo's plan). */
  over?: boolean
  /**
   * Drawn as a box (docs/prd_spans.md §1): a wash from the axis to its bar, between its two ends'
   * lines, inset from the axis by `depth` nesting steps; a thicker bar with half stars at its ends.
   */
  box?: { depth: number }
}

/** An endpoint arrow's center stays this far from the screen's ends (half its 26px button, and a margin). */
const ARROW_INSET = 16

function arrowFor(target: EndTarget | undefined, side: 'left' | 'right', vertical: boolean) {
  if (!target || target.kind === 'cursor') return null
  const onClick = target.kind === 'now' ? () => focusNow() : () => focusInstant(target.id)
  return (
    <IconButton
      key={`arrow-${side}`}
      icon={vertical ? (side === 'left' ? ChevronUpIcon : ChevronDownIcon) : side === 'left' ? ChevronLeftIcon : ChevronRightIcon}
      label={target.kind === 'now' ? 'Focus Now' : 'Focus endpoint'}
      onClick={onClick}
      className="glow-box"
    />
  )
}

export function SpanLane(props: SpanLaneProps) {
  const { top, barOnly, live, toolsOpen, onDismissTools, index = 0, variant, a, b, aTarget, bTarget, arrows, emphasis, hot, chip, onChipClick, onChipDoubleClick, chipLabel, tools, below, chipEnd, selected, layoutKey, onBarClick, onBarDoubleClick, barLabel, over, box } = props
  const vertical = useLayout(s => s.orientation === 'vertical')
  const lineRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const leftChevRef = useRef<HTMLDivElement>(null)
  const rightChevRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const startEndRef = useRef<HTMLDivElement>(null)
  const finishEndRef = useRef<HTMLDivElement>(null)
  const chipWrapRef = useRef<HTMLDivElement>(null)
  const linesLayerRef = useRef<HTMLDivElement>(null)
  const showTools = !live || !!toolsOpen
  usePopoverDismiss(labelsRef, () => onDismissTools?.(), !!live && !!toolsOpen)
  const last = useRef({ left: NaN, width: NaN, mid: NaN, l: false, r: false, on: true, o: 'horizontal' as 'horizontal' | 'vertical', anchor: null as HTMLDivElement | null, boxEl: null as HTMLDivElement | null, folded: false, compact: false, hidden: false })

  useFrameListener(f => {
    const pa = f.pos(resolveTimeRef(a, f.now, f.center))
    const pb = f.pos(resolveTimeRef(b, f.now, f.center))
    const g = spanGeometry(pa, pb, f.mainSize)
    const s = last.current
    const v = f.orientation === 'vertical'
    if (f.orientation !== s.o) {
      // Orientation switched: forget what was written along the other axis.
      s.o = f.orientation
      s.left = s.width = s.mid = NaN
      for (const el of [lineRef.current, boxRef.current]) if (el) { el.style.width = ''; el.style.height = '' }
    }
    if (g.onScreen !== s.on) {
      s.on = g.onScreen
      const display = g.onScreen ? '' : 'none'
      if (lineRef.current) lineRef.current.style.display = display
      if (boxRef.current) boxRef.current.style.display = display
      if (anchorRef.current) anchorRef.current.style.display = display
      if (startEndRef.current) startEndRef.current.style.display = display
      if (finishEndRef.current) finishEndRef.current.style.display = display
    }
    if (!g.onScreen) return
    const width = g.right - g.left
    if (lineRef.current && (g.left !== s.left || width !== s.width || boxRef.current !== s.boxEl)) {
      s.boxEl = boxRef.current
      s.left = g.left
      s.width = width
      const transform = v ? `translate3d(0,${g.left}px,0)` : `translate3d(${g.left}px,0,0)`
      lineRef.current.style.transform = transform
      lineRef.current.style[v ? 'height' : 'width'] = `${width}px`
      // A box spans the same stretch of time as its bar.
      if (boxRef.current) {
        boxRef.current.style.transform = transform
        boxRef.current.style[v ? 'height' : 'width'] = `${width}px`
      }
    }
    // Lane chips take their spot from a shared layout, so they never overlap each other: vertical,
    // clear of every other chip; horizontal (saved side), on their span along their lane, where a
    // chip with no room is left off (its bar shows alone: laneChipLayout). In vertical a block's
    // chip (a todo's plan) steps down the same way (rightSideLayout).
    let mid = g.mid
    let folded = false
    let compact = false
    // A todo's plan follows its todo's chip: not drawn while that is a Mark (fading, both layers).
    let hidden = false
    if (layoutKey && v) {
      const placed = rightSideLayout(f)
      hidden = !!placed.hidden[layoutKey]
      folded = hidden || !!placed.bare[layoutKey]
      compact = !!placed.compact[layoutKey]
      mid = placed.chips[layoutKey] ?? (folded ? s.mid : g.mid)
    } else if (layoutKey && !live) {
      const placed = laneChipLayout(f)
      hidden = !!placed.hidden[layoutKey]
      folded = hidden || !!placed.bare[layoutKey]
      compact = !!placed.compact[layoutKey]
      mid = placed.shown[layoutKey] ?? (folded ? s.mid : g.mid)
    }
    // An attribute, not a class: React rewrites className when the lane re-renders.
    if (hidden !== s.hidden) {
      s.hidden = hidden
      linesLayerRef.current?.toggleAttribute('data-hidden', hidden)
      labelsRef.current?.toggleAttribute('data-hidden', hidden)
    }
    if (anchorRef.current && (folded !== s.folded || anchorRef.current !== s.anchor)) {
      s.folded = folded
      anchorRef.current.classList.toggle('is-folded', folded)
    }
    // Crowded: its reading alone (the measured element carries the look: lookWidths).
    if (chipWrapRef.current && (compact !== s.compact || anchorRef.current !== s.anchor)) {
      s.compact = compact
      chipWrapRef.current.classList.toggle('is-compact', compact)
    }
    if (anchorRef.current && !Number.isNaN(mid) && (anchorRef.current !== s.anchor || !(Math.abs(mid - s.mid) <= 0.01))) {
      s.anchor = anchorRef.current
      s.mid = mid
      anchorRef.current.style.transform = v ? `translate3d(0,${mid}px,0)` : `translate3d(${mid}px,0,0)`
    }
    // Endpoint arrows sit on the line at its visible ends, kept whole on screen.
    const place = (el: HTMLDivElement | null, pos: number) => {
      if (!el) return
      const p = Math.min(f.mainSize - ARROW_INSET, Math.max(ARROW_INSET, pos))
      el.style.transform = v ? `translate3d(0,${p}px,0)` : `translate3d(${p}px,0,0)`
    }
    place(startEndRef.current, g.left)
    place(finishEndRef.current, g.right)
    // A saved-side lane's arrow shows only for an end off screen (it goes there); an end in view
    // has its half star instead (owner 2026-12-11). Checked every frame: the arrows mount on a tap.
    if (!live) {
      const away = (el: HTMLDivElement | null, off: boolean) => { if (el && el.hasAttribute('data-away') !== off) el.toggleAttribute('data-away', off) }
      away(startEndRef.current, g.leftOffscreen)
      away(finishEndRef.current, g.rightOffscreen)
    }
    if (g.leftOffscreen !== s.l) {
      s.l = g.leftOffscreen
      leftChevRef.current?.classList.toggle('is-visible', s.l)
      // An end off screen has no half star (the bar runs on past the edge).
      lineRef.current?.toggleAttribute('data-cut-lo', s.l)
    }
    if (g.rightOffscreen !== s.r) {
      s.r = g.rightOffscreen
      rightChevRef.current?.classList.toggle('is-visible', s.r)
      lineRef.current?.toggleAttribute('data-cut-hi', s.r)
    }
  })

  // The shared lane layout needs this chip's width (vertical) to tell what it would touch.
  const hasChip = !(vertical && barOnly)
  useEffect(() => {
    const el = chipWrapRef.current
    if (!layoutKey || !el || !hasChip) return
    return observeLaneChip(layoutKey, el)
  }, [layoutKey, hasChip])

  // A lane that changes sides (a span to Now stopped) flows there from where it was (engine/laneFlow).
  useLayoutEffect(() => {
    const els = [linesLayerRef.current, labelsRef.current].filter((el): el is HTMLDivElement => !!el)
    if (!layoutKey || els.length < 2) return
    return registerLaneLayers(layoutKey, els)
  }, [layoutKey])
  useLayoutEffect(() => { if (layoutKey) playLaneFlow(layoutKey) }, [live, layoutKey])
  useLayoutEffect(() => { if (layoutKey) followLaneFlow(layoutKey) }, [top, index, layoutKey])

  // Which endpoint is on the left only changes when a moving endpoint crosses the other.
  const aIsLeft = useFrameValue(f => resolveTimeRef(a, f.now, f.center) <= resolveTimeRef(b, f.now, f.center))
  const extra = showTools ? tools?.({ aIsLeft }) : undefined
  const leftTarget = aIsLeft ? aTarget : bTarget
  const rightTarget = aIsLeft ? bTarget : aTarget

  const laneClass = `tl-lane tl-lane--${variant}${live ? ' tl-lane--live' : ''}${box ? ' tl-lane--box' : ''}${!box && !!arrows && !live ? ' has-caps' : ''}${emphasis ? ' is-emphasis' : ''}${hot ? ' is-hot' : ''}`
  const showArrows = !!arrows && showTools && !(vertical && barOnly)
  // Half stars at its ends: a box's always; a saved-side lane with arrows (selected) has them where
  // its arrows would be, so an end in view reads as one, its line meeting the bar.
  const caps = !!box || (!!arrows && !live)
  const depth = box?.depth ?? 0
  const laneStyle = vertical
    ? ({ '--i': index, '--depth': depth } as CSSProperties)
    : ({ top, '--depth': depth, ...(typeof top === 'number' ? { '--lane-top': `${top}px` } : {}) } as CSSProperties)

  // Two sibling layers: the bar and chevrons sit below every label; the chip and tools above them.
  return (
    <>
      <div ref={linesLayerRef} className={`${laneClass} tl-lane--lines${over ? ' is-over' : ''}`} style={laneStyle} aria-hidden>
        {/* Under the bar: the box's wash and outline (taps pass through it). */}
        {box && <div ref={boxRef} className="tl-lane__box" />}
        <div ref={lineRef} className="tl-lane__line">
          {/* Half stars where its ends' lines cross the bar, each instant's line showing between. */}
          {caps && <><i className="tl-lane__cap tl-lane__cap--lo" /><i className="tl-lane__cap tl-lane__cap--hi" /></>}
          {/* A band along the bar: anything drawn over it (chips, tags) still takes its own taps. */}
          {onBarClick && <div className="tl-lane__hit" role="button" title={barLabel}
            onClick={onBarClick} onDoubleClick={onBarDoubleClick} />}
        </div>
        <div ref={leftChevRef} className="tl-lane__chev tl-lane__chev--left" />
        <div ref={rightChevRef} className="tl-lane__chev tl-lane__chev--right" />
      </div>
      <div ref={labelsRef} className={`${laneClass} tl-lane--labels${selected || (live && toolsOpen) ? ' is-selected' : ''}`} style={laneStyle}>
        {showArrows && (
          <>
            <div ref={startEndRef} className="tl-lane__end">{arrowFor(leftTarget, 'left', vertical)}</div>
            <div ref={finishEndRef} className="tl-lane__end">{arrowFor(rightTarget, 'right', vertical)}</div>
          </>
        )}
        {/* A bar-only lane has no chip: no anchor either (each one is a composited layer). */}
        {hasChip && <div ref={anchorRef} className="tl-lane__anchor">
          <div ref={chipWrapRef} className="tl-lane__chip-wrap">
            <div className="tl-lane__tools tl-lane__tools--left">
              {extra?.left}
            </div>
            <div className="tl-lane__chip-row">
              <div
                role="button"
                tabIndex={0}
                aria-label={chipLabel}
                className={`span-chip glow-box glow-text${chipEnd ? ' has-end' : ''}`}
                onClick={onChipClick}
                onDoubleClick={onChipDoubleClick}
                onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) (onChipClick ?? onChipDoubleClick)?.() }}
              >
                {chip}
              </div>
              {chipEnd && <div className="tl-lane__chip-end">{chipEnd}</div>}
            </div>
            <div className="tl-lane__tools tl-lane__tools--right">
              {extra?.right}
            </div>
            {below}
          </div>
        </div>}
      </div>
    </>
  )
}
