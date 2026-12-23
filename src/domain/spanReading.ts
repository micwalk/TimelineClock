// A span's reading has two switches, like a CDJ's time display: what it counts (the time, or its
// percent) and the time mode (remaining or elapsed). Stored as one word (SpanRecord.reading).
import type { SpanReadingKind } from './entities.ts'

export type ReadingUnit = 'time' | 'percent'
export type TimeMode = 'remain' | 'elapsed'

const KINDS: Record<ReadingUnit, Record<TimeMode, SpanReadingKind>> = {
  time: { remain: 'length', elapsed: 'elapsed' },
  percent: { remain: 'percent', elapsed: 'percentElapsed' },
}

export const readingKind = (unit: ReadingUnit, mode: TimeMode): SpanReadingKind => KINDS[unit][mode]
export const readingUnit = (k: SpanReadingKind): ReadingUnit => (k === 'percent' || k === 'percentElapsed' ? 'percent' : 'time')
export const timeMode = (k: SpanReadingKind): TimeMode => (k === 'elapsed' || k === 'percentElapsed' ? 'elapsed' : 'remain')

/** The same reading in the other time mode (a tap on the time). */
export const flipTimeMode = (k: SpanReadingKind): SpanReadingKind =>
  readingKind(readingUnit(k), timeMode(k) === 'remain' ? 'elapsed' : 'remain')
