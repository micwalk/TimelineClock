// What an alarm sounds like (#18). Pure.
//
// Two styles: an alarm tone rings over and over until it is answered; a chime sounds once and
// needs no answer (it is answered 'chimed' as it sounds). There are four tones and two chimes,
// each a slot: on the web one of the bundled presets (services/tones), in the Android app a
// notification channel ("Alarm tone 1"…, "Chime 1", "Chime 2") whose sound starts as that preset
// and can be changed in Android's own settings to any system ringtone or the user's own file.
// ('chime' is Chime 1's id: alarms stored before Chime 2 and the Android channel use it.)
import type { Repeat } from './series.ts'

/** One of the four alarm tones, or one of the two chimes. */
export type AlarmSound = 'tone1' | 'tone2' | 'tone3' | 'tone4' | 'chime' | 'chime2'

export const TONES = ['tone1', 'tone2', 'tone3', 'tone4'] as const satisfies readonly AlarmSound[]
export const CHIMES = ['chime', 'chime2'] as const satisfies readonly AlarmSound[]
export const SOUNDS: readonly AlarmSound[] = [...TONES, ...CHIMES]

/** What new alarms ring with unless Settings › Alarms say otherwise. */
export const DEFAULT_TONE: AlarmSound = 'tone1'

/** What a new repeat more often than hourly sounds like unless Settings › Alarms say otherwise. */
export const DEFAULT_FREQUENT_SOUND: AlarmSound = 'chime'

export const isSound = (x: unknown): x is AlarmSound => typeof x === 'string' && (SOUNDS as readonly string[]).includes(x)

/** A chime: sounds once, no ringing card, no answer needed. */
export const isChime = (sound: AlarmSound) => (CHIMES as readonly string[]).includes(sound)

/** An alarm's sound: its own, else the default tone (Settings › Alarms). */
export const soundOf = (a: { sound?: AlarmSound }, fallback: AlarmSound = DEFAULT_TONE): AlarmSound => a.sound ?? fallback

/** "Tone 1" … "Tone 4", "Chime 1", "Chime 2": the slot's name (what it sounds like is the preset's or Android's). */
export const soundSlotName = (sound: AlarmSound) => (sound === 'chime' ? 'Chime 1' : sound === 'chime2' ? 'Chime 2' : `Tone ${sound.slice(4)}`)

/** Whether a repeat runs more often than hourly (every N minutes, N under 60): it starts with the frequent repeats' sound. */
export const isFrequent = (repeat: Repeat | null | undefined): boolean => repeat?.kind === 'minutes' && repeat.every < 60

/**
 * The sound a new alarm or series starts with: under an hour apart (owner 2026-12-10), the
 * frequent repeats' sound (a chime unless Settings › Alarms picked another); else the default.
 * Exactly hourly keeps the default.
 */
export function defaultSoundFor(repeat: Repeat | null | undefined, defaults: { sound: AlarmSound; frequentSound?: AlarmSound }): AlarmSound {
  return isFrequent(repeat) ? defaults.frequentSound ?? DEFAULT_FREQUENT_SOUND : defaults.sound
}
