// Fits what opens under a chip to the room left under it on screen (inside the timeline, which
// clips at the control bar, and above a phone's keyboard), so a long note under a chip ends where
// the timeline does instead of running under the control bar. Measured as it opens and whenever
// `key` changes, again once its chip has settled, and on a resize; never per frame.
import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

/** Gap kept from the bottom edge, px. */
const EDGE = 8
/** ms after it opens to measure again, once its chip has settled. */
const SETTLE_MS = 600

/** Room left under `el`, px, from its top to the bottom of what is visible. */
export function roomBelow(el: HTMLElement): number {
  const vv = window.visualViewport
  let bottom = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight)
  const clip = el.closest('.timeline')?.getBoundingClientRect()
  if (clip) bottom = Math.min(bottom, clip.bottom)
  return bottom - EDGE - el.getBoundingClientRect().top
}

/**
 * How many of a text's `lines` fit in the room under `box` (its padding taken off), at least one:
 * clamped to whole lines, a cut text ends in "…" instead of half a line. The line height is its
 * first child's (the text).
 */
export function useFitLines(box: RefObject<HTMLElement | null>, lines: number, key?: unknown): number {
  const [fit, setFit] = useState(lines)
  useLayoutEffect(() => {
    const measure = () => {
      const el = box.current
      if (!el) return
      const cs = getComputedStyle(el)
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
      const lh = parseFloat(getComputedStyle(el.firstElementChild ?? el).lineHeight)
      const n = lh > 0 ? Math.floor((roomBelow(el) - pad) / lh) : lines
      setFit(Math.max(1, Math.min(lines, n)))
    }
    measure()
    // Its chip may still be gliding to its row (springs) or the view zooming: again once it has settled.
    const again = window.setTimeout(measure, SETTLE_MS)
    window.addEventListener('resize', measure)
    return () => { window.clearTimeout(again); window.removeEventListener('resize', measure) }
  }, [box, lines, key])
  return fit
}
