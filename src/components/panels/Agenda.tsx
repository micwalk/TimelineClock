// Tabbed list (the Agenda), docked or in the drawer: all instants, favorites, spans, alarms and groups (yours, the sun, repeats).
// Instants in a group you switched off are left out of the lists (and spans that end at one).
import { memo, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { StarIcon as StarOutline } from '@heroicons/react/24/outline'
import { StarIcon as StarSolid } from '@heroicons/react/24/solid'
import { AlarmBellIcon } from '../common/BellIcons.tsx'
import { EyeIcon, EyeSlashIcon, PencilIcon, TrashIcon } from '@heroicons/react/20/solid'
import { useFrameValue } from '../../engine/hooks.ts'
import { NoteText } from '../common/NoteText.tsx'
import { LiveText } from '../../engine/LiveText.tsx'
import { formatDateTime, formatDurationCoarse, formatRelativeCoarse } from '../../domain/format.ts'
import type { InstantRecord } from '../../domain/entities.ts'
import { displayName, storedInstants } from '../../domain/entities.ts'
import { openAlarms } from '../../domain/alarms.ts'
import type { ResolvedSpan } from '../../domain/spans.ts'
import { isFavoriteNowSpan, resolveSpan, spanEndName } from '../../domain/spans.ts'
import { useEntities, useShownInstants, useSpanNames } from '../../store/entities.ts'
import { referenceName } from '../../domain/spanNames.ts'
import { useView, view } from '../../store/view.ts'
import type { ListTab } from '../../store/ui.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { IconButton } from '../common/IconButton.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { WindowedList } from '../common/WindowedList.tsx'
import type { ListItem } from '../common/WindowedList.tsx'
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline'
import { useLayout } from '../../store/layout.ts'
import { HelpButton } from './Help.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import { AlarmsList, RepeatsList } from './AlarmsList.tsx'
import { VisibilityEditor } from './VisibilityEditor.tsx'
import { TodosList } from './TodosList.tsx'
import { useTodoNowCount } from '../../hooks/useTodos.ts'

/** Each tab's name, and a short one for a narrow Agenda (side dock, drawer: panels.css container query). */
const TABS: { key: ListTab; label: string; short: string }[] = [
  { key: 'instants', label: 'All Instants', short: 'Instants' },
  { key: 'favorites', label: 'Favorites', short: 'Favs' },
  { key: 'todos', label: 'Todos', short: 'Todo' },
  { key: 'spans', label: 'All Spans', short: 'Spans' },
  { key: 'alarms', label: 'Alarms', short: 'Alarms' },
  { key: 'groups', label: 'Groups', short: 'Groups' },
]

// ---------------------------------------------------------------------------
// Instants

/** A saved time's relative text changes only with the clock's second, never with a pan or zoom. */
const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)

function Relative({ ts }: { ts: number | 'now' | 'center' }) {
  return (
    <LiveText
      className="list-row__rel mono"
      watch={typeof ts === 'number' ? bySecond : undefined}
      compute={f => {
        if (ts === 'now') return '00:00'
        return formatRelativeCoarse((ts === 'center' ? f.center : ts) - f.now)
      }}
    />
  )
}

/** A row that focuses something: in the drawer, close it so the result is not hidden behind it. */
function pick(focus: () => void) {
  focus()
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
}

