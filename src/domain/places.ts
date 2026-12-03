// Places and the zones the timeline reads in (#9, docs/prd_world_clock.md). Pure.
//
// A place is a name and a zone, with coordinates for its sky and sun times. The timeline's primary
// zone is the phone's: when the phone changes zone (Android does on arrival), the zone it was in
// becomes the secondary, shown as second tick labels, and the sky moves to the new zone's place
// (none saved yet: no sun times until one is set, never the old place's sun).
import { isValidZone, shortPlaceName, zoneCity } from './zones.ts'

/** Where the sun is computed for; coordinates rounded to two places (about a kilometre). */
export interface SkyLocation {
  lat: number
  lon: number
  /** What the user looked up or picked ("94103, San Francisco, US"), shown in Settings. */
  name: string
}

/** A location from untrusted JSON, or null. */
export function sanitizeSkyLocation(raw: unknown): SkyLocation | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const { lat, lon } = r
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const round = (v: number) => Math.round(v * 100) / 100
  return { lat: round(lat), lon: round(lon), name: typeof r.name === 'string' ? r.name.slice(0, 80) : '' }
}

export interface Place {
  id: string
  /** "New York". */
  name: string
  /** What labels say: "NY". */
  short: string
  /** IANA zone. */
  zone: string
  /** For the sky and sun times; absent: none. */
  lat?: number
  lon?: number
}

/** Second labels: another zone's time, or the distance to Now. */
export const RELATIVE = 'relative'

export interface ZoneSettings {
  /** The phone's zone when last seen (a different one now means the phone moved). */
  primary: string
  /** The second labels: an IANA zone, RELATIVE, or none. */
  secondary: string | null
  /** The zone the timeline reads in, when the user picked one other than the phone's. */
  view?: string
}

const SHORT_MAX = 4

const newPlaceId = () => `p_${Math.random().toString(36).slice(2, 10)}`

/** A place from untrusted JSON, or null. */
function sanitizePlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id || !isValidZone(r.zone)) return null
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : zoneCity(r.zone)
  const short = typeof r.short === 'string' && r.short.trim() ? r.short.trim().slice(0, SHORT_MAX) : shortPlaceName(name).slice(0, SHORT_MAX)
  const loc = sanitizeSkyLocation(r)
  return { id: r.id, name, short, zone: r.zone, ...(loc ? { lat: loc.lat, lon: loc.lon } : {}) }
}

/** The well-formed places in untrusted JSON, one per zone (the first kept). */
export function sanitizePlaces(raw: unknown): Place[] {
  if (!Array.isArray(raw)) return []
  const zones = new Set<string>()
  const ids = new Set<string>()
  return raw.flatMap(x => {
    const p = sanitizePlace(x)
    if (!p || zones.has(p.zone) || ids.has(p.id)) return []
    zones.add(p.zone)
    ids.add(p.id)
    return [p]
  })
}

/** Zone settings from untrusted JSON; a missing primary is the phone's zone now (nothing moved). */
export function sanitizeZones(raw: unknown, phone: string): ZoneSettings {
  const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const primary = isValidZone(r.primary) ? r.primary : phone
  const secondary = r.secondary === RELATIVE || isValidZone(r.secondary) ? r.secondary as string : null
  return isValidZone(r.view) && r.view !== primary ? { primary, secondary, view: r.view } : { primary, secondary }
}

/** The zone the timeline reads in: the one picked, else the phone's. */
export const timelineZone = (zones: ZoneSettings): string => zones.view ?? zones.primary

/**
 * The timeline reads in `zone` (the phone's zone: back to following the phone). When the second
 * labels were that zone, they take the one the timeline read in, so the two trade places.
 */
export function chooseTimelineZone(zones: ZoneSettings, zone: string): ZoneSettings {
  const was = timelineZone(zones)
  if (zone === was) return zones
  const secondary = zones.secondary === zone ? was : zones.secondary
  return zone === zones.primary ? { primary: zones.primary, secondary } : { primary: zones.primary, secondary, view: zone }
}

/** The zone pill's tap: the second labels' zone and the timeline's trade places. */
export function swapZones(zones: ZoneSettings): ZoneSettings {
  const second = zones.secondary
  if (!second || second === RELATIVE) return zones
  return chooseTimelineZone(zones, second)
}

/** The saved place for a zone, if any. */
export const placeForZone = (places: readonly Place[], zone: string): Place | undefined => places.find(p => p.zone === zone)

/** A place's sky location (its coordinates), or null. */
export const placeLocation = (p: Place | undefined): SkyLocation | null =>
  p && p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon, name: p.name } : null

/** A place's name from a location's: its first part ("New York" of "New York, New York, US"), or the zone's city for coordinates or "My location". */
export function placeName(locName: string, zone: string): string {
  const first = locName.split(',')[0].trim()
  return first && !/°|^my location$/i.test(first) ? first : zoneCity(zone)
}

/**
 * The places with `zone`'s place set to `loc` (made if missing, named for `loc` or the zone's
 * city), or with its coordinates dropped when `loc` is null.
 */
export function withZoneLocation(places: readonly Place[], zone: string, loc: SkyLocation | null, id: () => string = newPlaceId): Place[] {
  const at = places.findIndex(p => p.zone === zone)
  if (at < 0) {
    if (!loc) return [...places]
    const name = placeName(loc.name, zone)
    return [...places, { id: id(), name, short: shortPlaceName(name).slice(0, SHORT_MAX), zone, lat: loc.lat, lon: loc.lon }]
  }
  const { lat: _lat, lon: _lon, ...rest } = places[at]
  void _lat
  void _lon
  const next: Place = loc ? { ...rest, lat: loc.lat, lon: loc.lon } : rest
  return places.map((p, k) => (k === at ? next : p))
}

/** Renames a place (its short name follows unless given). */
export function renamePlace(places: readonly Place[], placeId: string, name: string, short?: string): Place[] {
  const n = name.trim().slice(0, 80)
  if (!n) return [...places]
  return places.map(p => (p.id === placeId ? { ...p, name: n, short: (short?.trim() || shortPlaceName(n)).slice(0, SHORT_MAX) } : p))
}

/**
 * The phone moved from `zones.primary` to `phone`: the new zone is primary and the one it left is
 * the secondary (replacing whatever was; arriving means "show where I was"). Unchanged when the
 * zone is the same.
 */
export function arrive(zones: ZoneSettings, phone: string): ZoneSettings {
  if (zones.primary === phone) return zones
  // A zone picked to read in stays picked; the phone's new zone goes beside it. Arriving in the
  // picked zone, the timeline follows the phone again.
  if (zones.view && zones.view !== phone) return { primary: phone, secondary: phone, view: zones.view }
  if (zones.view) return { primary: phone, secondary: zones.secondary === phone ? zones.primary : zones.secondary }
  return { primary: phone, secondary: zones.primary }
}

/** What labels call a zone: its place's short name, else its city's ("NY" for America/New_York). */
export function zoneShort(places: readonly Place[], zone: string): string {
  return placeForZone(places, zone)?.short || shortPlaceName(zoneCity(zone)).slice(0, SHORT_MAX)
}
