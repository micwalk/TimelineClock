import { describe, expect, it } from 'vitest'
import { NOTE_MAX_CHARS, noteParts, sanitizeNote } from './notes'
import { sanitizeInstants } from './entities'

describe('sanitizeNote', () => {
  it('keeps text, trims it and normalizes line endings', () => {
    expect(sanitizeNote('  oven 400°\r\nrack 2 \r')).toBe('oven 400°\nrack 2')
  })
  it('reads empty and non-strings as none', () => {
    expect(sanitizeNote('   ')).toBeUndefined()
    expect(sanitizeNote(42)).toBeUndefined()
    expect(sanitizeNote(null)).toBeUndefined()
  })
  it('cuts long notes', () => {
    expect(sanitizeNote('x'.repeat(NOTE_MAX_CHARS + 50))).toHaveLength(NOTE_MAX_CHARS)
  })
  it('is applied to instants from storage or a file', () => {
    const [a, b] = sanitizeInstants([
      { id: 'a', tsEpochMs: 1, label: '', note: ' hi ' },
      { id: 'b', tsEpochMs: 2, label: '', note: { evil: true } },
    ])
    expect(a.note).toBe('hi')
    expect(b).not.toHaveProperty('note')
  })
})

describe('noteParts', () => {
  it('splits text and http(s) links', () => {
    expect(noteParts('see https://a.com/x?y=1 and http://b.org.')).toEqual([
      { kind: 'text', text: 'see ' },
      { kind: 'link', text: 'https://a.com/x?y=1', href: 'https://a.com/x?y=1' },
      { kind: 'text', text: ' and ' },
      { kind: 'link', text: 'http://b.org', href: 'http://b.org' },
      { kind: 'text', text: '.' },
    ])
  })
  it('never links other schemes', () => {
    expect(noteParts('javascript:alert(1) ftp://x.com')).toEqual([{ kind: 'text', text: 'javascript:alert(1) ftp://x.com' }])
  })
  it('keeps a balanced closing bracket and drops a sentence one', () => {
    expect(noteParts('(https://en.wikipedia.org/wiki/Foo_(bar))').map(p => p.text)).toEqual(['(', 'https://en.wikipedia.org/wiki/Foo_(bar)', ')'])
    expect(noteParts('(https://a.com)').map(p => p.text)).toEqual(['(', 'https://a.com', ')'])
  })
  it('plain text is one part; empty is none', () => {
    expect(noteParts('rice on')).toEqual([{ kind: 'text', text: 'rice on' }])
    expect(noteParts('')).toEqual([])
  })
})
