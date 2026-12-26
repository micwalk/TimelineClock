import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import { canRepeat } from './instantTools.ts'
import { sunEventNear } from './sun.ts'

const inst = (p: Partial<InstantRecord> = {}): InstantRecord => ({ id: 'a', tsEpochMs: Date.UTC(2026, 5, 1, 12), ownName: '', ...p }) as InstantRecord

describe('canRepeat', () => {
  it('a plain instant and an occurrence repeat', () => {
    expect(canRepeat(inst())).toBe(true)
    expect(canRepeat(inst({ seriesId: 's1' }))).toBe(true)
  })

  it('a sunrise or sunset only with an alarm to ring', () => {
    const p = { lat: 34.05, lon: -118.24 }
    const ts = sunEventNear(Date.UTC(2026, 5, 1, 3), p, 'sunset')!
    const sun = { ...p, event: 'sunset' as const }
    expect(canRepeat(inst({ tsEpochMs: ts, sun }))).toBe(false)
    expect(canRepeat(inst({ tsEpochMs: ts, sun, alarms: [{ id: 'x', offsetMs: 0 }] }))).toBe(true)
  })
})
