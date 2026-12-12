import { describe, expect, it } from 'vitest'
import { DEFAULT_TONE, SOUNDS, defaultSoundFor, isChime, isFrequent, isSound, soundOf, soundSlotName } from './sounds.ts'
import { sanitizeInstants } from './entities.ts'

describe('sounds', () => {
  it('names the four tones and the two chimes', () => {
    expect(SOUNDS.map(soundSlotName)).toEqual(['Tone 1', 'Tone 2', 'Tone 3', 'Tone 4', 'Chime 1', 'Chime 2'])
    expect(SOUNDS.filter(isChime)).toEqual(['chime', 'chime2'])
    expect(isSound('chime2')).toBe(true)
  })

  it('a repeat under an hour apart starts with the frequent repeats sound', () => {
    const d = { sound: 'tone3' as const }
    expect(defaultSoundFor({ kind: 'minutes', every: 59 }, d)).toBe('chime')
    expect(defaultSoundFor({ kind: 'minutes', every: 20 }, { ...d, frequentSound: 'chime2' })).toBe('chime2')
    expect(defaultSoundFor({ kind: 'minutes', every: 60 }, d)).toBe('tone3')
    expect(defaultSoundFor({ kind: 'interval', every: 1 }, d)).toBe('tone3')
    expect(defaultSoundFor(null, d)).toBe('tone3')
    expect(isFrequent({ kind: 'minutes', every: 120 })).toBe(false)
  })

  it('an alarm without its own sound has the default', () => {
    expect(soundOf({})).toBe(DEFAULT_TONE)
    expect(soundOf({}, 'tone2')).toBe('tone2')
    expect(soundOf({ sound: 'chime' }, 'tone2')).toBe('chime')
    expect(isSound('tone4')).toBe(true)
    expect(isSound('tone5')).toBe(false)
  })

  it('keeps an alarm sound and a chimed answer from storage', () => {
    const [inst] = sanitizeInstants([{ id: 'i', tsEpochMs: 1, label: '', alarms: [
      { id: 'a', offsetMs: 0, sound: 'chime', answered: 'chimed' },
      { id: 'b', offsetMs: 0, sound: 'bogus' },
    ] }])
    expect(inst.alarms).toEqual([{ id: 'a', offsetMs: 0, sound: 'chime', answered: 'chimed' }, { id: 'b', offsetMs: 0 }])
  })
})
