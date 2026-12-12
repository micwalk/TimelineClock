// Places and the zones the timeline reads in (#9, docs/prd_world_clock.md). Pure.
//
// A place is a name and a zone, with coordinates for its sky and sun times. Several may share a
// zone (Seattle and Los Angeles): the zone's place is the one used last, else the one added last
// (`placeForZone`). The timeline's primary zone is the phone's unless one is picked: when the
// phone changes zone (Android does on arrival), the zone it was in becomes the secondary, shown
// as second tick labels. The sky and sun times are for the timeline zone's place; a zone with no
// place of its own takes its city's (tzdb's coordinates, `zoneDefaultLocation`) until you say
// where you are, never the old place's sun.
import { ZONE_COORDS, ZONE_LINKS } from '../config/zoneCoords.ts'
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
  /** When it was added and last picked as where you are (ms): the zone's place is the latest. */
  addedAt?: number
  usedAt?: number
}

/**
 * Relative to Now: as the second labels, each tick's distance to Now; as what the timeline reads
 * (`view`, #50, prototype), the ticks themselves are offsets from Now ("+30m"), Now stands still
 * and times flow past.
 */
export const RELATIVE = 'relative'

export interface ZoneSettings {
  /** The phone's zone when last seen (a different one now means the phone moved). */
  primary: string
  /** The second labels: an IANA zone, RELATIVE, or none. */
  secondary: string | null
  /**
   * What the timeline reads, when the user picked other than the phone's zone: a zone, or
   * RELATIVE (offsets from Now, #50).
   */
  view?: string
  /**
   * Reading RELATIVE, the zone underneath it, when not the phone's: the zone read before Relative
   * was picked. Everything that needs a clock (today, typed times, local repeats, the sun, the
   * context header, the tags' clock line) reads in it (`timelineZone`).
   */
  under?: string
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
  const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)
  const addedAt = time(r.addedAt)
  const usedAt = time(r.usedAt)
  return { id: r.id, name, short, zone: r.zone, ...(loc ? { lat: loc.lat, lon: loc.lon } : {}), ...(addedAt ? { addedAt } : {}), ...(usedAt ? { usedAt } : {}) }
}

/** The well-formed places in untrusted JSON (several may share a zone). */
export function sanitizePlaces(raw: unknown): Place[] {
  if (!Array.isArray(raw)) return []
  const ids = new Set<string>()
  return raw.flatMap(x => {
    const p = sanitizePlace(x)
    if (!p || ids.has(p.id)) return []
    ids.add(p.id)
    return [p]
  })
}

/** Zone settings from untrusted JSON; a missing primary is the phone's zone now (nothing moved). */
export function sanitizeZones(raw: unknown, phone: string): ZoneSettings {
  const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const primary = isValidZone(r.primary) ? r.primary : phone
  const secondary = r.secondary === RELATIVE || isValidZone(r.secondary) ? r.secondary as string : null
  if (r.view === RELATIVE) {
    return isValidZone(r.under) && r.under !== primary ? { primary, secondary, view: RELATIVE, under: r.under } : { primary, secondary, view: RELATIVE }
  }
  return isValidZone(r.view) && r.view !== primary ? { primary, secondary, view: r.view } : { primary, secondary }
}

/** What the timeline reads: a zone or RELATIVE (the one picked, else the phone's zone). */
export const timelineReading = (zones: ZoneSettings): string => zones.view ?? zones.primary

/** The timeline reads relative to Now (#50). */
export const readsRelative = (zones: ZoneSettings): boolean => zones.view === RELATIVE

/**
 * The zone the timeline's clock reads in: the one picked, else the phone's. Reading relative to
 * Now, the zone underneath (`under`, else the phone's).
 */
export const timelineZone = (zones: ZoneSettings): string =>
  zones.view === RELATIVE ? zones.under ?? zones.primary : zones.view ?? zones.primary

/** The zone for domain/zones setViewZone: the timeline's clock zone, null when it is the phone's. */
export function viewZoneOf(zones: ZoneSettings): string | null {
  const z = timelineZone(zones)
  return z === zones.primary ? null : z
}

