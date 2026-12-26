// The control bar's one Zoom button (owner 2026-12-03, in place of Zoom out and Zoom in): it
// opens a slider of how much time is on screen, on the visibility strips' ladder (1m … 100y,
// domain/zoomSlider). Sliding zooms the timeline as you go; a tap on a stop's label eases there;
// arrow keys step a stop. Closed by a press outside or Escape. Held, the button is the slider's
// handle (owner 2026-12-26): slide left and right, let go and it is gone. Pinch, the wheel and I / O still
// zoom too, and the handle follows them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { MagnifyingGlassIcon } from '@heroicons/react/20/solid'
import { HABIT_UI, HISTORY_COPY } from '../../config/labels.ts'
import { useFrameValue } from '../../engine/hooks.ts'
import { engine } from '../../engine/viewportEngine.ts'
import { LiveText } from '../../engine/LiveText.tsx'
import { formatDurationShort } from '../../domain/format.ts'
import { ZOOM_SLIDER_LAST, ZOOM_SLIDER_STOPS, quickZoomPosition, zoomSliderPosition, zoomSliderStep, zoomSliderWidth } from '../../domain/zoomSlider.ts'
import { useAnchoredMenu } from '../../hooks/useAnchoredMenu.ts'
import { useLongPress } from '../../hooks/useLongPress.ts'
import type { HeldPointer } from '../../hooks/useLongPress.ts'
import { filterBadge, recentTags } from '../../domain/habits.ts'
import * as act from '../../store/actions.ts'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { CtlButton } from './CtlButton.tsx'
import { HabitEmoji } from '../common/HabitEmoji.tsx'

/** Kept clear at the screen's edges, px. */
const EDGE_PX = 12
const pct = (p: number) => `${(p / ZOOM_SLIDER_LAST) * 100}%`

export function ZoomSlider({ held = false }: { held?: boolean }) {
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
    <div className={`zoom-slider${held ? ' is-held' : ''}`} data-no-pan>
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

/**
 * What is on screen (docs/prd_habits.md §3.4): All, then each habit as an emoji toggle, recent
 * first. Several may be on; All clears them. Kept in settings, so it lasts until turned off.
 */
export function ZoomFilter() {
  const tags = useEntities(s => s.tags)
  const filter = useSettings(s => s.timelineFilter)
  const list = useMemo(() => {
    const shown = recentTags(tags ?? [], Infinity)
    // A habit archived while it filters stays here, so it can be turned off.
    for (const t of filter) if (!shown.some(x => x.id === t)) shown.push({ id: t, usedAt: 0, createdAt: 0 })
    return shown
  }, [tags, filter])
  if (list.length === 0) return null
  const toggle = (tag: string) => act.setTimelineFilter(filter.includes(tag) ? filter.filter(t => t !== tag) : [...filter, tag])
  return (
    <div className="zoom-filter" data-no-pan>
      <span className="zoom-slider__title">{HABIT_UI.show}</span>
      <div className="zoom-filter__row" role="group" aria-label={HABIT_UI.show}>
        <button type="button" className={`zoom-filter__all${filter.length === 0 ? ' is-on' : ''}`} aria-pressed={filter.length === 0}
          onClick={() => act.setTimelineFilter([])}>{HABIT_UI.all}</button>
        {list.map(t => (
          <HabitEmoji key={t.id} tag={t.id} className={`zoom-filter__tag${filter.includes(t.id) ? ' is-on' : ''}`} aria-pressed={filter.includes(t.id)}
            title={`${t.name || t.id}: hold for its habit`} aria-label={t.name ? `${t.id} ${t.name}` : t.id} onTap={() => toggle(t.id)} />
        ))}
      </div>
    </div>
  )
}

export function ZoomButton({ style }: { style?: CSSProperties }) {
  // Tapped: the whole menu. Held: only the slider, the finger on its handle, until it lets go.
  const [open, setOpen] = useState<'menu' | 'held' | null>(null)
  const { wrapRef, menuRef, placement, menuStyle, above } = useAnchoredMenu(open !== null, () => setOpen(null))
  const letGo = useRef<(() => void) | null>(null)
  useEffect(() => () => letGo.current?.(), [])
  const [grab, setGrab] = useState<{ x: number; from: number } | null>(null)
  const hold = (h: HeldPointer) => {
    letGo.current?.()
    const f = engine.sample()
    const from = zoomSliderPosition(f.end - f.start)
    const room = { left: h.x - EDGE_PX, right: window.innerWidth - h.x - EDGE_PX }
    const onMove = (e: globalThis.PointerEvent) => {
      const track = menuRef.current?.querySelector('.zoom-slider__track')?.clientWidth
      if (e.pointerId === h.id && track) act.setZoom(zoomSliderWidth(quickZoomPosition(from, e.clientX - h.x, track, room)))
    }
    const off = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      letGo.current = null
    }
    const onUp = (e: globalThis.PointerEvent) => { if (e.pointerId === h.id) { off(); setOpen(null) } }
    letGo.current = off
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    setGrab({ x: h.x, from })
    setOpen('held')
  }
  const press = useLongPress(h => (h ? hold(h) : setOpen('menu')), () => setOpen(o => (o ? null : 'menu')))
  // Held, the slider sits with its handle over the finger, as far as the screen lets it.
  const [left, setLeft] = useState<number | null>(null)
  useLayoutEffect(() => {
    const menu = menuRef.current
    const wrap = wrapRef.current
    const track = menu?.querySelector<HTMLElement>('.zoom-slider__track')
    if (open !== 'held' || !placement || !grab || !menu || !wrap || !track) { setLeft(null); return }
    const inset = track.getBoundingClientRect().left - menu.getBoundingClientRect().left
    const want = grab.x - inset - (grab.from / ZOOM_SLIDER_LAST) * track.clientWidth
    setLeft(Math.max(EDGE_PX, Math.min(window.innerWidth - menu.offsetWidth - EDGE_PX, want)) - wrap.getBoundingClientRect().left)
  }, [open, placement, grab, menuRef, wrapRef])
  const filter = useSettings(s => s.timelineFilter)
  const badge = filterBadge(filter)
  return (
    <div ref={wrapRef} className="ctl-anchor ctl-zoom" style={style}>
      <CtlButton icon={MagnifyingGlassIcon} label={`${HISTORY_COPY.zoom}: ${HISTORY_COPY.zoomTitle.toLowerCase()}${badge ? `, ${HABIT_UI.filterOn(filter.join(' '))}` : ''}`} title={HISTORY_COPY.zoomHold} aria-expanded={open !== null} aria-haspopup="dialog"
        className={badge ? 'has-filter' : undefined} {...press}>{HISTORY_COPY.zoom}</CtlButton>
      {badge && <span className="ctl-zoom__badge" aria-hidden>{badge}</span>}
      {open && (
        <div ref={menuRef} className={`menu zoom-menu glow-box${above ? ' menu--above' : ''}`} role="dialog" aria-label={HISTORY_COPY.zoom} style={left === null ? menuStyle : { ...menuStyle, left }}>
          <ZoomSlider held={open === 'held'} />
          {open === 'menu' && <ZoomFilter />}
        </div>
      )}
    </div>
  )
}
