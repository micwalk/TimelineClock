// The Agenda's instant lists (components/panels/InstantList): what the filter keeps, the day
// headers that break a long history into days ("Yesterday · Fri, Dec 11", "Thu, Dec 3 · 9 days
// ago"), and how near a row has to be to Now to say "3h ago" itself. Pure; days are the
// timeline's zone's (domain/zones).
import type { InstantRecord } from './entities.ts'
import { openAlarms } from './alarms.ts'
import { formatDayLabel, formatRelativeShort } from './format.ts'
import { DAY } from './time.ts'
import { dispDayStart } from './zones.ts'
import { AGENDA_UI } from '../config/labels.ts'

export interface AgendaFilter {
  /** Words to find in the name (as shown) or the note, case ignored. */
  q: string
  /** Only instants with a name of their own. */
  named: boolean
  /** Only instants with an alarm still to ring. */
  alarms: boolean
  /** Only instants with a note. */
  notes: boolean
}

export const NO_FILTER: AgendaFilter = { q: '', named: false, alarms: false, notes: false }

export const isFiltering = (f: AgendaFilter): boolean => f.q.trim() !== '' || f.named || f.alarms || f.notes

/** Whether `inst` passes the filter; `name` is what its row says (borrowed names count). */
export function matchesFilter(inst: InstantRecord, f: AgendaFilter, name: string): boolean {
  if (f.named && !inst.ownName) return false
  if (f.alarms && openAlarms(inst).length === 0) return false
  if (f.notes && !inst.note) return false
  return matchesWords(f.q, name, inst.ownName, inst.note)
}

/** Whether every word of `q` is somewhere in `says` (what a row says), case ignored; an empty search finds everything. */
export function matchesWords(q: string, ...says: (string | undefined)[]): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const hay = says.filter(Boolean).join(' ').toLowerCase()
  return words.every(w => hay.includes(w))
}

/** Whole calendar days from `now`'s day to `ts`'s (negative: before), on the timeline's clock. */
export function dayOffset(ts: number, now: number): number {
  return Math.round((dispDayStart(ts) - dispDayStart(now)) / DAY)
}

/** "2 days ago", "in 5 days", "3 weeks ago", "in 2 months", "a year ago". */
export function daysWords(days: number): string {
  const n = Math.abs(days)
  const [count, unit] = n < 14 ? [n, 'day'] : n < 60 ? [Math.floor(n / 7), 'week'] : n < 730 ? [Math.floor(n / 30.4375), 'month'] : [Math.floor(n / 365.25), 'year']
  const text = `${count} ${unit}${count === 1 ? '' : 's'}`
  return days < 0 ? `${text} ago` : `in ${text}`
}

/** A day header: its title ("Today", "Thu, Dec 3") and what goes beside it (the date, or how far). */
export function dayHeader(dayTs: number, now: number): { title: string; aside: string; offset: number } {
  const offset = dayOffset(dayTs, now)
  const date = formatDayLabel(dayTs, now)
  if (offset === 0) return { title: AGENDA_UI.today, aside: date, offset }
  if (offset === -1) return { title: AGENDA_UI.yesterday, aside: date, offset }
  if (offset === 1) return { title: AGENDA_UI.tomorrow, aside: date, offset }
  return { title: date, aside: daysWords(offset), offset }
}

/** Rows within this of Now say how far they are themselves ("3h ago"); farther ones leave it to their day's header. */
export const ROW_RELATIVE_MS = 36 * 60 * 60 * 1000

/** "3h 12m ago", "in 5h", or nothing beyond ROW_RELATIVE_MS. */
export function rowRelative(ts: number, now: number): string {
  return Math.abs(ts - now) <= ROW_RELATIVE_MS ? formatRelativeShort(ts - now) : ''
}

export type AgendaEntry =
  | { kind: 'day'; key: string; dayTs: number }
  | { kind: 'instant'; key: string; inst: InstantRecord; index: number }
  | { kind: 'mark'; key: 'now' | 'cursor' }

/** Now or the cursor, between instants: before instant `index` (sorted.length: after the last), on day `dayTs`. */
export interface AgendaMark { key: 'now' | 'cursor'; index: number; dayTs: number }

/**
 * Time-sorted instants with a header before each day's first one, and Now (and the cursor) where
 * they fall, under their own day's header even when nothing else is on that day. `index` is the
 * instant's place in `sorted`.
 */
export function agendaEntries(sorted: readonly InstantRecord[], marks: readonly AgendaMark[] = []): AgendaEntry[] {
  const out: AgendaEntry[] = []
  let day = NaN
  const toDay = (d: number) => {
    if (d === day) return
    day = d
    out.push({ kind: 'day', key: `day:${d}`, dayTs: d })
  }
  const placeMarks = (i: number) => {
    for (const m of marks) {
      if (m.index !== i) continue
      toDay(m.dayTs)
      out.push({ kind: 'mark', key: m.key })
    }
  }
  sorted.forEach((inst, index) => {
    placeMarks(index)
    toDay(dispDayStart(inst.tsEpochMs))
    out.push({ kind: 'instant', key: inst.id, inst, index })
  })
  placeMarks(sorted.length)
  return out
}
