// A short note over the bottom of the timeline with one choice, gone by itself after a few
// seconds (store/ui showToast): "Laundry is back on the list · Delete todo". Esc or ✕ closes it.
// Phase 2a's Undo (docs/prd_todos_phase2.md) is meant to speak through it too.
import { useEffect } from 'react'
import { XMarkIcon } from '@heroicons/react/20/solid'
import { ui, useUi } from '../../store/ui.ts'
import { useLayout } from '../../store/layout.ts'
import { IconButton } from './IconButton.tsx'

/**
 * `inDrawer`: the copy in the Agenda drawer, shown while the drawer is open (over the timeline's,
 * which the drawer would cover: a delete from an Agenda row offers Undo there).
 */
export function Toast({ inDrawer = false }: { inDrawer?: boolean }) {
  const agendaOpen = useUi(s => s.agendaOpen)
  const drawerOpen = useLayout(s => s.agendaPlacement) === 'drawer' && agendaOpen
  const toast = useUi(s => (drawerOpen === inDrawer ? s.toast : null))
  useEffect(() => {
    if (!toast) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') ui.closeToast() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toast])
  if (!toast) return null
  return (
    <div key={toast.n} className="toast glow-box" role="status" aria-live="polite" data-no-pan>
      <span className="toast__text">{toast.text}</span>
      {[toast.action, ...(toast.more ?? [])].filter(a => !!a).map((a, k) => (
        <button key={k} type="button" className={`toast__action glow-box${a.danger ? ' is-danger' : ''}${k > 0 ? ' toast__action--more' : ''}`}
          onClick={() => { a.run(); ui.closeToast() }}>
          {a.label}
        </button>
      ))}
      <IconButton icon={XMarkIcon} label="Close" color="var(--ink-dim)" bare onClick={() => ui.closeToast()} />
    </div>
  )
}
