// Which of its emoji's subcategories something is, under the emoji in a panel's picker (a todo's
// row, an Agenda row's; owner 2026-12-27): 💊 then [Med A] [Vitamin D] [＋]. Picked, it goes into the
// name, as over a selected chip (timeline/ChoiceRow); ＋ adds one and picks it.
import { useMemo, useState } from 'react'
import { PlusIcon } from '@heroicons/react/20/solid'
import { nameIn } from '../../domain/choices.ts'
import { habitNames } from '../../domain/reminders.ts'
import { useEntities } from '../../store/entities.ts'
import { CHOICE_UI } from '../../config/labels.ts'
import { InlineInput } from './InlineInput.tsx'

export interface Subname {
  /** What it is called now. */
  label: string
  /** A todo (or its plan): only the subcategories you made, not the names of other repeats with this emoji. */
  plan: boolean
  /** Picked (null: none of them); `add`: a new one. */
  onPick: (name: string | null, add?: boolean) => void
}

export function TagNames({ tag, label, plan, onPick }: Subname & { tag: string }) {
  const [adding, setAdding] = useState(false)
  const tags = useEntities(s => s.tags)
  const groups = useEntities(s => s.groups)
  const names = useMemo(() => habitNames(tag, { groups: plan ? [] : groups ?? [], tags: tags ?? [] }), [tag, plan, groups, tags])
  const on = nameIn(label, names)
  return (
    <div className="habit-names tag-names" role="group" aria-label={CHOICE_UI.names}>
      {names.map(n => (
        <button key={n} type="button" className={`habit-name${n === on ? ' is-on' : ''}`} aria-pressed={n === on} title={CHOICE_UI.pickName(n)}
          onClick={() => onPick(n === on ? null : n)}>{n}</button>
      ))}
      {adding
        ? <InlineInput initial="" ariaLabel={CHOICE_UI.addName} placeholder={CHOICE_UI.namePlaceholder} className="habit-page__name-input habit-name__box"
          onCommit={v => { setAdding(false); if (v.trim()) onPick(v.trim(), true) }} onCancel={() => setAdding(false)} />
        : (
          <button type="button" className="habit-name habit-name--add" aria-label={CHOICE_UI.addName} title={CHOICE_UI.addName} onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden />{names.length === 0 && CHOICE_UI.addName}
          </button>
        )}
    </div>
  )
}
