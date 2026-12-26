// Transient UI state that isn't part of the timeline model.
import { create } from 'zustand'
import type { DoneOrigin } from '../domain/doneBurst.ts'
import type { AgendaFilter } from '../domain/agendaList.ts'
import { NO_FILTER } from '../domain/agendaList.ts'
import { useView } from './view.ts'

export type ListTab = 'instants' | 'favorites' | 'todos' | 'spans' | 'alarms' | 'groups' | 'habits'

/** Which time-entry popover is open, if any. */
export type TimeInputTarget =
  /** Cursor offset from Now, from the Cursor tag's tools (or the Now tag's: `anchor` 'now'). */
  | { kind: 'duration'; reference: 'now'; anchor?: 'now' }
  /** Cursor offset from the selected instant, from the Cursor tag's tools. */
  | { kind: 'duration'; reference: 'selected' }
  /** Wall-clock time for the cursor, from the Now or Cursor tag's tools. */
  | { kind: 'clock'; anchor: 'now' | 'cursor' }

/** A live tag whose tools menu is open. */
export type TagMenu = 'now' | 'cursor'

/**
 * The Cursor tag's ＋ growing into a new instant's chip (components/timeline/plusMorph): the
 * chip shows once the ＋ arrives.
 */
export interface PlusMorph { id: string; phase: 'in' }

/** A part of Settings that can be opened from elsewhere (its section gets `data-settings="<name>"`). */
export type SettingsSection = 'sounds' | 'places' | 'data'

// The app remounts on a new timeline zone (ZonedApp). What was open opens again at once, with no
// opening animation (the drawer sliding in, Settings popping in): nothing moves but the times.
let quietUntil = 0
/** ZonedApp, as the zone changes: what mounts in the next moment mounts quietly. */
export function markZoneRemount() { quietUntil = performance.now() + 600 }
/** Mounting as part of a zone's remount: skip the opening animation. */
export const quietMount = () => performance.now() < quietUntil

export interface UiState {
  listTab: ListTab
  /** The group whose zoom strip is open in the Groups tab. */
  groupOpen: string | null
  /** The instant whose Visibility is open under its Agenda row. */
  visibilityOpen: string | null
  /** The instant whose Agenda row is open to edit (InstantList), and which part of it is open. */
  rowOpen: string | null
  rowPart: RowPart | null
  /** A row (or 'now') the Agenda's list scrolls to, once per `n` (an open row moved in time goes along). */
  agendaJump: { key: string; n: number } | null
  /** The Instants and Favorites tabs' filter (this session). */
  agendaFilter: AgendaFilter
  /** The Instants tab's select mode: the ticked instants (they stay ticked through a new search), or null when off. */
  agendaPicked: ReadonlySet<string> | null
  timeInput: TimeInputTarget | null
  tagMenu: TagMenu | null
  /** The live lane (by key) whose chip was tapped: its tools show until the next outside tap. */
  laneTools: string | null
  /** The Agenda drawer (only meaningful while the Agenda is placed in the drawer). */
  agendaOpen: boolean
  /** The instant just dropped; its chip pulses once, then this clears. */
  droppedId: string | null
  /** The Timer button's length picker (also opened by T). */
  timerMenuOpen: boolean
  /** The Alarm button's picker (also opened by L, and from the Alarms tab). */
  alarmMenuOpen: boolean
  /** Opened from the Alarms tab (a sheet on every screen, not a menu from the button). */
  alarmMenuFromList: boolean
  /** The series the picker edits (from the Alarms tab), or null for a new alarm. */
  alarmEditSeries: string | null
  /** The control bar's clock: its time box (go to a typed time; also opened by G). */
  jumpOpen: boolean
  /** The Help / About dialog. */
  helpOpen: boolean
  /** Settings was asked to open at this section (SettingsPanel opens it and clears this). */
  settingsRequest: SettingsSection | null
  /** Where Settings was scrolled when it asked to open again (a zone's remount): it opens there, not at the section. */
  settingsScrollTop: number | null
  plusMorph: PlusMorph | null
  /** The Cursor tag's ＋ is away: inside the chip of the instant the cursor is on, or on its way. */
  plusHidden: boolean
  /** The Cursor tag is folded into its arrowhead and its line hidden, for looking around. */
  cursorHidden: boolean
  /** The alarm (by id) whose bell was tapped: its tools show until the next outside tap. */
  selectedBell: string | null
  /**
   * The selected bell whose offset box is open. Kept here, not in the tools: a bell folding into
   * its chip or out of it (a phone keyboard shrinks the screen, so the zoom packs times closer)
   * draws its tools elsewhere, and the box stays open.
   */
  typingBell: string | null
  /** The bell being dragged (its alarm's id): it follows the pointer (timeline/bellDrag). */
  draggingBell: string | null
  /** An occurrence of a repeating series just edited on its own: its chip offers "Apply to all future" for a while. */
  seriesHint: string | null
  /** The todo capture box (N, or the Todos tab's ＋): a name and Enter, over whatever is on screen. */
  captureOpen: boolean
  /** Text for the Todos tab's Add box from outside it (the Android app's quick add): it shows what it read before adding. */
  todoDraft: string | null
  /**
   * A todo just done: the ✓ instant (its chip flares) and the todo (its row flares); `origin`, the
   * box that was tapped (its ✓ springs out there and the confetti flies from it). `n` tells one
   * celebration from the next.
   */
  celebrating: { instantId: string; todoId: string; n: number; origin?: DoneOrigin } | null
  /** A Done box charging (domain/doneBurst: the tap's anticipation), before act.completeTodo makes it done. */
  charging: { todoId: string; origin: DoneOrigin; n: number } | null
  /** A todo to find in the Todos tab (a long-press on its chip's box): its row scrolls into view and lights up. */
  foundTodo: { id: string; n: number } | null
  /** A short note over the timeline with one choice (components/common/Toast); gone by itself after TOAST_MS. */
  toast: Toast | null
  /** The zone the "where are you?" box asks about (components/panels/PlaceModal; #9), or none. */
  placeAsk: string | null
  /** Instants whose note is folded away under their chip (#36; this session only): its chip's note mark unfolds it. */
  notesFolded: Readonly<Record<string, true>>
  /**
   * The quick tag strip over the selected chip (docs/prd_habits.md §2.1): opened by its slot, by
   * itself (`auto`: only while it has no name and no tag), or folded away. It lasts as long as the
   * selection: selected again, a chip starts with it folded.
   */
  tagStrip: { id: string; open: boolean; auto?: boolean } | null
  /** The tag picker (the strip's ⋯): for an instant, or a todo (`todo:` + id). */
  tagPicker: string | null
  /** The Habits tab: a habit's page (its emoji; `series:` + id for a repeat's), or the list. */
  habitOpen: string | null
  /** The review of names with emoji (§2.3) is open. */
  tagReviewOpen: boolean
}

