import { describe, expect, it } from 'vitest'
import { flipTimeMode, readingKind, readingUnit, timeMode } from './spanReading.ts'

describe('span readings', () => {
  const kinds = ['length', 'elapsed', 'percent', 'percentElapsed'] as const
  it('each is a unit and a time mode', () => {
    for (const k of kinds) expect(readingKind(readingUnit(k), timeMode(k))).toBe(k)
  })
  it('a flip keeps the unit, and twice is back', () => {
    expect(kinds.map(flipTimeMode)).toEqual(['elapsed', 'length', 'percentElapsed', 'percent'])
    for (const k of kinds) expect(flipTimeMode(flipTimeMode(k))).toBe(k)
  })
})
