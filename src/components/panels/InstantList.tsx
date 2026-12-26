// The Agenda's Instants and Favorites tabs. A long history reads by day: a header sticks at the
// top for the day you are in ("Yesterday · Fri, Dec 11", "Thu, Dec 3 · 9 days ago"), and each row
// is its time, its whole name (wrapping, never cut to a few letters) and what it has (a bell, a
// note, a repeat); only rows near Now say "3h ago" (domain/agendaList). Now is a line between rows.
// A tap opens a row to edit it in place, with the tools its chip has on the timeline: its name,
// Move (the time box: a date and time, or Move by an offset), favorite (and its lane), alarms,
// repeat, note, visibility and delete (with Undo), and Show on timeline; docked beside the
// timeline, the tap focuses it there too. Favorites read as countdowns and count-ups, each with where its lane shows (On the
// timeline: by zoom, or List only; domain/laneZoom). A filter bar over both: words in names and
// notes, Named, Alarms, Notes. Instants has a select mode (its button by Now, or a long-press on a
// row): rows, days and everything found tick, and one change goes to all of them (BulkBar).
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { StarIcon as StarOutline, BellIcon as BellOutline } from '@heroicons/react/24/outline'
import { StarIcon as StarSolid } from '@heroicons/react/24/solid'
import {
  AdjustmentsHorizontalIcon, ArrowPathIcon, ArrowsRightLeftIcon, BellAlertIcon, DocumentTextIcon, EyeIcon, EyeSlashIcon,
  MagnifyingGlassIcon, PlusIcon, TrashIcon, ViewfinderCircleIcon, XMarkIcon,
} from '@heroicons/react/20/solid'
import { AlarmBellIcon } from '../common/BellIcons.tsx'
import { NoteText } from '../common/NoteText.tsx'
import { NoteEditor } from '../common/NoteEditor.tsx'
import { IconButton } from '../common/IconButton.tsx'
import { WindowedList } from '../common/WindowedList.tsx'
import type { ListItem } from '../common/WindowedList.tsx'
import { LiveText } from '../../engine/LiveText.tsx'
import { useFrameValue } from '../../engine/hooks.ts'
import { engine, reducedMotion } from '../../engine/viewportEngine.ts'
import type { InstantRecord } from '../../domain/entities.ts'
import { displayName, storedInstants } from '../../domain/entities.ts'
import { openAlarms } from '../../domain/alarms.ts'
import { isFixedTime } from '../../domain/dst.ts'
import { notePreview } from '../../domain/notes.ts'
import { formatClockCompact, formatDayLabel, formatDurationShort, truncateText } from '../../domain/format.ts'
import type { AgendaFilter } from '../../domain/agendaList.ts'
import type { AgendaMark } from '../../domain/agendaList.ts'
import { agendaEntries, dayHeader, isFiltering, matchesFilter, rowRelative } from '../../domain/agendaList.ts'
import { describeLaneZoom } from '../../domain/laneZoom.ts'
import { dispDayStart } from '../../domain/zones.ts'
import type { SpanNames } from '../../domain/spanNames.ts'
import { referenceName } from '../../domain/spanNames.ts'
import { entities, useEntities, useShownInstants, useSpanNames } from '../../store/entities.ts'
import { useView } from '../../store/view.ts'
import { ui, useUi } from '../../store/ui.ts'
import type { RowPart } from '../../store/ui.ts'
import { useLayout } from '../../store/layout.ts'
import { useSettings } from '../../store/settings.ts'
import * as act from '../../store/actions.ts'
import { AGENDA_UI, ALARM_ROW_UI, BULK_UI, FAVORITE_UI, HABIT_UI, HISTORY_COPY, MARKS, NOTE_UI, TODO_COPY, TODO_UI } from '../../config/labels.ts'
import { pickRange, pickState, pickedInstants, togglePicks } from '../../domain/bulkEdit.ts'
import { PickBox, PickMark } from '../common/PickBox.tsx'
import { SelectIcon } from '../common/SelectIcon.tsx'
import { BulkBar } from './BulkBar.tsx'
import { VisibilityEditor } from './VisibilityEditor.tsx'
import { FavoriteLaneEditor } from './LaneZoomStrip.tsx'
import { RowAlarms } from './RowAlarms.tsx'
import { TimeEntry } from '../timeline/TimeEntryPopover.tsx'
import { InstantRepeatEditor } from '../common/InstantRepeatEditor.tsx'
import { TodoBoxIcon } from '../common/TodoIcons.tsx'
import { HourglassIcon } from '../common/HourglassIcon.tsx'
import { useInstantSeries } from '../../hooks/useInstantSeries.ts'
import { canRepeat } from '../../domain/instantTools.ts'
import { alarmOffsetsText } from '../../domain/rowAlarms.ts'
import { useLongPress } from '../../hooks/useLongPress.ts'
import { useTagName, useTagShown } from '../../hooks/useTags.ts'
import { HabitEmoji } from '../common/HabitEmoji.tsx'
import { TagPickRow } from '../common/TagPicker.tsx'
import { doneOrigin } from '../common/doneOrigin.ts'
import { doneEndsStretch } from '../../domain/todos.ts'