/**
 * The timeline reads in `zone` (the phone's zone: back to following the phone). When the second
 * labels were that zone, they take the one the timeline read in, so the two trade places.
 */
export function chooseTimelineZone(zones: ZoneSettings, zone: string): ZoneSettings {
  const was = timelineReading(zones)
  if (zone === was) return zones
  const primary = zones.primary
  if (zone === RELATIVE) {
    // The clock goes beside the offsets (unless the second labels already read another zone), and
    // the zone read until now stays underneath.
    const real = timelineZone(zones)
    const secondary = !zones.secondary || zones.secondary === RELATIVE ? real : zones.secondary
    return real === primary ? { primary, secondary, view: RELATIVE } : { primary, secondary, view: RELATIVE, under: real }
  }
  const secondary = zones.secondary === zone ? was : zones.secondary
  return zone === primary ? { primary, secondary } : { primary, secondary, view: zone }
}

/** The zone pill's tap: the second labels' zone and the timeline's trade places. */
export function swapZones(zones: ZoneSettings): ZoneSettings {
  const second = zones.secondary
  if (!second) return zones
  return chooseTimelineZone(zones, second)
}

/**
 * Every zone worth offering, once each: the timeline's first, then the second labels', the
 * phone's, the saved places', any picked one (for the pill's menu, Settings and the time entry).
 */
export function zoneChoices(zones: ZoneSettings, places: readonly Place[]): string[] {
  const out: string[] = []
  const add = (z: string | null | undefined) => { if (z && z !== RELATIVE && !out.includes(z)) out.push(z) }
  add(timelineZone(zones))
  add(zones.secondary)
  add(zones.primary)
  for (const p of places) add(p.zone)
  return out
}

/** The places in `zone`, in the order saved. */
export const placesInZone = (places: readonly Place[], zone: string): Place[] => places.filter(p => p.zone === zone)

/** How recently a place was picked or added: the zone's place is the highest (ties: the first). */
const recency = (p: Place) => Math.max(p.usedAt ?? 0, p.addedAt ?? 0)

/** The zone's place, if any: of several, the one used last, else the one added last. */
export function placeForZone(places: readonly Place[], zone: string): Place | undefined {
  let best: Place | undefined
  for (const p of places) if (p.zone === zone && (!best || recency(p) > recency(best))) best = p
  return best
}

/** Picks `placeId` as where you are in its zone (it becomes the zone's place). */
export const pickPlace = (places: readonly Place[], placeId: string, now: number): Place[] =>
  places.map(p => (p.id === placeId ? { ...p, usedAt: now } : p))

/** A new place at `loc` in `zone` (named for `loc`, or the zone's city); the zone's place from now on. */
export function addPlace(places: readonly Place[], zone: string, loc: SkyLocation, now: number, id: () => string = newPlaceId): Place[] {
  const name = placeName(loc.name, zone)
  return [...places, { id: id(), name, short: shortPlaceName(name).slice(0, SHORT_MAX), zone, lat: loc.lat, lon: loc.lon, addedAt: now }]
}

/**
 * Deletes a place. When it was the last of its zone and that zone is in use, the zone goes with it
 * (owner 2026-12-03: deleting the place shown left the timeline reading a zone with no row to see
 * or change it): the timeline goes back to the phone's zone, the second labels to none. The
 * phone's own zone stays (it always has its row).
 */
export function removePlace(places: readonly Place[], zones: ZoneSettings, placeId: string): { places: Place[]; zones: ZoneSettings } {
  const gone = places.find(p => p.id === placeId)
  const rest = places.filter(p => p.id !== placeId)
  if (!gone || rest.some(p => p.zone === gone.zone) || gone.zone === zones.primary) return { places: rest, zones }
  const secondary = zones.secondary === gone.zone ? null : zones.secondary
  // Back on the phone's zone, second labels that were the phone's would say the same: none.
  const next: ZoneSettings = zones.view === gone.zone ? { primary: zones.primary, secondary: secondary === zones.primary ? null : secondary } : { ...zones, secondary }
  return { places: rest, zones: next }
}

