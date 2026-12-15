// A habit page's chart scrolls through its periods (panels/HabitPage): a drag sideways (finger or
// mouse), a trackpad's sideways swipe or Shift+wheel, and the arrow keys. Its columns follow the
// pointer (`shift`, in columns, right = older), give way past either end, and come to rest on a whole
// column (domain/habits settleChartShift), easing there; then the page's `back` takes the change.
// Not the timeline: a small SVG, so React state per move is fine.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { resistChartShift, settleChartShift } from '../domain/habits.ts'
import { reducedMotion } from '../engine/viewportEngine.ts'

/** A press moves this far sideways before it is a drag (a tap below it still reads a column out). */
const DRAG_PX = 6
const SETTLE_MS = 220
/** A wheel's scroll comes to rest once it stops this long. */
const WHEEL_IDLE_MS = 140

interface Options {
  back: number
  maxBack: number
  /** Columns shown at once. */
  columns: number
  /** The share of the chart's width its columns take (the rest is its axis). */
  plotShare: number
  onBack: (back: number) => void
}

export function useChartPan({ back, maxBack, columns, plotShare, onBack }: Options) {
  const ref = useRef<HTMLDivElement>(null)
  const [shift, setShiftState] = useState(0)
  const live = useRef({ shift: 0, back, maxBack, columns, plotShare, onBack })
  live.current = { ...live.current, back, maxBack, columns, plotShare, onBack }
  const anim = useRef<number | null>(null)
  const press = useRef<{ id: number; x: number; y: number; from: number; colPx: number; dragging: boolean } | null>(null)
  const dragged = useRef(false)
  const wheelIdle = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setShift = useCallback((s: number) => { live.current.shift = s; setShiftState(s) }, [])
  const stop = useCallback(() => { if (anim.current !== null) { cancelAnimationFrame(anim.current); anim.current = null } }, [])
  const colPx = () => Math.max(1, ((ref.current?.clientWidth ?? 320) * live.current.plotShare) / live.current.columns)

  /** Eases `shift` from `from` to `to`, then `done`. */
  const glide = useCallback((from: number, to: number, done: () => void) => {
    stop()
    if (reducedMotion() || from === to) { done(); return }
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / SETTLE_MS)
      setShift(from + (to - from) * (1 - (1 - k) ** 3))
      if (k < 1) anim.current = requestAnimationFrame(tick)
      else { anim.current = null; done() }
    }
    anim.current = requestAnimationFrame(tick)
  }, [setShift, stop])

  /** Comes to rest on the nearest whole column, and hands the page its new `back`. */
  const settle = useCallback(() => {
    const { shift: s, back: b, maxBack: m } = live.current
    const k = settleChartShift(s, b, m)
    glide(s, k, () => { live.current.onBack(b + k); setShift(0) })
  }, [glide, setShift])

  /**
   * To `target` periods behind the latest (an arrow key: one older or newer; Latest: 0). The page
   * moves first and the columns slide in after, at most a screen's worth (all a chart holds either side).
   */
  const goTo = useCallback((target: number) => {
    const { back: b, maxBack: m, columns: n } = live.current
    const k = Math.min(m, Math.max(0, target)) - b
    if (k === 0) return
    stop()
    // In the same render as the new `back`, so the columns don't jump before they slide.
    const from = -Math.max(-n, Math.min(n, k))
    live.current.onBack(b + k)
    setShift(from)
    glide(from, 0, () => setShift(0))
  }, [glide, setShift, stop])
  const step = (dir: 1 | -1) => goTo(live.current.back + dir)

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    stop()
    dragged.current = false
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: live.current.shift, colPx: colPx(), dragging: false }
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    const dx = e.clientX - p.x
    if (!p.dragging) {
      if (Math.abs(dx) < DRAG_PX || Math.abs(dx) < Math.abs(e.clientY - p.y)) return
      p.dragging = true
      // Captured only once it is a drag, so a tap's click still reaches the column it was on.
      ref.current?.setPointerCapture(e.pointerId)
    }
    const { back: b, maxBack: m } = live.current
    setShift(resistChartShift(p.from + dx / p.colPx, b, m))
  }
  const onPointerEnd = (e: ReactPointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    if (p.dragging) { dragged.current = true; settle() }
    else if (live.current.shift !== 0) settle()
  }
  /** A drag's own click (where it was let go) reads nothing out. */
  const onClickCapture = (e: ReactMouseEvent) => {
    if (!dragged.current) return
    dragged.current = false
    e.stopPropagation()
    e.preventDefault()
  }
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); step(1) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); step(-1) }
  }

  // Sideways wheel (a trackpad's swipe, Shift+wheel): not passive, so the page doesn't scroll too.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY)
      if (!sideways && !e.shiftKey) return
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1
      const delta = (sideways ? e.deltaX : e.deltaY) * unit
      stop()
      const { shift: s, back: b, maxBack: m } = live.current
      // Scrolling right goes on to later periods: the columns move left.
      setShift(resistChartShift(s - delta / colPx(), b, m))
      if (wheelIdle.current) clearTimeout(wheelIdle.current)
      wheelIdle.current = setTimeout(() => { wheelIdle.current = null; settle() }, WHEEL_IDLE_MS)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      if (wheelIdle.current) clearTimeout(wheelIdle.current)
    }
  }, [setShift, settle, stop])

  useEffect(() => stop, [stop])

  return {
    shift,
    goTo,
    bind: { ref, onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onClickCapture, onKeyDown },
  }
}