/** A row's relative text changes only with the clock's second, never with a pan or zoom. */
const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)
/** Day headers' words ("Today", "9 days ago") change with the minute at most. */
const byMinute = (f: { now: number }) => Math.floor(f.now / 60_000)

/** ☐ Make it a todo among a row's tools: hidden for now (owner 2026-12-12); a todo's box and ⌛ still show. */
const ROW_MAKE_TODO = false

/** A day's header stuck at the top of the list (panels.css `--day-h`). */
const DAY_HEADER_PX = 30

const docked = () => useLayout.getState().agendaPlacement !== 'drawer'

/** What a row calls an instant: its name, else a span's it borrows ("end of Drive"), else its note's first words, else "unnamed". */
function rowName(names: SpanNames, inst: InstantRecord): { text: string; kind: 'own' | 'borrowed' | 'note' | 'none' } {
  if (inst.label) return { text: referenceName(names, inst), kind: 'own' }
  const borrowed = names.reference.get(inst.id)
  if (borrowed) return { text: borrowed, kind: 'borrowed' }
  if (inst.note) return { text: notePreview(inst.note, 8, 60), kind: 'note' }
  return { text: AGENDA_UI.unnamed, kind: 'none' }
}

/**
 * A row's name with its habit: a tagged instant's emoji leads it (a hold opens its habit's page,
 * a tap is the row's), and an unnamed one reads as its habit's name, never "unnamed", as its chip does.
 */
function useRowName(names: SpanNames, inst: InstantRecord) {
  const shown = useTagShown(inst)
  const habit = useTagName(shown?.tag)
  const name = rowName(names, inst)
  return shown && name.kind === 'none' ? { shown, text: habit ?? '', kind: 'own' as const } : { shown, ...name }
}

/**
 * The row's way to a first habit, second in its tools as on the timeline's chip: a faint dotted ＋
 * while it has none. Tagged, the emoji leading the row is what changes it (RowTag).
 */
function RowTagAdd({ inst, pressed, onClick }: { inst: InstantRecord; pressed: boolean; onClick: () => void }) {
  const shown = useTagShown(inst)
  if (shown || isFixedTime(inst)) return null
  return (
    <button type="button" className={`row-edit__tag-add${pressed ? ' is-on' : ''}`} aria-pressed={pressed} aria-label={HABIT_UI.addTag} title={HABIT_UI.addTag} onClick={onClick}>
      <span><PlusIcon aria-hidden /></span>
    </button>
  )
}

/** The tag a row's picker starts from: its own, or its todo's on a plan. */
const tagOf = (inst: InstantRecord): string | undefined => inst.tag ?? (inst.todo ? entities.getTodo(inst.todo.id)?.tag : undefined)

/** The emoji leading a row: a tap opens the row; on an open row it opens the habit picker, as the chip's slot does; a hold opens its habit. */
function RowTag({ inst, open, shown }: { inst: InstantRecord; open: boolean; shown: { tag: string; planned: boolean } | null }) {
  const picking = useUi(s => open && s.rowPart === 'tag')
  if (!shown) return null
  const editable = open && !isFixedTime(inst)
  return (
    <HabitEmoji tag={shown.tag} className={`agenda-row__tag${shown.planned ? ' is-planned' : ''}${picking ? ' is-open' : ''}`}
      title={editable ? HABIT_UI.tapToChange : HABIT_UI.holdForHabit} aria-expanded={editable ? picking : undefined}
      onTap={() => (editable ? ui.setRowPart(picking ? null : 'tag') : tapRow(inst, open))} />
  )
}

/** What the search reads for a row: its name (or the span's it borrows), and its habit, emoji and name ("💊 Meds"). */
const searchText = (names: SpanNames, inst: InstantRecord, habit: (tag: string) => string) =>
  `${inst.label ? inst.label : names.reference.get(inst.id) ?? ''}${inst.tag ? ` ${inst.tag} ${habit(inst.tag)}` : ''}`

// ---------------------------------------------------------------------------
// The filter bar (over both tabs; the Agenda puts it above the scrolling list)

/** Select mode in the filter's place: a box for everything found, how many are ticked, and Done. */
function PickHead({ picked, found }: { picked: ReadonlySet<string>; found: readonly string[] }) {
  const total = useEntities(s => pickedInstants(picked, s.instants).length)
  const here = found.reduce((n, id) => n + (picked.has(id) ? 1 : 0), 0)
  return (
    <div className="agenda-filter__row">
      <PickBox state={found.length === 0 ? 'none' : pickState(found, picked)} label={BULK_UI.all} onToggle={() => ui.setAgendaPicked(togglePicks(picked, found))} />
      <span className="agenda-filter__picked" aria-live="polite">
        {BULK_UI.selected(total)}<span className="agenda-filter__found">{BULK_UI.found(found.length)}{total > here ? BULK_UI.notShown(total - here) : ''}</span>
      </span>
      <button type="button" className="agenda-chip" onClick={() => ui.setAgendaPicked(null)}>{BULK_UI.done}</button>
    </div>
  )
}

