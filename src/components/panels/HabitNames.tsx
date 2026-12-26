// An emoji's names on its habit page (sub-habits, docs/prd_reminders.md §2.1): All, then each; the
// one picked is what the page below shows. ＋ adds one, offering what its entries were often called.
import { useMemo, useState } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { nameIn, suggestNames } from '../../domain/choices.ts'
import { CHOICE_UI } from '../../config/labels.ts'
import type { Habit } from '../../hooks/useHabits.ts'
import * as act from '../../store/actions.ts'
import { InlineInput } from '../common/InlineInput.tsx'

export function HabitNames({ habit: h, names, on, onPick }: { habit: Habit; names: string[]; on: string | null; onPick: (name: string | null) => void }) {
  const [adding, setAdding] = useState(false)
  const own = h.tag.names ?? []
  const labels = useMemo(() => h.actuals.map(a => a.label), [h.actuals])
  const suggested = useMemo(() => (adding ? suggestNames(labels, names) : []), [adding, labels, names])
  const count = (name: string) => labels.filter(l => nameIn(l, names) === name).length
  const add = (name: string) => { if (name.trim()) act.setTagNames(h.tag.id, [...own, name]) }
  return (
    <div className="habit-names" role="group" aria-label={CHOICE_UI.names}>
      {names.length > 0 && <button type="button" className={`habit-name${on === null ? ' is-on' : ''}`} aria-pressed={on === null} onClick={() => onPick(null)}>{CHOICE_UI.namesAll}</button>}
      {names.map(n => (
        <span key={n} className={`habit-name${on === n ? ' is-on' : ''}`}>
          <button type="button" aria-pressed={on === n} onClick={() => onPick(on === n ? null : n)}>{n} <small>{count(n)}</small></button>
          {on === n && own.includes(n) && (
            <button type="button" className="habit-name__x" aria-label={CHOICE_UI.removeName(n)} title={CHOICE_UI.removeName(n)}
              onClick={() => { act.setTagNames(h.tag.id, own.filter(x => x !== n)); onPick(null) }}><XMarkIcon aria-hidden /></button>
          )}
        </span>
      ))}
      {adding
        ? <InlineInput initial="" ariaLabel={CHOICE_UI.addName} placeholder={CHOICE_UI.namePlaceholder} className="habit-page__name-input habit-name__box"
          onCommit={v => { add(v); setAdding(false) }} onCancel={() => setAdding(false)} />
        : (
          <button type="button" className="habit-name habit-name--add" aria-label={CHOICE_UI.addName} title={CHOICE_UI.addName} onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden />{names.length === 0 && CHOICE_UI.addName}
          </button>
        )}
      {suggested.length > 0 && (
        <div className="habit-names__suggest">
          <span>{CHOICE_UI.suggested}</span>
          {suggested.map(n => (
            // Down, not up: the box losing focus closes it (and these).
            <button key={n} type="button" className="habit-name" onPointerDown={e => { e.preventDefault(); add(n) }}>{n}</button>
          ))}
        </div>
      )}
    </div>
  )
}
