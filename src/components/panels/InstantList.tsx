// The Agenda's Instants and Favorites tabs. A long history reads by day: a header sticks at the
// top for the day you are in ("Yesterday · Fri, Dec 11", "Thu, Dec 3 · 9 days ago"), and each row
// is its time, its whole name (wrapping, never cut to a few letters) and what it has (a bell, a
// note, a repeat); only rows near Now say "3h ago" (domain/agendaList). Now is a line between rows.
// A tap opens a row to edit it in place: its name, date and time, favorite, note, visibility and
// delete (with Undo), and Show on timeline; docked beside the timeline, the tap focuses it there
// too. Favorites read as countdowns and count-ups, each with where its lane shows (On the
// timeline: by zoom, or List only; domain/laneZoom). A filter bar over both: words in names and
// notes, Named, Alarms, Notes.
import { memo, useEffect, useMemo, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { StarIcon as StarOutline } from '@heroicons/react/24/outline'
import { StarIcon as StarSolid } from '@heroicons/react/24/solid'
import {
  AdjustmentsHorizontalIcon, ArrowPathIcon, DocumentTextIcon, EyeIcon, EyeSlashIcon, MagnifyingGlassIcon,
  TrashIcon, ViewfinderCircleIcon, XMarkIcon,
} from '@heroicons/react/20/solid'
import { AlarmBellIcon } from '../common/BellIcons.tsx'
import { NoteText } from '../common/NoteText.tsx'
import { NoteEditor } from '../common/NoteEditor.tsx'
import { IconButton } from '../common/IconButton.tsx'
import { WindowedList } from '../common/WindowedList.tsx'
import type { ListItem } from '../common/WindowedList.tsx'
import { LiveText } from '../../engine/LiveText.tsx'
import { useFrameValue } from '../../engine/hooks.ts'
import type { InstantRecord } from '../../domain/entities.ts'
import { storedInstants } from '../../domain/entities.ts'
import { openAlarms } from '../../domain/alarms.ts'
import { isFixedTime } from '../../domain/dst.ts'
import { notePreview } from '../../domain/notes.ts'
import { formatClockCompact, formatDayLabel, formatDurationShort, truncateText } from '../../domain/format.ts'
import type { AgendaFilter } from '../../domain/agendaList.ts'
import type { AgendaMark } from '../../domain/agendaList.ts'
import { NO_FILTER, agendaEntries, dayHeader, isFiltering, matchesFilter, rowRelative } from '../../domain/agendaList.ts'
import { describeLaneZoom } from '../../domain/laneZoom.ts'
import { dispDayStart, dispParts, dispTime } from '../../domain/zones.ts'
import type { SpanNames } from '../../domain/spanNames.ts'
import { referenceName } from '../../domain/spanNames.ts'
import { useEntities, useShownInstants, useSpanNames } from '../../store/entities.ts'
import { useView } from '../../store/view.ts'
import { ui, useUi } from '../../store/ui.ts'
import { useLayout } from '../../store/layout.ts'
import * as act from '../../store/actions.ts'
import { AGENDA_UI, FAVORITE_UI, HISTORY_COPY, NOTE_UI } from '../../config/labels.ts'
import { VisibilityEditor } from './VisibilityEditor.tsx'
import { FavoriteLaneEditor } from './LaneZoomStrip.tsx'

/** A row's relative text changes only with the clock's second, never with a pan or zoom. */
const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)
/** Day headers' words ("Today", "9 days ago") change with the minute at most. */
const byMinute = (f: { now: number }) => Math.floor(f.now / 60_000)

const docked = () => useLayout.getState().agendaPlacement !== 'drawer'

/** What a row calls an instant: its name, else a span's it borrows ("end of Drive"), else its note's first words, else "unnamed". */
function rowName(names: SpanNames, inst: InstantRecord): { text: string; kind: 'own' | 'borrowed' | 'note' | 'none' } {
  if (inst.label) return { text: referenceName(names, inst), kind: 'own' }
  const borrowed = names.reference.get(inst.id)
  if (borrowed) return { text: borrowed, kind: 'borrowed' }
  if (inst.note) return { text: notePreview(inst.note, 8, 60), kind: 'note' }
  return { text: AGENDA_UI.unnamed, kind: 'none' }
}