/** `select`: select mode for this list (what is found, and what is ticked or null when off). */
export function AgendaFilterBar({ shown, total, onNow, select }: {
  shown: number; total: number; onNow?: () => void; select?: { picked: ReadonlySet<string> | null; found: readonly string[] }
}) {
  const f = useUi(s => s.agendaFilter)
  const chip = (key: 'named' | 'alarms' | 'notes', label: string) => (
    <button type="button" className={`agenda-chip${f[key] ? ' is-on' : ''}`} aria-pressed={f[key]}
      onClick={() => ui.setAgendaFilter({ [key]: !f[key] })}>{label}</button>
  )
  return (
    <div className="agenda-filter" role="search">
      <label className="agenda-search">
        <MagnifyingGlassIcon className="agenda-search__icon" aria-hidden />
        <input type="search" value={f.q} placeholder={AGENDA_UI.search} aria-label={AGENDA_UI.search}
          onChange={e => ui.setAgendaFilter({ q: e.target.value })}
          onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') ui.setAgendaFilter({ q: '' }) }} />
        {f.q && <IconButton icon={XMarkIcon} label="Clear" color="var(--ink-dim)" bare className="agenda-search__clear" onClick={() => ui.setAgendaFilter({ q: '' })} />}
      </label>
      {onNow && <button type="button" className="agenda-chip agenda-chip--now" onClick={onNow} title="Scroll to Now">{AGENDA_UI.toNow}</button>}
      {select && (
        <button type="button" className={`agenda-select${select.picked ? ' is-on' : ''}`} aria-pressed={!!select.picked} aria-label={BULK_UI.select} title={BULK_UI.select}
          onClick={() => ui.setAgendaPicked(select.picked ? null : new Set())}><SelectIcon aria-hidden /></button>
      )}
      {select?.picked ? <PickHead picked={select.picked} found={select.found} /> : <div className="agenda-filter__row">
        {chip('named', AGENDA_UI.named)}
        {chip('alarms', AGENDA_UI.alarms)}
        {chip('notes', AGENDA_UI.notes)}
        <span className="agenda-filter__count" aria-live="polite">{AGENDA_UI.count(shown, total)}</span>
      </div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// A row opened to edit

/**
 * Move: the time box the Now button's long-press opens (components/timeline/TimeEntryPopover), in
 * the row: type a new date and time, or switch to Move by and type how far forward or back. The
 * timeline's own move (drag) is a link under it.
 */
function MoveEntry({ inst, name }: { inst: InstantRecord; name: string }) {
  const close = () => ui.setRowPart(null)
  const land = (ts: number) => {
    close()
    // Typed to the second: the same second it was at is no move.
    if (Math.floor(ts / 1000) === Math.floor(inst.tsEpochMs / 1000)) return
    act.setInstantAt(inst.id, ts)
    // The row moves with it in the list: the list goes along.
    ui.jumpAgendaTo(inst.id)
  }
  const drag = () => {
    act.enterMove(inst.id)
    if (!docked()) ui.closeAgenda()
  }
  return (
    <div className="row-edit__move">
      <TimeEntry inline title={`${AGENDA_UI.move} ${name}`} className="row-edit__entry"
        clock={{ initialTs: inst.tsEpochMs, onSubmit: (_t, ts) => land(ts) }}
        offset={{ initialMs: 0, from: name, tab: AGENDA_UI.moveBy, onSubmit: ms => land(inst.tsEpochMs + ms) }}
        onCancel={close} />
      <button type="button" className="row-edit__link" onClick={drag}>
        <ArrowsRightLeftIcon className="row-edit__link-icon" aria-hidden />{AGENDA_UI.moveOnTimeline}
      </button>
    </div>
  )
}

function NameField({ inst }: { inst: InstantRecord }) {
  const [value, setValue] = useState(inst.label)
  // Renamed elsewhere (the timeline, undo): show that.
  useEffect(() => setValue(inst.label), [inst.label])
  const commit = () => { if (value.trim() !== inst.label) act.renameInstant(inst.id, value.trim()) }
  return (
    <input className="row-edit__field row-edit__name" value={value} placeholder={AGENDA_UI.nameBox} aria-label={AGENDA_UI.nameBox}
      onClick={e => e.stopPropagation()} onChange={e => setValue(e.target.value)} onBlur={commit}
      onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => {
        e.stopPropagation()
        if (e.key === 'Enter') { commit(); e.currentTarget.blur() }
        else if (e.key === 'Escape') { setValue(inst.label); e.currentTarget.blur() }
      }} />
  )
}

/** Delete: this one (with Undo in a toast), an occurrence's this one or all later, a todo's schedule; never a sunrise, sunset or clock change. */
function DeleteTool({ inst, name }: { inst: InstantRecord; name: string }) {
  const [asking, setAsking] = useState(false)
  if (isFixedTime(inst)) return null
  const done = (fn: () => void) => {
    fn()
    ui.openRow(null)
    ui.showToast(AGENDA_UI.deleted(truncateText(name, 22)), { label: HISTORY_COPY.undo, run: act.undo })
  }
  const todoAt = inst.todo?.role === 'at' && !inst.seriesId ? inst.todo.id : null
  if (inst.seriesId) {
    return asking ? (
      <div className="row-edit__ask" role="group" aria-label={AGENDA_UI.delete}>
        <button type="button" className="agenda-chip is-danger" onClick={() => done(() => act.deleteOccurrences(inst.id, 'this'))}>{AGENDA_UI.deleteOne}</button>
        <button type="button" className="agenda-chip is-danger" onClick={() => done(() => act.deleteOccurrences(inst.id, 'later'))}>{AGENDA_UI.deleteLater}</button>
        <IconButton icon={XMarkIcon} label="Cancel" color="var(--ink-dim)" bare onClick={() => setAsking(false)} />
      </div>
    ) : <IconButton icon={TrashIcon} label={`${AGENDA_UI.delete}…`} color="var(--c-danger)" bare onClick={() => setAsking(true)} />
  }
  if (todoAt) return <IconButton icon={TrashIcon} label="Delete the schedule: back to the todo list" color="var(--c-danger)" bare onClick={() => { act.deleteTodoSchedule(todoAt); ui.openRow(null) }} />
  return <IconButton icon={TrashIcon} label={AGENDA_UI.delete} color="var(--c-danger)" bare onClick={() => done(() => act.deleteInstant(inst.id))} />
}

function RowEditor({ inst, name }: { inst: InstantRecord; name: string }) {
  const part = useUi(s => s.rowPart)
  const seriesHint = useUi(s => s.seriesHint === inst.id)
  const past = useFrameValue(f => inst.tsEpochMs <= f.now)
  const toggle = (p: RowPart) => ui.setRowPart(part === p ? null : p)
  const fixed = isFixedTime(inst)
  const alarms = openAlarms(inst)
  const { series, rule } = useInstantSeries(inst)
  const openTodo = useEntities(s => (inst.todo?.role === 'at' ? s.todos?.find(t => t.id === inst.todo!.id && t.status === 'open') : undefined))
  const showOnTimeline = () => {
    act.focusInstant(inst.id)
    if (!docked()) ui.closeAgenda()
  }
  const panel = (p: RowPart) => part === p
  // What a tool opens shows whole: the list scrolls it into view (the row may be near the bottom).
  const partsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (part && part !== 'note') partsRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [part])
  return (
    <div className="row-edit" onClick={e => e.stopPropagation()} data-no-pan>
      {part === 'note' ? (
        <NoteEditor initial={inst.note ?? ''} onCommit={t => { act.setInstantNote(inst.id, t); ui.setRowPart(null) }} onCancel={() => ui.setRowPart(null)} />
      ) : inst.note ? (
        <button type="button" className="row-edit__note" onClick={() => ui.setRowPart('note')} title={NOTE_UI.open}>
          <NoteText note={inst.note} className="note-text" lines={4} />
        </button>
      ) : null}
      {/* The chip's tools (InstantColumns), in the same order, and one place for what each opens. */}
      <div className="row-edit__tools">
        <IconButton icon={ViewfinderCircleIcon} label={AGENDA_UI.show} color="var(--c-cursor)" bare onClick={showOnTimeline} />
        {/* A first habit (tagged, the row's emoji changes it). */}
        <RowTagAdd inst={inst} pressed={panel('tag')} onClick={() => toggle('tag')} />
        {!fixed && <IconButton icon={ArrowsRightLeftIcon} label={`${AGENDA_UI.move}…`} color="var(--c-cursor)" bare pressed={panel('move')} onClick={() => toggle('move')} />}
        <IconButton icon={inst.favorite ? StarSolid : StarOutline} label={inst.favorite ? AGENDA_UI.unfavorite : AGENDA_UI.favorite}
          color="var(--c-favorite)" bare pressed={!!inst.favorite} onClick={() => act.toggleFavorite(inst.id)} />
        {inst.favorite && (
          <IconButton icon={AdjustmentsHorizontalIcon} label={FAVORITE_UI.laneTitle} color="var(--c-favorite)" bare pressed={panel('lane')} onClick={() => toggle('lane')} />
        )}
        {(!past || (inst.alarms?.length ?? 0) > 0) && (
          <IconButton icon={alarms.length > 0 ? BellAlertIcon : BellOutline} label={AGENDA_UI.alarmsTool} color="var(--c-alarm)" bare
            pressed={panel('alarms')} onClick={() => toggle('alarms')} />
        )}
        {canRepeat(inst) && (
          <IconButton icon={ArrowPathIcon} label={series ? `${AGENDA_UI.repeat}: ${rule}` : AGENDA_UI.repeat} color="var(--c-alarm)" bare
            pressed={panel('repeat')} onClick={() => toggle('repeat')} />
        )}
        <IconButton icon={DocumentTextIcon} label={inst.note ? NOTE_UI.toolEdit : NOTE_UI.add} color="var(--c-note)" bare pressed={panel('note')} onClick={() => toggle('note')} />
        <IconButton icon={inst.hidden ? EyeSlashIcon : EyeIcon} label={AGENDA_UI.visibility} color={inst.hidden ? 'var(--ink-dim)' : 'var(--ink)'} bare
          pressed={panel('visibility')} onClick={() => toggle('visibility')} />
        {/* An open todo: how long it takes (its plan), as its chip's ⌛. */}
        {openTodo && <IconButton icon={HourglassIcon} label={TODO_UI.lengthTool} color="var(--c-planned)" bare pressed={panel('length')} onClick={() => toggle('length')} />}
        {/* Any instant becomes a todo in a tap (its box then leads the row: Done), as from a bell on the timeline. */}
        {ROW_MAKE_TODO && !inst.todo && !fixed && (
          <IconButton icon={TodoBoxIcon} label={TODO_COPY.makeTodo(inst.seriesId ? displayName(inst.label, 'occurrence') : null)} color="var(--c-todo)" bare
            onClick={() => act.makeInstantTodo(inst.id)} />
        )}
        <span className="row-edit__gap" />
        <DeleteTool inst={inst} name={name} />
      </div>
      {seriesHint && (
        <button type="button" className="tl-col__apply glow-box row-edit__apply" onClick={() => act.applyToFutureOccurrences(inst.id)}
          title="Make every later occurrence like this one: name, time of day and alarms">
          {MARKS.repeat} Apply to all future
        </button>
      )}
      <div ref={partsRef} className="row-edit__parts">
        {panel('move') && !fixed && <MoveEntry inst={inst} name={name} />}
        {panel('alarms') && <div className="row-edit__panel row-edit__panel--alarm"><RowAlarms inst={inst} /></div>}
        {panel('length') && openTodo && (
          <div className="row-edit__move">
            <TimeEntry inline title={TODO_UI.lengthTool} className="row-edit__entry"
              offset={{ initialMs: openTodo.durationMs ?? 0, from: displayName(inst.label, 'todo'), unsigned: true, onSubmit: ms => { act.setTodoLength(openTodo.id, ms, 'later'); ui.setRowPart(null) } }}
              onCancel={() => ui.setRowPart(null)} />
          </div>
        )}
        {panel('repeat') && <div className="row-edit__panel row-edit__panel--alarm"><InstantRepeatEditor inst={inst} onDone={() => ui.setRowPart(null)} /></div>}
        {panel('tag') && <div className="row-edit__panel"><TagPickRow id={`row-tag-${inst.id}`} current={tagOf(inst)} onSet={t => act.setTag(inst.id, t)} /></div>}
        {panel('visibility') && <div className="row-edit__panel"><VisibilityEditor inst={inst} /></div>}
        {panel('lane') && inst.favorite && <div className="row-edit__panel"><FavoriteLaneEditor instantId={inst.id} /></div>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Rows

function tapRow(inst: InstantRecord, open: boolean, part: 'lane' | null = null) {
  ui.openRow(open ? null : inst.id, part)
  // Docked, the timeline is right there: it shows the instant too.
  if (!open && docked()) act.focusInstant(inst.id)
}

/**
 * A todo's box on its row, as on its selected chip: a tap is Done (it charges and pops), a
 * long-press opens the Todos tab at it; a closed one's (✓, passed, won't do) opens it again.
 */
function RowTodoBox({ inst }: { inst: InstantRecord }) {
  // A ✓ that ends no stretch (done with nothing worked) is its checked box, as on its chip.
  const ended = useEntities(s => inst.todo?.role === 'done' && !doneEndsStretch(inst, s.instants, s.spans))
  const todoId = inst.todo?.role === 'at' || ended ? inst.todo!.id : null
  const todo = useEntities(s => (todoId ? s.todos?.find(t => t.id === todoId) : undefined))
  const popping = useUi(s => !!todoId && s.celebrating?.todoId === todoId && !!s.celebrating.origin?.box)
  const ref = useRef<HTMLButtonElement>(null)
  const open = !ended && todo?.status === 'open'
  const press = useLongPress(() => { if (todoId) act.findTodo(todoId) }, () => {
    if (!todo) return
    if (open) act.completeTodo(todo.id, ref.current ? doneOrigin(ref.current) : undefined)
    else if (todo.status !== 'open') act.reopenTodo(todo.id)
  })
  if (!todo) return null
  const status = ended ? 'done' : todo.status
  return (
    <button ref={ref} type="button" className={`todo-check agenda-row__todo is-${open ? 'open' : status}${popping ? ' is-popping' : ''}`}
      aria-label={open ? `${TODO_UI.done} (long-press: show it in the Todos tab)` : TODO_UI.openAgain} title={open ? `${TODO_UI.done} (long-press: show it in the Todos tab)` : TODO_UI.openAgain}
      {...press} onClick={e => { e.stopPropagation(); press.onClick() }} onKeyDown={e => e.stopPropagation()}>
      <TodoBoxIcon state={open ? 'open' : (status as 'done' | 'passed' | 'dropped')} aria-hidden />
    </button>
  )
}

function Badges({ inst }: { inst: InstantRecord }) {
  const alarms = openAlarms(inst)
  // Its alarms' offsets ("−15m, −1h"), as its chip's folded bells say them.
  const offsets = alarmOffsetsText(inst, ALARM_ROW_UI.onTime.toLowerCase())
  return (
    <span className="agenda-row__badges">
      {inst.favorite && <StarSolid className="agenda-row__badge is-fav" aria-label="Favorite" />}
      {alarms.length > 0 && (
        <span className="agenda-row__alarms">
          <AlarmBellIcon alarms={alarms} className="agenda-row__badge is-bell" label="Alarm set" />
          {offsets && <span className="agenda-row__offsets mono">{offsets}</span>}
        </span>
      )}
      {inst.seriesId && <ArrowPathIcon className="agenda-row__badge is-repeat" aria-label="Repeats" />}
      {inst.hidden && <EyeSlashIcon className="agenda-row__badge is-hidden" aria-label="Hidden" />}
    </span>
  )
}

const InstantRow = memo(function InstantRow({ inst, past, focused, selected, open }: {
  inst: InstantRecord; past: boolean; focused: boolean; selected: boolean; open: boolean
}) {
  const names = useSpanNames()
  const name = useRowName(names, inst)
  // A long-press starts select mode with this one ticked (not one on a row's own button: its box, its emoji).
  const press = useLongPress(() => { if (!open) ui.setAgendaPicked(new Set([inst.id])) }, () => tapRow(inst, open))
  return (
    <div data-key={inst.id} data-focused={focused}
      className={`agenda-row${past ? ' is-past' : ' is-future'}${focused ? ' is-focused' : selected ? ' is-selected' : ''}${open ? ' is-open glow-box' : ''}`}>
      <div className="agenda-row__head" role="button" tabIndex={0} aria-expanded={open}
        {...press} onPointerDown={e => { if (!open && !(e.target as Element).closest('button')) press.onPointerDown() }}
        onContextMenu={e => { if (!open) press.onContextMenu(e) }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapRow(inst, open) } }}>
        <span className="agenda-row__time mono">{formatClockCompact(inst.tsEpochMs, false)}</span>
        <span className="agenda-row__main">
          <span className="agenda-row__line">
            <RowTodoBox inst={inst} />
            <RowTag inst={inst} open={open} shown={name.shown} />
            {open ? <NameField inst={inst} /> : <span className={`agenda-row__name is-${name.kind}`}>{name.text}<Badges inst={inst} /></span>}
          </span>
          {inst.note && name.kind !== 'note' && !open && <span className="agenda-row__note">{notePreview(inst.note, 12, 90)}</span>}
        </span>
        <LiveText className="agenda-row__rel" watch={bySecond} compute={f => rowRelative(inst.tsEpochMs, f.now)} />
      </div>
      {open && <RowEditor inst={inst} name={name.kind === 'none' ? formatClockCompact(inst.tsEpochMs, false) : name.text} />}
    </div>
  )
})

/** A row in select mode: the whole of it ticks (Shift: every row since the last one ticked). */
const PickRow = memo(function PickRow({ inst, past, on, onPick }: { inst: InstantRecord; past: boolean; on: boolean; onPick: (id: string, range: boolean) => void }) {
  const names = useSpanNames()
  const name = useRowName(names, inst)
  // The click that ends the long-press that started select mode is not a tick: only one pressed here is.
  const pressed = useRef(false)
  const tap = (e: ReactMouseEvent) => {
    if (e.detail > 0 && !pressed.current) return
    pressed.current = false
    onPick(inst.id, e.shiftKey)
  }
  return (
    <div data-key={inst.id} className={`agenda-row agenda-row--pick${past ? ' is-past' : ' is-future'}${on ? ' is-picked' : ''}`}>
      <div className="agenda-row__head" role="checkbox" aria-checked={on} tabIndex={0} onPointerDown={() => { pressed.current = true }}
        onClick={tap} onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(inst.id, e.shiftKey) } }}>
        <PickMark state={on ? 'all' : 'none'} />
        <span className="agenda-row__time mono">{formatClockCompact(inst.tsEpochMs, false)}</span>
        <span className="agenda-row__main">
          <span className="agenda-row__line">
            {name.shown && <span className={`agenda-row__tag${name.shown.planned ? ' is-planned' : ''}`}>{name.shown.tag}</span>}
            <span className={`agenda-row__name is-${name.kind}`}>{name.text}<Badges inst={inst} /></span>
          </span>
          {inst.note && name.kind !== 'note' && <span className="agenda-row__note">{notePreview(inst.note, 12, 90)}</span>}
        </span>
        <LiveText className="agenda-row__rel" watch={bySecond} compute={f => rowRelative(inst.tsEpochMs, f.now)} />
      </div>
    </div>
  )
})

