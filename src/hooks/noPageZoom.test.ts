import { describe, expect, it } from 'vitest'
import { startNoPageZoom } from './noPageZoom.ts'

describe('no page zoom', () => {
  it('cancels Safari’s page pinch (gesture events), and lets go when stopped', () => {
    const stop = startNoPageZoom()
    const pinch = new Event('gesturestart', { cancelable: true })
    document.dispatchEvent(pinch)
    expect(pinch.defaultPrevented).toBe(true)
    stop()
    const after = new Event('gesturestart', { cancelable: true })
    document.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
