import { afterEach, describe, expect, it } from 'vitest'
import { addCalendar, firstCalendarBoundaryAtOrBefore, firstDurationBoundaryAtOrBefore, formatTickLabel, generateTicks, labelSpacingPx, nearestFinestTick, pickTickTiers, TICK_UNITS } from './ticks.ts'
import { DAY, HOUR, MINUTE, SECOND } from './time.ts'
import { setViewZone } from './zones.ts'

const SCREEN = 1400

describe('pickTickTiers', () => {
  it('uses the first unit spaced at least 100px as the middle tier', () => {
    const pxPerMs = SCREEN / (6 * HOUR) // ~389px per hour
    const [lo, mid, hi] = pickTickTiers(pxPerMs)
    // 15 minutes is ~58px apart here, so 30 minutes (~117px) are the labeled tier.
    expect(mid.ms).toBe(30 * MINUTE)
    expect(lo.ms).toBe(15 * MINUTE)
    expect(hi.ms).toBe(HOUR)
  })
  it('clamps at the ends of the unit list', () => {
    expect(pickTickTiers(1e6)[0]).toBe(TICK_UNITS[0])
    expect(pickTickTiers(1e-15)[2]).toBe(TICK_UNITS[TICK_UNITS.length - 1])
  })
})

describe('30-minute tier and orientation spacing', () => {
  it('uses 30 minutes as the minor tier when hours are labeled (horizontal, hour at 150px)', () => {
    const pxPerMs = 150 / HOUR
    expect(pickTickTiers(pxPerMs).map(u => u.ms)).toEqual([30 * MINUTE, HOUR, 6 * HOUR])
    const noon = new Date(2026, 9, 2, 12, 0).getTime()
    const ticks = generateTicks(noon, noon + 3 * HOUR, pxPerMs)
    const at = (h: number, m: number) => ticks.find(t => t.t === new Date(2026, 9, 2, h, m).getTime())!
    expect(at(13, 0).label).toBe('1PM')
    expect(at(13, 30).tier).toBe(0)
    expect(at(13, 30).label).toBeNull()
  })

  it('labels hours at phone spacing in vertical (hour at 70px)', () => {
    const pxPerMs = 70 / HOUR
    expect(labelSpacingPx('vertical')).toBe(48)
    expect(labelSpacingPx('horizontal')).toBe(100)
    expect(pickTickTiers(pxPerMs, labelSpacingPx('vertical')).map(u => u.ms)).toEqual([30 * MINUTE, HOUR, 6 * HOUR])
    const noon = new Date(2026, 9, 2, 12, 0).getTime()
    const ticks = generateTicks(noon, noon + 3 * HOUR, pxPerMs, 600, labelSpacingPx('vertical'))
    const hour = ticks.find(t => t.t === new Date(2026, 9, 2, 13, 0).getTime())!
    expect(hour.label).toBe('1PM')
    expect(hour.style.labelAlpha).toBe(1)
    // Horizontal at the same zoom: hour labels are short, so 70px still labels every hour.
    expect(pickTickTiers(pxPerMs)[1].ms).toBe(HOUR)
  })

  it('labels every hour down to 45px apart in horizontal, then falls back to 6-hourly', () => {
    expect(pickTickTiers(46 / HOUR)[1].ms).toBe(HOUR)
    expect(pickTickTiers(40 / HOUR)[1].ms).toBe(6 * HOUR)
    expect(pickTickTiers(22 / HOUR, labelSpacingPx('vertical'))[1].ms).toBe(HOUR)
  })

  it('takes the coarser tier’s text where tiers meet: an hour among half hours reads "8PM"', () => {
    const pxPerMs = 330 / HOUR // half hours 165px apart: both tiers' labels fully shown
    expect(pickTickTiers(pxPerMs).map(u => u.ms)).toEqual([15 * MINUTE, 30 * MINUTE, HOUR])
    const t = new Date(2026, 9, 2, 20, 0).getTime()
    const ticks = generateTicks(t - HOUR, t + HOUR, pxPerMs)
    expect(ticks.find(k => k.t === t)!.label).toBe('8PM')
    expect(ticks.find(k => k.t === t + 30 * MINUTE)!.label).toBe('08:30')
  })

  it('snaps to the same ticks it draws in vertical', () => {
    const t = new Date(2026, 9, 2, 13, 37).getTime()
    const pxPerMs = 70 / HOUR
    const snapped = nearestFinestTick(t, pxPerMs, 48)
    expect(snapped).toBe(new Date(2026, 9, 2, 13, 30).getTime())
    expect(generateTicks(t - HOUR, t + HOUR, pxPerMs, 600, 48).map(k => k.t)).toContain(snapped)
  })
})