/** `pick`: in select mode, its day's rows and what is ticked. */
function DayHeader({ dayTs, carried, pick }: { dayTs: number; carried?: boolean; pick?: { ids: readonly string[]; picked: ReadonlySet<string> } }) {
  const title = dayHeader(dayTs, engine.getFrame().now).title
  return (
    <div data-key={carried ? undefined : `day:${dayTs}`} className={`agenda-day${carried ? ' is-carried' : ''}${pick ? ' has-pick' : ''}`} role="heading" aria-level={3}>
      {pick && pick.ids.length > 0 && <PickBox state={pickState(pick.ids, pick.picked)} label={BULK_UI.day(title)} onToggle={() => ui.setAgendaPicked(togglePicks(pick.picked, pick.ids))} />}
      <LiveText className="agenda-day__text" watch={byMinute} compute={f => {
        const h = dayHeader(dayTs, f.now)
        return `${h.title} · ${h.aside}`
      }} />
    </div>
  )
}

function NowLine({ kind }: { kind: 'now' | 'cursor' }) {
  return (
    <div data-key={kind} className={`agenda-now agenda-now--${kind}`} role="button" tabIndex={0}
      onClick={() => (kind === 'now' ? act.focusNow() : act.focusCursorAt(act.cursorTime()))}>
      <span className="agenda-now__label">{kind === 'now' ? 'Now' : 'Cursor'}</span>
      <LiveText className="agenda-now__time mono" compute={f => formatClockCompact(kind === 'now' ? f.now : f.center, false)} />
    </div>
  )
}

