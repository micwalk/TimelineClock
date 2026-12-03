// The app, mounted afresh when the phone's zone changes (#9, services/zoneWatch: about once a
// trip), so every time React formatted (the Agenda's rows, chips' times, menus) is read again in
// the new zone. The stores keep all state across it.
import App from './App.tsx'
import { useSettings } from './store/settings.ts'

export default function ZonedApp() {
  const zone = useSettings(s => s.zones.primary)
  return <App key={zone} />
}