/**
 * What a toast says, and its one choice: "Laundry is back on the list · Delete todo". `n` tells
 * one from the next. (Phase 2a's Undo, docs/prd_todos_phase2.md, is meant to speak through it.)
 */
export interface ToastAction { label: string; danger?: boolean; run: () => void }
export interface Toast {
  n: number
  text: string
  action?: ToastAction
  /** More choices after the first (a late dose: "Move it to 4:30p", "Always count from done"). */
  more?: ToastAction[]
}

/** What an open Agenda row has open under its tools (one at a time). */
export type RowPart = 'move' | 'alarms' | 'repeat' | 'length' | 'note' | 'visibility' | 'lane' | 'tag'

export const useUi = create<UiState>(() => ({
  listTab: 'instants',
  groupOpen: null,
  visibilityOpen: null,
  rowOpen: null,
  rowPart: null,
  agendaJump: null,
  agendaFilter: NO_FILTER,
  agendaPicked: null,
  timeInput: null,
  tagMenu: null,
  laneTools: null,
  agendaOpen: false,
  droppedId: null,
  timerMenuOpen: false,
  alarmMenuOpen: false,
  jumpOpen: false,
  alarmMenuFromList: false,
  alarmEditSeries: null,
  helpOpen: false,
  settingsRequest: null,
  settingsScrollTop: null,
  plusMorph: null,
  plusHidden: false,
  cursorHidden: false,
  selectedBell: null,
  typingBell: null,
  draggingBell: null,
  seriesHint: null,
  captureOpen: false,
  todoDraft: null,
  celebrating: null,
  charging: null,
  foundTodo: null,
  toast: null,
  placeAsk: null,
  notesFolded: {},
  tagStrip: null,
  tagPicker: null,
  habitOpen: null,
  tagReviewOpen: false,
}))

/** How long a toast stays. */
export const TOAST_MS = 6000
let toastTimer: ReturnType<typeof setTimeout> | null = null
let toasts = 0

/** How long a found todo's row stays lit. */
export const FOUND_MS = 1600
let foundTimer: ReturnType<typeof setTimeout> | null = null
let founds = 0

