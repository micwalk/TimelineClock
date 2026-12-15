// The Agenda's Habits tab (docs/prd_habits.md §4): one row per emoji tag, last used first, with a
// week strip, how often and when, and its todo, numbers or snoozes; ＋ logs it now. A tap opens its
// page. Names with emoji not yet tags are offered for review on top (§2.3).
import { useMemo, useState } from 'react'
import { PlusIcon } from '@heroicons/react/20/solid'
import { HABIT_UI } from '../../config/labels.ts'
import { emojiInNames, reviewGroups } from '../../domain/habits.ts'
import { storedInstants } from '../../domain/entities.ts'
import { dispParts } from '../../domain/zones.ts'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import type { Habit } from '../../hooks/useHabits.ts'
import { useHabits } from '../../hooks/useHabits.ts'
import { HabitPage } from './HabitPage.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { TagReview } from './TagReview.tsx'

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

export function HabitsList() {
  const habits = useHabits()
  const open = useUi(s => s.habitOpen)
  const reviewOpen = useUi(s => s.tagReviewOpen)
  const [showArchived, setShowArchived] = useState(false)
  const page = open ? habits.find(h => h.tag.id === open) : undefined
  if (reviewOpen) return <TagReview />
  if (page) return <HabitPage habit={page} />
  const live = habits.filter(h => !h.tag.archived)
  const archived = habits.filter(h => h.tag.archived)
  return (
    <div className="habits" role="tabpanel">
      <ReviewCard />
      {live.length === 0 ? <p className="list-empty">{HABIT_UI.empty}</p> : (
        <>
          <div className="habit-head" aria-hidden>
            <span>{HABIT_UI.lastUsed}</span>
            <span className="habit-week">{live[0].week.map(c => <span key={c.start}>{DAY_LETTERS[dispParts(c.start).weekday]}</span>)}</span>
          </div>
          {live.map(h => <HabitRow key={h.tag.id} habit={h} />)}
        </>
      )}
      {archived.length > 0 && (
        <>
          <button type="button" className="habit-archived" aria-expanded={showArchived} onClick={() => setShowArchived(o => !o)}>
            {showArchived ? '▾' : '▸'} {HABIT_UI.archived(archived.length)}
          </button>
          {showArchived && archived.map(h => <HabitRow key={h.tag.id} habit={h} />)}
        </>
      )}
    </div>
  )
}

function HabitRow({ habit: h }: { habit: Habit }) {
  const name = h.tag.name
  // Unnamed: a tap on "Name this…" names it right there (it never opens the page first). A
  // name left blank on purpose (a space typed) shows nothing.
  const [naming, setNaming] = useState(false)
  const open = () => { if (!naming) ui.openHabit(h.tag.id) }
  return (
    <div className={`habit-row${h.tag.archived ? ' is-archived' : ''}`}>
      <div className="habit-row__open" role="button" tabIndex={0} onClick={open} aria-label={`${h.tag.id} ${name ?? ''}: open`}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); open() } }}>
        <span className="habit-row__emoji" aria-hidden>{h.tag.id}</span>
        {naming ? (
          <span className="habit-row__name" onClick={e => e.stopPropagation()}>
            <InlineInput initial="" ariaLabel={HABIT_UI.nameTag(h.tag.id)} placeholder={HABIT_UI.namePlaceholder} className="habit-row__name-input chip-input glow-box"
              onCommit={v => { act.renameTag(h.tag.id, v); setNaming(false) }} onCancel={() => setNaming(false)} />
          </span>
        ) : name === undefined ? (
          <button type="button" className="habit-row__name is-unnamed" onClick={e => { e.stopPropagation(); setNaming(true) }}>{HABIT_UI.nameThis}</button>
        ) : <span className="habit-row__name">{name}</span>}
        <span className="habit-week" aria-label="The last 7 days">
          {h.week.map(c => (
            <span key={c.start} className={`habit-cell${c.count > 0 ? ' is-on' : ''}${c.planned > 0 ? ' has-plan' : ''}${c.planned > 0 && c.plannedDone >= c.planned ? ' is-done' : ''}`}
              style={c.count > 0 ? { ['--n' as string]: Math.min(1, 0.35 + 0.3 * c.count) } : undefined}
              title={`${c.count}${c.planned ? ` · planned ${c.planned}` : ''}`} />
          ))}
        </span>
        <span className="habit-row__line">{h.line1}</span>
        {h.line2 && <span className={`habit-row__line${h.line2IsTodo ? ' is-todo' : ''}`}>{h.line2}</span>}
      </div>
      {!h.tag.archived && (
        <button type="button" className="habit-row__log" aria-label={HABIT_UI.log(name || h.tag.id)} title={HABIT_UI.log(name || h.tag.id)} onClick={() => act.logHabit(h.tag.id)}>
          <PlusIcon aria-hidden />
        </button>
      )}
    </div>
  )
}

/** Names with emoji that aren't tags yet, and haven't been reviewed: "31 names have an emoji (💊 ×14, …) [Review…]". */
function ReviewCard() {
  const instants = useEntities(s => s.instants)
  const todos = useEntities(s => s.todos)
  const reviewed = useSettings(s => s.tagReviewed)
  const groups = useMemo(() => reviewGroups(emojiInNames(storedInstants(instants), todos ?? [], new Set(reviewed))), [instants, todos, reviewed])
  const n = groups.reduce((k, g) => k + g.rows.length, 0)
  if (n === 0) return null
  const sample = groups.slice(0, 3).map(g => `${g.tag} ×${g.rows.length}`).join(', ')
  return (
    <div className="habit-review-card">
      <span>{HABIT_UI.reviewCard(n, sample)}</span>
      <button type="button" className="glow-box" onClick={() => ui.setTagReviewOpen(true)}>{HABIT_UI.review}</button>
    </div>
  )
}
