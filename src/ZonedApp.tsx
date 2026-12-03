// The app, mounted afresh when the zone the timeline reads in changes (#9: the phone's changing,
// services/zoneWatch, about once a trip; or one picked, the zone pill), so every time React
// formatted (the Agenda's rows, chips' times, menus) is read again in the new zone. The stores
// keep all state across it.
import App from './App.tsx'
import { useSettings } from './store/settings.ts'
import { timelineZone } from './domain/places.ts'

export default function ZonedApp() {
  const zone = useSettings(s => timelineZone(s.zones))
  return <App key={zone} />
}
