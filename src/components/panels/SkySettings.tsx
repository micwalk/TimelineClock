// Settings > Sky (#11): the timeline's sky shading, and where its sun is: the location of the
// place for the timeline's zone (#9; else that zone's city), set in Settings › Places and zones (one control for a place's
// location; arriving in another zone moves the sky to that zone's place). A location comes from
// typed coordinates, the device's position, or a zip/city looked up once online; it is kept
// rounded to about a kilometre and the sun is computed on the device from then on.
import { settings, useSettings } from '../../store/settings.ts'
import type { SkyMode } from '../../store/settings.ts'
import { formatLatLon } from '../../domain/geocode.ts'
import { placeForZone, placeLocation, timelineZone } from '../../domain/places.ts'
import { zoneCity } from '../../domain/zones.ts'

export function SkySettings() {
  const mode = useSettings(s => s.sky)
  const style = useSettings(s => s.skyStyle)
  const loc = useSettings(s => s.skyLocation)
  const zone = useSettings(s => timelineZone(s.zones))
  const place = useSettings(s => placeForZone(s.places, timelineZone(s.zones)))
  const here = place?.name ?? zoneCity(zone)
  const ownPlace = !!placeLocation(place)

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
          {loc ? <>{loc.name || 'Set'} <span className="mono">({formatLatLon(loc.lat, loc.lon)})</span>{!ownPlace && <span className="sky-settings__zone"> · the zone’s city</span>}</> : mode === 'auto' ? 'Not set: the sun is drawn 6a–6p until it is' : 'Not set'}
          <button type="button" className="sky-settings__clear" onClick={() => document.querySelector('[data-settings="places"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>{ownPlace ? 'Change' : 'Set'} in Places</button>
        </span>
      </div>
    </>
  )
}

/** Settings › Sky's (?): what the location is for, and the one lookup online. */
export function SkyHelp() {
  return (
    <>
      The sky follows the sun at the location of the timeline’s zone (its place in Places and zones, else the zone’s city). Sunrise and sunset show as chips too; switch each on or off in the Agenda’s <b>Groups</b> tab. A zip or city is looked up once at open-meteo.com; sunrise, sunset and twilight are then worked out on this device, offline.
    </>
  )
}
