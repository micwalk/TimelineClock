// The Agenda's search (the box at its top): one box, whichever tab is open. Each list asks `has`
// with what its row says; `habit` adds an emoji's name ("🏋️ Gym"), so a habit finds its rows.
import { useCallback, useMemo } from 'react'
import { matchesWords } from '../domain/agendaList.ts'
import { useEntities } from '../store/entities.ts'
import { useUi } from '../store/ui.ts'

export interface AgendaSearch {
  /** Something is typed. */
  on: boolean
  /** Whether every word typed is in what a row says. */
  has: (...says: (string | undefined)[]) => boolean
  habit: (tag: string | undefined) => string
}

export function useAgendaSearch(): AgendaSearch {
  const q = useUi(s => s.agendaFilter.q)
  const tags = useEntities(s => s.tags)
  const habit = useCallback((tag: string | undefined) => (tag ? `${tag} ${tags?.find(t => t.id === tag)?.name ?? ''}` : ''), [tags])
  return useMemo(() => ({ on: q.trim() !== '', has: (...says) => matchesWords(q, ...says), habit }), [q, habit])
}
