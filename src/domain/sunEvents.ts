// Sunrise and sunset as instants (#11). On the timeline they are computed for the days on screen
// (virtual, like a repeat's far occurrences): "Sunrise" and "Sunset" chips that are never stored
// unless tapped. Tapped, one becomes an ordinary instant that remembers it is a sunset (`sun`), so
// an alarm on it rings relative to sunset, its ⟳ tool repeats it at each day's sunset (a series
// with the same `sun` anchor: domain/series occurrenceTs), and so on. An instant that is moved off
// its sunset is simply an instant again (isAtSun).
import type { InstantRecord } from './entities.ts'
import type { GeoPoint, SunEvent } from './sun.ts'
import { SUN_EVENTS, sunEventName, sunEventNear, sunEventsBetween } from './sun.ts'
import { HOUR, MINUTE } from './time.ts'
import { SUN_ICONS } from '../config/labels.ts'

/** Where a time follows the sun: that day's sunrise or sunset at a place. */
export interface SunAnchor extends GeoPoint {
  event: SunEvent
  /** The place's name when it was made ("Los Angeles"), for saying whose sun it is. */
  place?: string
}

/** A sun anchor from untrusted JSON, or undefined. */
export function sanitizeSunAnchor(raw: unknown): SunAnchor | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const { lat, lon, event } = r
  if (event !== 'sunrise' && event !== 'sunset') return undefined
  if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined
  const place = typeof r.place === 'string' && r.place.trim() ? r.place.trim().slice(0, 80) : undefined
  return { event, lat, lon, ...(place ? { place } : {}) }
}

/** Whether `inst` still sits on its sunrise or sunset (moving it makes it a plain instant). */
export function isAtSun(inst: Pick<InstantRecord, 'tsEpochMs' | 'sun'>): boolean {
  if (!inst.sun) return false
  const t = sunEventNear(inst.tsEpochMs, inst.sun, inst.sun.event)
  return t !== null && Math.abs(t - inst.tsEpochMs) < MINUTE
}

/** The icon a sunrise or sunset is drawn with (config/labels `SUN_ICONS`), while it is still at its sun time; else undefined. */
export function sunIcon(inst: Pick<InstantRecord, 'tsEpochMs' | 'sun'>): string | undefined {
  return inst.sun && isAtSun(inst) ? SUN_ICONS[inst.sun.event] : undefined
}

/** A computed sun event's id: "sun:<event>@<epoch ms>". */
export const sunVirtualId = (event: SunEvent, ts: number) => `sun:${event}@${ts}`

/** The event and time a computed sun event's id names, or null. */
export function parseSunVirtualId(id: string): { event: SunEvent; ts: number } | null {
  const m = /^sun:(sunrise|sunset)@(-?\d+)$/.exec(id)
  return m ? { event: m[1] as SunEvent, ts: Number(m[2]) } : null
}

/**
 * Sunrises and sunsets at `p` between `from` and `to`, as virtual instants, except where an
 * instant already stands for one (a tapped one, or a repeat's occurrence at that sunset).
 */
export function virtualSunEvents(p: GeoPoint & { name?: string }, instants: readonly InstantRecord[], from: number, to: number, events: readonly SunEvent[] = SUN_EVENTS): InstantRecord[] {
  const taken = instants.filter(i => i.sun && isAtSun(i)).map(i => `${i.sun!.event}@${i.tsEpochMs}`)
  // A stored one keeps the id it had as a virtual one, even moved off its sunset.
  const have = new Set([...taken, ...instants.map(i => i.id)])
  const out: InstantRecord[] = []
  for (const event of events) {
    for (const ts of sunEventsBetween(from, to, p, event)) {
      if (have.has(`${event}@${ts}`) || have.has(sunVirtualId(event, ts))) continue
      out.push({ id: sunVirtualId(event, ts), tsEpochMs: ts, ownName: sunEventName(event), sun: { event, lat: p.lat, lon: p.lon, ...(p.name ? { place: p.name } : {}) }, virtual: true })
    }
  }
  return out.sort((a, b) => a.tsEpochMs - b.tsEpochMs)
}

/**
 * The computed sunrise or sunset a saved one stands in for, at `p` (the sky's place): what shows
 * there once the saved one goes back to computed. Null when it is another place's sun (or not at
 * its sun any more): then nothing computed takes its place.
 */
export function computedSunFor(inst: InstantRecord, p: (GeoPoint & { name?: string }) | null, others: readonly InstantRecord[]): InstantRecord | null {
  if (!p || !inst.sun || !isAtSun(inst)) return null
  const near = virtualSunEvents(p, others.filter(i => i.id !== inst.id), inst.tsEpochMs - HOUR, inst.tsEpochMs + HOUR, [inst.sun.event])
  return near.find(c => Math.abs(c.tsEpochMs - inst.tsEpochMs) < MINUTE) ?? null
}
