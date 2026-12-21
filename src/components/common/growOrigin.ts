// Where a picker about to open is opening from (TagPicker grows out of it; domain/growFrom).
import type { Box } from '../../domain/growFrom.ts'

let growOrigin: { box: Box; radius: number; at: number } | null = null

/**
 * The strip a picker is about to open from (its ⋯ tapped): the picker that opens next grows out
 * of it (owner 2026-12-21: from the single bar to the full list, smoothly). Measured on the tap,
 * not per frame.
 */
export function growPickerFrom(el: Element | null) {
  if (!el) return
  const r = el.getBoundingClientRect()
  growOrigin = { box: { left: r.left, top: r.top, width: r.width, height: r.height }, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, at: performance.now() }
}

/**
 * The origin recorded for the picker opening now: only one just tapped (a stale one is dropped).
 * Not cleared on reading, so a mount run twice (StrictMode) grows both times.
 */
export function takeGrowOrigin(): { box: Box; radius: number } | null {
  if (growOrigin && performance.now() - growOrigin.at < 500) return growOrigin
  growOrigin = null
  return null
}