function lowerBound(sorted: readonly InstantRecord[], ts: number) {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid].tsEpochMs < ts) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The stored, shown instants the filter keeps (all of them, or favorites), in time order, and how many there were. */
function useFiltered(favoritesOnly: boolean, filter: AgendaFilter) {
  const instants = storedInstants(useShownInstants())
  const names = useSpanNames()
  const tags = useEntities(s => s.tags)
  return useMemo(() => {
    const habit = (tag: string) => tags?.find(t => t.id === tag)?.name ?? ''
    const pool = instants.filter(i => !favoritesOnly || i.favorite)
    const kept = isFiltering(filter) ? pool.filter(i => matchesFilter(i, filter, searchText(names, i, habit))) : pool
    return { sorted: [...kept].sort((a, b) => a.tsEpochMs - b.tsEpochMs), total: pool.length }
  }, [instants, names, tags, favoritesOnly, filter])
}

// ---------------------------------------------------------------------------
// All Instants

/** While the timeline shows only some habits (docs/prd_habits.md §3.4), the list says so: a filter that persists must be seen. */
function TimelineFilterNote() {
  const filter = useSettings(s => s.timelineFilter)
  if (filter.length === 0) return null
  return (
    <p className="agenda-timeline-filter" role="status">
      <span>{HABIT_UI.filterOn(filter.join(' '))}</span>
      <button type="button" className="agenda-chip" onClick={() => act.setTimelineFilter([])}>{HABIT_UI.showAll}</button>
    </p>
  )
}

