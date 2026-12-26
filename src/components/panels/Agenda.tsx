// Tabbed list (the Agenda), docked or in the drawer: all instants, favorites, spans, alarms and groups (yours, the sun, repeats).
// Instants in a group you switched off are left out of the lists (and spans that end at one).
import { useMemo, useState } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { EyeIcon, EyeSlashIcon, PencilIcon, TrashIcon } from '@heroicons/react/20/solid'
import { NoteText } from '../common/NoteText.tsx'
import { LiveText } from '../../engine/LiveText.tsx'
import { formatDateTime, formatDurationCoarse } from '../../domain/format.ts'
import type { InstantRecord } from '../../domain/entities.ts'
import { displayName, storedInstants } from '../../domain/entities.ts'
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
import { PushPinIcon, PushPinSolidIcon } from '../common/PushPinIcon.tsx'
import { PanelBottomIcon, PanelLeftIcon } from '../common/PanelIcons.tsx'
import { useLayout } from '../../store/layout.ts'
import { HelpButton } from './Help.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import { AlarmsList, RepeatsList } from './AlarmsList.tsx'
import { TodosList } from './TodosList.tsx'
import { FavoritesList, InstantsList } from './InstantList.tsx'
import { useTodoNowCount } from '../../hooks/useTodos.ts'
import { AgendaSearch, NothingFound } from './AgendaSearch.tsx'
import { useAgendaSearch } from '../../hooks/useAgendaSearch.ts'
import { HabitsList } from './HabitsList.tsx'

/** Each tab's name, and a short one for a narrow Agenda (side dock, drawer: panels.css container query). */
const TABS: { key: ListTab; label: string; short: string }[] = [
  { key: 'instants', label: 'All Instants', short: 'Instants' },
  { key: 'favorites', label: 'Favorites', short: 'Favs' },
  { key: 'todos', label: 'Todos', short: 'Todo' },
  { key: 'spans', label: 'All Spans', short: 'Spans' },
  { key: 'alarms', label: 'Alarms', short: 'Alarms' },
  { key: 'groups', label: 'Groups', short: 'Groups' },
  { key: 'habits', label: 'Habits', short: 'Habits' },
]

/** A row that focuses something: in the drawer, close it so the result is not hidden behind it. */
function pick(focus: () => void) {
  focus()
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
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
      <LiveText className="list-row__dur mono" compute={f => formatDurationCoarse((end ? end.tsEpochMs : f.now) - start.tsEpochMs, row.kind === 'saved' ? row.r.span.units : undefined)} />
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
  const names = useSpanNames()
  const search = useAgendaSearch()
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
  // Its name, its ends', and its start's habit and note (the row shows the note).
  const found = !search.on ? rows : rows.filter(row => {
    const start = row.kind === 'saved' ? row.r.start : row.start
    const end = row.kind === 'saved' ? row.r.end : row.end
    return search.has(row.kind === 'saved' ? row.r.span.label : row.label, referenceName(names, start), end ? referenceName(names, end) : '', search.habit(start.tag), start.note)
  })
  if (found.length === 0) return <NothingFound />
  const items: ListItem[] = found.map(row => ({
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

/** A round button in the Agenda's header, as Help and Settings are. */
function HeaderButton({ icon: Icon, label, pressed, onClick }: { icon: ComponentType<SVGProps<SVGSVGElement>>; label: string; pressed?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`settings__gear help__btn list-head-btn glow-box${pressed ? ' is-pressed' : ''}`} aria-label={label} aria-pressed={pressed} title={label} onClick={onClick}>
      <Icon aria-hidden />
    </button>
  )
}

export function Agenda() {
  const tab = useUi(s => s.listTab)
  // Todos that rang and aren't done: a badge on their tab (and on the ☰: AgendaButton).
  const todoCount = useTodoNowCount()
  const placement = useLayout(s => s.agendaPlacement)
  const docks = useLayout(s => s.agendaDocks)
  const horizontal = useLayout(s => s.orientation) === 'horizontal'
  const atBottom = placement === 'bottom'
  // Horizontal: the layout button moves it under the timeline or onto the left (pinned or not).
  const move = !horizontal ? null : atBottom ? 'left' : docks.includes('bottom') ? 'bottom' : null
  // On the left (always so in vertical) the pin keeps it open or lets it slide out.
  const pin = !atBottom && docks.includes('side')
  return (
    <section className="list-panel" aria-label="Agenda">
      <div className="list-header">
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
              // Seven tabs may not fit a narrow Agenda: the one picked scrolls into view.
              ref={tab === t.key ? el => el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) : undefined}
            >
              <span className="list-tab__long">{t.label}</span>
              <span className="list-tab__short" aria-hidden>{t.short}</span>
              {t.key === 'todos' && todoCount > 0 && <span className="list-tab__badge" aria-label={`${todoCount} to do now`}>{todoCount}</span>}
            </button>
          ))}
        </div>
        <AgendaSearch />
        {move && (
          <HeaderButton
            icon={move === 'bottom' ? PanelBottomIcon : PanelLeftIcon}
            label={move === 'bottom' ? 'Move Agenda under the timeline' : 'Move Agenda to the left'}
            onClick={() => act.moveAgenda(move)}
          />
        )}
        {pin && (
          <HeaderButton
            icon={placement === 'side' ? PushPinSolidIcon : PushPinIcon}
            label={placement === 'side' ? 'Unpin Agenda (slide out)' : 'Pin Agenda open'}
            pressed={placement === 'side'}
            onClick={act.toggleAgendaPin}
          />
        )}
        <HelpButton />
        <SettingsPanel />
      </div>
      {/* The instant lists have a filter bar over their own scroller; Habits scrolls itself (a page opens at its top). */}
      {tab === 'instants' ? <InstantsList /> : tab === 'favorites' ? <FavoritesList /> : tab === 'habits' ? <HabitsList /> : (
        <div className="list-scroll" role="tabpanel">
          {tab === 'spans' ? <SpansList /> : tab === 'alarms' ? <AlarmsList /> : tab === 'groups' ? <RepeatsList /> : <TodosList />}
        </div>
      )}
    </section>
  )
}
