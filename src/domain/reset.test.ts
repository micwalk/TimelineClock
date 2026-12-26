import { describe, expect, it } from 'vitest'
import { alarmCount, confirmsReset, dataCounts } from './reset.ts'
import type { InstantRecord } from './entities.ts'
import { defaultCollection } from './collections.ts'

const inst = (id: string, extra: Partial<InstantRecord> = {}): InstantRecord => ({ id, ownName: '', time: 0, ...extra } as InstantRecord)

describe('Start over', () => {
  it('takes only the word reset, any case', () => {
    expect(confirmsReset('reset')).toBe(true)
    expect(confirmsReset('  RESET ')).toBe(true)
    expect(confirmsReset('rese')).toBe(false)
    expect(confirmsReset('reset!')).toBe(false)
    expect(confirmsReset('')).toBe(false)
  })

  it('reads out only what there is, leaving out computed instants and Default', () => {
    expect(dataCounts({ instants: [], spans: [], collections: [defaultCollection()], todos: [], tags: [] })).toBe('')
    const instants = [inst('a'), inst('b'), inst('v', { virtual: true })]
    expect(dataCounts({ instants, spans: [{ id: 's' } as never], collections: [defaultCollection(), { id: 'c', label: 'Work' } as never], todos: [], tags: [] }))
      .toBe('2 instants, 1 span, 1 group')
  })

  it('counts alarms on saved instants', () => {
    expect(alarmCount([inst('a', { alarms: [{ id: '1', offsetMs: 0 }, { id: '2', offsetMs: 60_000 }] }), inst('b'), inst('v', { virtual: true, alarms: [{ id: '3', offsetMs: 0 }] })])).toBe(2)
  })
})
