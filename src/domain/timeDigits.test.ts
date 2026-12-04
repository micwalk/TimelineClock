import { describe, expect, it } from 'vitest'
import { HOUR, MINUTE, SECOND } from './time.ts'
import { setViewZone } from './zones.ts'
import { cleanDigits, clockFromParts, clockInZone, digitDisplay, digitsToParts, msToParts, partsDisplay, partsToMs } from './timeDigits.ts'

describe('digit entry', () => {
  it('fills hours and minutes from the right for up to four digits', () => {
    expect(digitsToParts('')).toEqual({ h: 0, m: 0, s: 0 })
    expect(digitsToParts('5')).toEqual({ h: 0, m: 5, s: 0 })
    expect(digitsToParts('13')).toEqual({ h: 0, m: 13, s: 0 })
    expect(digitsToParts('930')).toEqual({ h: 9, m: 30, s: 0 })
    expect(digitsToParts('1245')).toEqual({ h: 12, m: 45, s: 0 })
  })

  it('adds seconds from the fifth digit', () => {
    expect(digitsToParts('93015')).toEqual({ h: 9, m: 30, s: 15 })
    expect(digitsToParts('123456')).toEqual({ h: 12, m: 34, s: 56 })
  })

  it('marks which digits were typed', () => {
    expect(digitDisplay('13')).toEqual({ chars: '001300', typed: [false, false, true, true, false, false] })
    expect(digitDisplay('93015')).toEqual({ chars: '093015', typed: [false, true, true, true, true, true] })
    expect(partsDisplay({ h: 1, m: 2, s: 3 }).chars).toBe('010203')
  })

  it('starts a clock time with the hour: one or two digits are the hour', () => {
    expect(digitsToParts('9', 'clock')).toEqual({ h: 9, m: 0, s: 0 })
    expect(digitsToParts('11', 'clock')).toEqual({ h: 11, m: 0, s: 0 })
    expect(digitsToParts('17', 'clock')).toEqual({ h: 17, m: 0, s: 0 })
    // Not an hour: the hour and the minutes' first digit.
    expect(digitsToParts('93', 'clock')).toEqual({ h: 9, m: 30, s: 0 })
    // From three digits on, as before.
    expect(digitsToParts('930', 'clock')).toEqual({ h: 9, m: 30, s: 0 })
    expect(digitsToParts('1130', 'clock')).toEqual({ h: 11, m: 30, s: 0 })
    expect(digitsToParts('93015', 'clock')).toEqual({ h: 9, m: 30, s: 15 })
    expect(digitDisplay('9', 'clock')).toEqual({ chars: '090000', typed: [false, true, false, false, false, false] })
    expect(digitDisplay('93', 'clock')).toEqual({ chars: '093000', typed: [false, true, true, false, false, false] })
  })

  it('keeps digits only, at most six', () => {
    expect(cleanDigits('1a2:3 4567')).toBe('123456')
  })
})

describe('durations', () => {
  it('converts both ways, carrying minutes over 59', () => {
    expect(partsToMs({ h: 1, m: 30, s: 5 })).toBe(HOUR + 30 * MINUTE + 5 * SECOND)
    expect(partsToMs(digitsToParts('90'))).toBe(90 * MINUTE)
    expect(msToParts(-(HOUR + 2 * MINUTE + 3 * SECOND))).toEqual({ h: 1, m: 2, s: 3 })
    expect(msToParts(500 * HOUR)).toEqual({ h: 99, m: 59, s: 59 })
  })
})

describe('clock times', () => {
  it('uses AM/PM for 1–12 and reads 0 and 13–23 as 24-hour', () => {
    expect(clockFromParts({ h: 9, m: 30, s: 0 }, false)).toEqual({ h: 9, m: 30, s: 0 })
    expect(clockFromParts({ h: 9, m: 30, s: 0 }, true)).toEqual({ h: 21, m: 30, s: 0 })
    expect(clockFromParts({ h: 12, m: 0, s: 0 }, false)).toEqual({ h: 0, m: 0, s: 0 })
    expect(clockFromParts({ h: 12, m: 0, s: 0 }, true)).toEqual({ h: 12, m: 0, s: 0 })
    expect(clockFromParts({ h: 17, m: 30, s: 0 }, false)).toEqual({ h: 17, m: 30, s: 0 })
    expect(clockFromParts({ h: 0, m: 15, s: 0 }, true)).toEqual({ h: 0, m: 15, s: 0 })
  })

  it('rejects impossible times', () => {
    expect(clockFromParts({ h: 9, m: 75, s: 0 }, false)).toBeNull()
    expect(clockFromParts({ h: 24, m: 0, s: 0 }, false)).toBeNull()
  })
})

describe('clockInZone', () => {
  it('reads a time typed in another zone as the timeline zone reads it', () => {
    setViewZone('America/Los_Angeles')
    try {
      // 7:00 PM Sat Dec 5 2026 in New York is 4:00 PM in Los Angeles.
      const r = clockInZone(2026, 12, 5, { h: 19, m: 0, s: 0 }, 'America/New_York')
      expect(r.ts).toBe(Date.UTC(2026, 11, 6, 0, 0, 0))
      expect(r.t).toEqual({ h: 16, m: 0, s: 0 })
      // 1:30 AM Sun in New York is the evening before in Los Angeles.
      const early = clockInZone(2026, 12, 6, { h: 1, m: 30, s: 0 }, 'America/New_York')
      expect(early.t).toEqual({ h: 22, m: 30, s: 0 })
      // Typed in the timeline's own zone it is unchanged.
      expect(clockInZone(2026, 12, 5, { h: 9, m: 15, s: 5 }, 'America/Los_Angeles').t).toEqual({ h: 9, m: 15, s: 5 })
    } finally {
      setViewZone(null)
    }
  })
})
