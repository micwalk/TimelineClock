import { describe, expect, it } from 'vitest'
import { GROW_GLOW_PX, growFrames } from './growFrom.ts'

describe('growFrames', () => {
  it('starts on the small box (its top-left, its size, its corners) and ends whole where it is, glow uncut', () => {
    const frames = growFrames({ left: 100, top: 400, width: 200, height: 40 }, { left: 10, top: 10, width: 300, height: 420 }, 12)
    expect(frames).toEqual([
      { transform: 'translate(90px, 390px)', clipPath: 'inset(0px 100px 380px 0px round 12px)' },
      { transform: 'translate(0px, 0px)', clipPath: `inset(-${GROW_GLOW_PX}px -${GROW_GLOW_PX}px -${GROW_GLOW_PX}px -${GROW_GLOW_PX}px round 0px)` },
    ])
  })

  it('a small box wider than the big one clips nothing on that side', () => {
    const [first] = growFrames({ left: 0, top: 0, width: 400, height: 40 }, { left: 0, top: 50, width: 300, height: 400 }, 9)!
    expect(first.clipPath).toBe('inset(0px 0px 360px 0px round 9px)')
  })

  it('nothing to grow: no frames', () => {
    expect(growFrames({ left: 0, top: 0, width: 300, height: 400 }, { left: 0, top: 0, width: 200, height: 300 }, 9)).toBeNull()
    expect(growFrames({ left: 0, top: 0, width: 0, height: 0 }, { left: 0, top: 0, width: 200, height: 300 }, 9)).toBeNull()
  })
})
