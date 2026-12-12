import { memo, useMemo } from 'react'
import { noteParts } from '../../domain/notes.ts'

/**
 * A note's text (#36): plain text, its http(s) links clickable (domain/notes noteParts; nothing
 * else is ever a link). Line breaks kept; clipped to `lines` lines by CSS.
 */
export const NoteText = memo(function NoteText({ note, className = 'note-text', lines }: { note: string; className?: string; lines?: number }) {
  const parts = useMemo(() => noteParts(note), [note])
  return (
    <div className={className} data-no-pan style={lines ? { WebkitLineClamp: lines } : undefined}>
      {parts.map((p, i) => p.kind === 'link'
        ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{p.text}</a>
        : <span key={i}>{p.text}</span>)}
    </div>
  )
})
