// Settings > Places and zones (#9, docs/prd_world_clock.md): which zone the timeline reads in (the
// phone's by default, following it; or one picked), the second tick labels (another zone's time,
// or the distance to Now), whether the Now and Cursor tags show the second time, and the saved
// places: a name, a zone and where it is. This is the one place a location is set: the sky and
// sun times take the location of the place for the phone's zone (Settings › Sky shows it). The
// phone's zone always has a row, so its location is set here like any place's.
import { useState } from 'react'
import { MapPinIcon, TrashIcon } from '@heroicons/react/20/solid'
import { settings, useSettings } from '../../store/settings.ts'
import { RELATIVE, placeForZone, timelineZone, withZoneLocation } from '../../domain/places.ts'
import type { Place } from '../../domain/places.ts'
import { IconButton } from '../common/IconButton.tsx'
import { offsetMin, zoneCity } from '../../domain/zones.ts'
import { zoneAbbrev } from '../../domain/dst.ts'
import { formatLatLon } from '../../domain/geocode.ts'
import { LocationFinder } from '../common/LocationFinder.tsx'

/** "+3h", "−1h 30m", "same time" from `zone` to `other` now. */
function offsetFrom(zone: string, other: string, now: number): string {
  const d = offsetMin(now, other) - offsetMin(now, zone)
  if (d === 0) return 'same time'
  const h = Math.floor(Math.abs(d) / 60)
  const m = Math.abs(d) % 60
  return `${d > 0 ? '+' : '−'}${h ? `${h}h` : ''}${h && m ? ' ' : ''}${m ? `${m}m` : ''}`
}

/** A row: a saved place, or the phone's zone before it has one. */
interface Row { zone: string; place: Place | undefined }

export function PlacesSettings() {
  const places = useSettings(s => s.places)
  const zones = useSettings(s => s.zones)
  const tags = useSettings(s => s.tagsShowSecondary)
  /** The zone whose location is being looked up, or 'new' for a new place. */
  const [finding, setFinding] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  const reads = timelineZone(zones)

  const name = (zone: string) => placeForZone(places, zone)?.name ?? zoneCity(zone)
  const zoneChoices: string[] = []
  const add = (z: string | null | undefined) => { if (z && z !== RELATIVE && !zoneChoices.includes(z)) zoneChoices.push(z) }
  add(zones.primary)
  for (const p of places) add(p.zone)
  add(zones.secondary)
  add(zones.view)

  const rows: Row[] = [
    ...(placeForZone(places, zones.primary) ? [] : [{ zone: zones.primary, place: undefined }]),
    ...places.map(p => ({ zone: p.zone, place: p })),
  ]

  const setShort = (p: Place, short: string) => settings.setPlaces(places.map(x => (x.id === p.id ? { ...x, short: short.slice(0, 4) } : x)))
  const remove = (p: Place) => settings.setPlaces(places.filter(x => x.id !== p.id))

  return (
    <>
      <label className="settings__row">
        <span>Timeline reads</span>
        <select value={reads} onChange={e => settings.setTimelineZone(e.target.value)}>
          {zoneChoices.map(z => <option key={z} value={z}>{z === zones.primary ? `The phone’s zone (${name(z)})` : `${name(z)} (${offsetFrom(zones.primary, z, now)})`}</option>)}
        </select>
      </label>
      <label className="settings__row">
        <span>Second labels</span>
        <select value={zones.secondary ?? ''} onChange={e => settings.setSecondaryZone(e.target.value || null)}>
          <option value="">None</option>
          <option value={RELATIVE}>Relative to Now</option>
          {zoneChoices.filter(z => z !== reads).map(z => <option key={z} value={z}>{name(z)} ({offsetFrom(reads, z, now)})</option>)}
        </select>
      </label>
      <label className="settings__row">
        <span>Second time on the Now and Cursor tags</span>
        <input type="checkbox" checked={tags} onChange={e => settings.setTagsShowSecondary(e.target.checked)} />
      </label>
      <ul className="places-settings__list">
        {rows.map(({ zone, place: p }) => {
          const here = zone === zones.primary
          const located = p?.lat !== undefined && p.lon !== undefined
          return (
            <li key={p?.id ?? `zone:${zone}`} className="places-settings__item">
              <div className="places-settings__place">
                {p
                  ? <input className="places-settings__short mono glow-box" value={p.short} maxLength={4} aria-label={`Short name for ${p.name}`} title="Short name, for labels" onChange={e => setShort(p, e.target.value)} />
                  : <span className="places-settings__short places-settings__short--none mono" aria-hidden>{zoneCity(zone).slice(0, 3)}</span>}
                <span className="places-settings__name">
                  <span className="places-settings__title">{p?.name ?? zoneCity(zone)}{here && <span className="places-settings__here">here</span>}</span>
                  <span className="places-settings__meta">
                    {zoneAbbrev(now, zone)}{zone !== reads ? ` · ${offsetFrom(reads, zone, now)}` : ''} · {located ? formatLatLon(p.lat ?? 0, p.lon ?? 0) : here ? 'no location: the sun is drawn 6a–6p' : 'no location'}
                  </span>
                </span>
                <span className="places-settings__tools">
                  <IconButton icon={MapPinIcon} label={located ? `Change where ${p?.name ?? zoneCity(zone)} is` : `Set where ${p?.name ?? zoneCity(zone)} is`} bare pressed={finding === zone} onClick={() => setFinding(f => (f === zone ? null : zone))} />
                  {p && <IconButton icon={TrashIcon} label={`Delete ${p.name}`} color="var(--c-danger)" bare onClick={() => remove(p)} />}
                </span>
              </div>
              {finding === zone && (
                <LocationFinder autoFocus onChoose={g => { settings.setPlaces(withZoneLocation(places, zone, g)); setFinding(null) }} />
              )}
            </li>
          )
        })}
      </ul>
      {finding === 'new'
        ? <LocationFinder autoFocus onChoose={g => { settings.setPlaces(withZoneLocation(places, g.zone ?? zones.primary, g)); setFinding(null) }} />
        : <button type="button" className="settings__action settings__action--plain glow-box" onClick={() => setFinding('new')}>Add a place</button>}
      <p className="sky-settings__note">Where a place is (a zip, a city or coordinates) gives the sky and sunrise and sunset there. The timeline reads in the phone’s zone unless you pick one; when the phone changes zone (it does by itself on arrival), the zone it left becomes the second labels.</p>
    </>
  )
}
