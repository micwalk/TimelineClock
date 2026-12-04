// The page itself never zooms (owner 2026-12-04: pinching the control bar zoomed the whole app in
// the iPhone PWA). Only the timeline zooms, by its own pinch (pointer events). Three layers, as
// browsers differ: the viewport tag (maximum-scale=1, user-scalable=no) for Android and the app's
// WebView; `touch-action: pan-x pan-y` on the root (styles/theme.css), so lists still scroll but
// nothing pinches or double-tap zooms; and here, Safari's own gesture events, which it fires for a
// page pinch and which iOS (ignoring user-scalable=no) otherwise acts on.
export function startNoPageZoom(doc: Document = document): () => void {
  const stop = (e: Event) => e.preventDefault()
  const events = ['gesturestart', 'gesturechange', 'gestureend'] as const
  for (const type of events) doc.addEventListener(type, stop, { passive: false })
  return () => { for (const type of events) doc.removeEventListener(type, stop) }
}
