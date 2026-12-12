// The zone pill (#9, docs/prd_world_clock.md): the label columns' headings, "NY ⇄ LA" (the second
// labels' zone first, over its column: at the top of the label column in vertical, at the far left
// above the label rows in horizontal), or the timeline's zone alone ("LA") with no second labels.
// The ⇄ trades the two (the timeline then reads in the other zone, `zones.view`); a tap on the
// names opens its menu: which zone the timeline reads in (the phone's by default, following it),
// the second labels (a place, Relative to Now, none) and Settings › Places.
import { useState } from 'react'
import { ArrowsRightLeftIcon, CheckIcon, ClockIcon, Cog6ToothIcon, DevicePhoneMobileIcon, MapPinIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { settings, useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import { RELATIVE, placeForZone, readsRelative, timelineReading, timelineZone, zoneChoices, zoneShort } from '../../domain/places.ts'
import { zoneCity } from '../../domain/zones.ts'

const stop = (e: React.SyntheticEvent) => e.stopPropagation()

export function ZonePill() {
  const zones = useSettings(s => s.zones)
  const places = useSettings(s => s.places)
  const [open, setOpen] = useState(false)
  // What the timeline reads: a zone, or RELATIVE (#50: offsets from Now, a real zone underneath).
  const reads = timelineReading(zones)
  const relative = readsRelative(zones)
  const short = (zone: string) => (zone === RELATIVE ? '±Now' : zoneShort(places, zone))
  const name = (zone: string) => (zone === RELATIVE ? 'Relative to Now' : placeForZone(places, zone)?.name ?? zoneCity(zone))
  const second = zones.secondary ? short(zones.secondary) : null
  const canSwap = !!zones.secondary
  const close = () => setOpen(false)
  const pickSecond = (secondary: string | null) => { settings.setSecondaryZone(secondary); close() }
  const pickReads = (zone: string) => { close(); settings.setTimelineZone(zone) }

  const choices = zoneChoices(zones, places)

  const item = (key: string, checked: boolean, icon: typeof MapPinIcon, text: string, onClick: () => void, title?: string) => {
    const Icon = checked ? CheckIcon : icon
    return (
      <button key={key} type="button" role="menuitemradio" aria-checked={checked} title={title} className={`menu__item tl-tag__menu-item${checked ? ' is-on' : ''}`} onClick={onClick}>
        <Icon aria-hidden className="tl-tag__menu-icon" />{text}
      </button>
    )
  }

  return (
    <div className="zone-pill" data-second={second ? '' : undefined} data-no-pan onPointerDown={stop} onClick={stop} onDoubleClick={stop}>
      <div className="zone-pill__btn glow-box">
        {second && (
          <>
            <button type="button" className="zone-pill__part zone-pill__second" aria-haspopup="menu" aria-expanded={open} aria-label={`Second labels: ${name(zones.secondary ?? '')}`} onClick={() => setOpen(o => !o)}>{second}</button>
            {canSwap
              ? <button type="button" className="zone-pill__part zone-pill__swap" aria-label={`Read the timeline in ${name(zones.secondary ?? '')}, ${name(reads)} beside it`} title="Swap" onClick={() => { close(); settings.swapZones() }}><ArrowsRightLeftIcon aria-hidden className="zone-pill__icon" /></button>
              : <span className="zone-pill__sep" aria-hidden>·</span>}
          </>
        )}
        <button type="button" className="zone-pill__part zone-pill__primary" aria-haspopup="menu" aria-expanded={open} aria-label={`The timeline reads ${name(reads)}${zones.view ? '' : ', the phone’s zone'}; zones`} onClick={() => setOpen(o => !o)}>
          {short(reads)}{zones.view && !relative && <MapPinIcon aria-hidden className="zone-pill__picked" />}
        </button>
      </div>
      {open && (
        <div className="menu zone-pill__menu glow-box" role="menu" aria-label="Zones">
          <div className="zone-pill__head">Timeline reads</div>
          {choices.map(z => item(`r:${z}`, reads === z, z === zones.primary ? DevicePhoneMobileIcon : MapPinIcon,
            z === zones.primary ? `${name(z)} (phone)` : name(z), () => pickReads(z),
            z === zones.primary ? 'The phone’s zone: follows the phone when it changes zone' : undefined))}
          {item('r:rel', relative, ClockIcon, 'Relative to Now', () => pickReads(RELATIVE), `Ticks are offsets from Now: Now stands still and times flow past (clock times read ${name(timelineZone(zones))})`)}
          <div className="zone-pill__head">Second labels</div>
          {choices.filter(z => z !== reads).map(z => item(`s:${z}`, zones.secondary === z, MapPinIcon, name(z), () => pickSecond(z)))}
          {!relative && item('s:rel', zones.secondary === RELATIVE, ClockIcon, 'Relative to Now', () => pickSecond(RELATIVE))}
          {item('s:none', !zones.secondary, XMarkIcon, 'None', () => pickSecond(null))}
          <button type="button" role="menuitem" className="menu__item tl-tag__menu-item zone-pill__more" onClick={() => { close(); ui.openSettings('places') }}>
            <Cog6ToothIcon aria-hidden className="tl-tag__menu-icon" />Places…
          </button>
        </div>
      )}
    </div>
  )
}
