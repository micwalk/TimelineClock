/**
 * Notes on instants (#36): free text on any instant, plain text with clickable links.
 * Pure: the sanitizer (storage and imports) and the split into text and links for display.
 */

/** The longest note kept; anything past it is cut (a note is a few lines, not a document). */
export const NOTE_MAX_CHARS = 4000

/** A note as stored: a string with line endings made `\n`, trimmed, cut to NOTE_MAX_CHARS; empty or not a string reads as none. */
export function sanitizeNote(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.replace(/\r\n?/g, '\n').trim().slice(0, NOTE_MAX_CHARS).trim()
  return text || undefined
}

export type NotePart = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string }

// http(s) links, up to whitespace; trailing punctuation that usually ends a sentence is left out.
const LINK = /https?:\/\/[^\s<>"']+/gi
const TRAILING = /[.,;:!?)\]}'"]+$/

/**
 * Splits a note into text and links (http and https only: nothing else is ever a link, so a
 * `javascript:` in a note stays text). A closing bracket stays in the link when it has its opener there.
 */
export function noteParts(note: string): NotePart[] {
  const parts: NotePart[] = []
  let last = 0
  for (const m of note.matchAll(LINK)) {
    let url = m[0]
    let trail = url.match(TRAILING)?.[0] ?? ''
    if (trail.startsWith(')') && (url.match(/\(/g)?.length ?? 0) > 0) {
      // "(see https://en.wikipedia.org/wiki/Foo_(bar))": keep the balanced one
      const opens = url.match(/\(/g)?.length ?? 0
      const closes = url.slice(0, url.length - trail.length).match(/\)/g)?.length ?? 0
      const keep = Math.max(0, Math.min(opens - closes, trail.match(/^\)+/)?.[0].length ?? 0))
      trail = trail.slice(keep)
    }
    url = url.slice(0, url.length - trail.length)
    const start = m.index ?? 0
    if (!/^https?:\/\/[^/?#\s]+/i.test(url)) continue
    if (start > last) parts.push({ kind: 'text', text: note.slice(last, start) })
    parts.push({ kind: 'link', text: url, href: url })
    last = start + url.length
  }
  if (last < note.length) parts.push({ kind: 'text', text: note.slice(last) })
  return parts
}

/** How many words, and characters, of a note an unnamed chip shows in its name's place. */
export const NOTE_PREVIEW_WORDS = 3
export const NOTE_PREVIEW_CHARS = 22

/**
 * The first few words of a note, for an unnamed instant's chip ("Two cups jasmine…"): its first
 * line with words in it, links read as their site ("example.com"), cut at NOTE_PREVIEW_WORDS words
 * or NOTE_PREVIEW_CHARS characters (a long word is cut mid-word), "…" when anything was left out.
 */
export function notePreview(note: string, words = NOTE_PREVIEW_WORDS, chars = NOTE_PREVIEW_CHARS): string {
  const lines = note.split('\n').map(l => l.trim()).filter(Boolean)
  if (lines.length === 0) return ''
  const all = lines[0].split(/\s+/).map(w => {
    if (!/^https?:\/\//i.test(w)) return w
    try { return new URL(w).hostname.replace(/^www\./, '') } catch { return w }
  })
  let out = ''
  let cut = all.length > words || lines.length > 1
  for (const w of all.slice(0, words)) {
    const next = out ? `${out} ${w}` : w
    if (next.length > chars) {
      cut = true
      if (!out) out = w.slice(0, chars)
      break
    }
    out = next
  }
  out = out.replace(/[\s.,;:!?—–-]+$/, '')
  return cut ? `${out}…` : out
}
