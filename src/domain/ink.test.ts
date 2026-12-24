import { describe, expect, it } from 'vitest'
import { inkCenter } from './ink.ts'

const picture = (w: number, h: number, on: (x: number, y: number) => number) => {
  const a = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[(y * w + x) * 4 + 3] = on(x, y)
  return a
}

describe('inkCenter', () => {
  it('is the middle of what is drawn, not of the picture', () => {
    expect(inkCenter(picture(20, 10, (x, y) => (x >= 2 && x < 8 && y >= 4 && y < 10 ? 255 : 0)), 20, 10)).toEqual({ x: 5, y: 7 })
  })
  it('ignores a faint shadow, and an empty picture has none', () => {
    expect(inkCenter(picture(10, 10, (x, y) => (x < 4 && y < 4 ? 255 : 20)), 10, 10)).toEqual({ x: 2, y: 2 })
    expect(inkCenter(picture(4, 4, () => 0), 4, 4)).toBeNull()
  })
})
