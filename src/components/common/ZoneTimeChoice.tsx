// "Time in" (#9, docs/prd_world_clock.md §4): whose clock a repeat's time is on. A zone (fixed: 7:00
// LA time rings at 10:00 in New York; a repeat is made on the zone it is made in) or Wherever I
// am (7:00 on the clock of the zone the timeline reads in, the app's current zone: planned again
// when it changes, by arrival or picked). Shown
// in the Repeat tool and the Alarm picker once there is more than one zone to pick from.
import { LOCAL_ZONE } from '../../domain/series.ts'
import { RELATIVE, zoneShort } from '../../domain/places.ts'
import { useSettings } from '../../store/settings.ts'

/** The zones to offer: the timeline's, the second labels', the saved places', and `value`'s. */
function useZoneChoices(value: string | undefined): string[] {
  const zones = useSettings(s => s.zones)
  const places = useSettings(s => s.places)
  const out = [zones.primary]
  const add = (z: string | null | undefined) => { if (z && z !== RELATIVE && z !== LOCAL_ZONE && !out.includes(z)) out.push(z) }
  add(zones.secondary)
  for (const p of places) add(p.zone)
  add(value)
  return out
}

export function ZoneTimeChoice({ value, onChange }: { value: string | undefined; onChange: (zone: string) => void }) {
  const places = useSettings(s => s.places)
  const choices = useZoneChoices(value)
  if (choices.length < 2 && (!value || value === choices[0])) return null
  const current = value ?? choices[0]
  const chip = (label: string, zone: string, title: string) => (
    <button key={zone} type="button" className={`repeat-chip glow-box${current === zone ? ' is-on' : ''}`} aria-pressed={current === zone} title={title} onClick={() => onChange(zone)}>{label}</button>
  )
  return (
    <div className="repeat-picker__row zone-time" role="group" aria-label="Time in">
      <span className="zone-time__label">Time in</span>
      {chip('Wherever I am', LOCAL_ZONE, 'On the clock of the zone the timeline reads in, wherever that is')}
      {choices.map(z => chip(zoneShort(places, z), z, `On ${zoneShort(places, z)} time wherever you are`))}
    </div>
  )
}
