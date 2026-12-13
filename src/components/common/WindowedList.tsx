// A long column of rows that mounts only those near what is on screen (domain/listWindow):
// spacers stand in for the rest, sized from the rows as they were measured, so opening a long
// Agenda costs what is on screen, not the whole history. Each item's first element carries
// data-key={key}. Rows keep their FLIP animation (useFlip), and the focused row is scrolled into
// view (from anywhere in the list, mounted or not).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { listWindow, offsetOf, scrollToShow } from '../../domain/listWindow.ts'
import { useFlip } from '../../hooks/useFlip.ts'

export interface ListItem {
  key: string
  render: () => ReactNode
  /**
   * A sticky header (a day's): this renders it again, out of the flow (its CSS takes back its
   * height), while the window starts past it, so the header of the part on screen stays stuck
   * at the top however far its own row has scrolled away.
   */
  carry?: () => ReactNode
}

/** A row's slot (its height and the gap after it) before any row has been measured, px. */
const ESTIMATE_PX = 56
/** Room kept around a row scrolled into view, px. */
const FOCUS_MARGIN_PX = 8

export function WindowedList({ items, focusKey, jump, head, className = 'list-rows', stickyTop = 0 }: {
  items: readonly ListItem[]
  /** The row to scroll into view whenever this changes (null: none). */
  focusKey: string | null
  /** A row to scroll to near the top, each time `n` changes (a "Now" button). */
  jump?: { key: string; n: number } | null
  /** Rendered first, above the rows (a header row). */
  head?: ReactNode
  className?: string
  /** Px at the top that a stuck header covers: a row scrolled into view lands under it, not behind it. */
  stickyTop?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const beforeRef = useRef<HTMLDivElement>(null)
  const afterRef = useRef<HTMLDivElement>(null)
  /** Each measured row's slot, by key. */
  const heights = useRef(new Map<string, number>())
  /** The viewport, px from the first row's top. Until it is measured: the window's height. */
  const view = useRef({ top: 0, height: typeof window === 'undefined' ? 0 : window.innerHeight })
  const [, rerender] = useState(0)

  // Unmeasured rows are taken to be as tall as the middle measured one: the median, not the mean,
  // so one row opened tall (an Agenda row's editor) doesn't grow every row off screen, and with
  // them the spacer above, shifting what is on screen away.
  const median = useRef<number | null>(null)
  const estimate = () => {
    const h = heights.current
    if (h.size === 0) return ESTIMATE_PX
    if (median.current === null) {
      const v = [...h.values()].sort((a, b) => a - b)
      median.current = v[v.length >> 1]
    }
    return median.current
  }
  const slotsFor = (list: readonly ListItem[]) => {
    const e = estimate()
    return list.map(it => heights.current.get(it.key) ?? e)
  }
  const slots = slotsFor(items)
  const win = listWindow(slots, view.current.top, view.current.height)
  const shown = useRef(win)
  shown.current = win

  const scroller = () => (ref.current?.closest('.list-scroll') ?? ref.current?.parentElement ?? null) as HTMLElement | null
  /** The first row's top, in the scroller's content (scrollTop) coordinates. */
  const origin = (sc: HTMLElement) => {
    const b = beforeRef.current
    return b ? b.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop : 0
  }
  const latest = useRef({ items, slotsFor })
  latest.current = { items, slotsFor }

  // Follow the scroller: re-render only when the rows to mount change.
  useLayoutEffect(() => {
    const sc = scroller()
    if (!sc) return
    let raf = 0
    const update = () => {
      raf = 0
      view.current = { top: sc.scrollTop - origin(sc), height: sc.clientHeight }
      const w = listWindow(latest.current.slotsFor(latest.current.items), view.current.top, view.current.height)
      if (w.start !== shown.current.start || w.end !== shown.current.end) rerender(n => n + 1)
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    update()
    sc.addEventListener('scroll', onScroll, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onScroll)
    ro?.observe(sc)
    return () => { sc.removeEventListener('scroll', onScroll); ro?.disconnect(); if (raf) cancelAnimationFrame(raf) }
  }, [])

  // Measure the mounted rows' slots; once they differ from what the spacers assumed, lay out again.
  const measure = () => {
    const list = ref.current
    const after = afterRef.current
    if (!list || !after) return
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0
    const byKey = new Map<string, HTMLElement>()
    for (const child of Array.from(list.children) as HTMLElement[]) {
      const k = child.dataset.key
      if (k) byKey.set(k, child)
    }
    const { start, end } = shown.current
    const rows = latest.current.items
    let changed = false
    // Each row's own height and margins (not the distance to the next row's top: a sticky header
    // stuck at the top is not where it sits in the flow).
    for (let i = start; i < Math.min(end, rows.length); i++) {
      const el = byKey.get(rows[i].key)
      if (!el) continue
      const cs = getComputedStyle(el)
      const slot = el.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0) + gap
      if (!(slot > 0)) continue
      const old = heights.current.get(rows[i].key)
      if (old === undefined || Math.abs(old - slot) > 0.5) { heights.current.set(rows[i].key, slot); median.current = null; changed = true }
    }
    if (changed) rerender(n => n + 1)
  }
  const measureRef = useRef(measure)
  measureRef.current = measure
  // After every render (rows come and go), and when a row changes size on its own (a row's box opens).
  useLayoutEffect(() => measureRef.current())
  useLayoutEffect(() => {
    const list = ref.current
    if (!list || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measureRef.current())
    ro.observe(list)
    return () => ro.disconnect()
  }, [])

  const orderKey = useMemo(() => items.map(it => it.key).join(','), [items])
  useFlip(ref, orderKey)

  // Scroll the focused row into view: at once when the list opens, smoothly after.
  const scrolledOnce = useRef(false)
  useEffect(() => {
    const sc = scroller()
    const first = !scrolledOnce.current
    scrolledOnce.current = true
    if (!sc || focusKey === null) return
    const index = items.findIndex(it => it.key === focusKey)
    if (index < 0) return
    const o = origin(sc)
    // Opening: the row a third of the way down, with what comes before and after it in view.
    const target = first
      ? Math.max(0, offsetOf(slotsFor(items), index) - sc.clientHeight / 3)
      : (() => {
        const t = scrollToShow(slotsFor(items), index, sc.scrollTop - o + stickyTop, sc.clientHeight - stickyTop, FOCUS_MARGIN_PX)
        return t === null ? null : Math.max(0, t - stickyTop)
      })()
    if (target === null) return
    if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: o + target, behavior: first ? 'auto' : 'smooth' })
    else sc.scrollTop = o + target
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey])

  // Scroll to a row on request, a little under the top (its day's header above it); a request
  // from before the list opened is not one.
  const jumpSeen = useRef(jump?.n)
  useEffect(() => {
    const sc = scroller()
    if (!sc || !jump || jump.n === jumpSeen.current) return
    jumpSeen.current = jump.n
    const index = items.findIndex(it => it.key === jump.key)
    if (index < 0) return
    const o = origin(sc)
    const top = Math.max(0, offsetOf(slotsFor(items), index) - sc.clientHeight / 3)
    if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: o + top, behavior: 'smooth' })
    else sc.scrollTop = o + top
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.n])

  let carried: ListItem | null = null
  for (let i = Math.min(win.start, items.length) - 1; i >= 0; i--) {
    if (items[i].carry) { carried = items[i]; break }
  }

  return (
    <div ref={ref} className={className}>
      {head}
      {carried?.carry?.()}
      <div ref={beforeRef} className="list-spacer list-spacer--before" style={{ height: win.before }} aria-hidden />
      {items.slice(win.start, win.end).map(it => it.render())}
      <div ref={afterRef} className="list-spacer list-spacer--after" style={{ height: win.after }} aria-hidden />
    </div>
  )
}