export function InstantsList() {
  const filter = useUi(s => s.agendaFilter)
  const openId = useUi(s => s.rowOpen)
  const { sorted, total } = useFiltered(false, filter)
  const v = useView(useShallow(s => ({ mode: s.viewFocusMode, focusedId: s.focusedInstantId, selectedId: s.currentSelectedInstantId })))
  const pastCount = useFrameValue(f => lowerBound(sorted, f.now))
  const cursorIdx = useFrameValue(f => (v.mode === 'cursor' ? lowerBound(sorted, f.center) : -1))
  const jump = useUi(s => s.agendaJump)

  const nowDay = useFrameValue(f => dispDayStart(f.now))
  const cursorDay = useFrameValue(f => (v.mode === 'cursor' ? dispDayStart(f.center) : 0))

  const picked = useUi(s => s.agendaPicked)
  const found = useMemo(() => sorted.map(i => i.id), [sorted])
  // Where a Shift-click's run starts: the last row ticked.
  const last = useRef<string | null>(null)
  const pick = useCallback((id: string, range: boolean) => {
    const now = useUi.getState().agendaPicked
    if (!now) return
    ui.setAgendaPicked(range ? pickRange(now, found, last.current, id) : togglePicks(now, [id]))
    last.current = id
  }, [found])

  const items = useMemo(() => {
    const byDay = new Map<number, string[]>()
    if (picked) {
      for (const i of sorted) {
        const day = dispDayStart(i.tsEpochMs)
        const list = byDay.get(day)
        if (list) list.push(i.id); else byDay.set(day, [i.id])
      }
    }
    const marks: AgendaMark[] = [{ key: 'now', index: pastCount, dayTs: nowDay }]
    if (cursorIdx >= 0) marks.push({ key: 'cursor', index: cursorIdx, dayTs: cursorDay })
    marks.sort((a, b) => a.index - b.index || a.dayTs - b.dayTs)
    return agendaEntries(sorted, marks).map((e): ListItem => {
      if (e.kind === 'day') {
        const day = picked ? { ids: byDay.get(e.dayTs) ?? [], picked } : undefined
        return { key: e.key, render: () => <DayHeader key={e.key} dayTs={e.dayTs} pick={day} />, carry: () => <DayHeader key={`carry:${e.key}`} dayTs={e.dayTs} pick={day} carried /> }
      }
      if (e.kind === 'mark') return { key: e.key, render: () => <NowLine key={e.key} kind={e.key} /> }
      const { inst, index } = e
      return {
        key: inst.id,
        render: () => picked ? <PickRow key={inst.id} inst={inst} past={index < pastCount} on={picked.has(inst.id)} onPick={pick} /> : <InstantRow key={inst.id} inst={inst} past={index < pastCount} open={openId === inst.id}
          focused={v.mode === 'instant' && v.focusedId === inst.id} selected={v.selectedId === inst.id} />,
      }
    })
  }, [sorted, pastCount, cursorIdx, nowDay, cursorDay, openId, v, picked, pick])

  const focusKey = v.mode === 'instant' ? v.focusedId : v.mode === 'now' ? 'now' : v.mode === 'cursor' ? 'cursor' : null
  return (
    <>
      <AgendaFilterBar shown={sorted.length} total={total} onNow={() => ui.jumpAgendaTo('now')} select={{ picked, found }} />
      <TimelineFilterNote />
      <div className="list-scroll agenda-scroll" role="tabpanel">
        {sorted.length === 0
          ? <p className="list-empty">{isFiltering(filter) ? AGENDA_UI.nothingFound : 'No instants yet.'}</p>
          : <WindowedList items={items} focusKey={focusKey} jump={jump} className="list-rows agenda-rows" stickyTop={DAY_HEADER_PX} />}
      </div>
      {picked && <BulkBar picked={picked} />}
    </>
  )
}

