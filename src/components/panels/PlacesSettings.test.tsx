import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PlacesSettings } from './PlacesSettings.tsx'
import { useSettings } from '../../store/settings.ts'
import { phoneZone } from '../../domain/zones.ts'

const NY = 'America/New_York'
const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement

describe('Settings › Places and zones', () => {
  let saved: ReturnType<typeof useSettings.getState>
  beforeEach(() => {
    saved = useSettings.getState()
    // The phone's zone is the test runner's; New York is a place of its own unless that is New York.
    const phone = phoneZone()
    const other = phone === NY ? 'Europe/London' : NY
    useSettings.setState({
      zones: { primary: phone, secondary: other },
      places: [{ id: 'p_far', name: 'Far Away', short: 'FAR', zone: other, lat: 10, lon: 10 }],
    })
  })
  afterEach(() => useSettings.setState(saved))

  it('a Primary button per row picks the zone the timeline reads in (no drop-down)', () => {
    render(<PlacesSettings />)
    expect(screen.queryByRole('combobox', { name: /Timeline reads/ })).toBeNull()
    const far = within(row('Far Away')).getByRole('button', { name: 'Primary' })
    expect(far).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(far)
    expect(useSettings.getState().zones.view).toBe(useSettings.getState().places[0].zone)
    expect(within(row('Far Away')).getByRole('button', { name: 'Primary' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('deleting the place shown takes the timeline back to the phone’s zone', () => {
    render(<PlacesSettings />)
    fireEvent.click(within(row('Far Away')).getByRole('button', { name: 'Primary' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Far Away' }))
    const { zones, places } = useSettings.getState()
    expect(places).toEqual([])
    expect(zones.view).toBeUndefined()
    expect(zones.secondary).toBeNull()
  })
})