const searchText = (names: SpanNames, inst: InstantRecord) => (inst.label ? inst.label : names.reference.get(inst.id) ?? '')

// ---------------------------------------------------------------------------
// The filter bar (over both tabs; the Agenda puts it above the scrolling list)

export function AgendaFilterBar({ shown, total, onNow }: { shown: number; total: number; onNow?: () => void }) {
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
      <div className="agenda-filter__row">
        {chip('named', AGENDA_UI.named)}
        {chip('alarms', AGENDA_UI.alarms)}
        {chip('notes', AGENDA_UI.notes)}
        <span className="agenda-filter__count" aria-live="polite">{AGENDA_UI.count(shown, total)}</span>
        {isFiltering(f) && <button type="button" className="agenda-chip agenda-chip--clear" onClick={() => ui.setAgendaFilter(NO_FILTER)}>{AGENDA_UI.clear}</button>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// A row opened to edit

/** "YYYY-MM-DD" and "HH:MM" of `ts` on the timeline's clock, for the native date and time boxes. */
function wallFields(ts: number): { date: string; time: string } {
  const d = dispParts(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.year}-${p(d.month)}-${p(d.day)}`, time: `${p(d.hour)}:${p(d.minute)}` }
}

function WhenFields({ inst }: { inst: InstantRecord }) {
  const fixed = isFixedTime(inst)
  const { date, time } = wallFields(inst.tsEpochMs)
  const onDate = (e: ChangeEvent<HTMLInputElement>) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value)
    if (!m) return
    const d = dispParts(inst.tsEpochMs)
    act.setInstantAt(inst.id, dispTime(+m[1], +m[2], +m[3], d.hour, d.minute, d.second, d.ms))
  }
  const onTime = (e: ChangeEvent<HTMLInputElement>) => {
    const m = /^(\d{2}):(\d{2})/.exec(e.target.value)
    if (!m) return
    const d = dispParts(inst.tsEpochMs)
    // The same minute keeps its seconds; another one starts on the minute.
    const same = +m[1] === d.hour && +m[2] === d.minute
    act.setInstantAt(inst.id, dispTime(d.year, d.month, d.day, +m[1], +m[2], same ? d.second : 0, same ? d.ms : 0))
  }
  return (
    <div className="row-edit__when" title={fixed ? AGENDA_UI.fixed : undefined}>
      <input type="date" className="row-edit__field" aria-label={AGENDA_UI.date} value={date} disabled={fixed} onChange={onDate} />
      <input type="time" className="row-edit__field" aria-label={AGENDA_UI.time} value={time} disabled={fixed} onChange={onTime} />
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
  const toggle = (p: 'note' | 'visibility' | 'lane') => ui.setRowPart(part === p ? null : p)
  const showOnTimeline = () => {
    act.focusInstant(inst.id)
    if (!docked()) ui.closeAgenda()
  }
  return (
    <div className="row-edit" onClick={e => e.stopPropagation()} data-no-pan>
      <WhenFields inst={inst} />
      {part === 'note' ? (
        <NoteEditor initial={inst.note ?? ''} onCommit={t => { act.setInstantNote(inst.id, t); ui.setRowPart(null) }} onCancel={() => ui.setRowPart(null)} />
      ) : inst.note ? (
        <button type="button" className="row-edit__note" onClick={() => ui.setRowPart('note')} title={NOTE_UI.open}>
          <NoteText note={inst.note} className="note-text" lines={4} />
        </button>
      ) : null}
      <div className="row-edit__tools">
        <IconButton icon={ViewfinderCircleIcon} label={AGENDA_UI.show} color="var(--c-cursor)" bare onClick={showOnTimeline} />
        <IconButton icon={inst.favorite ? StarSolid : StarOutline} label={inst.favorite ? AGENDA_UI.unfavorite : AGENDA_UI.favorite}
          color="var(--c-favorite)" bare pressed={!!inst.favorite} onClick={() => act.toggleFavorite(inst.id)} />
        {inst.favorite && (
          <IconButton icon={AdjustmentsHorizontalIcon} label={FAVORITE_UI.laneTitle} color="var(--c-favorite)" bare pressed={part === 'lane'} onClick={() => toggle('lane')} />
        )}
        <IconButton icon={DocumentTextIcon} label={inst.note ? NOTE_UI.toolEdit : NOTE_UI.add} color="var(--c-note)" bare pressed={part === 'note'} onClick={() => toggle('note')} />
        <IconButton icon={inst.hidden ? EyeSlashIcon : EyeIcon} label={AGENDA_UI.visibility} color={inst.hidden ? 'var(--ink-dim)' : 'var(--ink)'} bare
          pressed={part === 'visibility'} onClick={() => toggle('visibility')} />
        <span className="row-edit__gap" />
        <DeleteTool inst={inst} name={name} />
      </div>
      {part === 'visibility' && <div className="row-edit__panel"><VisibilityEditor inst={inst} /></div>}
      {part === 'lane' && inst.favorite && <div className="row-edit__panel"><FavoriteLaneEditor instantId={inst.id} /></div>}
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

function Badges({ inst }: { inst: InstantRecord }) {
  const alarms = openAlarms(inst)
  return (
    <span className="agenda-row__badges">
      {inst.favorite && <StarSolid className="agenda-row__badge is-fav" aria-label="Favorite" />}
      {alarms.length > 0 && <AlarmBellIcon alarms={alarms} className="agenda-row__badge is-bell" label="Alarm set" />}
      {inst.seriesId && <ArrowPathIcon className="agenda-row__badge is-repeat" aria-label="Repeats" />}
      {inst.hidden && <EyeSlashIcon className="agenda-row__badge is-hidden" aria-label="Hidden" />}
    </span>
  )
}

const InstantRow = memo(function InstantRow({ inst, past, focused, selected, open }: {
  inst: InstantRecord; past: boolean; focused: boolean; selected: boolean; open: boolean
}) {
  const names = useSpanNames()
  const name = rowName(names, inst)
  return (
    <div data-key={inst.id} data-focused={focused}
      className={`agenda-row${past ? ' is-past' : ' is-future'}${focused ? ' is-focused' : selected ? ' is-selected' : ''}${open ? ' is-open glow-box' : ''}`}>
      <div className="agenda-row__head" role="button" tabIndex={0} aria-expanded={open}
        onClick={() => tapRow(inst, open)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapRow(inst, open) } }}>
        <span className="agenda-row__time mono">{formatClockCompact(inst.tsEpochMs, false)}</span>
        <span className="agenda-row__main">
          {open ? <NameField inst={inst} /> : <span className={`agenda-row__name is-${name.kind}`}>{name.text}<Badges inst={inst} /></span>}
          {inst.note && name.kind !== 'note' && !open && <span className="agenda-row__note">{notePreview(inst.note, 12, 90)}</span>}
        </span>
        <LiveText className="agenda-row__rel" watch={bySecond} compute={f => rowRelative(inst.tsEpochMs, f.now)} />
      </div>
      {open && <RowEditor inst={inst} name={name.kind === 'none' ? formatClockCompact(inst.tsEpochMs, false) : name.text} />}
    </div>
  )
})

function DayHeader({ dayTs, carried }: { dayTs: number; carried?: boolean }) {
  return (
    <div data-key={carried ? undefined : `day:${dayTs}`} className={`agenda-day${carried ? ' is-carried' : ''}`} role="heading" aria-level={3}>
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
  return useMemo(() => {
    const pool = instants.filter(i => !favoritesOnly || i.favorite)
    const kept = isFiltering(filter) ? pool.filter(i => matchesFilter(i, filter, searchText(names, i))) : pool
    return { sorted: [...kept].sort((a, b) => a.tsEpochMs - b.tsEpochMs), total: pool.length }
  }, [instants, names, favoritesOnly, filter])
}

function useJump() {
  const [jump, setJump] = useState<{ key: string; n: number } | null>(null)
  return [jump, (key: string) => setJump(j => ({ key, n: (j?.n ?? 0) + 1 }))] as const
}

// ---------------------------------------------------------------------------
// All Instants

export function InstantsList() {
  const filter = useUi(s => s.agendaFilter)
  const openId = useUi(s => s.rowOpen)
  const { sorted, total } = useFiltered(false, filter)
  const v = useView(useShallow(s => ({ mode: s.viewFocusMode, focusedId: s.focusedInstantId, selectedId: s.currentSelectedInstantId })))
  const pastCount = useFrameValue(f => lowerBound(sorted, f.now))
  const cursorIdx = useFrameValue(f => (v.mode === 'cursor' ? lowerBound(sorted, f.center) : -1))
  const [jump, jumpTo] = useJump()

  const nowDay = useFrameValue(f => dispDayStart(f.now))
  const cursorDay = useFrameValue(f => (v.mode === 'cursor' ? dispDayStart(f.center) : 0))

  const items = useMemo(() => {
    const marks: AgendaMark[] = [{ key: 'now', index: pastCount, dayTs: nowDay }]
    if (cursorIdx >= 0) marks.push({ key: 'cursor', index: cursorIdx, dayTs: cursorDay })
    marks.sort((a, b) => a.index - b.index || a.dayTs - b.dayTs)
    return agendaEntries(sorted, marks).map((e): ListItem => {
      if (e.kind === 'day') {
        return { key: e.key, render: () => <DayHeader key={e.key} dayTs={e.dayTs} />, carry: () => <DayHeader key={`carry:${e.key}`} dayTs={e.dayTs} carried /> }
      }
      if (e.kind === 'mark') return { key: e.key, render: () => <NowLine key={e.key} kind={e.key} /> }
      const { inst, index } = e
      return {
        key: inst.id,
        render: () => <InstantRow key={inst.id} inst={inst} past={index < pastCount} open={openId === inst.id}
          focused={v.mode === 'instant' && v.focusedId === inst.id} selected={v.selectedId === inst.id} />,
      }
    })
  }, [sorted, pastCount, cursorIdx, nowDay, cursorDay, openId, v])

  const focusKey = v.mode === 'instant' ? v.focusedId : v.mode === 'now' ? 'now' : v.mode === 'cursor' ? 'cursor' : null
  return (
    <>
      <AgendaFilterBar shown={sorted.length} total={total} onNow={() => jumpTo('now')} />
      <div className="list-scroll agenda-scroll" role="tabpanel">
        {sorted.length === 0
          ? <p className="list-empty">{isFiltering(filter) ? AGENDA_UI.nothingFound : 'No instants yet.'}</p>
          : <WindowedList items={items} focusKey={focusKey} jump={jump} className="list-rows agenda-rows" />}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Favorites: countdowns ahead, count-ups since

const FavoriteRow = memo(function FavoriteRow({ inst, focused, open }: { inst: InstantRecord; focused: boolean; open: boolean }) {
  const names = useSpanNames()
  const name = rowName(names, inst)
  const lane = useEntities(s => s.spans.find(x => x.startInstantId === inst.id && x.endIsNow))
  const laneWords = !lane ? '' : lane.visible === false ? FAVORITE_UI.listOnly : describeLaneZoom(lane.zoom)
  return (
    <div data-key={inst.id} data-focused={focused} className={`agenda-row agenda-row--fav${focused ? ' is-focused' : ''}${open ? ' is-open glow-box' : ''}`}>
      <div className="agenda-row__head" role="button" tabIndex={0} aria-expanded={open}
        onClick={() => tapRow(inst, open, 'lane')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapRow(inst, open, 'lane') } }}>
        <StarSolid className="agenda-row__star" aria-hidden />
        <span className="agenda-row__main">
          {open ? <NameField inst={inst} /> : <span className={`agenda-row__name is-${name.kind}`}>{name.text}<Badges inst={{ ...inst, favorite: false }} /></span>}
          <span className="agenda-row__when">
            <LiveText watch={byMinute} compute={f => formatDayLabel(inst.tsEpochMs, f.now)} /> · {formatClockCompact(inst.tsEpochMs, false)}
          </span>
          {!open && <span className={`agenda-row__lane${lane?.visible === false ? ' is-off' : ''}`}>{FAVORITE_UI.laneTitle}: {laneWords.toLowerCase()}</span>}
        </span>
        <span className="agenda-row__count">
          <LiveText className="agenda-row__big mono" watch={bySecond} compute={f => formatDurationShort(inst.tsEpochMs - f.now)} />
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
          : <WindowedList items={items} focusKey={v.mode === 'instant' ? v.focusedId : null} className="list-rows agenda-rows" />}
      </div>
    </>
  )
}