const SavedRow = memo(function SavedRow({ inst, focused, selected, isPast }: { inst: InstantRecord; focused: boolean; selected: boolean; isPast: boolean }) {
  // An unnamed end reads as its span's: "end of Drive to airport".
  const names = useSpanNames()
  // The eye opens its Visibility under the row (the same box as the eye on its chip).
  const visOpen = useUi(s => s.visibilityOpen === inst.id)
  return (
    <>
    <div
      data-key={inst.id}
      data-focused={focused}
      className={`list-row list-row--instant glow-box${focused ? ' is-focused' : selected ? ' is-selected' : ''}${isPast ? ' is-past' : ' is-future'}`}
      onClick={() => pick(() => act.focusInstant(inst.id))}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') pick(() => act.focusInstant(inst.id)) }}
    >
      <div className="list-row__name">
        <IconButton icon={inst.favorite ? StarSolid : StarOutline} label={inst.favorite ? 'Unfavorite' : 'Favorite'}
          color="var(--c-favorite)" bare pressed={!!inst.favorite} onClick={() => act.toggleFavorite(inst.id)} />
        <span className={inst.label ? '' : 'is-empty'}>{referenceName(names, inst)}</span>
        {openAlarms(inst).length > 0 && <AlarmBellIcon alarms={openAlarms(inst)} className="list-row__bell" label="Alarm set" />}
        <IconButton icon={inst.hidden ? EyeSlashIcon : EyeIcon} label={inst.hidden ? 'Visibility (hidden)' : 'Visibility'}
          className={`list-row__eye${inst.hidden ? ' is-hidden' : ''}`} color={inst.hidden ? 'var(--ink-dim)' : 'var(--ink-faint)'} bare pressed={visOpen || !!inst.hidden}
          onClick={() => ui.setVisibilityOpen(visOpen ? null : inst.id)} />
      </div>
      <div className="list-row__dt mono">{formatDateTime(inst.tsEpochMs)}</div>
      <Relative ts={inst.tsEpochMs} />
      {inst.note && <NoteText note={inst.note} className="list-row__note note-text" lines={2} />}
    </div>
    {visOpen && (
      <div className="list-row__visibility" onClick={e => e.stopPropagation()}>
        <VisibilityEditor inst={inst} />
      </div>
    )}
    </>
  )
})

function LiveRow({ kind, focused }: { kind: 'now' | 'cursor'; focused: boolean }) {
  return (
    <div
      data-key={kind}
      data-focused={focused}
      className={`list-row list-row--instant list-row--${kind} glow-box${focused ? ' is-focused' : ''}`}
      onClick={() => pick(() => (kind === 'now' ? act.focusNow() : act.focusCursorAt(act.cursorTime())))}
      role="button"
      tabIndex={0}
    >
      <div className="list-row__name"><span className="list-row__spacer" />{kind === 'now' ? 'Now' : 'Cursor'}</div>
      <LiveText className="list-row__dt mono" compute={f => formatDateTime(kind === 'now' ? f.now : f.center)} />
      <Relative ts={kind === 'now' ? 'now' : 'center'} />
    </div>
  )
}

function lowerBound(sorted: InstantRecord[], ts: number) {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid].tsEpochMs < ts) lo = mid + 1
    else hi = mid
  }
  return lo
}

function InstantsList({ favoritesOnly }: { favoritesOnly: boolean }) {
  const instants = storedInstants(useShownInstants())
  const v = useView(useShallow(s => ({ mode: s.viewFocusMode, focusedId: s.focusedInstantId, selectedId: s.currentSelectedInstantId })))
  const sorted = useMemo(
    () => instants.filter(i => !favoritesOnly || i.favorite).sort((a, b) => a.tsEpochMs - b.tsEpochMs),
    [instants, favoritesOnly],
  )
  const showLive = !favoritesOnly
  const showCursor = showLive && v.mode === 'cursor'
  // Where Now and the Cursor slot into the sorted list; changes only when they cross an instant.
  // Rows before Now are past (one value for the list, rather than one per row every frame).
  const pastCount = useFrameValue(f => lowerBound(sorted, f.now))
  const nowIdx = showLive ? pastCount : -1
  const cursorIdx = useFrameValue(f => (showCursor ? lowerBound(sorted, f.center) : -1))

  const rows: ListItem[] = []
  const pushLive = (i: number) => {
    if (i === nowIdx) rows.push({ key: 'now', render: () => <LiveRow key="now" kind="now" focused={v.mode === 'now'} /> })
    if (i === cursorIdx) rows.push({ key: 'cursor', render: () => <LiveRow key="cursor" kind="cursor" focused /> })
  }
  sorted.forEach((inst, i) => {
    pushLive(i)
    rows.push({
      key: inst.id,
      render: () => <SavedRow key={inst.id} inst={inst} focused={v.mode === 'instant' && v.focusedId === inst.id} selected={v.selectedId === inst.id} isPast={i < pastCount} />,
    })
  })
  pushLive(sorted.length)

  if (rows.length === 0) {
    return <p className="list-empty">{favoritesOnly ? 'No favorites yet. Star an instant to pin it here.' : 'No instants yet.'}</p>
  }
  const focusKey = v.mode === 'instant' ? v.focusedId : v.mode === 'now' ? 'now' : v.mode === 'cursor' ? 'cursor' : null
  return <WindowedList items={rows} focusKey={focusKey} />
}