/** One place's coordinates set to `loc`. */
export const setPlaceLocation = (places: readonly Place[], placeId: string, loc: SkyLocation): Place[] =>
  places.map(p => (p.id === placeId ? { ...p, lat: loc.lat, lon: loc.lon } : p))

let coords: Map<string, [number, number]> | null = null
let links: Map<string, string> | null = null

/**
 * Where a zone's city is (tzdb, about a kilometre): the sky and sun times for a zone with no place
 * of its own. Null for zones with no city ("UTC", "Etc/GMT+5").
 */
export function zoneDefaultLocation(zone: string): SkyLocation | null {
  if (!coords || !links) {
    coords = new Map(ZONE_COORDS.split('|').map(e => { const [z, a, b] = e.split(' '); return [z, [Number(a), Number(b)]] }))
    links = new Map(ZONE_LINKS.split('|').map(e => e.split(' ') as [string, string]))
  }
  const c = coords.get(zone) ?? coords.get(links.get(zone) ?? '')
  return c ? { lat: c[0], lon: c[1], name: zoneCity(links.get(zone) ?? zone) } : null
}

/** The sky's location for `zone`: its place's, else its city's. */
export const zoneSkyLocation = (places: readonly Place[], zone: string): SkyLocation | null =>
  placeLocation(placeForZone(places, zone)) ?? zoneDefaultLocation(zone)

/** A place's sky location (its coordinates), or null. */
export const placeLocation = (p: Place | undefined): SkyLocation | null =>
  p && p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon, name: p.name } : null

/** A place's name from a location's: its first part ("New York" of "New York, New York, US"), or the zone's city for coordinates or "My location". */
export function placeName(locName: string, zone: string): string {
  const first = locName.split(',')[0].trim()
  return first && !/°|^my location$/i.test(first) ? first : zoneCity(zone)
}

/**
 * The places with `zone`'s place (`placeForZone`) set to `loc` (made if missing, named for `loc`
 * or the zone's city), or with its coordinates dropped when `loc` is null.
 */
export function withZoneLocation(places: readonly Place[], zone: string, loc: SkyLocation | null, id: () => string = newPlaceId): Place[] {
  const current = placeForZone(places, zone)
  const at = current ? places.indexOf(current) : -1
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
 * The phone moved from `zones.primary` to `phone`: the timeline reads in the new zone (a zone
 * picked before is let go: moving is when the phone's zone sets the app's again) and the zone
 * the timeline read in becomes the secondary (replacing whatever was; arriving means "show where
 * I was"). Arriving in the zone it already read in, the second labels keep the zone left.
 * Unchanged when the phone's zone is the same.
 */
export function arrive(zones: ZoneSettings, phone: string): ZoneSettings {
  if (zones.primary === phone) return zones
  const was = timelineZone(zones)
  const secondary = was === phone ? zones.primary : was
  // Reading relative to Now goes on, over the new zone (the one left goes beside it).
  return readsRelative(zones) ? { primary: phone, secondary, view: RELATIVE } : { primary: phone, secondary }
}

/** Close enough to be the same place: coordinates are kept to two places. */
const samePoint = (a: { lat: number; lon: number }, b: { lat?: number; lon?: number }) =>
  b.lat !== undefined && b.lon !== undefined && Math.abs(a.lat - b.lat) < 0.011 && Math.abs(a.lon - b.lon) < 0.011

/**
 * Whose sun a sunrise or sunset is, for its chip ("LA"): the saved place at its coordinates (its
 * short name), else the name it was made with, else the zone city there; null when unknown.
 */
export function sunPlaceShort(anchor: { lat: number; lon: number; place?: string }, places: readonly Place[]): string | null {
  const saved = places.find(p => samePoint(anchor, p))
  if (saved) return saved.short
  if (anchor.place) return shortPlaceName(placeName(anchor.place, 'UTC')).slice(0, SHORT_MAX) || null
  return null
}

/** What labels call a zone: its place's short name, else its city's ("NY" for America/New_York). */
export function zoneShort(places: readonly Place[], zone: string): string {
  return placeForZone(places, zone)?.short || shortPlaceName(zoneCity(zone)).slice(0, SHORT_MAX)
}
