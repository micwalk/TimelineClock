// Notices the phone changing time zone (#9, docs/prd_world_clock.md): Android changes it by itself
// on arrival. Checked on start, on coming back to the app and every `zoneWatchSec`. On a change:
// the timeline reads in the new zone (a zone picked before is let go) and the one it read in
// becomes the second labels (settings.arrive); then a toast, or the "where are you?" box (PlaceModal): always
// when the new zone has several places (which one?), once per zone when it has no located place
// (its city stands in meanwhile).
import { placeForZone, placeLocation, placesInZone, timelineZone, zoneShort } from '../domain/places.ts'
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
  const s = useSettings.getState()
  const place = placeForZone(s.places, zone)
  if (placesInZone(s.places, zone).length > 1 || (!placeLocation(place) && !s.placeAsked.includes(zone))) ui.askPlace(zone)
  else ui.showToast(`Clocks now read ${place?.name ?? zoneLongName(zone)}; ${zoneShort(s.places, s.zones.secondary && s.zones.secondary !== 'relative' ? s.zones.secondary : left)} beside it`)
  return true
}

let started = false

/**
 * The app's current zone (the timeline's) changed, by arrival or picked: repeats on "Wherever I am"
 * are planned again on its clock (fixed ones keep their moments; the Android app's alarms follow
 * when the page syncs them) and every layer repaints (formatters and ticks key on the zone).
 */
function followZone() {
  let zone = timelineZone(useSettings.getState().zones)
  useSettings.subscribe(s => {
    const next = timelineZone(s.zones)
    if (next === zone) return
    zone = next
    refreshLocalSeries()
    engine.requestFrame()
  })
}

export function startZoneWatch() {
  if (started) return
  started = true
  followZone()
  checkZone()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkZone() })
  window.addEventListener('focus', () => checkZone())
  const tick = () => { checkZone(); setTimeout(tick, getTunables().zoneWatchSec * 1000) }
  setTimeout(tick, getTunables().zoneWatchSec * 1000)
}
