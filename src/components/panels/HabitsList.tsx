// The Agenda's Habits tab (docs/prd_habits.md §4): one row per emoji tag, last used first (or in
// your order, once a row is dragged by its grip), with a week strip, how often and when, and its todo,
// numbers or snoozes; ＋ logs it now (and names it on the timeline). A tap opens its page. Emoji that
// only mark things, not habits (TagRecord.kind 'tag'), sit apart under Tags, two to a row, folded until asked for. On top: the
// All activity overview (every habit's and tag's time spent or count, stacked) and names with emoji not yet tags (§2.3); at
// the end, ＋ New habit (an emoji, then its name).
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bars2Icon, ChevronRightIcon, ClockIcon, PlusIcon } from '@heroicons/react/20/solid'
import { HABIT_UI } from '../../config/labels.ts'
import { emojiInNames, repeatOfPage, reviewGroups } from '../../domain/habits.ts'
import { HABITS_TIME, hasOwnOrder } from '../../domain/habitTags.ts'
import { storedInstants } from '../../domain/entities.ts'
import { dispParts } from '../../domain/zones.ts'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import type { Habit } from '../../hooks/useHabits.ts'
import { useHabits } from '../../hooks/useHabits.ts'
import { useDragReorder } from '../../hooks/useDragReorder.ts'
import { NothingFound } from './AgendaSearch.tsx'
import { useAgendaSearch } from '../../hooks/useAgendaSearch.ts'
import { HabitPage, RepeatPage } from './HabitPage.tsx'
import { HabitsTime } from './HabitsTime.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { TagPicker } from '../common/TagPicker.tsx'
import { TagReview } from './TagReview.tsx'

/** Whether Tags was left open, this session (a tag's page takes the list away and back). */
let tagsOpen = false

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** The tab and its scroller: a page opens at its top; back in the list, it is where you left it. */
export function HabitsList() {
  const page = useUi(s => s.habitOpen)
  const ref = useRef<HTMLDivElement>(null)
  const listAt = useRef(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.scrollTop = page ? 0 : listAt.current
    if (page) return
    const note = () => { listAt.current = el.scrollTop }
    el.addEventListener('scroll', note, { passive: true })
    return () => el.removeEventListener('scroll', note)
  }, [page])
  return <div ref={ref} className="list-scroll"><HabitsTab /></div>
}