describe('calendar boundaries', () => {
  it('aligns weeks to Sunday midnight and months to the 1st', () => {
    const thu = new Date(2026, 9, 1, 15, 0).getTime() // Thu Oct 1 2026
    expect(new Date(firstCalendarBoundaryAtOrBefore(thu, 'week')).getDay()).toBe(0)
    expect(new Date(firstCalendarBoundaryAtOrBefore(thu, 'month')).getDate()).toBe(1)
    const jan1 = new Date(firstCalendarBoundaryAtOrBefore(thu, 'year'))
    expect([jan1.getMonth(), jan1.getDate(), jan1.getHours()]).toEqual([0, 1, 0])
  })
  it('adds calendar months without day overflow', () => {
    const jan = new Date(2026, 0, 1).getTime()
    expect(new Date(addCalendar(jan, 'month', 1)).getMonth()).toBe(1)
  })
  it('aligns 6-hour ticks to local 00/06/12/18', () => {
    const t = new Date(2026, 9, 2, 14, 37).getTime()
    expect(new Date(firstDurationBoundaryAtOrBefore(t, 6 * HOUR)).getHours()).toBe(12)
  })
})

describe('generateTicks', () => {
  const start = new Date(2026, 9, 2, 12, 0).getTime()
  const end = start + 6 * HOUR
  const pxPerMs = SCREEN / (end - start)

  it('returns sorted, unique timestamps within range', () => {
    const ticks = generateTicks(start, end, pxPerMs)
    const ts = ticks.map(t => t.t)
    expect(ts).toEqual([...ts].sort((a, b) => a - b))
    expect(new Set(ts).size).toBe(ts.length)
    expect(ts.every(t => t >= start - DAY && t <= end)).toBe(true)
  })

  it('merges coinciding tiers, keeping the tallest mark and a visible label', () => {
    const ticks = generateTicks(start, end, pxPerMs)
    const hourTicks = ticks.filter(t => new Date(t.t).getMinutes() === 0)
    for (const t of hourTicks) {
      expect(t.tier).toBeGreaterThanOrEqual(1)
      expect(t.label).not.toBeNull()
    }
    const noon = ticks.find(t => t.t === start)!
    // Noon is a 6h boundary: tallest mark, but the hour label stays visible.
    expect(noon.style.halfHeight).toBeGreaterThanOrEqual(10)
    expect(noon.label).toBe('12PM')
  })

  it('labels quarter-second ticks with hundredths', () => {
    const t = new Date(2026, 9, 2, 12, 44, 10, 750).getTime()
    expect(formatTickLabel(t, { ms: 250 })).toBe('44:10.75')
    // Whole seconds keep the hour.
    expect(formatTickLabel(new Date(2026, 9, 15, 20, 32, 15).getTime(), { ms: 15 * SECOND })).toBe('08:32:15')
    expect(formatTickLabel(new Date(2026, 9, 15, 0, 5, 1).getTime(), { ms: SECOND })).toBe('12:05:01')
  })

  it('caps tick count per tier', () => {
    expect(generateTicks(0, 1e12, 1, 50).length).toBeLessThanOrEqual(150)
  })
})


describe('nearestFinestTick', () => {
  // 15 minutes at exactly 100px makes 15m the labeled tier and 5m the finest.
  const fiveMinuteZoom = 100 / (15 * MINUTE)
  const tenAm = new Date(2026, 0, 5, 10, 0, 0).getTime()

  it('rounds to the nearest finest tick', () => {
    expect(nearestFinestTick(tenAm + 6 * MINUTE, fiveMinuteZoom)).toBe(tenAm + 5 * MINUTE)
    expect(nearestFinestTick(tenAm + 8 * MINUTE, fiveMinuteZoom)).toBe(tenAm + 10 * MINUTE)
  })

  it('breaks ties toward the earlier tick', () => {
    expect(nearestFinestTick(tenAm + 2.5 * MINUTE, fiveMinuteZoom)).toBe(tenAm)
  })

  it('snaps to local midnight when days are the finest tier', () => {
    const weekZoom = 100 / (7 * DAY)
    expect(nearestFinestTick(new Date(2026, 0, 5, 13).getTime(), weekZoom)).toBe(new Date(2026, 0, 6).getTime())
    expect(nearestFinestTick(new Date(2026, 0, 5, 11).getTime(), weekZoom)).toBe(new Date(2026, 0, 5).getTime())
  })

  it('snaps to 00/06/12/18 local when 6 hours is the finest tier', () => {
    const dayZoom = 100 / DAY
    expect(pickTickTiers(dayZoom)[0].ms).toBe(6 * HOUR)
    expect(nearestFinestTick(new Date(2026, 0, 5, 7, 59).getTime(), dayZoom)).toBe(new Date(2026, 0, 5, 6).getTime())
    expect(nearestFinestTick(new Date(2026, 0, 5, 9, 1).getTime(), dayZoom)).toBe(new Date(2026, 0, 5, 12).getTime())
  })

  it('always lands on a tick that generateTicks draws', () => {
    const t = new Date(2026, 2, 8, 1, 37, 21).getTime() // around the US DST change
    for (const span of [10 * MINUTE, 2 * HOUR, DAY, 10 * DAY, 90 * DAY]) {
      const pxPerMs = SCREEN / span
      const snapped = nearestFinestTick(t, pxPerMs)
      const drawn = generateTicks(t - span, t + span, pxPerMs).map(k => k.t)
      expect(drawn).toContain(snapped)
    }
  })
})

