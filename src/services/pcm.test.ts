import { describe, expect, it } from 'vitest'
import { toPcm16 } from './pcm.ts'

const read = (b64: string) => {
  const view = new DataView(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer)
  return Array.from({ length: view.byteLength / 2 }, (_, k) => view.getInt16(k * 2, true))
}

describe('toPcm16', () => {
  it('writes 16-bit samples, clipped', () => {
    expect(read(toPcm16(new Float32Array([0, 1, -1, 0.5, 2, -3])))).toEqual([0, 32767, -32767, 16384, 32767, -32767])
  })

  it('takes a sound longer than one chunk', () => {
    const samples = new Float32Array(50_000).fill(0.25)
    const out = read(toPcm16(samples))
    expect(out).toHaveLength(50_000)
    expect(new Set(out)).toEqual(new Set([8192]))
  })
})
