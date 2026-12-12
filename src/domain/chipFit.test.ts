import { describe, expect, it } from 'vitest'
import { HYSTERESIS_PX, ONE_LINE, chipFit } from './chipFit.ts'
import type { ChipSizes } from './chipFit.ts'

const sizes = (s: Partial<ChipSizes>): ChipSizes => ({ bellsFull: 0, bellsCompact: 0, one: 200, two: 120, ...s })
const TWO = { twoLine: true, compactBells: false }
const COMPACT = { twoLine: false, compactBells: true }

describe('chipFit', () => {
  it('stays on one line while it fits', () => {
    expect(chipFit(ONE_LINE, sizes({ bellsFull: 26 }), 226, true)).toEqual(ONE_LINE)
  })

  it('goes to two lines before the bells give up their offsets', () => {
    expect(chipFit(ONE_LINE, sizes({ bellsFull: 60, bellsCompact: 30 }), 226, true)).toEqual(TWO)
  })

  it('makes the bells a count once two lines are not enough', () => {
    expect(chipFit(ONE_LINE, sizes({ bellsFull: 150, bellsCompact: 70, one: 140 }), 226, true)).toEqual({ twoLine: false, compactBells: true })
    expect(chipFit(ONE_LINE, sizes({ bellsFull: 150, bellsCompact: 100, one: 200 }), 226, true)).toEqual({ twoLine: true, compactBells: true })
  })

  it('a plain chip (no two lines) goes straight to a count', () => {
    expect(chipFit(ONE_LINE, sizes({ bellsFull: 60, bellsCompact: 26 }), 226, false)).toEqual(COMPACT)
  })

  it('goes back to a roomier way only with room to spare', () => {
    const s = sizes({ one: 226 - HYSTERESIS_PX + 1 })
    expect(chipFit(TWO, s, 226, true)).toEqual(TWO)
    expect(chipFit(TWO, sizes({ one: 226 - HYSTERESIS_PX }), 226, true)).toEqual(ONE_LINE)
  })

  it('is one line when not measured or with no room known', () => {
    expect(chipFit(TWO, null, 226, true)).toEqual(ONE_LINE)
    expect(chipFit(TWO, sizes({}), Infinity, true)).toEqual(ONE_LINE)
  })
})