it('day ticks say the day of the week', () => {
  const day = TICK_UNITS.find(u => u.calendar === 'day')!
  const label = formatTickLabel(new Date(2026, 9, 15).getTime(), day)
  expect(label).toMatch(/^Thu Oct 15$/)
})

describe('zoomed out to years', () => {
  it('quarters, then years, then 5 and 10 years', () => {
    const quarter = TICK_UNITS.find(u => u.calendar === 'quarter')!
    const t = new Date(2026, 10, 15).getTime()
    expect(new Date(firstCalendarBoundaryAtOrBefore(t, 'quarter')).getMonth()).toBe(9)
    expect(formatTickLabel(firstCalendarBoundaryAtOrBefore(t, 'quarter'), quarter)).toBe('Q4 2026')
    expect(new Date(addCalendar(firstCalendarBoundaryAtOrBefore(t, 'quarter'), 'quarter', 1)).getFullYear()).toBe(2027)
    expect(new Date(firstCalendarBoundaryAtOrBefore(t, 'decade')).getFullYear()).toBe(2020)
    expect(new Date(addCalendar(firstCalendarBoundaryAtOrBefore(t, 'year5'), 'year5', 1)).getFullYear()).toBe(2030)
    // Ten years on a 1400px screen: years are labeled, quarters are the minor ticks.
    expect(pickTickTiers(1400 / (10 * 365 * DAY)).map(u => u.calendar)).toEqual(['quarter', 'year', 'year5'])
    // A lifetime (150 years): 50-year labels, decades between.
    expect(pickTickTiers(1400 / (150 * 365 * DAY)).map(u => u.calendar)).toEqual(['decade', 'year50', 'century'])
    expect(new Date(firstCalendarBoundaryAtOrBefore(t, 'century')).getFullYear()).toBe(2000)
  })
})

describe('a picked zone to read in', () => {
  afterEach(() => setViewZone(null))

  it('ticks on that zone’s midnights, hours and months, and labels in it', () => {
    setViewZone('Asia/Kolkata')
    // Sat Dec 5 2026, 10:00 UTC = 3:30p IST.
    const t = Date.UTC(2026, 11, 5, 10)
    expect(firstCalendarBoundaryAtOrBefore(t, 'day')).toBe(Date.UTC(2026, 11, 4, 18, 30))
    expect(firstCalendarBoundaryAtOrBefore(t, 'month')).toBe(Date.UTC(2026, 10, 30, 18, 30))
    expect(firstDurationBoundaryAtOrBefore(t + 10 * MINUTE, HOUR)).toBe(Date.UTC(2026, 11, 5, 9, 30))
    expect(firstDurationBoundaryAtOrBefore(t, 6 * HOUR)).toBe(Date.UTC(2026, 11, 5, 6, 30))
    expect(addCalendar(Date.UTC(2026, 11, 4, 18, 30), 'month', 1)).toBe(Date.UTC(2026, 11, 31, 18, 30))
    expect(formatTickLabel(Date.UTC(2026, 11, 5, 9, 30), { ms: HOUR })).toBe('3PM')
  })

  it('keeps a day’s wall clock across that zone’s clock change, not the phone’s', () => {
    setViewZone('America/New_York')
    // Sun Nov 1 2026: New York falls back. Midnight to midnight is 25 hours there.
    const sat = Date.UTC(2026, 10, 1, 4)
    expect(addCalendar(sat, 'day', 1) - sat).toBe(25 * HOUR)
  })
})
