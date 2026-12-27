// A tap, or a long-press (also a right-click) that swallows the click after it. A pan that takes
// the pointer away (leaving the button, or the browser cancelling it) is neither.
import { useRef } from 'react'
import type { MouseEvent, PointerEvent } from 'react'

export const LONG_PRESS_MS = 500

/** The finger or mouse button still down as a long-press fires, for what goes on following it (Zoom's). */
export interface HeldPointer { id: number; x: number; y: number }

/** A click this soon after the release is the hold's own, ms (a new press ends the wait too). */
const CLICK_AFTER_MS = 400

/**
 * Drops the click a hold ends in, wherever it lands: what it opened may be under the finger by
 * then (the Todos tab in the row's place, whose row took it as a tap and left for the timeline).
 * Until the finger is up, the browser's own long-press doesn't select what opened either.
 */
function swallowClick(onSwallow: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const off = () => {
    clearTimeout(timer)
    window.removeEventListener('click', stop, true)
    window.removeEventListener('selectstart', refuse, true)
    window.removeEventListener('contextmenu', refuse, true)
    window.removeEventListener('pointerdown', off, true)
    window.removeEventListener('pointerup', released, true)
    window.removeEventListener('pointercancel', released, true)
  }
  const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); off(); onSwallow() }
  const refuse = (e: Event) => e.preventDefault()
  const released = () => { clearTimeout(timer); timer = setTimeout(off, CLICK_AFTER_MS) }
  window.addEventListener('click', stop, true)
  window.addEventListener('selectstart', refuse, true)
  window.addEventListener('contextmenu', refuse, true)
  window.addEventListener('pointerdown', off, true)
  window.addEventListener('pointerup', released, true)
  window.addEventListener('pointercancel', released, true)
}

/** `onLong` gets the pointer still down (null for a right-click, or a key's menu). */
export function useLongPress(onLong: (held: HeldPointer | null) => void, onTap: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressed = useRef(false)
  const held = useRef<HeldPointer | null>(null)
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; held.current = null }
  const long = () => {
    const h = held.current
    clear()
    longPressed.current = true
    if (h) swallowClick(() => { longPressed.current = false })
    onLong(h)
  }
  return {
    onPointerDown: (e?: PointerEvent) => {
      longPressed.current = false
      clear()
      if (e && !e.button) held.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      timer.current = setTimeout(long, LONG_PRESS_MS)
    },
    onPointerMove: (e: PointerEvent) => { if (held.current?.id === e.pointerId) held.current = { id: e.pointerId, x: e.clientX, y: e.clientY } },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); if (!longPressed.current) long() },
    onClick: () => {
      if (longPressed.current) { longPressed.current = false; return }
      onTap()
    },
  }
}
