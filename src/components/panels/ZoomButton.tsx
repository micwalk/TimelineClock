// The control bar's one Zoom button (owner 2026-12-03, in place of Zoom out and Zoom in): it
// opens a slider of how much time is on screen, on the visibility strips' ladder (1m … 100y,
// domain/zoomSlider). Sliding zooms the timeline as you go; a tap on a stop's label eases there;
// arrow keys step a stop. Closed by a press outside or Escape. Pinch, the wheel and I / O still
// zoom too, and the handle follows them.
import { useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid'
import { HISTORY_COPY } from '../../config/labels.ts'
import { useFrameValue } from '../../engine/hooks.ts'
import { LiveText } from '../../engine/LiveText.tsx'
import { formatDurationShort } from '../../domain/format.ts'
import { ZOOM_SLIDER_LAST, ZOOM_SLIDER_STOPS, zoomSliderPosition, zoomSliderStep, zoomSliderWidth } from '../../domain/zoomSlider.ts'
import { useAnchoredMenu } from '../../hooks/useAnchoredMenu.ts'
import * as act from '../../store/actions.ts'
import { CtlButton } from './CtlButton.tsx'

const pct = (p: number) => `${(p / ZOOM_SLIDER_LAST) * 100}%`

export function ZoomSlider() {
  const here = useFrameValue(f => Math.round(zoomSliderPosition(f.end - f.start) * 200) / 200)
  const trackRef = useRef<HTMLDivElement>(null)
  const posAt = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    return r && r.width > 0 ? ((clientX - r.left) / r.width) * ZOOM_SLIDER_LAST : here
  }
  const go = (p: number, animate: boolean) => act.setZoom(zoomSliderWidth(p), animate)
  // Pressed anywhere on the track, the handle jumps there and follows the finger.
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    go(posAt(e.clientX), false)
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) go(posAt(e.clientX), false)
  }
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0
    if (step) { e.preventDefault(); go(zoomSliderStep(here, step), true) }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); go(e.key === 'Home' ? 0 : ZOOM_SLIDER_LAST, true) }
  }
  return (
    <div className="zoom-slider" data-no-pan>
      <div className="zoom-slider__head">
        <span className="zoom-slider__title">{HISTORY_COPY.zoomTitle}</span>
        <LiveText className="zoom-slider__value mono" compute={f => formatDurationShort(f.end - f.start)} />
      </div>
      <div ref={trackRef} className="zoom-slider__track" onPointerDown={onDown} onPointerMove={onMove}>
        <div className="zoom-slider__fill" style={{ width: pct(here) }} />
        <div className="zoom-slider__handle" style={{ left: pct(here) }} role="slider" tabIndex={0}
          aria-label={HISTORY_COPY.zoomTitle} aria-valuemin={0} aria-valuemax={ZOOM_SLIDER_LAST} aria-valuenow={here}
          aria-valuetext={formatDurationShort(zoomSliderWidth(here))} onKeyDown={onKey} />
      </div>
      <div className="zoom-slider__labels">
        {ZOOM_SLIDER_STOPS.map((s, i) => (
          <button key={s.label} type="button" className={s.minor ? 'is-minor' : undefined} style={{ left: pct(i) }} onClick={() => go(i, true)} aria-label={`${s.label} on screen`}>{s.label}</button>
        ))}
      </div>
    </div>
  )
}

export function ZoomButton({ style }: { style?: CSSProperties }) {
  const [open, setOpen] = useState(false)
  const { wrapRef, menuRef, menuStyle, above } = useAnchoredMenu(open, () => setOpen(false))
  return (
    <div ref={wrapRef} className="ctl-anchor ctl-zoom" style={style}>
      <CtlButton icon={MagnifyingGlassIcon} label={`${HISTORY_COPY.zoom}: ${HISTORY_COPY.zoomTitle.toLowerCase()}`} aria-expanded={open} aria-haspopup="dialog"
        onClick={() => setOpen(o => !o)}>{HISTORY_COPY.zoom}</CtlButton>
      {open && (
        <div ref={menuRef} className={`menu zoom-menu glow-box${above ? ' menu--above' : ''}`} role="dialog" aria-label={HISTORY_COPY.zoom} style={menuStyle}>
          <ZoomSlider />
        </div>
      )}
    </div>
  )
}
