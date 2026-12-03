// The zone pill (#9, docs/prd_world_clock.md): the two label columns' headings, "LA ⇄ NY" (the
// secondary first, over its column: at the top of the label column in vertical, at the far left
// between the two label rows in horizontal). Shown while there are second labels. A tap opens its
// menu: the second labels' choices (a place, Relative to Now, none) and Settings › Places.
// (Swapping which zone the timeline reads in is planned: it needs the whole timeline in any zone.)
import { useState } from 'react'
import { ArrowsRightLeftIcon, ClockIcon, Cog6ToothIcon, MapPinIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { settings, useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import { RELATIVE, zoneShort } from '../../domain/places.ts'
import { zoneCity } from '../../domain/zones.ts'

const stop = (e: React.SyntheticEvent) => e.stopPropagation()

export function ZonePill() {
  const zones = useSettings(s => s.zones)
  const places = useSettings(s => s.places)
  const [open, setOpen] = useState(false)
  if (!zones.secondary) return null
  const short = (zone: string) => zoneShort(places, zone)
  const second = zones.secondary === RELATIVE ? '±Now' : short(zones.secondary)
  const pick = (secondary: string | null) => { settings.setSecondaryZone(secondary); setOpen(false) }
  const others = places.filter(p => p.zone !== zones.primary)
  return (
    <div className="zone-pill" data-no-pan onPointerDown={stop} onClick={stop} onDoubleClick={stop}>
      <button
        type="button"
        className="zone-pill__btn glow-box"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Second labels: ${zones.secondary === RELATIVE ? 'relative to Now' : zoneCity(zones.secondary)}; the timeline reads ${zoneCity(zones.primary)}`}
        onClick={() => setOpen(o => !o)}
      >
        <span className="zone-pill__second">{second}</span>
        <ArrowsRightLeftIcon aria-hidden className="zone-pill__icon" />
        <span className="zone-pill__primary">{short(zones.primary)}</span>
      </button>
      {open && (
        <div className="menu zone-pill__menu glow-box" role="menu" aria-label="Second labels">
          {others.map(p => (
            <button key={p.id} type="button" role="menuitemradio" aria-checked={zones.secondary === p.zone} className="menu__item tl-tag__menu-item" onClick={() => pick(p.zone)}>
              <MapPinIcon aria-hidden className="tl-tag__menu-icon" />{p.name}
            </button>
          ))}
          {zones.secondary !== RELATIVE && !others.some(p => p.zone === zones.secondary) && (
            <button type="button" role="menuitemradio" aria-checked className="menu__item tl-tag__menu-item" onClick={() => setOpen(false)}>
              <MapPinIcon aria-hidden className="tl-tag__menu-icon" />{zoneCity(zones.secondary)}
            </button>
          )}
          <button type="button" role="menuitemradio" aria-checked={zones.secondary === RELATIVE} className="menu__item tl-tag__menu-item" onClick={() => pick(RELATIVE)}>
            <ClockIcon aria-hidden className="tl-tag__menu-icon" />Relative to Now
          </button>
          <button type="button" role="menuitem" className="menu__item tl-tag__menu-item" onClick={() => pick(null)}>
            <XMarkIcon aria-hidden className="tl-tag__menu-icon" />No second labels
          </button>
          <button type="button" role="menuitem" className="menu__item tl-tag__menu-item" onClick={() => { setOpen(false); ui.openSettings('places') }}>
            <Cog6ToothIcon aria-hidden className="tl-tag__menu-icon" />Places…
          </button>
        </div>
      )}
    </div>
  )
}
