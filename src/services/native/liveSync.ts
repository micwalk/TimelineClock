// The running timer (countdown) and stopwatch (count-up) as Live Updates: pinned on the lock
// screen and in the shade, and a status-bar chip. Android draws the time, so they stay right
// while the page is frozen; at zero the native alarm replaces a timer's countdown with its
// ringing notification. Decisions: domain/nativeNotifications.
import { storedInstants } from '../../domain/entities.ts'
import { desiredLiveNotifications } from '../../domain/nativeNotifications.ts'
import { namesIn, useEntities } from '../../store/entities.ts'
import { useQuick } from '../../store/quick.ts'
import { LiveNotifications } from './liveNotificationsPlugin.ts'
import { timed } from './diagLog.ts'

/** What was last sent, so unchanged lists aren't posted again. */
let lastSent = ''
let changeTimer: ReturnType<typeof setTimeout> | null = null
let running = false
let again = false
let forceNext = false

async function syncOnce(force: boolean) {
  const { spans } = useEntities.getState()
  const instants = storedInstants(useEntities.getState().instants)
  const { items, nextChangeAt } = desiredLiveNotifications(instants, spans, namesIn(), useQuick.getState().stopwatch, Date.now())

  // A timer whose start is still ahead starts counting down then.
  if (changeTimer) clearTimeout(changeTimer)
  changeTimer = nextChangeAt === null ? null : setTimeout(() => void syncLive(), Math.max(0, nextChangeAt - Date.now()) + 50)

  const json = JSON.stringify(items)
  if (!force && json === lastSent) return
  await timed('live sync', LiveNotifications.sync({ items }))
  lastSent = json
}

/**
 * Brings the live notifications in line with the timers and stopwatch. `force` posts them
 * again even if nothing changed (on resume: the user may have swiped one away).
 */
export async function syncLive(force = false) {
  forceNext ||= force
  if (running) { again = true; return }
  running = true
  try {
    do {
      again = false
      const f = forceNext
      forceNext = false
      try {
        await syncOnce(f)
      } catch (err) {
        console.error('[Native] Live notification sync failed', err)
        lastSent = ''
      }
    } while (again)
  } finally {
    running = false
  }
}
