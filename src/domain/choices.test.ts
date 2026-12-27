import { describe, expect, it } from 'vitest'
import { choiceIn, cleanGaps, cleanNames, nameIn, suggestNames, withChoice, withName } from './choices.ts'
import { HOUR } from './time.ts'

const gaps = [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }]
const said = (label: string, g = gaps) => choiceIn(label, g)?.choice

describe('which choice a name says', () => {
  it('at its end or its start, alone or with a short unit', () => {
    expect(said('8')).toBe('8')
    expect(said('Med A 8')).toBe('8')
    expect(said('Med A 4 mg')).toBe('4')
    expect(said('4mg with food')).toBe('4')
    expect(said('8 - better')).toBe('8')
  })
  it('never part of another number, a time, or a word in the middle', () => {
    for (const label of ['', 'Med A', '48', 'Med A 18', '4:30', 'Med A 8.5', 'took 4 of them']) expect(said(label)).toBeUndefined()
  })
  it('words too, whatever their case, the longest first', () => {
    const w = [{ choice: 'half', ms: HOUR }, { choice: 'one and a half', ms: 2 * HOUR }]
    expect(said('Med A Half', w)).toBe('half')
    expect(said('Med A one and a half', w)).toBe('one and a half')
  })
  it('is put into a name in place of the one it said', () => {
    expect(withChoice('Med A', gaps, '4')).toBe('Med A 4')
    expect(withChoice('Med A 4 mg', gaps, '8')).toBe('Med A 8')
    expect(withChoice('4 with food', gaps, '8')).toBe('with food 8')
    expect(withChoice('Med A 8', gaps, null)).toBe('Med A')
  })
  it('with its unit or without, however it is written', () => {
    const mg = [{ choice: '4 mg', ms: 3 * HOUR }, { choice: '8 mg', ms: 6 * HOUR }]
    for (const label of ['Med A 8 mg', 'Med A 8mg', 'Med A 8', '8 MG with food']) expect(said(label, mg)).toBe('8 mg')
    expect(said('Med A 18 mg', mg)).toBeUndefined()
    expect(withChoice('Med A 4mg', mg, '8 mg')).toBe('Med A 8 mg')
  })
})

describe('an emoji’s names', () => {
  const names = ['Med A', 'Med A slow', 'Vitamin D']
  it('found in a label as whole words, the longest that fits', () => {
    expect(nameIn('med a 8', names)).toBe('Med A')
    expect(nameIn('Med A slow', names)).toBe('Med A slow')
    expect(nameIn('8 Vitamin D', names)).toBe('Vitamin D')
    expect(nameIn('Med Alpha', names)).toBeUndefined()
    expect(nameIn('', names)).toBeUndefined()
  })
  it('put into a label, first, in place of the one it said', () => {
    expect(withName('8', names, 'Med A')).toBe('Med A 8')
    expect(withName('Med A 8', names, 'Vitamin D')).toBe('Vitamin D 8')
    expect(withName('Vitamin D 8', names, null)).toBe('8')
  })
  it('offered from what entries were called twice or more, without numbers', () => {
    expect(suggestNames(['Med B 4', 'med b', 'Med A 8', 'Med A', 'once', '182.4', '180'], names)).toEqual(['Med B'])
  })
})

describe('from storage', () => {
  it('keeps well-formed choices and names, each once', () => {
    expect(cleanGaps([{ choice: ' 4 ', ms: 3 * HOUR }, { choice: '4', ms: HOUR }, { choice: '', ms: HOUR }, { choice: 'x', ms: -1 }, 'junk'])).toEqual([{ choice: '4', ms: 3 * HOUR }])
    expect(cleanGaps([])).toBeUndefined()
    expect(cleanGaps('4')).toBeUndefined()
    expect(cleanNames([' Med A ', 'med a', 3, ''])).toEqual(['Med A'])
    expect(cleanNames(undefined)).toBeUndefined()
  })
})
