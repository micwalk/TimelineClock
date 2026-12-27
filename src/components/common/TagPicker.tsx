// The tag picker (docs/prd_habits.md §2.2): the strip's ⋯. One box (search your habits by name, or
// type an emoji to add one, "🧘 Yoga" naming it as it goes), Recent, Your habits, Suggestions while
// there are few, and Remove tag. The Habits tab uses it too: ＋ New habit (`mode: 'new'`: an emoji
// for a habit not there yet) and a habit's emoji changed (`mode: 'change'`: any other, yours to merge
// into). On phones (`sheet`) it is a sheet at the top of what is visible, clear of the keyboard,
// mounted where nothing moves it while you type (the keyboard resizing the screen used to move or
// remount the chip it opened from, taking the box's focus and the keyboard with it).
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EllipsisHorizontalIcon } from '@heroicons/react/20/solid'
import { HabitEmoji } from './HabitEmoji.tsx'
import { TagNames } from './TagNames.tsx'
import type { Subname } from './TagNames.tsx'
import { useRecentTags } from '../../hooks/useTags.ts'
import * as act from '../../store/actions.ts'
import { HABIT_UI } from '../../config/labels.ts'
import type { TagRecord } from '../../domain/habits.ts'
import { TAG_SUGGESTIONS, canonicalTag, recentTags, splitLeadingTag } from '../../domain/habits.ts'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen.ts'
import { reducedMotion } from '../../engine/viewportEngine.ts'
import { growFrames } from '../../domain/growFrom.ts'
import { growPickerFrom, takeGrowOrigin } from './growOrigin.ts'
import { useSheet, useVisibleArea } from '../../hooks/useSheet.ts'

/** How long the picker takes to grow out of its strip, ms. */
const GROW_MS = 240

export interface TagPickerProps {
  current?: string
  /** A tag picked (undefined: Remove tag); `name` names a new one ("🧘 Yoga"). */
  onPick: (tag: string | undefined, name?: string) => void
  onClose: () => void
  className?: string
  /** 'tag' (default): tag something. 'new': a new habit's emoji. 'change': `current`'s emoji changed. */
  mode?: 'tag' | 'new' | 'change'
  /** A sheet at the top of what is visible (phones), over a scrim, instead of a popover where it opens. */
  sheet?: boolean
}

