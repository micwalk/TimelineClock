// Global keyboard shortcuts (same bindings as the original canvas app).
import { useEffect } from 'react'
import * as act from '../store/actions.ts'
import { dropNamed } from '../components/timeline/plusMorph.ts'
import { moveToCursor } from '../components/timeline/moveToCursor.ts'
import { useView } from '../store/view.ts'
import { ui, useUi } from '../store/ui.ts'

const isTyping = (el: Element | null) =>
  !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)

export function useHotkeys() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // A text box keeps its own undo (Ctrl+Z in what is being typed).
      if (isTyping(document.activeElement)) return
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      // A slider (a zoom strip's handle, the Zoom dialog) steps with the arrows itself.
      if (k.startsWith('Arrow') && document.activeElement?.getAttribute('role') === 'slider') return
      const run = (fn: () => void) => { e.preventDefault(); fn() }
      // Undo / Redo (store/history): Ctrl+Z (⌘Z), Ctrl+Shift+Z or Ctrl+Y.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !useUi.getState().helpOpen) {
        if (k === 'z') return run(e.shiftKey ? act.redo : act.undo)
        if (k === 'y' && !e.shiftKey) return run(act.redo)
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // While Help is open it is modal: only ? and Esc (which closes it) do anything.
      if (useUi.getState().helpOpen) {
        if (k === '?' || k === 'Escape') run(ui.closeHelp)
        return
      }
      switch (k) {
        case 'i': case 'w': return run(act.zoomIn)
        case 'o': case 's': return run(act.zoomOut)
        case 'x': return run(() => act.moveCursorByIncrement(1))
        case 'z': return run(() => act.moveCursorByIncrement(-1))
        case 'r': return run(() => act.focusNow())
        case 'f': return run(act.zoomToNow)
        case 'g': return run(() => ui.setJump(!useUi.getState().jumpOpen))
        case 'd': case 'ArrowRight': case 'ArrowDown': return run(() => act.goToAdjacentInstant(1))
        case 'a': case 'ArrowLeft': case 'ArrowUp': return run(() => act.goToAdjacentInstant(-1))
        case '+': case '=': return run(dropNamed)
        case 'v': return run(act.rotate)
        case 'h': return run(act.toggleCursorHidden)
        case 't': return run(() => ui.setTimerMenu(!useUi.getState().timerMenuOpen))
        case 'l': return run(() => ui.setAlarmMenu(!useUi.getState().alarmMenuOpen))
        case 'n': return run(act.openCapture)
        case 'u': return run(e.shiftKey ? act.redo : act.undo)
        case 'q': return run(() => act.navigateFocusHistory(-1))
        case 'e': return run(() => act.navigateFocusHistory(1))
        // The selected instant comes to the cursor (the button on their lane).
        case 'm': {
          const id = useView.getState().currentSelectedInstantId
          return id && act.canMoveToCursor(id) ? run(() => moveToCursor(id)) : undefined
        }
        // The selected instant's family, previous and next (docs/prd_habits.md §3.2): ‹ › on its chip.
        case '[': case ']': {
          const id = useView.getState().currentSelectedInstantId
          return id ? run(() => act.stepFamily(id, k === ']' ? 1 : -1)) : undefined
        }
        case '?': return run(ui.openHelp)
        case 'Escape': return run(act.escape)
        case 'Enter':
          if (useView.getState().moveMode && !(document.activeElement instanceof HTMLButtonElement)) return run(act.confirmMove)
          return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