// ---------------------------------------------------------------------------
// Favorites: countdowns ahead, count-ups since

const FavoriteRow = memo(function FavoriteRow({ inst, focused, open }: { inst: InstantRecord; focused: boolean; open: boolean }) {
  const names = useSpanNames()
  const name = useRowName(names, inst)
  const lane = useEntities(s => s.spans.find(x => x.startInstantId === inst.id && x.endIsNow))
  const laneWords = !lane ? '' : lane.visible === false ? FAVORITE_UI.listOnly : describeLaneZoom(lane.zoom)
  return (
    <div data-key={inst.id} data-focused={focused} className={`agenda-row agenda-row--fav${focused ? ' is-focused' : ''}${open ? ' is-open glow-box' : ''}`}>
      <div className="agenda-row__head" role="button" tabIndex={0} aria-expanded={open}
        onClick={() => tapRow(inst, open, 'lane')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapRow(inst, open, 'lane') } }}>
        <StarSolid className="agenda-row__star" aria-hidden />
        <span className="agenda-row__main">
          <span className="agenda-row__line">
            <RowTodoBox inst={inst} />
            <RowTag inst={inst} open={open} shown={name.shown} />
            {open ? <NameField inst={inst} /> : <span className={`agenda-row__name is-${name.kind}`}>{name.text}<Badges inst={{ ...inst, favorite: false }} /></span>}
          </span>
          <span className="agenda-row__when">
            <LiveText watch={byMinute} compute={f => formatDayLabel(inst.tsEpochMs, f.now)} /> · {formatClockCompact(inst.tsEpochMs, false)}
          </span>
          {!open && <span className={`agenda-row__lane${lane?.visible === false ? ' is-off' : ''}`}>{FAVORITE_UI.laneTitle}: {laneWords.toLowerCase()}</span>}
        </span>
        <span className="agenda-row__count">
          <LiveText className="agenda-row__big mono" watch={bySecond} compute={f => formatDurationShort(inst.tsEpochMs - f.now, lane?.units)} />
          <LiveText className="agenda-row__dir" watch={bySecond} compute={f => (inst.tsEpochMs >= f.now ? FAVORITE_UI.to : FAVORITE_UI.ago)} />
        </span>
      </div>
      {open && <RowEditor inst={inst} name={name.kind === 'none' ? formatClockCompact(inst.tsEpochMs, false) : name.text} />}
    </div>
  )
})