export function TagPicker({ current, onPick, onClose, className = '', mode = 'tag', sheet = false }: TagPickerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLInputElement>(null)
  usePopoverDismiss(ref, onClose)
  useKeepOnScreen(ref, !sheet)
  const area = useVisibleArea(sheet)
  // Opened from a strip, it grows out of it (after useKeepOnScreen has put it where it goes). The
  // box takes the keyboard without scrolling anything to show it (autoFocus would); on a phone only
  // once it has grown, so the keyboard resizing the screen doesn't fight the opening.
  useLayoutEffect(() => {
    const el = ref.current
    const origin = takeGrowOrigin()
    const focus = () => box.current?.focus({ preventScroll: true })
    const r = el?.getBoundingClientRect()
    const frames = el && r && origin && !reducedMotion() && typeof el.animate === 'function'
      ? growFrames(origin.box, { left: r.left, top: r.top, width: r.width, height: r.height }, origin.radius)
      : null
    if (!el || !frames) { focus(); return }
    if (!sheet) focus()
    el.classList.add('is-growing')
    const anim = el.animate(frames.map(f => ({ transform: f.transform, clipPath: f.clipPath })), { duration: GROW_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
    let live = true
    const done = () => {
      if (!live) return
      el.classList.remove('is-growing')
      if (sheet) focus()
    }
    anim.finished.then(done, done)
    return () => { live = false; anim.cancel(); el.classList.remove('is-growing') }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const tags = useEntities(s => s.tags)
  const n = useSettings(s => s.tunables.recentTagCount ?? 5)
  const [q, setQ] = useState('')
  const typed = splitLeadingTag(q)
  const words = (typed.tag ? '' : q).trim().toLowerCase()
  const live = useMemo(() => (tags ?? []).filter(t => !t.archived && !(mode === 'change' && t.id === current)), [tags, mode, current])
  const recents = useMemo(() => (mode === 'tag' ? recentTags(live, n) : []), [live, n, mode])
  const yours = useMemo(() => (mode === 'new' ? [] : [...live].sort((a, b) => (a.name && b.name ? a.name.localeCompare(b.name) : a.name ? -1 : b.name ? 1 : b.usedAt - a.usedAt))), [live, mode])
  const matches = (t: TagRecord) => !words || (t.name ?? '').toLowerCase().includes(words)
  const pick = (tag: string | undefined, name?: string) => { onPick(tag, name); onClose() }
  const have = (e: string) => (tags ?? []).some(t => !t.archived && t.id === canonicalTag(e))
  const suggestions = mode !== 'tag' || live.length < 8 ? TAG_SUGGESTIONS.filter(e => !have(e) && canonicalTag(e) !== current) : []
  const typedLabel = typed.tag && mode === 'new' && have(typed.tag) ? HABIT_UI.openExisting(typed.tag) : typed.tag ? HABIT_UI.pickTyped(typed.tag) : ''
  const title = mode === 'new' ? HABIT_UI.newHabitTitle : mode === 'change' && current ? HABIT_UI.changeEmojiTitle(current) : HABIT_UI.pickerTitle
  const button = (t: TagRecord) => (
    <button key={t.id} type="button" className={`tag-picker__row${t.id === current ? ' is-on' : ''}`} aria-pressed={t.id === current} onClick={() => pick(t.id)}>
      <span className="tag-picker__emoji">{t.id}</span>
      <span className="tag-picker__name">{t.name}</span>
    </button>
  )
  const picker = (
    <div ref={ref} className={`popover tag-picker glow-box ${sheet ? 'tag-picker--sheet' : className}`} role="dialog" aria-label={title} data-no-pan
      style={sheet && area ? { top: area.top + 10, maxHeight: area.height - 20 } : undefined}
      onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      {mode !== 'tag' && <h3 className="tag-picker__title">{title}</h3>}
      <input ref={box} className="tag-picker__box" value={q} placeholder={HABIT_UI.search} aria-label={HABIT_UI.search}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && typed.tag) pick(typed.tag, typed.name || undefined) }} />
      {typed.tag && (
        <button type="button" className="tag-picker__use" onClick={() => pick(typed.tag, typed.name || undefined)}>
          <span className="tag-picker__emoji">{typed.tag}</span>{typedLabel}{typed.name ? `: ${typed.name}` : ''}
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
      {current && mode === 'tag' && <button type="button" className="tag-picker__remove" onClick={() => pick(undefined)}>{HABIT_UI.removeTag}</button>}
    </div>
  )
  if (!sheet) return picker
  // The scrim is outside the picker: a press on it is a press outside, which closes it (usePopoverDismiss).
  return createPortal(<div className="tag-picker__scrim">{picker}</div>, document.body)
}

/**
 * A habit picked in a panel (a todo's, an Agenda row's: docs/prd_habits.md §2.5): the recent tags
 * on one line (its own lit: a tap takes it off) and ⋯ for the picker, then, once it has one, that
 * emoji's subcategories (`sub`).
 */
export function TagPickRow({ id, current, onSet, onName = act.renameTag, sub }: {
  id: string; current?: string; onSet: (tag: string | undefined) => void
  /** A name typed with a new one ("🧘 Yoga"): named at once, unless the caller keeps it for later. */
  onName?: (tag: string, name: string) => void
  /** Which of its emoji's subcategories it is, picked here too. */
  sub?: Subname
}) {
  const [picker, setPicker] = useState(false)
  const sheet = useSheet()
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
          <button type="button" className="tag-strip__more" aria-label={HABIT_UI.more} title={HABIT_UI.more} aria-expanded={picker}
            onClick={e => { if (!picker) growPickerFrom(e.currentTarget.closest('.todo-tag-pick__row')); setPicker(o => !o) }}>
            <EllipsisHorizontalIcon aria-hidden />
          </button>
          {picker && (
            <TagPicker current={current} className="tag-picker--panel" sheet={sheet}
              onPick={(tag, name) => { onSet(tag); if (tag && name) onName(tag, name); setPicker(false) }}
              onClose={() => setPicker(false)} />
          )}
        </span>
      </div>
      {current && sub && <TagNames key={current} tag={current} {...sub} />}
    </div>
  )
}
