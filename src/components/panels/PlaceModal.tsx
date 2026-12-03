// "Where are you?" (#9): arriving in a zone with no saved place (services/zoneWatch), a small box
// asks where the phone is, for the sky and sunrise/sunset. Later closes it (no sun times there
// until a place is set in Settings › Places or Sky); it asks once per zone.
import { useUi, ui } from '../../store/ui.ts'
import { settings } from '../../store/settings.ts'
import { placeName } from '../../domain/places.ts'
import { zoneLongName } from '../../domain/zones.ts'
import { LocationFinder } from '../common/LocationFinder.tsx'

export function PlaceModal() {
  const zone = useUi(s => s.placeAsk)
  if (!zone) return null
  const close = () => { settings.markPlaceAsked(zone); ui.askPlace(null) }
  return (
    <div className="place-modal__scrim" onClick={close} data-no-pan>
      <div className="place-modal glow-box" role="dialog" aria-modal="true" aria-labelledby="place-modal-title" onClick={e => e.stopPropagation()}>
        <h3 id="place-modal-title" className="place-modal__title glow-text">You’re on {zoneLongName(zone)} now</h3>
        <p className="place-modal__ask">Where are you, for sunrise and sunset?</p>
        <LocationFinder onChoose={g => {
          settings.setSkyLocation(g)
          close()
          ui.showToast(`Sunrise and sunset for ${placeName(g.name, zone)}`)
        }} />
        <button type="button" className="place-modal__later" onClick={close}>Later <span>(Settings › Places)</span></button>
      </div>
    </div>
  )
}
