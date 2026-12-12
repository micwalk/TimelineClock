// Keeps repeating series' occurrences made ahead (domain/series planOccurrences: 14 days, as far
// as the Android app gets alarms ahead; a repeat every N minutes or hours 2 days or 96 slots):
// on start, every hour, when a series changes, and when the app comes back (resume, focus). While
// a repeat every N minutes or hours runs, every 5 minutes too: every minute, 96 slots is 1.6 hours.
// Further ahead the timeline computes them as it shows them (components/timeline/timelineInstants).
import { HOUR, MINUTE } from '../domain/time.ts'
import { syncSeries } from '../store/actions.ts'
import { useEntities } from '../store/entities.ts'

let started = false

/** How often a running repeat every N minutes or hours is planned ahead again. */
const SUBDAILY_SYNC_MS = 5 * MINUTE

const subdailyRuns = () => (useEntities.getState().groups ?? []).some(g => g.repeat.kind === 'minutes' && !g.paused)

export function startSeriesSync() {
  if (started) return
  started = true
  syncSeries()
  setInterval(() => syncSeries(), HOUR)
  setInterval(() => { if (subdailyRuns()) syncSeries() }, SUBDAILY_SYNC_MS)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncSeries() })
  window.addEventListener('focus', () => syncSeries())
  useEntities.subscribe((s, prev) => { if (s.groups !== prev.groups) syncSeries() })
}
