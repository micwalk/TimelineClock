import { useLayoutEffect, useRef } from 'react'
import type { Frame } from './viewportEngine.ts'
import { engine } from './viewportEngine.ts'
import { useFrameListener } from './hooks.ts'
import { displayZone } from '../domain/zones.ts'

export interface LiveTextContext {
  /** Ask for another frame right away (for readouts that change every frame). */
  fast: () => void
}

const liveCtx: LiveTextContext = { fast: () => engine.requestFrame() }

/**
 * Text that depends on the clock or viewport, updated without re-rendering React. `watch`
 * (optional) names what the text depends on: compute runs only when it changes (e.g. the
 * clock's second, for a time that doesn't move with pans and zooms).
 */
export function LiveText({ compute, className, watch }: { compute: (f: Frame, ctx: LiveTextContext) => string; className?: string; watch?: (f: Frame) => number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const last = useRef<string | null>(null)
  const watched = useRef<number | null>(null)
  // The phone's zone the text was computed in: a change (arriving somewhere, #9) recomputes it.
  const zone = useRef('')
  // A re-render may bring a new compute (say, a moved instant): recompute on the next frame.
  useLayoutEffect(() => { watched.current = null })
  useFrameListener(f => {
    if (watch) {
      const w = watch(f)
      const z = displayZone()
      if (w === watched.current && z === zone.current && last.current !== null) return
      watched.current = w
      zone.current = z
    }
    const text = compute(f, liveCtx)
    if (text === last.current || !ref.current) return
    last.current = text
    // Change the text node in place: replacing it is a child-list change, which makes the
    // stylesheet's :has() rules restyle the timeline every frame.
    const node = ref.current.firstChild
    if (node instanceof Text && !node.nextSibling) node.data = text
    else ref.current.textContent = text
  })
  return <span ref={ref} className={className} />
}
