// A list reordered by dragging a row's grip (Todos' unscheduled rows, the Habits tab): the row
// follows the pointer and the others make room; let go and it takes that place. Heights are measured
// once as a drag starts (not per move). Held before it moves (how a grip is grabbed on a phone),
// Android takes the press for a long press: it starts a selection or opens the callout and cancels
// the pointer, ending the drag where it began. So while a drag is on, both are refused.
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

interface Drag { id: string; dy: number; to: number; from: number; heights: number[] }

/**
 * `listRef` holds the rows, each a `rowSelector` child (in order); `gap` is the space between them.
 * `onDrop(id, to)`: the row let go at index `to` of the list it ends up in.
 */
export function useDragReorder(listRef: RefObject<HTMLElement | null>, rowSelector: string, onDrop: (id: string, to: number) => void, gap = 0) {
  const [drag, setDragState] = useState<Drag | null>(null)
  // The drag as it is now, for the release (no side effect inside a state update).
  const cur = useRef<Drag | null>(null)
  const setDrag = (d: Drag | null) => { cur.current = d; setDragState(d) }
  const drop = useRef(onDrop)
  drop.current = onDrop
  useEffect(() => {
    if (!drag) return
    const startY = { y: NaN }
    const move = (e: PointerEvent) => {
      if (Number.isNaN(startY.y)) startY.y = e.clientY - drag.dy
      const dy = e.clientY - startY.y
      // Which place it is over: past half of each neighbour's height.
      let to = drag.from
      let acc = 0
      if (dy > 0) for (let k = drag.from + 1; k < drag.heights.length && dy > acc + drag.heights[k] / 2; k++) { acc += drag.heights[k]; to = k }
      else for (let k = drag.from - 1; k >= 0 && -dy > acc + drag.heights[k] / 2; k--) { acc += drag.heights[k]; to = k }
      if (cur.current) setDrag({ ...cur.current, dy, to })
    }
    const end = () => {
      const d = cur.current
      setDrag(null)
      if (d && d.to !== d.from) drop.current(d.id, d.to)
    }
    const refuse = (e: Event) => e.preventDefault()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end, { once: true })
    window.addEventListener('pointercancel', end, { once: true })
    document.addEventListener('contextmenu', refuse, true)
    document.addEventListener('selectstart', refuse, true)
    return () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end)
      document.removeEventListener('contextmenu', refuse, true); document.removeEventListener('selectstart', refuse, true)
    }
    // Only a new drag (its id) restarts the listeners.
  }, [drag?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  /** The grip's onPointerDown for the row `id` at index `from`. */
  const start = (id: string, from: number) => (e: ReactPointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    window.getSelection()?.removeAllRanges()
    const heights = [...(listRef.current?.querySelectorAll<HTMLElement>(`:scope > ${rowSelector}`) ?? [])].map(el => el.offsetHeight + gap)
    setDrag({ id, dy: 0, to: from, from, heights })
  }
  /** How far the row at index `k` is moved (px): the dragged one with the pointer, the others making room. */
  const offsetOf = (k: number): number => {
    if (!drag) return 0
    if (k === drag.from) return drag.dy
    const h = drag.heights[drag.from] ?? 0
    if (drag.to > drag.from && k > drag.from && k <= drag.to) return -h
    if (drag.to < drag.from && k < drag.from && k >= drag.to) return h
    return 0
  }
  return { dragging: drag?.id ?? null, start, offsetOf }
}
