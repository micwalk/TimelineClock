// The app, mounted afresh when the zone the timeline reads in changes (#9: the phone's changing,
// services/zoneWatch, about once a trip; or one picked, the zone pill), so every time React
// formatted (the Agenda's rows, chips' times, menus) is read again in the new zone. The stores
// keep all state across it.
import { useRef } from 'react'
import App from './App.tsx'
import { markZoneRemount } from './store/ui.ts'
import { useSettings } from './store/settings.ts'
import { timelineZone } from './domain/places.ts'

export default function ZonedApp() {
  const zone = useSettings(s => timelineZone(s.zones))
  // What was open mounts again without its opening animation (store/ui quietMount).
  const last = useRef(zone)
  if (last.current !== zone) { last.current = zone; markZoneRemount() }
  return <App key={zone} />
}
