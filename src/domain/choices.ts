// What was done, read from a name (docs/prd_reminders.md §2.1, §2.2). Two things an entry's name can
// say, so that nothing else has to be stored: which of an emoji's subcategories it is ("Med A" under 💊), and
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

/** A choice that starts with a number ("5", "5 mg"): the number, and the rest. */
const numbered = (s: string) => /^(\d+(?:[.,]\d+)?)(?:\s?\p{L}{1,3})?$/u.exec(s)?.[1]

/** Where a word ends or begins a name (`pattern`: a regular expression's source). */
function wordAt(label: string, pattern: string): { start: number; end: number } | null {
  const end = new RegExp(`(?:^|\\s)(${pattern})\\s*$`, 'iu').exec(label)
  if (end) return { start: end.index + end[0].indexOf(end[1]), end: label.length }
  const start = new RegExp(`^\\s*(${pattern})(?=\\s|$)`, 'iu').exec(label)
  return start ? { start: 0, end: start[0].length } : null
}

function findChoice(label: string, gaps: readonly GapChoice[] | undefined) {
  if (!label.trim() || !gaps) return null
  // The longest first: "half" never hides "one and a half".
  const list = [...gaps].sort((a, b) => b.choice.length - a.choice.length)
  for (const g of list) {
    const at = wordAt(label, escaped(g.choice))
    if (at) return { gap: g, ...at }
  }
  // A number goes with or without its short unit: "5", "5mg" and "5 mg" are all the choice "5 mg" (or "5").
  for (const g of list) {
    const n = numbered(g.choice)
    const at = n && wordAt(label, `${escaped(n)}(?:\\s?\\p{L}{1,3})?`)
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
