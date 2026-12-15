// The tag picker (docs/prd_habits.md §2.2): the strip's ⋯. One box (search your habits by name, or
// type an emoji to add one, "🧘 Yoga" naming it as it goes), Recent, Your habits, Suggestions while
// there are few, and Remove tag.
import { useMemo, useRef, useState } from 'react'
import { EllipsisHorizontalIcon } from '@heroicons/react/20/solid'
import { HabitEmoji } from './HabitEmoji.tsx'
import { useRecentTags } from '../../hooks/useTags.ts'
import * as act from '../../store/actions.ts'
import { HABIT_UI } from '../../config/labels.ts'
import type { TagRecord } from '../../domain/habits.ts'
import { TAG_SUGGESTIONS, recentTags, splitLeadingTag } from '../../domain/habits.ts'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen.ts'

export interface TagPickerProps {
  current?: string
  /** A tag picked (undefined: Remove tag); `name` names a new one ("🧘 Yoga"). */
  onPick: (tag: string | undefined, name?: string) => void
  onClose: () => void
  className?: string
}

export function TagPicker({ current, onPick, onClose, className = '' }: TagPickerProps) {
  const ref = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, onClose)
  useKeepOnScreen(ref, true)
  const tags = useEntities(s => s.tags)
  const n = useSettings(s => s.tunables.recentTagCount ?? 5)
  const [q, setQ] = useState('')
  const typed = splitLeadingTag(q)
  const words = (typed.tag ? '' : q).trim().toLowerCase()
  const live = useMemo(() => (tags ?? []).filter(t => !t.archived), [tags])
  const recents = useMemo(() => recentTags(live, n), [live, n])
  const yours = useMemo(() => [...live].sort((a, b) => (a.name && b.name ? a.name.localeCompare(b.name) : a.name ? -1 : b.name ? 1 : b.usedAt - a.usedAt)), [live])
  const matches = (t: TagRecord) => !words || (t.name ?? '').toLowerCase().includes(words)
  const pick = (tag: string | undefined, name?: string) => { onPick(tag, name); onClose() }
  const suggestions = live.length < 8 ? TAG_SUGGESTIONS.filter(e => !live.some(t => t.id === e)) : []
  const button = (t: TagRecord) => (
    <button key={t.id} type="button" className={`tag-picker__row${t.id === current ? ' is-on' : ''}`} aria-pressed={t.id === current} onClick={() => pick(t.id)}>
      <span className="tag-picker__emoji">{t.id}</span>
      <span className="tag-picker__name">{t.name}</span>
    </button>
  )
  return (
    <div ref={ref} className={`popover tag-picker glow-box ${className}`} role="dialog" aria-label={HABIT_UI.pickerTitle} data-no-pan
      onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
      <input className="tag-picker__box" autoFocus value={q} placeholder={HABIT_UI.search} aria-label={HABIT_UI.search}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && typed.tag) pick(typed.tag, typed.name || undefined) }} />
      {typed.tag && (
        <button type="button" className="tag-picker__use" onClick={() => pick(typed.tag, typed.name || undefined)}>
          <span className="tag-picker__emoji">{typed.tag}</span>{HABIT_UI.pickTyped(typed.tag)}{typed.name ? `: ${typed.name}` : ''}
        </button>
      )}
      {!words && recents.length > 0 && (
        <section>
          <h4>{HABIT_UI.recent}</h4>
          <div className="tag-picker__recent">
            {recents.map(t => (
              <button key={t.id} type="button" className={`tag-strip__tag${t.id === current ? ' is-on' : ''}`} aria-pressed={t.id === current} title={t.name ?? ''} onClick={() => pick(t.id)}>{t.id}</button>
            ))}
          </div>
        </section>
      )}
      {yours.some(matches) && (
        <section>
          <h4>{HABIT_UI.yours}</h4>
          <div className="tag-picker__list">{yours.filter(matches).map(button)}</div>
        </section>
      )}
      {!words && suggestions.length > 0 && (
        <section>
          <h4>{HABIT_UI.suggestions}</h4>
          <div className="tag-picker__suggest">
            {suggestions.map(e => <button key={e} type="button" className="tag-strip__tag" onClick={() => pick(e)}>{e}</button>)}
          </div>
        </section>
      )}
      {current && <button type="button" className="tag-picker__remove" onClick={() => pick(undefined)}>{HABIT_UI.removeTag}</button>}
    </div>
  )
}

/**
 * A habit picked in a panel (a todo's, an Agenda row's: docs/prd_habits.md §2.5): the recent tags
 * on one line (its own lit: a tap takes it off) and ⋯ for the picker.
 */
export function TagPickRow({ id, current, onSet }: { id: string; current?: string; onSet: (tag: string | undefined) => void }) {
  const [picker, setPicker] = useState(false)
  const recents = useRecentTags()
  const list = current && !recents.some(t => t.id === current) ? [{ id: current, usedAt: 0, createdAt: 0 } as TagRecord, ...recents.slice(0, -1)] : recents
  return (
    <div className="todo-dur-pick todo-tag-pick" role="group" aria-labelledby={id}>
      <span className="todo-dur-pick__head">
        <span className="todo-dur-pick__label" id={id}>{HABIT_UI.habit}</span>
      </span>
      <div className="todo-tag-pick__row">
        {list.map(t => (
          <HabitEmoji key={t.id} tag={t.id} className={`tag-strip__tag${t.id === current ? ' is-on' : ''}`} aria-pressed={t.id === current}
            title={t.id === current ? `${HABIT_UI.removeTag}: ${t.id}` : `${t.id} ${t.name ?? ''}`.trim()} onTap={() => onSet(t.id === current ? undefined : t.id)} />
        ))}
        <span className="todo-tag-pick__anchor">
          <button type="button" className="tag-strip__more" aria-label={HABIT_UI.more} title={HABIT_UI.more} aria-expanded={picker} onClick={() => setPicker(o => !o)}>
            <EllipsisHorizontalIcon aria-hidden />
          </button>
          {picker && (
            <TagPicker current={current} className="tag-picker--panel"
              onPick={(tag, name) => { onSet(tag); if (tag && name) act.renameTag(tag, name); setPicker(false) }}
              onClose={() => setPicker(false)} />
          )}
        </span>
      </div>
    </div>
  )
}
