import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ZonedApp from './ZonedApp.tsx'
import { engine } from './engine/viewportEngine.ts'
import { startAlarmScheduler } from './services/AlarmScheduler.ts'
import { startNativeShell } from './services/nativeShell.ts'
import { startNoButtonSelect } from './hooks/noButtonSelect.ts'
import { startNoPageZoom } from './hooks/noPageZoom.ts'
import { startTouchDoubleClick } from './hooks/touchDoubleClick.ts'
import { startNotificationClicks } from './services/notificationClicks.ts'
import { startPwaUpdates } from './services/pwaUpdate.ts'
import { startSeriesSync } from './services/seriesSync.ts'
import { startTodoSync } from './services/todoSync.ts'
import { startZoneWatch } from './services/zoneWatch.ts'
import { revealInstant, snoozeElsewhere, nagElsewhere } from './store/actions.ts'
import { applySettingsToDocument } from './store/settings.ts'
import { startLayoutTracking } from './store/layout.ts'
import { runMigrations } from './store/migrations.ts'

applySettingsToDocument()
runMigrations()
startLayoutTracking()
engine.start()
startAlarmScheduler({ onNotificationClick: id => revealInstant(id), snooze: key => snoozeElsewhere(key), nag: key => nagElsewhere(key) })
startNotificationClicks()
startZoneWatch()
startSeriesSync()
startTodoSync()
startNoButtonSelect()
startNoPageZoom()
startTouchDoubleClick()
// Inside the Android app only: alarm and live notifications (docs/android.md).
startNativeShell()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ZonedApp />
  </StrictMode>,
)

// Production: the Workbox service worker, with update checks. Dev: a small worker so
// notifications (and their clicks) work; Firefox needs one.
if (import.meta.env.PROD) startPwaUpdates()
else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/dev-sw.js').catch(err => console.warn('[SW] Dev SW register failed', err))
}