// ---------------------------------------------------------------------------
// Spans

type SpanRowData =
  | { kind: 'saved'; key: string; r: ResolvedSpan; mid: number }
  | { kind: 'implied'; key: string; which: 'selected-now' | 'selected-prev'; label: string; start: InstantRecord; end: InstantRecord | null; visible: boolean; mid: number }

function SpanRow({ row, focused }: { row: SpanRowData; focused: boolean }) {
  // Local edit state: the timeline lane has its own editor bound to the store.
  const [editing, setEditing] = useState(false)
  const names = useSpanNames()
  const start = row.kind === 'saved' ? row.r.start : row.start
  const end = row.kind === 'saved' ? row.r.end ?? null : row.end
  const endName = row.kind === 'saved' ? spanEndName(row.r) : end ? referenceName(names, end) : 'Now'
  const visible = row.kind === 'saved' ? row.r.span.visible !== false : row.visible
  const unnamed = row.kind === 'saved' && !row.r.span.label && !isFavoriteNowSpan(row.r)
  const name = row.kind === 'saved' ? displayName(row.r.span.label, isFavoriteNowSpan(row.r) ? '★ Favorite' : 'Unnamed') : row.label
  const toggleVisible = () => {
    if (row.kind === 'saved') act.toggleSpanVisible(row.r.span.id)
    else view.setImpliedVisible(row.which, !row.visible)
  }
  return (
    <div
      data-key={row.key}
      data-focused={focused}
      className={`list-row list-row--span glow-box${row.kind === 'implied' ? ' is-implied' : ''}${focused ? ' is-focused' : ''}`}
      onClick={row.kind === 'saved' ? () => pick(() => act.focusSpan(row.r.span.id)) : undefined}
      role={row.kind === 'saved' ? 'button' : undefined}
      tabIndex={row.kind === 'saved' ? 0 : undefined}
    >
      <div className="list-row__tools">
        <IconButton icon={visible ? EyeIcon : EyeSlashIcon} label={visible ? 'Hide on timeline' : 'Show on timeline'} bare
          color={visible ? 'var(--ink)' : 'var(--ink-faint)'} pressed={visible} onClick={toggleVisible} />
        {row.kind === 'saved' && (
          <IconButton icon={PencilIcon} label="Rename span" color="#a3e635" bare onClick={() => setEditing(true)} />
        )}
      </div>
      <div className="list-row__name">
        {editing && row.kind === 'saved' ? (
          <InlineInput
            initial={row.r.span.label}
            ariaLabel="Span name"
            onCommit={v => { act.renameSpan(row.r.span.id, v); setEditing(false) }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <span className={unnamed ? 'is-empty' : ''}>{name}</span>
        )}
      </div>
      <div className="list-row__sname">{referenceName(names, start)}</div>
      <div className="list-row__dt mono">{formatDateTime(start.tsEpochMs)}</div>
      <LiveText className="list-row__dur mono" compute={f => formatDurationCoarse((end ? end.tsEpochMs : f.now) - start.tsEpochMs)} />
      {end ? (
        <div className="list-row__dt mono">{formatDateTime(end.tsEpochMs)}</div>
      ) : (
        <LiveText className="list-row__dt mono" compute={f => formatDateTime(f.now)} />
      )}
      <div className="list-row__sname">{endName}</div>
      <div className="list-row__actions">
        {row.kind === 'saved' && (
          <IconButton icon={TrashIcon} label="Delete span" color="var(--c-danger)" bare onClick={() => act.deleteSpan(row.r.span.id)} />
        )}
      </div>
      {/* A span has no note of its own: it shows its start's (#36). */}
      {row.kind === 'saved' && start.note && <NoteText note={start.note} className="list-row__note note-text" lines={2} />}
    </div>
  )
}

function SpansList() {
  const instants = storedInstants(useShownInstants())
  const spans = useEntities(s => s.spans)
  const v = useView(useShallow(s => ({
    mode: s.viewFocusMode,
    focusedSpanId: s.focusedSpanId,
    selectedId: s.currentSelectedInstantId,
    secondaryId: s.secondarySelectedInstantId,
    showNow: s.showImpliedSelectedNow,
    showPrev: s.showImpliedSelectedPrev,
  })))
  const rows = useMemo(() => {
    const now = Date.now()
    const byId = new Map(instants.map(i => [i.id, i]))
    const out: SpanRowData[] = []
    for (const sp of spans) {
      const r = resolveSpan(sp, byId)
      if (r) out.push({ kind: 'saved', key: sp.id, r, mid: (r.start.tsEpochMs + (r.end?.tsEpochMs ?? now)) / 2 })
    }
    const selected = byId.get(v.selectedId ?? '')
    const secondary = byId.get(v.secondaryId ?? '')
    if (selected) {
      out.push({ kind: 'implied', key: 'implied-now', which: 'selected-now', label: 'Selected to Now', start: selected, end: null, visible: v.showNow, mid: (selected.tsEpochMs + now) / 2 })
      if (secondary) {
        out.push({ kind: 'implied', key: 'implied-prev', which: 'selected-prev', label: 'Span between selections', start: secondary, end: selected, visible: v.showPrev, mid: (secondary.tsEpochMs + selected.tsEpochMs) / 2 })
      }
    }
    return out.sort((a, b) => a.mid - b.mid)
  }, [instants, spans, v.selectedId, v.secondaryId, v.showNow, v.showPrev])

  if (rows.length === 0) return <p className="list-empty">No spans yet. Use the pin on a span to save it.</p>
  const items: ListItem[] = rows.map(row => ({
    key: row.key,
    render: () => <SpanRow key={row.key} row={row} focused={row.kind === 'saved' && v.mode === 'span' && v.focusedSpanId === row.r.span.id} />,
  }))
  return (
    <WindowedList
      items={items}
      focusKey={v.mode === 'span' ? v.focusedSpanId : null}
      head={
        <div className="list-head list-row--span" aria-hidden>
          <span /><span>Name</span><span>Start</span><span>Start time</span><span>Duration</span><span>End time</span><span>End</span><span />
        </div>
      }
    />
  )
}

// ---------------------------------------------------------------------------

export function Agenda() {
  const tab = useUi(s => s.listTab)
  // Todos that rang and aren't done: a badge on their tab (and on the ☰: AgendaButton).
  const todoCount = useTodoNowCount()
  const placement = useLayout(s => s.agendaPlacement)
  const canDock = useLayout(s => s.agendaCanDock)
  const inDrawer = placement === 'drawer'
  return (
    <section className="list-panel" aria-label="Agenda">
      <div className="list-header">
        <span className="list-header__title" aria-hidden>Agenda</span>
        <div className="list-tabs" role="tablist">
          {TABS.map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`list-tab${tab === t.key ? ' is-active' : ''}`}
              aria-label={t.label}
              onClick={() => ui.setListTab(t.key)}
            >
              <span className="list-tab__long">{t.label}</span>
              <span className="list-tab__short" aria-hidden>{t.short}</span>
              {t.key === 'todos' && todoCount > 0 && <span className="list-tab__badge" aria-label={`${todoCount} to do now`}>{todoCount}</span>}
            </button>
          ))}
        </div>
        {canDock && (
          <IconButton
            icon={inDrawer ? ArrowsPointingInIcon : ArrowsPointingOutIcon}
            label={inDrawer ? 'Dock Agenda' : 'Undock Agenda'}
            className="list-dock-btn"
            onClick={act.toggleAgendaDock}
          />
        )}
        <HelpButton />
        <SettingsPanel />
      </div>
      <div className="list-scroll" role="tabpanel">
        {tab === 'spans' ? <SpansList /> : tab === 'alarms' ? <AlarmsList /> : tab === 'groups' ? <RepeatsList /> : tab === 'todos' ? <TodosList /> : <InstantsList favoritesOnly={tab === 'favorites'} />}
      </div>
    </section>
  )
}
