// Settings > Sky (#11): the timeline's sky shading and where its sun is. A location comes from
// typed coordinates, the device's position (asked once), or a zip/city looked up once online;
// it is kept rounded to about a kilometre and the sun is computed on the device from then on.
// The location is the primary zone's place (#9): set here, it is remembered for this zone, and
// arriving in another zone moves the sky to that zone's place (Settings › Places).
import { settings, useSettings } from '../../store/settings.ts'
import type { SkyMode } from '../../store/settings.ts'
import { formatLatLon } from '../../domain/geocode.ts'
import { placeForZone } from '../../domain/places.ts'
import { zoneCity } from '../../domain/zones.ts'
import { LocationFinder } from '../common/LocationFinder.tsx'

export function SkySettings() {
  const mode = useSettings(s => s.sky)
  const style = useSettings(s => s.skyStyle)
  const loc = useSettings(s => s.skyLocation)
  const primary = useSettings(s => s.zones.primary)
  const place = useSettings(s => placeForZone(s.places, s.zones.primary))
  const here = place?.name ?? zoneCity(primary)

  return (
    <>
      <label className="settings__row">
        <span>Shading</span>
        <select value={mode} onChange={e => settings.setSky(e.target.value === 'fixed' || e.target.value === 'off' ? (e.target.value as SkyMode) : 'auto')}>
          <option value="auto">Sun</option>
          <option value="fixed">Fixed 6a–6p</option>
          <option value="off">Off</option>
        </select>
      </label>
      <label className="settings__row">
        <span>Colors</span>
        <select value={style} onChange={e => settings.setSkyStyle(e.target.value === 'rainbow' ? 'rainbow' : 'sky')}>
          <option value="sky">Sky</option>
          <option value="rainbow">Rainbow road</option>
        </select>
      </label>
      <div className="settings__row settings__row--wrap">
        <span>Location <span className="sky-settings__zone">({here} time)</span></span>
        <span className="sky-settings__place">
          {loc ? <>{loc.name || 'Set'} <span className="mono">({formatLatLon(loc.lat, loc.lon)})</span></> : mode === 'auto' ? 'Not set: the sun is drawn 6a–6p until it is' : 'Not set'}
          {loc && <button type="button" className="sky-settings__clear" onClick={() => settings.setSkyLocation(null)}>Clear</button>}
        </span>
      </div>
      <LocationFinder onChoose={p => settings.setSkyLocation(p)} />
      <p className="sky-settings__note">Sunrise and sunset show on the timeline once a location is set; switch each on or off in the Agenda’s <b>Repeats</b> tab.</p>
      <p className="sky-settings__note">A zip or city is looked up once at open-meteo.com; sunrise, sunset and twilight are then worked out on this device, offline.</p>
    </>
  )
}
