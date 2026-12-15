// An emoji that stands for a habit (docs/prd_habits.md): a tap does what its place does (pick it,
// open the strip, select the instant); a long-press (or a right-click) opens the habit's page in
// the Agenda's Habits tab.
import type { ButtonHTMLAttributes, MouseEvent } from 'react'
import { useLongPress } from '../../hooks/useLongPress.ts'
import * as act from '../../store/actions.ts'

export function HabitEmoji({ tag, onTap, children, ...rest }: { tag: string; onTap: (e: MouseEvent<HTMLButtonElement>) => void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'type'>) {
  let last: MouseEvent<HTMLButtonElement> | null = null
  const press = useLongPress(() => act.openHabitPage(tag), () => { if (last) onTap(last) })
  return (
    <button type="button" {...rest} {...press}
      onClick={e => { e.stopPropagation(); last = e; press.onClick() }}
      onContextMenu={e => { e.stopPropagation(); press.onContextMenu(e) }}>
      {children ?? tag}
    </button>
  )
}
