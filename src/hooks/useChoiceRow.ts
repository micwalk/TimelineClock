// What the row over a selected chip offers (components/timeline/ChoiceRow, docs/prd_reminders.md).
import { useMemo } from 'react'
import type { InstantRecord } from '../domain/entities.ts'
import { nameIn } from '../domain/choices.ts'
import type { GapChoice } from '../domain/choices.ts'
import { habitNames } from '../domain/reminders.ts'
import { useEntities } from '../store/entities.ts'
import * as act from '../store/actions.ts'
import { useTagShown } from './useTags.ts'

const NO_NAMES: string[] = []

/** What the row over a chip would offer: the names it may still say, and the choices of its repeat. */
export function useChoiceRow(inst: InstantRecord, on: boolean, stripOpen: boolean): { names: string[]; gaps?: readonly GapChoice[] } | null {
  const tag = useTagShown(inst)?.tag
  const groups = useEntities(s => s.groups)
  const tags = useEntities(s => s.tags)
  // What happened is asked which it is; a plan only with the emoji strip open (it names its todo), of the names you made.
  const plan = inst.todo?.role === 'at' || inst.todo?.role === 'was'
  const named = on && !!tag && !inst.virtual && (stripOpen || !plan)
  const all = useMemo(() => (named ? habitNames(tag!, { groups: plan ? [] : groups ?? [], tags: tags ?? [] }) : NO_NAMES), [named, plan, tag, groups, tags])
  // eslint-disable-next-line no-restricted-syntax -- which it says, read from what was typed
  const names = stripOpen || (all.length > 1 && !nameIn(inst.ownName, all)) ? all : NO_NAMES
  const gaps = useEntities(s => {
    if (!on || (inst.todo?.role === 'at' && s.todos?.find(t => t.id === inst.todo!.id)?.status !== 'open')) return undefined
    return act.gapsOf(inst)
  })
  return names.length > 0 || gaps ? { names, gaps } : null
}
