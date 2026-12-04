// Settings > Places and zones (#9, docs/prd_world_clock.md): the saved places, each a name, a zone
// and where it is, with a Primary button: the timeline reads in its zone (the phone's row: back to
// following the phone; owner 2026-12-03, a button per place, not a drop-down). Several may share a
// zone: the one used last, else added last, is in use; "Use" picks another. Then the second tick
// labels (another zone's time, or the distance to Now) and whether the Now and Cursor tags show
// the second time. This is the one place a location is set: the sky and sun times take the
// location of the place for the timeline's zone, else that zone's city (Settings › Sky shows it).
// The phone's zone always has a row, so its location is set here like any place's.
import { useState } from 'react'
import { MapPinIcon, TrashIcon } from '@heroicons/react/20/solid'
import { settings, useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import { RELATIVE, addPlace, pickPlace, placeForZone, placesInZone, setPlaceLocation, timelineZone, zoneChoices, zoneDefaultLocation, zoneShort } from '../../domain/places.ts'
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
  const choices = zoneChoices(zones, places)

  // The phone's zone always has a row, and so does a picked zone with no place, so the Primary one always shows.
  const placeless = [zones.primary, ...(zones.view && zones.view !== zones.primary ? [zones.view] : [])].filter(z => !placeForZone(places, z))
  const rows: Row[] = [
    ...placeless.map(zone => ({ zone, place: undefined })),
    ...places.map(p => ({ zone: p.zone, place: p })),
  ]

  const setShort = (p: Place, short: string) => settings.setPlaces(places.map(x => (x.id === p.id ? { ...x, short: short.slice(0, 4) } : x)))
  /** The timeline reads in this row's zone, with this place as the zone's. */
  // A new timeline zone remounts the app (ZonedApp), Settings with it: ask for it open here again.
  const keepOpen = (change: () => void) => {
    const before = timelineZone(useSettings.getState().zones)
    change()
    if (timelineZone(useSettings.getState().zones) !== before) ui.openSettings('places', document.querySelector('.settings__panel')?.scrollTop ?? null)
  }
  const makePrimary = (zone: string, p: Place | undefined) => keepOpen(() => {
    if (p && placeForZone(places, zone)?.id !== p.id) settings.setPlaces(pickPlace(places, p.id, Date.now()))
    settings.setTimelineZone(zone)
  })

  return (
    <>
      <ul className="places-settings__list">
        {rows.map(({ zone, place: p }) => {
          const key = p?.id ?? `zone:${zone}`
          const located = p?.lat !== undefined && p.lon !== undefined
          const siblings = placesInZone(places, zone).length
          const inUse = !p || placeForZone(places, zone)?.id === p.id
          const label = p?.name ?? zoneCity(zone)
          const city = zoneDefaultLocation(zone)?.name
          // The zone's place: "here" on the phone's zone; "in use" among several in a zone.
          const badge = inUse && zone === zones.primary ? 'here' : inUse && siblings > 1 ? 'in use' : null
          const primary = inUse && zone === reads
          return (
            <li key={key} className="places-settings__item">
              <div className="places-settings__place">
                {p
                  ? <input className="places-settings__short mono glow-box" value={p.short} maxLength={4} aria-label={`Short name for ${p.name}`} title="Short name, for labels" onChange={e => setShort(p, e.target.value)} />
                  : <span className="places-settings__short places-settings__short--none mono" aria-hidden>{zoneShort(places, zone)}</span>}
                <span className="places-settings__name">
                  <span className="places-settings__title">
                    {label}
                    {badge && <span className="places-settings__here">{badge}</span>}
                    {!inUse && p && <button type="button" className="places-settings__use" title={`Sunrise and sunset for ${p.name} while on ${zoneAbbrev(now, zone)}`} onClick={() => settings.setPlaces(pickPlace(places, p.id, Date.now()))}>Use</button>}
                  </span>
                  <span className="places-settings__meta">
                    {zoneAbbrev(now, zone)}{zone !== reads ? ` · ${offsetFrom(reads, zone, now)}` : ''} · {located ? formatLatLon(p.lat ?? 0, p.lon ?? 0) : city ? `no location: ${city}’s sun` : 'no location'}
                  </span>
                </span>
                <span className="places-settings__tools">
                  <button type="button" className={`places-settings__primary${primary ? ' is-on' : ''}`} aria-pressed={primary}
                    title={zone === zones.primary ? 'The timeline reads in the phone’s zone (and follows it)' : `The timeline reads in ${label}’s zone`}
                    onClick={() => makePrimary(zone, p)}>Primary</button>
                  <IconButton icon={MapPinIcon} label={located ? `Change where ${label} is` : `Set where ${label} is`} bare pressed={finding === key} onClick={() => setFinding(f => (f === key ? null : key))} />
                  {p && <IconButton icon={TrashIcon} label={`Delete ${p.name}`} color="var(--c-danger)" bare onClick={() => keepOpen(() => settings.removePlace(p.id))} />}
                </span>
              </div>
              {finding === key && (
                <LocationFinder autoFocus onChoose={g => { settings.setPlaces(p ? setPlaceLocation(places, p.id, g) : addPlace(places, zone, g, Date.now())); setFinding(null) }} />
              )}
            </li>
          )
        })}
      </ul>
      {finding === 'new'
        ? <LocationFinder autoFocus onChoose={g => { settings.setPlaces(addPlace(places, g.zone ?? zones.primary, g, Date.now())); setFinding(null) }} />
        : <button type="button" className="settings__action settings__action--plain glow-box" onClick={() => setFinding('new')}>Add a place</button>}
      <label className="settings__row">
        <span>Second labels</span>
        <select value={zones.secondary ?? ''} onChange={e => settings.setSecondaryZone(e.target.value || null)}>
          <option value="">None</option>
          <option value={RELATIVE}>Relative to Now</option>
          {choices.filter(z => z !== reads).map(z => <option key={z} value={z}>{name(z)} ({offsetFrom(reads, z, now)})</option>)}
        </select>
      </label>
      <label className="settings__row">
        <span>Second time on the Now and Cursor tags</span>
        <input type="checkbox" checked={tags} onChange={e => settings.setTagsShowSecondary(e.target.checked)} />
      </label>
      <p className="sky-settings__note">The timeline reads in the Primary zone; its place gives the sky and sunrise and sunset.</p>
    </>
  )
}

/** Settings › Places and zones' (?): the longer story. */
export function PlacesHelp() {
  return (
    <>
      Each place has a zone and a location (a zip, a city or coordinates). <b>Primary</b> picks the zone the timeline reads in, which is the app’s current zone everywhere: today, typed times, Wherever-I-am repeats, sunrise and sunset. The phone’s row follows the phone. When the phone changes zone (it does on arrival), the timeline follows it and the zone it read in becomes the second labels. Of several places in one zone, the one you used last is in use; arriving there asks which. A zone with no place uses its city’s sun. Deleting the last place of a zone in use stops using that zone.
    </>
  )
}
