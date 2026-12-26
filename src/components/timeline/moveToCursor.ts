// Move to cursor, seen: the instant's line, chip and bells glide from where they were to the
// cursor (act.moveToCursor changes the time at once; this plays the distance back). It animates the
// `translate` property, which the engine never writes (it writes `transform`), so both add up.
import { engine, reducedMotion } from '../../engine/viewportEngine.ts'
import * as act from '../../store/actions.ts'
import { entities } from '../../store/entities.ts'

/** As long as the view's own transitions. */
const GLIDE_MS = 350
/** One off screen comes in from just past the edge, not from hours away. */
const EDGE_PX = 80

export function moveToCursor(id: string) {
  const was = entities.getInstant(id)?.tsEpochMs
  const f = engine.getFrame()
  if (was === undefined || !act.moveToCursor(id) || reducedMotion()) return
  const from = Math.min(f.mainSize + EDGE_PX, Math.max(-EDGE_PX, f.pos(was)))
  const by = from - f.mainSize / 2
  // Next frame: React has drawn it at its new time, and the engine places it in this same frame.
  requestAnimationFrame(() => {
    const q = CSS.escape(id)
    const line = document.querySelector(`.tl-col__hit[data-id="${q}"]`)?.parentElement
    const els = [line, ...document.querySelectorAll(`.tl-col--label[data-instant="${q}"], .tl-bell[data-bell-of="${q}"]`)]
    for (const el of els) {
      el?.animate?.([{ translate: f.orientation === 'vertical' ? `0 ${by}px` : `${by}px 0` }, { translate: '0 0' }],
        { duration: GLIDE_MS, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' })
    }
  })
}
