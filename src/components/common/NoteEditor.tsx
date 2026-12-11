import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { NOTE_UI } from '../../config/labels.ts'

/**
 * The box a note is typed in (#36): several lines (Shift+Enter a new line), Enter or Save keeps it,
 * Escape leaves it as it was. Empty removes the note (the caller's action does).
 */
export function NoteEditor({ initial, onCommit, onCancel }: { initial: string; onCommit: (text: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onCommit(value) }
    else if (e.key === 'Escape') { e.preventDefault(); onCancel() }
  }
  return (
    <div className="note-editor">
      <textarea ref={ref} className="note-editor__box glow-box" rows={4} value={value} placeholder={NOTE_UI.placeholder}
        aria-label={NOTE_UI.title} onChange={e => setValue(e.target.value)} onKeyDown={onKeyDown} />
      <div className="note-editor__row">
        <span className="note-editor__hint">{NOTE_UI.hint}</span>
        <button type="button" className="note-editor__save glow-box glow-text" onClick={() => onCommit(value)}>{NOTE_UI.save}</button>
      </div>
    </div>
  )
}
