// Places the Agenda: inline when docked (bottom or side), or in a modal drawer from the left.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLayout } from '../../store/layout.ts'
import { quietMount, ui, useUi } from '../../store/ui.ts'
import { Agenda } from './Agenda.tsx'
import { Toast } from '../common/Toast.tsx'

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

function Drawer() {
  const ref = useRef<HTMLDivElement>(null)
  // Open again after a zone's remount: already in place, no slide in.
  const [quiet] = useState(quietMount)

  useEffect(() => {
    const el = ref.current
    el?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      // Esc closes the Settings popover or Help first, if one is open.
      if (e.key === 'Escape' && !document.querySelector('.settings__panel') && !useUi.getState().helpOpen) {
        e.preventDefault()
        // Out of select mode first, the drawer staying.
        if (useUi.getState().agendaPicked) ui.setAgendaPicked(null)
        else ui.closeAgenda()
      } else if (e.key === 'Tab' && el && !useUi.getState().helpOpen) {
        const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE))
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.querySelector<HTMLElement>('.tl-agenda-btn')?.focus()
    }
  }, [])

  return createPortal(
    <>
      <div className={`agenda-scrim${quiet ? ' is-quiet' : ''}`} onClick={ui.closeAgenda} />
      <div ref={ref} className={`agenda-drawer glow-box${quiet ? ' is-quiet' : ''}`} role="dialog" aria-modal="true" aria-label="Agenda">
        <Agenda />
        <Toast inDrawer />
      </div>
    </>,
    document.body,
  )
}

export function AgendaShell() {
  const placement = useLayout(s => s.agendaPlacement)
  const open = useUi(s => s.agendaOpen)
  useEffect(() => {
    if (placement !== 'drawer' && open) ui.closeAgenda()
  }, [placement, open])
  if (placement !== 'drawer') return <Agenda />
  return open ? <Drawer /> : null
}
