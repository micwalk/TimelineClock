import { describe, expect, it } from 'vitest'
import { DAY, HOUR } from './time.ts'
import { ANY_ZOOM, describeLaneZoom, isAnyZoom, laneShownAt, sanitizeLaneZoom, setLaneEnd } from './laneZoom.ts'

describe('laneZoom', () => {
  it('shows at any zoom without a range', () => {
    expect(laneShownAt(undefined, 60_000)).toBe(true)
    expect(laneShownAt(ANY_ZOOM, 1e15)).toBe(true)
  })

  it('a countdown shown zoomed out only: hidden on a day, shown on a week', () => {
    const z = { from: 'week' as const, to: 'always' as const }
    expect(laneShownAt(z, DAY)).toBe(false)
    expect(laneShownAt(z, 7 * DAY)).toBe(true)
    expect(laneShownAt(z, 400 * DAY)).toBe(true)
  })

  it('the first stop as its low end means any zoom in', () => {
    const z = { from: 'hour' as const, to: 'day' as const }
    expect(laneShownAt(z, 5 * 60_000)).toBe(true)
    expect(laneShownAt(z, 6 * HOUR)).toBe(true)
    expect(laneShownAt(z, 2 * DAY)).toBe(false)
  })

  it('moving one end past the other pushes it along', () => {
    expect(setLaneEnd({ from: 'hour', to: 'day' }, 'from', 'week')).toEqual({ from: 'week', to: 'week' })
    expect(setLaneEnd({ from: 'month', to: 'always' }, 'to', 'day')).toEqual({ from: 'day', to: 'day' })
  })

  it('says it in words', () => {
    expect(describeLaneZoom(undefined)).toBe('At any zoom')
    expect(describeLaneZoom({ from: 'week', to: 'always' })).toBe('Zoomed out to a week or more')
    expect(describeLaneZoom({ from: 'hour', to: 'day' })).toBe('Up to a day on screen')
    expect(describeLaneZoom({ from: 'week', to: 'quarter' })).toBe('From a week to 3 months on screen')
  })

  it('sanitizes: junk is any zoom, ends are put in order', () => {
    expect(sanitizeLaneZoom(null)).toBeUndefined()
    expect(sanitizeLaneZoom({ from: 'nope', to: 'day' })).toBeUndefined()
    expect(sanitizeLaneZoom({ from: 'year', to: 'week' })).toEqual({ from: 'week', to: 'year' })
    expect(isAnyZoom(sanitizeLaneZoom({ from: 'hour', to: 'always' }))).toBe(true)
  })
})

describe('laneZoom and the ladder', () => {
  it('its "any zoom in" stop is the ladder’s first', async () => {
    const { ZOOM_STOPS } = await import('./displayGroups.ts')
    expect(ANY_ZOOM.from).toBe(ZOOM_STOPS[0].stop)
  })
})