function HabitsTab() {
  const habits = useHabits()
  const search = useAgendaSearch()
  const open = useUi(s => s.habitOpen)
  const isRepeat = useEntities(s => !!s.groups?.some(g => g.id === repeatOfPage(open) && !!g.todo))
  const reviewOpen = useUi(s => s.tagReviewOpen)
  const [showArchived, setShowArchived] = useState(false)
  const [showTags, setShowTagsState] = useState(tagsOpen)
  const setShowTags = (on: boolean) => { tagsOpen = on; setShowTagsState(on) }
  /** The habit just made with ＋ New habit: its row's name box opens. */
  const [naming, setNaming] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const live = habits.filter(h => !h.tag.archived && h.tag.kind !== 'tag')
  const tags = habits.filter(h => !h.tag.archived && h.tag.kind === 'tag')
  const ids = live.map(h => h.tag.id)
  const { dragging, start, offsetOf } = useDragReorder(listRef, '.habit-drag', (id, to) => act.moveHabit(ids, id, to))
  const page = open && open !== HABITS_TIME ? habits.find(h => h.tag.id === open) : undefined
  if (reviewOpen) return <TagReview />
  if (open === HABITS_TIME) return <HabitsTime habits={[...live, ...tags]} />
  if (page) return <HabitPage key={page.tag.id} habit={page} />
  const repeat = repeatOfPage(open)
  if (repeat && isRepeat) return <RepeatPage seriesId={repeat} />
  if (search.on) return <HabitsFound habits={[...live, ...tags, ...habits.filter(h => h.tag.archived)].filter(h => search.has(search.habit(h.tag.id), ...(h.tag.names ?? [])))} />
  const archived = habits.filter(h => h.tag.archived)
  const own = hasOwnOrder(live.map(h => h.tag))
  return (
    <div className="habits" role="tabpanel">
      <ReviewCard />
      <TimeCard habits={[...live, ...tags]} />
      {live.length === 0 ? <p className="list-empty">{HABIT_UI.empty}</p> : (
        <>
          <div className="habit-head">
            {own
              ? <span className="habit-head__order">{HABIT_UI.ownOrder} · <button type="button" className="habit-head__sort" onClick={() => act.clearHabitOrder()}>{HABIT_UI.byLastUsed}</button></span>
              : <span>{HABIT_UI.lastUsed}</span>}
            <span className="habit-week" aria-hidden>{live[0].week.map(c => <span key={c.start}>{DAY_LETTERS[dispParts(c.start).weekday]}</span>)}</span>
          </div>
          <div ref={listRef} className="habit-list">
            {live.map((h, k) => (
              <div key={h.tag.id} className={`habit-drag${dragging === h.tag.id ? ' is-dragging' : ''}`} style={dragging ? { transform: `translateY(${offsetOf(k)}px)` } : undefined}>
                <HabitRow habit={h} drag={live.length > 1 ? start(h.tag.id, k) : undefined}
                  naming={naming === h.tag.id} onNamed={() => setNaming(null)} />
              </div>
            ))}
          </div>
        </>
      )}
      <NewHabit onMade={tag => setNaming(tag)} />
      {tags.length > 0 && (
        <section className="habit-tags" aria-labelledby="habit-tags-title">
          <h3 id="habit-tags-title">
            <button type="button" className="habit-tags__fold" aria-expanded={showTags} aria-controls="habit-tags-grid" onClick={() => setShowTags(!showTags)}>
              <ChevronRightIcon aria-hidden /> {HABIT_UI.lists.tag}
              <span aria-hidden>{showTags ? HABIT_UI.tagsSub : tags.slice(0, 8).map(h => h.tag.id).join(' ')}</span>
            </button>
          </h3>
          {showTags && <div id="habit-tags-grid" className="habit-tags__grid">
            {tags.map(h => (
              <button key={h.tag.id} type="button" className="habit-tags__tag" onClick={() => ui.openHabit(h.tag.id)}>
                <span className="habit-tags__emoji">{h.tag.id}</span>
                <span className="habit-tags__name">{h.tag.name}</span>
                <span className="habit-tags__count">{h.actuals.length}</span>
              </button>
            ))}
          </div>}
        </section>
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

/** What the search found: habits, then tags and archived ones, all as rows and none folded away. */
function HabitsFound({ habits }: { habits: Habit[] }) {
  return (
    <div className="habits" role="tabpanel">
      {habits.length === 0 ? <NothingFound /> : <div className="habit-list">{habits.map(h => <HabitRow key={h.tag.id} habit={h} />)}</div>}
    </div>
  )
}

/**
 * ＋ New habit: the emoji picker for a habit not there yet (a sheet over the tab, which would clip a
 * popover); picked, it closes and the new row's name box opens.
 */
function NewHabit({ onMade }: { onMade: (tag: string) => void }) {
  const [picking, setPicking] = useState(false)
  const tags = useEntities(s => s.tags)
  return (
    <div className="habit-new">
      <button type="button" className="habit-new__btn" aria-expanded={picking} onClick={() => setPicking(o => !o)}>
        <PlusIcon aria-hidden /> {HABIT_UI.newHabit}
      </button>
      {picking && (
        <TagPicker mode="new" sheet className="tag-picker--panel tag-picker--new"
          onPick={(tag, name) => {
            if (!tag) return
            // One there already (typed): its page, rather than a second.
            if (tags.some(t => t.id === tag && !t.archived)) { ui.openHabit(tag); return }
            act.addHabit(tag, name)
            if (!name) onMade(tag)
          }}
          onClose={() => setPicking(false)} />
      )}
    </div>
  )
}

/** The Time overview's row: this week's time spent across every habit; a tap opens it. Only once a habit has time. */
function TimeCard({ habits }: { habits: Habit[] }) {
  // Shown once any habit has an entry: its Count view takes every habit, its Time view the timed ones.
  const timed = habits.filter(h => h.actuals.length > 0)
  if (timed.length === 0) return null
  return (
    <button type="button" className="habit-time-card" onClick={() => ui.openHabit(HABITS_TIME)}>
      <ClockIcon className="habit-time-card__icon" aria-hidden />
      <span className="habit-time-card__text">
        <b>{HABIT_UI.timeAll}</b>
        <span className="habit-time-card__emoji" aria-hidden>{timed.slice(0, 8).map(h => h.tag.id).join(' ')}</span>
      </span>
      <ChevronRightIcon className="habit-time-card__chev" aria-hidden />
    </button>
  )
}

function HabitRow({ habit: h, drag, naming: namingNew = false, onNamed }: { habit: Habit; drag?: (e: React.PointerEvent) => void; naming?: boolean; onNamed?: () => void }) {
  const name = h.tag.name
  // Unnamed: a tap on "Name this…" names it right there (it never opens the page first). A
  // name left blank on purpose (a space typed) shows nothing.
  const [namingHere, setNaming] = useState(false)
  const naming = namingHere || namingNew
  const stop = () => { setNaming(false); onNamed?.() }
  const open = () => { if (!naming) ui.openHabit(h.tag.id) }
  return (
    <div className={`habit-row${h.tag.archived ? ' is-archived' : ''}`}>
      {drag && <span className="habit-row__grip" aria-label={HABIT_UI.dragToReorder} title={HABIT_UI.dragToReorder} onPointerDown={drag} data-no-pan><Bars2Icon aria-hidden /></span>}
      <div className="habit-row__open" role="button" tabIndex={0} onClick={open} aria-label={`${h.tag.id} ${name ?? ''}: open`}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); open() } }}>
        <span className="habit-row__emoji" aria-hidden>{h.tag.id}</span>
        {naming ? (
          <span className="habit-row__name" onClick={e => e.stopPropagation()}>
            <InlineInput initial={name ?? ''} ariaLabel={HABIT_UI.nameTag(h.tag.id)} placeholder={HABIT_UI.namePlaceholder} className="habit-row__name-input chip-input glow-box"
              onCommit={v => { act.renameTag(h.tag.id, v); stop() }} onCancel={stop} />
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
