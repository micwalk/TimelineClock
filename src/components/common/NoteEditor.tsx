import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CheckIcon, TrashIcon } from '@heroicons/react/24/outline'
import { NOTE_UI } from '../../config/labels.ts'
import { roomBelow } from '../../hooks/useFitBelow.ts'

/**
 * A note typed in place (#36): the note in its chip's card becomes this field (lit, so typing reads
 * apart from reading), growing with what is typed, up to the room left on screen (then it
 * scrolls; its ✓ stays in view). Enter is a new line (owner 2026-12-11): ✓, a tap elsewhere or
 * Ctrl+Enter keeps it, so nothing typed is lost without asking; Escape leaves it as it was, and
 * a saved change is taken back with the app's Undo (one step, owner 2026-12-11: no undo of its own). Empty, or the trash, removes the note (the caller's action does).
 */
export function NoteEditor({ initial, onCommit, onCancel }: { initial: string; onCommit: (text: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  const footRef = useRef<HTMLDivElement>(null)
  // Grow with its text, up to the room left under it on screen less its footer (then it scrolls).
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const room = roomBelow(el) - (footRef.current?.offsetHeight ?? 0) - 12
    el.style.height = `${Math.max(40, Math.min(el.scrollHeight, room))}px`
  }, [value])
  // Ended once: Enter or ✓ also blur the box, which would commit again.
  const done = useRef(false)
  const finish = (fn: () => void) => { if (done.current) return; done.current = true; fn() }
  const commit = (text: string) => finish(() => onCommit(text))
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commit(value) }
    else if (e.key === 'Escape') { e.preventDefault(); finish(onCancel) }
  }
  // The footer's buttons keep the box focused on press, so the tap acts before any blur.
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()
  return (
    <div className="chip-note chip-note--editing" data-no-pan onClick={e => e.stopPropagation()}>
      <div className="chip-note__body">
        <textarea ref={ref} className="chip-note__input" rows={1} value={value} placeholder={NOTE_UI.placeholder}
          aria-label={NOTE_UI.title} onChange={e => setValue(e.target.value)} onKeyDown={onKeyDown}
          onBlur={() => commit(value)} />
        <div ref={footRef} className="chip-note__foot">
          <span className="chip-note__hint">{NOTE_UI.hint}</span>
          {initial && (
            <button type="button" className="chip-note__btn chip-note__btn--remove" aria-label={NOTE_UI.remove} title={NOTE_UI.remove}
              onMouseDown={keepFocus} onClick={() => commit('')}>
              <TrashIcon aria-hidden />
            </button>
          )}
          <button type="button" className="chip-note__btn chip-note__btn--save" aria-label={NOTE_UI.save} title={NOTE_UI.save}
            onMouseDown={keepFocus} onClick={() => commit(value)}>
            <CheckIcon aria-hidden />
          </button>
        </div>
      </div>
    </div>
  )
}
