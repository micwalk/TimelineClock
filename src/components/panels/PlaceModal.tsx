// "Where are you?" (#9): on arriving in another zone (services/zoneWatch) a small box asks where the
// phone is, for the sky and sunrise/sunset:
// - With several places in the zone (Seattle and Los Angeles): which one, the one used last (else
//   added last) first and taken if you just close it; or somewhere else (a new place).
// - With none (or one without a location): where; until you say, the zone's city stands in (its
//   tzdb coordinates), so the sun is there at once. Asked once per zone.
// Closing keeps the default; Settings › Places and zones changes it later.
import { useUi, ui } from '../../store/ui.ts'
import { settings, useSettings } from '../../store/settings.ts'
import { addPlace, pickPlace, placeForZone, placeLocation, placeName, placesInZone, setPlaceLocation, zoneDefaultLocation } from '../../domain/places.ts'
import { zoneCity, zoneLongName } from '../../domain/zones.ts'
import { LocationFinder } from '../common/LocationFinder.tsx'
import type { GeoPlace } from '../../domain/geocode.ts'

export function PlaceModal() {
  const zone = useUi(s => s.placeAsk)
  const places = useSettings(s => s.places)
  if (!zone) return null
  const close = () => { settings.markPlaceAsked(zone); ui.askPlace(null) }
  const inZone = placesInZone(places, zone)
  const current = placeForZone(places, zone)
  const several = inZone.length > 1
  const fallback = placeLocation(current) ? current?.name : zoneDefaultLocation(zone)?.name ?? zoneCity(zone)

  const choose = (placeId: string, name: string) => {
    settings.setPlaces(pickPlace(places, placeId, Date.now()))
    close()
    ui.showToast(`Sunrise and sunset for ${name}`)
  }
  const found = (g: GeoPlace) => {
    // A lone place without a location takes this one; else it is a new place, the zone's from now on.
    const lone = !several && current && !placeLocation(current)
    settings.setPlaces(lone ? setPlaceLocation(places, current.id, g) : addPlace(places, zone, g, Date.now()))
    close()
    ui.showToast(`Sunrise and sunset for ${lone ? current.name : placeName(g.name, zone)}`)
  }

  return (
    <div className="place-modal__scrim" onClick={close} data-no-pan>
      <div className="place-modal glow-box" role="dialog" aria-modal="true" aria-labelledby="place-modal-title" onClick={e => e.stopPropagation()}>
        <h3 id="place-modal-title" className="place-modal__title glow-text">You’re on {zoneLongName(zone)} now</h3>
        {several
          ? (
            <>
              <p className="place-modal__ask">Which place are you in, for sunrise and sunset?</p>
              <div className="place-modal__choices" role="group" aria-label="Places">
                {inZone.map(p => (
                  <button key={p.id} type="button" className={`place-modal__choice glow-box${p.id === current?.id ? ' is-on' : ''}`} aria-pressed={p.id === current?.id} onClick={() => choose(p.id, p.name)}>
                    {p.name}
                  </button>
                ))}
              </div>
              <p className="place-modal__ask place-modal__ask--small">Somewhere else:</p>
            </>
          )
          : <p className="place-modal__ask">Where are you, for sunrise and sunset? {fallback && <span className="place-modal__for-now">Using {fallback} for now.</span>}</p>}
        <LocationFinder onChoose={found} />
        <button type="button" className="place-modal__later" onClick={close}>{fallback ? `Keep ${fallback}` : 'Later'} <span>(Settings › Places)</span></button>
      </div>
    </div>
  )
}
