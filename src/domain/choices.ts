// What was done, read from a name (docs/prd_reminders.md §2.1, §2.2). Two things an entry's name can
// say, so that nothing else has to be stored: which of an emoji's names it is ("Med A" under 💊), and
// which of its repeat's choices ("8"), each with its own gap to the next. "Med A 8" says both. Pure.

/** One thing you may do, and how long until the next one after it. */
export interface GapChoice { choice: string; ms: number }

/** The most choices a repeat has (a button each on its ringing card). */
export const MAX_CHOICES = 4
const MAX_WORD = 24
/** The most names an emoji has, and how long one is. */
export const MAX_NAMES = 24
const MAX_NAME = 40
/** A gap: from a minute to a year. */
const MIN_GAP = 60_000
const MAX_GAP = 366 * 24 * 60 * 60_000

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
const isNumber = (s: string) => /^\d+(?:[.,]\d+)?$/.test(s)

/** Choices from untrusted input: words or numbers, each once, with a gap; undefined when none are left. */
export function cleanGaps(raw: unknown): GapChoice[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: GapChoice[] = []
  for (const x of raw) {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const choice = typeof r.choice === 'string' ? r.choice.trim().replace(/\s+/g, ' ').slice(0, MAX_WORD) : ''
    if (!choice || typeof r.ms !== 'number' || !Number.isFinite(r.ms) || r.ms < MIN_GAP || r.ms > MAX_GAP) continue
    if (out.some(g => same(g.choice, choice)) || out.length >= MAX_CHOICES) continue
    out.push({ choice, ms: Math.round(r.ms / MIN_GAP) * MIN_GAP })
  }
  return out.length > 0 ? out : undefined
}

/** Names from untrusted input: each once, trimmed; undefined when none are left. */
export function cleanNames(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: string[] = []
  for (const x of raw) {
    const name = typeof x === 'string' ? x.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) : ''
    if (name && out.length < MAX_NAMES && !out.some(n => same(n, name))) out.push(name)
  }
  return out.length > 0 ? out : undefined
}

/** Where a word (or, for a number, it and a short unit: "8 mg") ends or begins a name. */
function choiceAt(label: string, choice: string): { start: number; end: number } | null {
  const word = escaped(choice) + (isNumber(choice) ? '(?:\\s?\\p{L}{1,3})?' : '')
  const end = new RegExp(`(?:^|\\s)(${word})\\s*$`, 'iu').exec(label)
  if (end) return { start: end.index + end[0].indexOf(end[1]), end: label.length }
  const start = new RegExp(`^\\s*(${word})(?=\\s|$)`, 'iu').exec(label)
  return start ? { start: 0, end: start[0].length } : null
}

function findChoice(label: string, gaps: readonly GapChoice[] | undefined) {
  if (!label.trim() || !gaps) return null
  // The longest first: "half" never hides "one and a half".
  for (const g of [...gaps].sort((a, b) => b.choice.length - a.choice.length)) {
    const at = choiceAt(label, g.choice)
    if (at) return { gap: g, ...at }
  }
  return null
}

/** Which choice a name says, at its end or its start ("Med A 8", "8", "8 mg with food"). */
export const choiceIn = (label: string | undefined, gaps: readonly GapChoice[] | undefined): GapChoice | undefined =>
  findChoice(label ?? '', gaps)?.gap

/** A name saying `choice` instead of the one it said (null: none). */
export function withChoice(label: string, gaps: readonly GapChoice[] | undefined, choice: string | null): string {
  const had = findChoice(label, gaps)
  const rest = had ? `${label.slice(0, had.start)} ${label.slice(had.end)}` : label
  return [rest, choice ?? ''].join(' ').replace(/\s+/g, ' ').trim()
}

/** The number an entry's name says as its choice ("Med A 8": 8), for the habit's Numbers chart. */
export function choiceNumber(label: string | undefined, gaps: readonly GapChoice[] | undefined): number | undefined {
  const c = choiceIn(label, gaps)?.choice
  return c && isNumber(c) ? Number(c.replace(',', '.')) : undefined
}

/** Where a name is in a label, as whole words. */
function nameAt(label: string, name: string): { start: number; end: number } | null {
  const m = new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'iu').exec(label)
  return m ? { start: m.index, end: m.index + m[0].length } : null
}

/** Which of an emoji's names a label says ("Med A 8" → "Med A"), the longest that fits. */
export function nameIn(label: string | undefined, names: readonly string[]): string | undefined {
  if (!label?.trim()) return undefined
  return [...names].sort((a, b) => b.length - a.length).find(n => nameAt(label, n))
}

/** A label saying `name` instead of the one it said, first ("8" → "Med A 8"); null takes it out. */
export function withName(label: string, names: readonly string[], name: string | null): string {
  const had = nameIn(label, names)
  const at = had ? nameAt(label, had) : null
  const rest = at ? `${label.slice(0, at.start)} ${label.slice(at.end)}` : label
  return [name ?? '', rest].join(' ').replace(/\s+/g, ' ').trim()
}

/**
 * Names worth offering for an emoji: what its entries were called at least twice, without their
 * numbers, most used first, less those it has.
 */
export function suggestNames(labels: readonly string[], have: readonly string[], max = 6): string[] {
  const count = new Map<string, { name: string; n: number }>()
  for (const label of labels) {
    const name = label.replace(/(?:^|\s)\d+(?:[.,]\d+)?(?:\s?\p{L}{1,3})?(?=\s|$)/gu, ' ').replace(/\s+/g, ' ').trim()
    if (!name || name.length > MAX_NAME || nameIn(name, have)) continue
    const key = name.toLowerCase()
    const c = count.get(key)
    if (c) c.n++
    else count.set(key, { name, n: 1 })
  }
  return [...count.values()].filter(c => c.n > 1).sort((a, b) => b.n - a.n).slice(0, max).map(c => c.name)
}
