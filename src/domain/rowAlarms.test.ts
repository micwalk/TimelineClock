import { describe, expect, it } from 'vitest'
import type { InstantRecord } from './entities.ts'
import { alarmChips, alarmOffsetsText } from './rowAlarms.ts'

const M = 60_000
const inst = (alarms: InstantRecord['alarms'], ts = 100 * M): InstantRecord => ({ id: 'a', tsEpochMs: ts, ownName: '', alarms }) as InstantRecord

describe('alarmChips', () => {
  it('On time, then the choices and its own offsets, lit where an alarm still to ring is', () => {
    const chips = alarmChips(inst([{ id: '1', offsetMs: 15 * M }, { id: '2', offsetMs: 20 * M }, { id: '3', offsetMs: 0, answered: 'dismissed' }]), [5 * M, 15 * M], 0)
    expect(chips.map(c => [c.text, c.on])).toEqual([['On time', false], ['−5m', false], ['−15m', true], ['−20m', true]])
  })

  it('an offset that would ring in the past is gone (unless it is on)', () => {
    const chips = alarmChips(inst([{ id: '1', offsetMs: 30 * M }], 100 * M), [5 * M, 30 * M, 60 * M], 60 * M)
    expect(chips.map(c => [c.text, c.gone])).toEqual([['On time', false], ['−5m', false], ['−30m', false], ['−1h', true]])
  })
})

describe('alarmOffsetsText', () => {
  it('nearest first; nothing for one at its time', () => {
    expect(alarmOffsetsText(inst([{ id: '1', offsetMs: 60 * M }, { id: '2', offsetMs: 0 }, { id: '3', offsetMs: -10 * M }]))).toBe('on time, +10m, −1h')
    expect(alarmOffsetsText(inst([{ id: '1', offsetMs: 0 }]))).toBe('')
    expect(alarmOffsetsText(inst([]))).toBe('')
  })
})
