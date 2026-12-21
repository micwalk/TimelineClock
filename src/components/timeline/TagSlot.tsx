// An instant's emoji tag on its chip (docs/prd_habits.md §2.1, §3): the slot after the star, the
// quick strip over the chip (the 5 recent tags and ⋯), and ‹ › that walk its family.
import { useMemo } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, EllipsisHorizontalIcon, PlusIcon } from '@heroicons/react/20/solid'
import type { InstantRecord } from '../../domain/entities.ts'
import type { TagRecord } from '../../domain/habits.ts'
import { useIconShown, useRecentTags, useTagName, useTagShown } from '../../hooks/useTags.ts'
import { HabitEmoji } from '../common/HabitEmoji.tsx'
import { HABIT_UI, MARKS } from '../../config/labels.ts'
import { useEntities } from '../../store/entities.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { useView } from '../../store/view.ts'
import { TagPicker } from '../common/TagPicker.tsx'
import { growPickerFrom } from '../common/growOrigin.ts'
import { useSheet } from '../../hooks/useSheet.ts'

/** Keeps a name box's focus while a strip or slot is pressed (the strip doesn't end naming). */
const keepFocus = (e: React.MouseEvent) => e.preventDefault()

/**
 * The chip's tag slot, after the star: its emoji (hollow on a plan), or, selected and untagged, a
 * faint dotted ＋. A tap on it (selected) opens or folds the strip.
 */
export function TagSlot({ inst, selected, stripOpen }: { inst: InstantRecord; selected: boolean; stripOpen: boolean }) {
  const shown = useIconShown(inst)
  const name = useTagName(shown?.fixed ? undefined : shown?.tag)
  if (!shown && !selected) return null
  // A sunrise's or sunset's icon: drawn as a habit's emoji is, but never a habit (no picker, no page).
  if (shown?.fixed) return <span className="chip__tag is-fixed" aria-hidden>{shown.tag}</span>
  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!selected) { act.selectInstant(inst.id); return }
    ui.setTagStrip(inst.id, !stripOpen)
  }
  if (!shown) {
    return (
      <button type="button" className={`chip__tag chip__tag--add${stripOpen ? ' is-open' : ''}`} data-no-pan aria-label={HABIT_UI.addTag} title={HABIT_UI.addTag}
        aria-expanded={stripOpen} onMouseDown={keepFocus} onClick={toggle}>
        <PlusIcon aria-hidden />
      </button>
    )
  }
  const label = `${shown.tag} ${name ?? ''}`.trim()
  return (
    <HabitEmoji tag={shown.tag} className={`chip__tag${shown.planned ? ' is-planned' : ''}${stripOpen ? ' is-open' : ''}`} data-no-pan
      aria-label={shown.planned ? `Planned: ${label}` : label} title={selected ? `${label}: tap to change, hold for its habit` : `${label}: hold for its habit`}
      aria-expanded={selected ? stripOpen : undefined} onMouseDown={keepFocus} onTap={toggle} />
  )
}

/** The quick strip over a selected chip: the recent tags (its own lit: a tap takes it off) and ⋯ for the picker. */
export function TagStrip({ inst }: { inst: InstantRecord }) {
  const recents = useRecentTags()
  const shown = useTagShown(inst)
  const current = shown?.tag
  const pick = (tag: string) => {
    act.setTag(inst.id, tag === current ? undefined : tag)
    // Tagged, the strip folds into the slot; the name box stays open ("182.4").
    ui.setTagStrip(inst.id, false)
  }
  const list = current && !recents.some(t => t.id === current) ? [{ id: current, usedAt: 0, createdAt: 0 } as TagRecord, ...recents.slice(0, -1)] : recents
  return (
    <div className="tag-strip glow-box" data-no-pan role="toolbar" aria-label="Tags" onMouseDown={keepFocus} onClick={e => e.stopPropagation()}>
      {list.map(t => (
        <HabitEmoji key={t.id} tag={t.id} className={`tag-strip__tag${t.id === current ? ' is-on' : ''}`} aria-pressed={t.id === current}
          title={t.id === current ? `${HABIT_UI.removeTag}: ${t.id}` : `${t.id} ${t.name ?? ''}`.trim()} onTap={() => pick(t.id)} />
      ))}
      <button type="button" className="tag-strip__more" aria-label={HABIT_UI.more} title={HABIT_UI.more}
        onClick={e => { growPickerFrom(e.currentTarget.closest('.tag-strip')); if (useUi.getState().tagPicker !== inst.id) act.endNaming(); ui.openTagPicker(inst.id) }}>
        <EllipsisHorizontalIcon aria-hidden />
      </button>
    </div>
  )
}