function SectionHead({ text, k }: { text: string; k: string }) {
  return <div data-key={k} className="agenda-day agenda-day--section" role="heading" aria-level={3}><span className="agenda-day__text">{text}</span></div>
}

export function FavoritesList() {
  const filter = useUi(s => s.agendaFilter)
  const openId = useUi(s => s.rowOpen)
  const { sorted, total } = useFiltered(true, filter)
  const jump = useUi(s => s.agendaJump)
  const v = useView(useShallow(s => ({ mode: s.viewFocusMode, focusedId: s.focusedInstantId })))
  const pastCount = useFrameValue(f => lowerBound(sorted, f.now))
  const items = useMemo(() => {
    // Nearest first both ways: the next thing ahead, the latest thing since.
    const ahead = sorted.slice(pastCount)
    const since = sorted.slice(0, pastCount).reverse()
    const rows: ListItem[] = []
    const add = (list: InstantRecord[], head: string, k: string) => {
      if (list.length === 0) return
      rows.push({ key: k, render: () => <SectionHead key={k} k={k} text={head} />, carry: () => <div key={`carry:${k}`} className="agenda-day agenda-day--section is-carried"><span className="agenda-day__text">{head}</span></div> })
      for (const inst of list) {
        rows.push({ key: inst.id, render: () => <FavoriteRow key={inst.id} inst={inst} open={openId === inst.id} focused={v.mode === 'instant' && v.focusedId === inst.id} /> })
      }
    }
    add(ahead, FAVORITE_UI.ahead, 'sec:ahead')
    add(since, FAVORITE_UI.since, 'sec:since')
    return rows
  }, [sorted, pastCount, openId, v])
  return (
    <>
      <AgendaFilterBar shown={sorted.length} total={total} />
      <div className="list-scroll agenda-scroll" role="tabpanel">
        {sorted.length === 0
          ? <p className="list-empty">{isFiltering(filter) ? AGENDA_UI.nothingFound : FAVORITE_UI.empty}</p>
          : <WindowedList items={items} focusKey={v.mode === 'instant' ? v.focusedId : null} jump={jump} className="list-rows agenda-rows" stickyTop={DAY_HEADER_PX} />}
      </div>
    </>
  )
}
