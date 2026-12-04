// Finding a location (#11, #9): a zip, city or typed coordinates (a zip or city is looked up once
// at open-meteo.com), or the device's position. Used by Settings › Sky and the "where are you?"
// box on arriving in a new zone (components/panels/PlaceModal).
import { useEffect, useRef, useState } from 'react'
import { formatLatLon, parseLatLon } from '../../domain/geocode.ts'
import type { GeoPlace } from '../../domain/geocode.ts'
import { lookUpPlace } from '../../services/geocode.ts'

type Status = { kind: 'idle' } | { kind: 'busy' } | { kind: 'error'; text: string } | { kind: 'pick'; places: GeoPlace[] }

export function LocationFinder({ onChoose, autoFocus }: { onChoose: (p: GeoPlace) => void; autoFocus?: boolean }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const choose = (p: GeoPlace) => {
    onChoose(p)
    setQuery('')
    setStatus({ kind: 'idle' })
  }

  const find = async () => {
    const q = query.trim()
    if (!q) return
    const typed = parseLatLon(q)
    if (typed) { choose({ ...typed, name: formatLatLon(typed.lat, typed.lon) }); return }
    abort.current?.abort()
    const ctl = new AbortController()
    abort.current = ctl
    setStatus({ kind: 'busy' })
    try {
      const places = await lookUpPlace(q, ctl.signal)
      if (places.length === 0) setStatus({ kind: 'error', text: `Nothing found for “${q}”.` })
      else if (places.length === 1) choose(places[0])
      else setStatus({ kind: 'pick', places })
    } catch (e) {
      if (!ctl.signal.aborted) setStatus({ kind: 'error', text: e instanceof Error && e.message.startsWith('Lookup') ? e.message : 'Couldn’t reach the lookup. Try coordinates, or Use my location.' })
    }
  }

  const useDevice = () => {
    if (!('geolocation' in navigator)) { setStatus({ kind: 'error', text: 'This browser can’t share its location.' }); return }
    setStatus({ kind: 'busy' })
    navigator.geolocation.getCurrentPosition(
      p => choose({ lat: p.coords.latitude, lon: p.coords.longitude, name: 'My location' }),
      () => setStatus({ kind: 'error', text: 'Location wasn’t shared.' }),
      { enableHighAccuracy: false, maximumAge: 24 * 3600_000, timeout: 15_000 },
    )
  }

  return (
    <>
      <form className="sky-settings__find" onSubmit={e => { e.preventDefault(); void find() }}>
        <input
          className="settings__text"
          value={query}
          placeholder="Zip, city, or 37.77, -122.42"
          aria-label="Zip code, city, or coordinates"
          autoFocus={autoFocus}
          onChange={e => { setQuery(e.target.value); if (status.kind !== 'busy') setStatus({ kind: 'idle' }) }}
        />
        <button type="submit" className="settings__action settings__action--plain glow-box" disabled={!query.trim() || status.kind === 'busy'}>Find</button>
      </form>
      {status.kind === 'pick' && (
        <div className="sky-settings__picks" role="group" aria-label="Pick a place">
          {status.places.map(p => (
            <button key={`${p.lat},${p.lon}`} type="button" className="repeat-chip glow-box" onClick={() => choose(p)}>{p.name}</button>
          ))}
        </div>
      )}
      {status.kind === 'error' && <p className="sky-settings__note is-error" role="alert">{status.text}</p>}
      {status.kind === 'busy' && <p className="sky-settings__note" aria-live="polite">Looking…</p>}
      <button type="button" className="settings__action settings__action--plain glow-box" onClick={useDevice} disabled={status.kind === 'busy'}>Use my location</button>
    </>
  )
}
