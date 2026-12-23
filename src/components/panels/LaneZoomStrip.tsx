// A favorite's lane by zoom (domain/laneZoom): the zoom ladder of the visibility strips (ZoomStrip),
// with the stretch its lane shows in lit between two handles, "From" above the track and "Up to"
// under it, and a mark at the zoom you are at. FavoriteLaneEditor wraps it with On the timeline /
// List only, in a favorite's Agenda row and in its lane's eye on the timeline.
import { useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useFrameValue } from '../../engine/hooks.ts'
import type { ZoomValue } from '../../domain/displayGroups.ts'
import { ZOOM_STOPS, valueAtPosition, valuePosition, valueWords, zoomPosition } from '../../domain/displayGroups.ts'
import type { LaneZoom } from '../../domain/laneZoom.ts'
import { ANY_ZOOM, describeLaneZoom, isAnyZoom, setLaneEnd } from '../../domain/laneZoom.ts'
import { settings, useSettings } from '../../store/settings.ts'
import { useEntities } from '../../store/entities.ts'
import * as act from '../../store/actions.ts'
import { UnitsChoice } from '../common/UnitsChoice.tsx'
import { FAVORITE_UI, SPAN_NAMES } from '../../config/labels.ts'

const LAST = ZOOM_STOPS.length - 1
const pct = (p: number) => `${(p / LAST) * 100}%`
const HANDLES = { from: 'Shows from', to: 'Shows up to' } as const

/** `stored` absent is Auto: the handles stand at Any zoom, dimmed, and moving one picks a range. */
export function LaneZoomStrip({ value: stored, onChange }: { value: LaneZoom | undefined; onChange: (z: LaneZoom) => void }) {
  const value = stored ?? ANY_ZOOM
  const snap = useSettings(s => s.stripSnap)
  const here = useFrameValue(f => Math.round(zoomPosition(f.end - f.start) * 20) / 20)
  const trackRef = useRef<HTMLDivElement>(null)
  const latest = useRef(value)
  latest.current = value
  const fp = valuePosition(value.from)
  const tp = valuePosition(value.to)
  const set = (which: 'from' | 'to', v: ZoomValue) => onChange(setLaneEnd(latest.current, which, v))
  const posAt = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    return r && r.width > 0 ? ((clientX - r.left) / r.width) * LAST : 0
  }
  const tapAt = (clientX: number) => {
    const p = Math.max(0, Math.min(LAST, posAt(clientX)))
    const which = p < fp ? 'from' : p > tp ? 'to' : p - fp <= tp - p ? 'from' : 'to'
    set(which, valueAtPosition(p, snap))
  }
  const handle = (which: 'from' | 'to', p: number) => ({
    role: 'slider' as const,
    tabIndex: 0,
    className: `zoom-strip__handle ${which === 'from' ? 'is-label' : 'is-to'}`,
    style: { left: pct(p) },
    'aria-label': HANDLES[which],
    'aria-valuemin': 0,
    'aria-valuemax': LAST,
    'aria-valuenow': Math.round(p * 10) / 10,
    'aria-valuetext': valueWords(value[which]),
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) },
    onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(which, valueAtPosition(posAt(e.clientX), snap)) },
    onKeyDown: (e: KeyboardEvent) => {
      const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0
      if (step) { e.preventDefault(); set(which, valueAtPosition(Math.round(p) + step, true)) }
    },
  })
  return (
    <div className={`zoom-strip zoom-strip--lane${stored ? '' : ' is-auto'}`} data-no-pan>
      <div ref={trackRef} className="zoom-strip__track" onClick={e => tapAt(e.clientX)}>
        <div className="zoom-strip__seg is-hidden" style={{ left: 0, width: pct(fp) }} />
        <div className="zoom-strip__seg is-lane" style={{ left: pct(fp), width: pct(Math.max(0, tp - fp)) }} />
        <div className="zoom-strip__seg is-hidden" style={{ left: pct(tp), right: 0 }} />
        <div className="zoom-strip__here" style={{ left: pct(here) }} title="The zoom you are at" />
        <div {...handle('from', fp)} />
        <div {...handle('to', tp)} />
      </div>
      <div className="zoom-strip__labels" aria-hidden onClick={e => tapAt(e.clientX)}>
        {ZOOM_STOPS.map((z, i) => <span key={z.stop} style={{ left: pct(i) }}>{z.label}</span>)}
      </div>
      <div className="zoom-strip__foot">
        <p className="zoom-strip__says">{describeLaneZoom(stored)}</p>
        <label className="zoom-strip__snap">
          <input type="checkbox" checked={snap} onChange={e => settings.setStripSnap(e.target.checked)} /> Snap
        </label>
      </div>
    </div>
  )
}

/**
 * Where a favorite shows besides the Favorites list: its lane (the span to Now) on the timeline at
 * the zooms picked, or nowhere (List only). Auto (no range) is the default: while it starts within a
 * few screens of Now, or runs; Any zoom is a range of its own.
 */
export function FavoriteLaneEditor({ instantId }: { instantId: string }) {
  const sp = useEntities(s => s.spans.find(x => x.startInstantId === instantId && x.endIsNow))
  if (!sp) return null
  const shown = sp.visible !== false
  return (
    <div className="lane-editor">
      <div className="lane-editor__head">
        <span className="lane-editor__title">{FAVORITE_UI.laneTitle}</span>
        <div className="span-look" role="radiogroup" aria-label={FAVORITE_UI.laneTitle}>
          <button type="button" role="radio" aria-checked={shown} className={`span-look__opt${shown ? ' is-on' : ''}`}
            onClick={() => act.setFavoriteLaneShown(instantId, true)}>{FAVORITE_UI.onTimeline}</button>
          <button type="button" role="radio" aria-checked={!shown} className={`span-look__opt${!shown ? ' is-on' : ''}`}
            onClick={() => act.setFavoriteLaneShown(instantId, false)}>{FAVORITE_UI.listOnly}</button>
        </div>
      </div>
      {shown && (
        <>
          <LaneZoomStrip value={sp.zoom} onChange={z => act.setFavoriteLaneZoom(instantId, z)} />
          <div className="lane-editor__picks">
            {sp.zoom && <button type="button" className="alarm-link glow-box lane-editor__any" onClick={() => act.setFavoriteLaneZoom(instantId, undefined)}>{FAVORITE_UI.auto}</button>}
            {!isAnyZoom(sp.zoom) && <button type="button" className="alarm-link glow-box lane-editor__any" onClick={() => act.setFavoriteLaneZoom(instantId, ANY_ZOOM)}>{FAVORITE_UI.anyZoom}</button>}
          </div>
        </>
      )}
      {!shown && <p className="lane-editor__note">{FAVORITE_UI.listOnlyNote}</p>}
      <div className="lane-editor__head">
        <span className="lane-editor__title">{SPAN_NAMES.countIn}</span>
        <UnitsChoice spanId={sp.id} />
      </div>
    </div>
  )
}