/**
 * ‹ › first among a selected chip's tools (§3.2): the previous and next of its family, its habit's
 * (its emoji between them) or its repeat's (⟳). Dim at an end.
 */
export function FamilySteps({ inst }: { inst: InstantRecord }) {
  const shown = useTagShown(inst)
  // Re-read on any change: a neighbour may come or go.
  const instants = useEntities(s => s.instants)
  const prev = useMemo(() => act.familyNeighbor(inst, -1), [inst, instants]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = useMemo(() => act.familyNeighbor(inst, 1), [inst, instants]) // eslint-disable-line react-hooks/exhaustive-deps
  const what = shown ? shown.tag : MARKS.repeat
  if (!shown && !inst.seriesId) return null
  return (
    <span className="family-steps">
      <button type="button" className="family-steps__btn" disabled={!prev} aria-label={HABIT_UI.prev(what)} title={HABIT_UI.prev(what)} onClick={() => act.stepFamily(inst.id, -1)}>
        <ChevronLeftIcon aria-hidden />
      </button>
      {shown
        ? <HabitEmoji tag={shown.tag} className={`family-steps__what${shown.planned ? ' is-planned' : ''}`} title={HABIT_UI.holdForHabit} onTap={() => {}} />
        : <span className="family-steps__what" aria-hidden>{what}</span>}
      <button type="button" className="family-steps__btn" disabled={!next} aria-label={HABIT_UI.next(what)} title={HABIT_UI.next(what)} onClick={() => act.stepFamily(inst.id, 1)}>
        <ChevronRightIcon aria-hidden />
      </button>
    </span>
  )
}

/** The emoji picker opened from a selected chip's strip (its ⋯), picked for that instant. */
function InstantTagPicker({ inst, current, sheet }: { inst: InstantRecord; current?: string; sheet: boolean }) {
  return (
    <TagPicker current={current} sheet={sheet} className="popover--chip tag-picker--chip"
      onPick={(tag, name) => { act.setTag(inst.id, tag); if (tag && name) act.renameTag(tag, name); ui.setTagStrip(inst.id, false) }}
      onClose={() => ui.openTagPicker(null)} />
  )
}

/** The picker beside its chip, on wide screens; on phones TagPickerSheet shows it. */
export function ChipTagPicker({ inst, current }: { inst: InstantRecord; current?: string }) {
  const sheet = useSheet()
  return sheet ? null : <InstantTagPicker inst={inst} current={current} sheet={false} />
}

/**
 * On phones the chip's picker is a sheet at the top of what is visible, mounted here, with the app,
 * not in the chip: the keyboard resizing the screen moves and can unmount the chip, which took the
 * search box's focus (and the keyboard) with it while an emoji was being typed.
 */
export function TagPickerSheet() {
  const sheet = useSheet()
  const id = useUi(s => s.tagPicker)
  const selected = useView(s => s.currentSelectedInstantId)
  const inst = useEntities(s => (sheet && id ? s.instants.find(i => i.id === id) : undefined))
  if (!sheet || !inst || id !== selected) return null
  return <SheetFor inst={inst} />
}

function SheetFor({ inst }: { inst: InstantRecord }) {
  const shown = useTagShown(inst)
  return <InstantTagPicker inst={inst} current={shown?.tag} sheet />
}