/** How long a Done's celebration lasts (its glow; the sparks have their own tunable). */
export const CELEBRATE_MS = 1600
let celebrateTimer: ReturnType<typeof setTimeout> | null = null
let celebrations = 0

/** How long an edited occurrence offers "Apply to all future". */
export const SERIES_HINT_MS = 8000
let seriesHintTimer: ReturnType<typeof setTimeout> | null = null

export const DROP_HIGHLIGHT_MS = 900
let dropTimer: ReturnType<typeof setTimeout> | null = null

/** Dropped this session and not selected yet: its first selection opens the strip. Never saved. */
const fresh = new Set<string>()

// The strip opens by itself on a new instant (its first selection, or its name box opening: the first
// edit of an unnamed one), and goes with the selection (owner 2026-12-24).
useView.subscribe((s, prev) => {
  const id = s.currentSelectedInstantId
  if (id !== prev.currentSelectedInstantId) {
    const opens = !!id && fresh.delete(id)
    if (opens || useUi.getState().tagStrip) useUi.setState({ tagStrip: opens ? { id, open: true, auto: true } : null })
  }
  const editing = s.editingInstantId
  if (editing && editing !== prev.editingInstantId && editing === id && useUi.getState().tagStrip?.id !== editing) {
    useUi.setState({ tagStrip: { id: editing, open: true, auto: true } })
  }
})

