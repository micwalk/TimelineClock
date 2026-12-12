// A double-tap is a dblclick on every device. iOS Safari sends none for touch on the timeline
// (`touch-action: none` there, `pan-x pan-y` on the root), so double-tapping a chip, a tag or a span
// did nothing on an iPhone. Here, two touch taps close together (the `doubleTapMs`/`doubleTapPx`
// tunables, domain/doubleTap) send one: after the second tap's click, unless the browser sent its
// own first (Android does, in the same task as the click), so it never comes twice. Components keep
// their plain onDoubleClick. Mouse clicks are left to the browser.
import { nextTap, type Tap } from '../domain/doubleTap.ts'
import { getTunables } from '../store/settings.ts'

const counts = new WeakMap<Event, number>()

/** How many taps in a row a click ends (1 a single, 2 a double's second), counting touch taps the browser doesn't. */
export function tapCount(e: MouseEvent): number {
  return Math.max(e.detail, counts.get(e) ?? 0)
}

let installed = false

/** `trusted`: whether an event came from the browser (tests stand in for it). */
export function startTouchDoubleClick(win: Window = window, trusted: (e: Event) => boolean = e => e.isTrusted): () => void {
  if (installed) return () => {}
  installed = true
  let touch = false
  let last: Tap | null = null
  let pending: ReturnType<typeof setTimeout> | null = null
  const cancel = () => { if (pending !== null) { clearTimeout(pending); pending = null } }
  const onPointerDown = (e: PointerEvent) => { touch = e.pointerType === 'touch' || e.pointerType === 'pen' }
  const onClick = (e: MouseEvent) => {
    // A keyboard's click (detail 0) or a mouse's is not a tap.
    if (!trusted(e) || !touch || e.detail === 0) { last = null; return }
    const t = getTunables()
    last = nextTap(last, e.timeStamp, e.clientX, e.clientY, t.doubleTapMs, t.doubleTapPx)
    counts.set(e, last.count)
    if (last.count !== 2) return
    const target = e.target
    const init: MouseEventInit = { bubbles: true, cancelable: true, composed: true, detail: 2, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY }
    cancel()
    pending = setTimeout(() => {
      pending = null
      if (target instanceof Node && target.isConnected) target.dispatchEvent(new MouseEvent('dblclick', init))
    }, 0)
  }
  // The browser's own dblclick came: ours isn't needed.
  const onDblClick = (e: MouseEvent) => { if (trusted(e)) cancel() }
  win.addEventListener('pointerdown', onPointerDown, true)
  win.addEventListener('click', onClick, true)
  win.addEventListener('dblclick', onDblClick, true)
  return () => {
    cancel()
    installed = false
    win.removeEventListener('pointerdown', onPointerDown, true)
    win.removeEventListener('click', onClick, true)
    win.removeEventListener('dblclick', onDblClick, true)
  }
}
