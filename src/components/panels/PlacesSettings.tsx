// Settings > Places (#9, docs/prd_world_clock.md): saved places (a name, a zone and where it is,
// for the sky and sun times), the second tick labels (another zone's time, or the distance to
// Now), and whether the Now and Cursor tags show the second time. The timeline reads in the
// phone's zone; arriving in another one makes the zone it left the second labels by itself.
import { settings, useSettings } from '../../store/settings.ts'
import { RELATIVE, placeForZone, withZoneLocation } from '../../domain/places.ts'
import type { Place } from '../../domain/places.ts'
import { formatLatLon } from '../../domain/geocode.ts'
import { offsetMin, phoneZone, zoneCity } from '../../domain/zones.ts'
import { zoneAbbrev } from '../../domain/dst.ts'
import { LocationFinder } from '../common/LocationFinder.tsx'
import { useState } from 'react'

/** "+3h", "−1h 30m", "same time" from `zone` to `other` now. */
function offsetFrom(zone: string, other: string, now: number): string {
  const d = offsetMin(now, other) - offsetMin(now, zone)
  if (d === 0) return 'same time'
  const h = Math.floor(Math.abs(d) / 60)
  const m = Math.abs(d) % 60
  return `${d > 0 ? '+' : '−'}${h ? `${h}h` : ''}${h && m ? ' ' : ''}${m ? `${m}m` : ''}`
}

export function PlacesSettings() {
  const places = useSettings(s => s.places)
  const zones = useSettings(s => s.zones)
  const tags = useSettings(s => s.tagsShowSecondary)
  const [adding, setAdding] = useState(false)
  const [now] = useState(() => Date.now())

  const name = (zone: string) => placeForZone(places, zone)?.name ?? zoneCity(zone)
  const secondaryZones = [
    ...places.map(p => p.zone),
    ...(zones.secondary && zones.secondary !== RELATIVE && !placeForZone(places, zones.secondary) ? [zones.secondary] : []),
  ].filter(z => z !== zones.primary)

  const setShort = (p: Place, short: string) => settings.setPlaces(places.map(x => (x.id === p.id ? { ...x, short: short.slice(0, 4) } : x)))
  const remove = (p: Place) => settings.setPlaces(places.filter(x => x.id !== p.id))

  return (
    <>
      <div className="settings__row">
        <span>Timeline reads</span>
        <span>{name(zones.primary)} <span className="mono">({zoneAbbrev(now, zones.primary)})</span>, the phone’s zone</span>
      </div>
      <label className="settings__row">
        <span>Second labels</span>
        <select value={zones.secondary ?? ''} onChange={e => settings.setSecondaryZone(e.target.value || null)}>
          <option value="">None</option>
          <option value={RELATIVE}>Relative to Now</option>
          {secondaryZones.map(z => <option key={z} value={z}>{name(z)} ({offsetFrom(zones.primary, z, now)})</option>)}
        </select>
      </label>
      <label className="settings__row">
        <span>Second time on the Now and Cursor tags</span>
        <input type="checkbox" checked={tags} onChange={e => settings.setTagsShowSecondary(e.target.checked)} />
      </label>
      <ul className="places-settings__list">
        {places.map(p => (
          <li key={p.id} className="places-settings__place">
            <input
              className="settings__text places-settings__short mono"
              value={p.short}
              maxLength={4}
              aria-label={`Short name for ${p.name}`}
              onChange={e => setShort(p, e.target.value)}
            />
            <span className="places-settings__name">
              {p.name}{p.zone === zones.primary ? ' · here' : ''}
              <span className="places-settings__meta">
                {zoneAbbrev(now, p.zone)} · {offsetFrom(zones.primary, p.zone, now)}
                {p.lat !== undefined && p.lon !== undefined ? ` · ${formatLatLon(p.lat, p.lon)}` : ' · no location'}
              </span>
            </span>
            <button type="button" className="sky-settings__clear" onClick={() => remove(p)} aria-label={`Delete ${p.name}`}>Delete</button>
          </li>
        ))}
      </ul>
      {adding
        ? <LocationFinder autoFocus onChoose={g => { settings.setPlaces(withZoneLocation(places, g.zone ?? phoneZone(), g)); setAdding(false) }} />
        : <button type="button" className="settings__action settings__action--plain glow-box" onClick={() => setAdding(true)}>Add a place</button>}
      <p className="sky-settings__note">The timeline reads in the phone’s zone. When the phone changes zone (it does by itself on arrival), the zone it left becomes the second labels.</p>
    </>
  )
}
