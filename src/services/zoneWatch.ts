// Notices the phone changing time zone (#9, docs/prd_world_clock.md): Android changes it by itself
// on arrival. Checked on start, on coming back to the app and every `zoneWatchSec`. On a change:
// the new zone is primary and the one left the second labels (settings.arrive; a zone the user
// picked to read in stays, the phone's new zone beside it); repeats on local
// time are planned again (fixed ones keep their moments); every layer repaints (formatters and
// ticks key on the display zone); then a toast, or the "where are you?" box (PlaceModal): always
// when the new zone has several places (which one?), once per zone when it has no located place
// (its city stands in meanwhile).
import { placeForZone, placeLocation, placesInZone, zoneShort } from '../domain/places.ts'
import { refreshPhoneZone, zoneLongName } from '../domain/zones.ts'
import { engine } from '../engine/viewportEngine.ts'
import { refreshLocalSeries } from '../store/actions.ts'
import { getTunables, settings, useSettings } from '../store/settings.ts'
import { ui } from '../store/ui.ts'

/** Reads the phone's zone again and acts on a change. Returns whether it changed. */
export function checkZone(): boolean {
  const zone = refreshPhoneZone()
  const left = settings.arrive(zone)
  if (left === null) return false
  refreshLocalSeries()
  engine.requestFrame()
  const s = useSettings.getState()
  const place = placeForZone(s.places, zone)
  if (placesInZone(s.places, zone).length > 1 || (!placeLocation(place) && !s.placeAsked.includes(zone))) ui.askPlace(zone)
  else if (s.zones.view) ui.showToast(`The phone is on ${place?.name ?? zoneLongName(zone)} time; the timeline still reads ${zoneShort(s.places, s.zones.view)}`)
  else ui.showToast(`Clocks now read ${place?.name ?? zoneLongName(zone)}; ${zoneShort(s.places, left)} beside it`)
  return true
}

let started = false

export function startZoneWatch() {
  if (started) return
  started = true
  checkZone()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkZone() })
  window.addEventListener('focus', () => checkZone())
  const tick = () => { checkZone(); setTimeout(tick, getTunables().zoneWatchSec * 1000) }
  setTimeout(tick, getTunables().zoneWatchSec * 1000)
}