export const ui = {
  setListTab: (listTab: ListTab) => useUi.setState(s => ({ listTab, agendaPicked: listTab === 'instants' ? s.agendaPicked : null })),
  /** Select mode with these ticked (an open row closes), or null: out of it. */
  setAgendaPicked: (agendaPicked: ReadonlySet<string> | null) => useUi.setState(agendaPicked ? { agendaPicked, rowOpen: null, rowPart: null } : { agendaPicked }),
  /** The tag strip over a chip: opened by its slot, or folded away. */
  setTagStrip: (id: string, open: boolean) => useUi.setState({ tagStrip: { id, open } }),
  openTagPicker: (tagPicker: string | null) => useUi.setState({ tagPicker }),
  openHabit: (habitOpen: string | null) => useUi.setState({ habitOpen }),
  setTagReviewOpen: (tagReviewOpen: boolean) => useUi.setState({ tagReviewOpen }),
  setGroupOpen: (groupOpen: string | null) => useUi.setState({ groupOpen }),
  setVisibilityOpen: (visibilityOpen: string | null) => useUi.setState({ visibilityOpen }),
  /** Opens an Agenda row to edit (or closes it: null); one at a time. */
  openRow: (rowOpen: string | null, rowPart: UiState['rowPart'] = null) => useUi.setState({ rowOpen, rowPart }),
  setRowPart: (rowPart: UiState['rowPart']) => useUi.setState({ rowPart }),
  jumpAgendaTo: (key: string) => useUi.setState(s => ({ agendaJump: { key, n: (s.agendaJump?.n ?? 0) + 1 } })),
  /** Empties the search box (the Agenda is opened to show something a search could hide). */
  clearAgendaSearch: () => useUi.setState(s => (s.agendaFilter.q ? { agendaFilter: { ...s.agendaFilter, q: '' } } : s)),
  setAgendaFilter: (patch: Partial<AgendaFilter>) => useUi.setState(s => ({ agendaFilter: { ...s.agendaFilter, ...patch } })),
  openTimeInput: (timeInput: TimeInputTarget) => useUi.setState({ timeInput, tagMenu: null }),
  closeTimeInput: () => useUi.setState({ timeInput: null }),
  toggleTagMenu: (which: TagMenu) => useUi.setState(s => ({ tagMenu: s.tagMenu === which ? null : which, timeInput: null })),
  openAgenda: () => useUi.setState({ agendaOpen: true }),
  closeAgenda: () => useUi.setState({ agendaOpen: false, agendaPicked: null }),
  openHelp: () => useUi.setState({ helpOpen: true }),
  closeHelp: () => useUi.setState({ helpOpen: false }),
  /** Opens Settings at `section`, opening the Agenda drawer first when the gear is in it. */
  openSettings: (section: SettingsSection, scrollTop: number | null = null) => useUi.setState({ settingsRequest: section, settingsScrollTop: scrollTop, agendaOpen: true }),
  clearSettingsRequest: () => useUi.setState({ settingsRequest: null, settingsScrollTop: null }),
  toggleHelp: () => useUi.setState(s => ({ helpOpen: !s.helpOpen })),
  markDropped(id: string) {
    fresh.add(id)
    if (dropTimer) clearTimeout(dropTimer)
    useUi.setState({ droppedId: id })
    dropTimer = setTimeout(() => { dropTimer = null; useUi.setState(s => (s.droppedId === id ? { droppedId: null } : s)) }, DROP_HIGHLIGHT_MS)
  },
  closeTagMenu: () => useUi.setState({ tagMenu: null }),
  setTimerMenu: (timerMenuOpen: boolean) => useUi.setState({ timerMenuOpen }),
  setJump: (jumpOpen: boolean) => useUi.setState({ jumpOpen }),
  setAlarmMenu: (alarmMenuOpen: boolean) => useUi.setState({ alarmMenuOpen, alarmMenuFromList: false, alarmEditSeries: null }),
  /** From the Alarms tab: a new alarm, or editing a series. */
  openAlarmEditor: (seriesId: string | null) => useUi.setState({ alarmMenuOpen: true, alarmMenuFromList: true, alarmEditSeries: seriesId }),
  toggleLaneTools: (key: string) => useUi.setState(s => ({ laneTools: s.laneTools === key ? null : key })),
  closeLaneTools: () => useUi.setState({ laneTools: null }),
  setPlusMorph: (plusMorph: PlusMorph | null) => useUi.setState({ plusMorph }),
  setPlusHidden: (plusHidden: boolean) => useUi.setState({ plusHidden }),
  selectBell: (selectedBell: string | null) => useUi.setState(s => ({ selectedBell, typingBell: s.typingBell === selectedBell ? s.typingBell : null })),
  setTypingBell: (typingBell: string | null) => useUi.setState({ typingBell }),
  setDraggingBell: (draggingBell: string | null) => useUi.setState({ draggingBell }),
  setCapture: (captureOpen: boolean) => useUi.setState({ captureOpen }),
  setTodoDraft: (todoDraft: string | null) => useUi.setState({ todoDraft }),
  /** A Done box starts charging (act.completeTodo); `celebrate` (the pop) or `endCharge` ends it. */
  charge(todoId: string, origin: DoneOrigin) {
    useUi.setState({ charging: { todoId, origin, n: ++celebrations } })
  },
  endCharge(todoId: string) {
    useUi.setState(s => (s.charging?.todoId === todoId ? { charging: null } : s))
  },
  celebrate(instantId: string, todoId: string, origin?: DoneOrigin) {
    if (celebrateTimer) clearTimeout(celebrateTimer)
    const n = ++celebrations
    useUi.setState(s => ({ celebrating: { instantId, todoId, n, ...(origin ? { origin } : {}) }, charging: s.charging?.todoId === todoId ? null : s.charging }))
    celebrateTimer = setTimeout(() => { celebrateTimer = null; useUi.setState(s => (s.celebrating?.n === n ? { celebrating: null } : s)) }, CELEBRATE_MS)
  },
  findTodo(id: string) {
    if (foundTimer) clearTimeout(foundTimer)
    const n = ++founds
    useUi.setState({ foundTodo: { id, n } })
    foundTimer = setTimeout(() => { foundTimer = null; useUi.setState(s => (s.foundTodo?.n === n ? { foundTodo: null } : s)) }, FOUND_MS)
  },
  showToast(text: string, action?: Toast['action'], more?: ToastAction[], ms = TOAST_MS) {
    if (toastTimer) clearTimeout(toastTimer)
    const n = ++toasts
    useUi.setState({ toast: { n, text, ...(action ? { action } : {}), ...(more?.length ? { more } : {}) } })
    toastTimer = setTimeout(() => { toastTimer = null; useUi.setState(s => (s.toast?.n === n ? { toast: null } : s)) }, ms)
  },
  askPlace: (zone: string | null) => useUi.setState({ placeAsk: zone }),
  /** Folds an instant's note away under its chip, or unfolds it (#36). */
  toggleNoteFolded: (id: string) => useUi.setState(s => {
    const notesFolded = { ...s.notesFolded }
    if (notesFolded[id]) delete notesFolded[id]
    else notesFolded[id] = true
    return { notesFolded }
  }),
  closeToast() {
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = null
    useUi.setState({ toast: null })
  },
  showSeriesHint(id: string | null) {
    if (seriesHintTimer) clearTimeout(seriesHintTimer)
    seriesHintTimer = null
    useUi.setState({ seriesHint: id })
    if (id) seriesHintTimer = setTimeout(() => { seriesHintTimer = null; useUi.setState(s => (s.seriesHint === id ? { seriesHint: null } : s)) }, SERIES_HINT_MS)
  },
}
