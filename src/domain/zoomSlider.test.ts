import { describe, expect, it } from 'vitest'
import { ZOOM_SLIDER_LAST, ZOOM_SLIDER_STOPS, quickZoomPosition, zoomSliderPosition, zoomSliderStep, zoomSliderWidth } from './zoomSlider.ts'
import { DAY, HOUR, MINUTE } from './time.ts'

describe('zoom slider', () => {
  it('runs from a minute to a century, the strips’ ladder after two finer stops', () => {
    expect(ZOOM_SLIDER_STOPS.map(s => s.label)).toEqual(['1m', '10m', '1h', '6h', '1d', '3d', '1w', '1mo', '3mo', '1y', '10y', '100y'])
  })
  it('puts each stop at its step and goes back the same way', () => {
    expect(zoomSliderPosition(HOUR)).toBeCloseTo(2)
    expect(zoomSliderPosition(DAY)).toBeCloseTo(4)
    for (const ms of [2 * MINUTE, 3 * HOUR, 40 * DAY, 3000 * DAY]) expect(zoomSliderWidth(zoomSliderPosition(ms))).toBeCloseTo(ms, -1)
  })
  it('clamps past its ends', () => {
    expect(zoomSliderPosition(1000)).toBe(0)
    expect(zoomSliderPosition(1e15)).toBe(ZOOM_SLIDER_LAST)
    expect(zoomSliderWidth(-3)).toBe(MINUTE)
  })
  it('held, the handle goes as far as the finger, faster only where the edge is too near to reach the end', () => {
    const track = 330 // 30px a step
    const mid = { left: 400, right: 400 }
    expect(quickZoomPosition(4, 60, track, mid)).toBeCloseTo(6)
    expect(quickZoomPosition(4, -60, track, mid)).toBeCloseTo(2)
    expect(quickZoomPosition(4, 0, track, mid)).toBe(4)
    // In the phone's corner: 24px to the left still reaches a minute; to the right nothing changes.
    const corner = { left: 24, right: 300 }
    expect(quickZoomPosition(4, -24, track, corner)).toBe(0)
    expect(quickZoomPosition(4, 60, track, corner)).toBeCloseTo(6)
    expect(quickZoomPosition(4, 1000, track, corner)).toBe(ZOOM_SLIDER_LAST)
  })
  it('steps to the next stop, from on one or between two', () => {
    expect(zoomSliderStep(2, 1)).toBe(3)
    expect(zoomSliderStep(2.4, 1)).toBe(3)
    expect(zoomSliderStep(2.4, -1)).toBe(2)
    expect(zoomSliderStep(0, -1)).toBe(0)
    expect(zoomSliderStep(ZOOM_SLIDER_LAST, 1)).toBe(ZOOM_SLIDER_LAST)
  })
})
