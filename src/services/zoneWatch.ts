// Notices the phone changing time zone (#9, docs/prd_world_clock.md): Android changes it by itself
// on arrival. Checked on start, on coming back to the app and every `zoneWatchSec`. On a change:
// the new zone is primary and the one left the second labels (settings.arrive); repeats on local
// time are planned again (fixed ones keep their moments); every layer repaints (formatters and
// ticks key on the phone's zone); then a toast, or the "where are you?" box when the new zone has
// no saved place to take the sky and sun times from.
import { placeForZone, placeLocation, zoneShort } from '../domain/places.ts'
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
  if (!placeLocation(place) && !s.placeAsked.includes(zone)) ui.askPlace(zone)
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
