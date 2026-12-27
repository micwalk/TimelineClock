// User-level operations that touch several stores and/or the viewport engine.
// Components and hotkeys call these; they are the app's behavior in one place.
import { sanitizeNote } from '../domain/notes.ts'
import { engine, reducedMotion } from '../engine/viewportEngine.ts'
import type { Frame } from '../engine/viewportEngine.ts'
import { noteLaneFlow } from '../engine/laneFlow.ts'
import type { NavTarget } from '../domain/navigation.ts'
import { findAdjacent, stepFocusHistory } from '../domain/navigation.ts'
import { panCenterByPixels, resolveViewTarget, widthToShow, zoomToFitRange } from '../domain/viewport.ts'
import type { TimeRef } from '../domain/spans.ts'
import { flipTimeMode } from '../domain/spanReading.ts'
import { resolveTimeRef, spanChain } from '../domain/spans.ts'
import { DAY, MINUTE, SECOND, TIME_INCREMENT_OPTIONS, incrementOption } from '../domain/time.ts'
import type { LengthUnits } from '../domain/format.ts'
import { atClockTimeOnDay, formatClockCompact, formatClockOnDay, formatDurationShort, parseDurationInput, to24h, truncateText } from '../domain/format.ts'
import { entities, namesIn, shownInstants, useEntities } from './entities.ts'
import type { EntitiesState } from './entities.ts'
import { initialViewState, useView, view } from './view.ts'
import type { MoveMode } from './view.ts'
import { agendaFromSettings, recomputeLayout, useLayout } from './layout.ts'
import { resolveOrientation } from '../domain/layoutMode.ts'
import type { AgendaChoice } from '../domain/layoutMode.ts'
import type { SettingsState } from './settings.ts'
import { getTodoTimes, getTunables, sanitizeSettings, settings, useSettings } from './settings.ts'
import type { LaneZoom } from '../domain/laneZoom.ts'
import type { Visibility } from '../domain/displayGroups.ts'
import { habitKey } from '../domain/displayGroups.ts'
import { labelSpacingPx, nearestFinestTick } from '../domain/ticks.ts'
import { nearestOffsetTick } from '../domain/offsetTicks.ts'
import { readsRelative } from '../domain/places.ts'
import { ui, useUi } from './ui.ts'
import { closeTopLayer } from '../services/backLayers.ts'
import type { ListTab } from './ui.ts'
import type { AnsweredElsewhere } from './alarms.ts'
import { sanitizeAlarmPrefs, useAlarms } from './alarms.ts'
import type { Backup, ImportMode } from '../domain/backup.ts'
import { BACKUP_FORMAT, BACKUP_VERSION, importedData } from '../domain/backup.ts'
import type { ImportGroupRow } from '../domain/collections.ts'
import { DEFAULT_COLLECTION, collectionOf, dataForCollections, mapImport, newCollectionId, sanitizeCollections, seriesGroupLookup } from '../domain/collections.ts'
import { orderSpans, syncFavorites } from '../domain/entities.ts'
import { NOW_TARGET, findCapture } from '../domain/capture.ts'
import type { NotificationKind } from '../domain/nativeNotifications.ts'
import { liveTapTarget } from '../domain/nativeNotifications.ts'
import { cancelAlarms as cancelAlarmsNow, chimed, clearChime as clearChimeCard, clearChimeNotifications, clearTodoNotifications, dismiss, dismissInstant, isAlarmRinging, primeNotifications, snoozeUntil } from '../services/AlarmScheduler.ts'
import type { AlarmSound } from '../domain/sounds.ts'
import { isChime, isFrequent, soundOf } from '../domain/sounds.ts'
import type { Chain, GroupRecord, PlannedAhead, Repeat, RepeatEnds, SeriesRecord } from '../domain/series.ts'
import {
  LOCAL_ZONE, OCCURRENCE_HORIZON_MS, beatStart, holdQuiet, firstSlotTs, nextOccurrence, anchorRepeat, fixEnds, recountEnds, withEnds, hasEnds, isMinutesRepeat, occursOn, occurrencesBetween, isSlotKey, slotKey, clockKey, dateKey, duplicateOccurrences, newGroupId, seriesZone, occursAheadBefore, splitSeries, addDaysToKey, daysMoved, moveSeriesDays, newOccurrence, isIntervalRepeat, virtualOccurrences, occurrenceTs, parseVirtualId, planOccurrences, refreshOccurrence, remakeable, ruleFromOccurrence, seriesFromInstant, backfillOccurrences, staleFills, nextAfterDone, madeBefore, seriesTag, chainOf, dynamicRepeat, gapIn, isDynamic, planNext, slotOf, takesGaps, SNOOZE_LEAST, SNOOZE_MINUTES, SNOOZE_MOST, snoozeMinOf,
} from '../domain/series.ts'
import { displayZone } from '../domain/zones.ts'
import { newAlarmId, newInstantId, storedInstants } from '../domain/entities.ts'
import { pickedInstants, planDelete, planRename, planTag } from '../domain/bulkEdit.ts'
import type { RenameEdit } from '../domain/bulkEdit.ts'
import type { AlarmRecord, InstantRecord, SpanReadingKind } from '../domain/entities.ts'
import type { TodoEnds, TodoRecord } from '../domain/todos.ts'
import type { ImportRow } from '../domain/todoImport.ts'
import type { DoneOrigin } from '../domain/doneBurst.ts'
import {
  addExtra, countingInstant, doneLabel, isDoneNameOf, keepRingTimes, takesPlanPlace, todoEnds, windowFirst, todoStretches, hasStretches, firstOrder, makeTodo, newTodoId, nextOrder, parseTodoInput, passedTodos, thisAndLater, todoAt, todoInputAt, todoOccurrences, todoSnoozed, typedSnoozeMoves,
} from '../domain/todos.ts'
import { CHOICE_UI, HABIT_UI, HISTORY_COPY, MOVE_UI, TODO_COPY, TODO_UI } from '../config/labels.ts'
import type { RingingChoices, SnoozeLanding } from '../domain/alarms.ts'
import { pickerOffsets, relativeEnds } from '../domain/alarmPicker.ts'
import type { SunEvent } from '../domain/sun.ts'
import { sunEventName } from '../domain/sun.ts'
import { computedSunFor, isAtSun, parseSunVirtualId } from '../domain/sunEvents.ts'
import { parseSeasonVirtualId, seasonName } from '../domain/seasons.ts'
import { addCalendarDays, addCalendarMonths, describeShift, dstShifts, isFixedTime, parseDstVirtualId } from '../domain/dst.ts'
import { findAlarm, hasArmedAlarm, isArmed, isSnooze, nextFreeOffset, openAlarms as liveAlarms, parseRingKey, rearmAfterMove, ringKey, ringingChoices, snoozeLanding, syncAlarmVisibility, ringTime } from '../domain/alarms.ts'
import { quick, useQuick } from './quick.ts'
import { history, undoable, untracked, useHistory } from './history.ts'
import type { TagReviewRow } from '../domain/habits.ts'
import { canonicalTag, entryDurations, matchDueTodo, periodView, repeatOfPage, repeatPageId, splitLeadingTag, syncTags, tagFilterHidden } from '../domain/habits.ts'
import { entryCountsFor, firstOpen, habitNames, lastClosed, lastClosedTs, nagAt, notOther } from '../domain/reminders.ts'
import type { GapChoice } from '../domain/choices.ts'
import { choiceIn, cleanGaps, cleanNames, nameIn, withChoice, withName } from '../domain/choices.ts'
import { movedOrder, retag } from '../domain/habitTags.ts'
import {
  closedSpanLabel, formatTimerLength, lapLabel, stopwatchPhase, stopwatchStartLabel, stopwatchStopLabel,
} from '../domain/quickCreate.ts'

const v = () => useView.getState()
// Sample the viewport at the moment of the action (not the last, possibly idle-old, frame).
const frame = () => engine.sample()

/** Time under the cursor (the view center) as currently displayed. */
export const cursorTime = () => frame().center

/** Now, as currently displayed. */
export const nowTime = () => frame().now

/** Keep a locked cursor's offset in sync after the cursor is moved by hand. */
function refreshLock() {
  if (v().cursorLocked) {
    const f = frame()
    view.setCursorLock(true, v().timeCenter, f.now)
  }
}

// ---------------------------------------------------------------------------
// Focus & navigation

export function focusNow(animate = true) {
  if (animate) engine.beginTransition()
  view.setFocus('now')
}

export function focusInstant(id: string, animate = true) {
  const inst = entities.getInstant(id)
  if (!inst) return
  if (animate) engine.beginTransition()
  view.setFocus('instant', { instantId: id })
  view.setTimeCenter(inst.tsEpochMs)
}

/**
 * A virtual instant (a repeat's far occurrence, a sunrise or sunset) tapped: held in the list while
 * selected or focused, so it works like any instant, but not saved or listed until it is changed
 * (store/entities: any change makes it real). Let go once nothing selects or focuses it.
 */
/** A tap on an instant's chip or mark: select it (a virtual one is held while selected). */
export function tapInstant(inst: InstantRecord) {
  holdVirtual(inst)
  selectInstant(inst.id)
}

export function holdVirtual(inst: InstantRecord) {
  if (inst.virtual) entities.holdInstant(inst)
}

const releaseVirtuals = () => {
  const s = v()
  entities.releaseInstants(new Set([s.currentSelectedInstantId, s.secondarySelectedInstantId, s.focusedInstantId, s.editingInstantId, s.moveMode?.instantId]
    .filter((id): id is string => !!id)))
}
useView.subscribe(releaseVirtuals)

export const isInstantFocused = (id: string) => v().viewFocusMode === 'instant' && v().focusedInstantId === id

/**
 * Double-tap on an instant's chip: focus it; once focused, rename it (as activateSpan does for
 * spans). `wasFocused`: whether it was focused before the double-tap began (its first tap can
 * focus a chip under the cursor).
 */
export function activateInstant(id: string, wasFocused = isInstantFocused(id)) {
  if (v().moveMode) return
  if (wasFocused) view.editInstant(id)
  else focusInstant(id)
}

/** Double-tap on the Now tag: go to Now; once there, drop an instant at Now, selected with its name box open (as its ＋ does: `drop`, the timeline's, which turns that ＋ into the chip). */
export function activateNow(drop: () => void = () => { dropAndName(nowTime()) }) {
  if (v().viewFocusMode !== 'now') { focusNow(); return }
  drop()
}

/**
 * Goes to an instant from outside the timeline (an alarm notification): focus and select it,
 * and show the Agenda tab that lists it. Falls back to Now if it no longer exists.
 */
export function revealInstant(id: string, animate = true) {
  const inst = entities.getInstant(id)
  if (!inst) { focusNow(animate); return }
  focusInstant(id, animate)
  const tab = useUi.getState().listTab
  if (tab === 'spans' || (tab === 'favorites' && !inst.favorite)) ui.setListTab('instants')
}

/** A notification tap shows at least this much time, so a few seconds of overtime aren't blown up to fill the screen. */
const REVEAL_MIN_WIDTH = 2 * MINUTE

/**
 * A tap on one of the Android app's notifications (domain/nativeNotifications liveTapTarget):
 * the stopwatch's run, a running timer's span, or an alarm's overtime, focused and selected.
 */
export function revealLive(kind: NotificationKind, key: string) {
  const { instantId } = parseRingKey(key) // an alarm's tap names the alarm
  const { instants, spans } = useEntities.getState()
  const target = liveTapTarget(kind, instantId, instants, spans, nowTime())
  if (!target) { focusNow(); return }
  if ('instantId' in target) { revealInstant(target.instantId); return }
  focusSpan(target.spanId)
  if (v().timeWidth < REVEAL_MIN_WIDTH) view.setTimeWidth(REVEAL_MIN_WIDTH)
  view.selectSpan(target.spanId)
}

/** Free cursor at the given time (keeps zoom). */
export function focusCursorAt(ts: number, animate = true) {
  if (animate) engine.beginTransition()
  view.setFocus('cursor')
  view.setTimeCenter(ts)
  refreshLock()
}

/**
 * Lets go of a span that is going (deleted, undone, an end deleted). Focused, the view stays just
 * where it is, a free cursor there: span focus with no span would fall back to the view's stored
 * center, long out of date (after a stopwatch's Stop, wherever it was before), and jump.
 */
function forgetSpan(id: string) {
  const v = useView.getState()
  if (v.viewFocusMode === 'span' && v.focusedSpanId === id) {
    const f = frame()
    focusCursorAt(f.center, false)
    view.setTimeWidth(f.end - f.start)
  }
  view.forgetSpan(id)
}

/** Zoom to show all the given times (a "+N" chip or "⟲N" badge): free cursor at the middle, the span filling 60% of the axis, at least 2 minutes wide. */
export function zoomToTimes(times: readonly number[]) {
  if (times.length === 0) return
  const lo = Math.min(...times)
  const hi = Math.max(...times)
  focusCursorAt((lo + hi) / 2)
  view.setTimeWidth(Math.max((hi - lo) / 0.6, 2 * MINUTE))
}

/** How far out Now sits when zoom-to-Now brings it on screen: this much of the way to the edge. */
const NOW_FIT = 0.85

/**
 * Zoom out until Now shows (#23; long-press NOW, or F), the cursor staying where it is. Only with
 * the cursor hidden and an instant selected does it move: then Now and that instant are fitted.
 * Following Now, or with Now already on screen, it does nothing.
 */
export function zoomToNow() {
  const f = frame()
  const s = v()
  if (s.viewFocusMode === 'now') return
  const sel = s.currentSelectedInstantId ? entities.getInstant(s.currentSelectedInstantId)?.tsEpochMs : undefined
  if (useUi.getState().cursorHidden && typeof sel === 'number') { zoomToTimes([f.now, sel]); return }
  const width = (2 * Math.abs(f.now - f.center)) / NOW_FIT
  if (width <= f.end - f.start) return
  engine.beginTransition()
  view.setTimeWidth(width)
}

/**
 * Zooms out (never in) around where the view is going until every time in `times` shows, the
 * farthest most of the way to the edge (domain/viewport widthToShow); nothing when they all
 * show already. A snooze shows where it lands and Now this way. Returns whether it zoomed.
 */
export function revealTimes(times: readonly number[]): boolean {
  const s = v()
  const center = s.viewFocusMode === 'now' ? nowTime() : s.timeCenter
  const width = widthToShow(center, times, 0)
  if (width <= s.timeWidth) return false
  engine.beginTransition()
  view.setTimeWidth(width)
  return true
}

/** Shows an instant in the Agenda: its row (focused, so highlighted and scrolled to), opening the drawer if that is where the Agenda is. */
export function showInAgenda(id: string) {
  ui.clearAgendaSearch()
  revealInstant(id)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.openAgenda()
}

export function focusSpan(spanId: string, zoomToFit = true) {
  const sp = entities.getSpan(spanId)
  if (!sp) return
  const a = entities.getInstant(sp.startInstantId)?.tsEpochMs
  const b = sp.endIsNow ? frame().now : entities.getInstant(sp.endInstantId)?.tsEpochMs
  engine.beginTransition()
  view.setFocus('span', { spanId })
  if (zoomToFit && typeof a === 'number' && typeof b === 'number') {
    const fit = zoomToFitRange(frame(), a, b)
    if (fit) view.setTimeWidth(fit.width)
  }
}

export function moveCursorBy(deltaMs: number) {
  engine.stopMomentum()
  endNaming()
  view.setTimeCenter(frame().center + deltaMs)
  if (v().viewFocusMode !== 'cursor') view.setFocus('cursor')
  refreshLock()
  landIfExact(false)
}

/**
 * Moves that target a precise time (± steps, typed times) land on Now or an instant only on
 * an essentially exact hit (domain/capture, the same rule as a cursor at rest), so a typed
 * time is never pulled to a nearby instant. px, capped at half a second when zoomed far out.
 */
const EXACT_LANDING_PX = 2
const EXACT_LANDING_MAX_MS = 500

let drawnAt: (f: Frame) => ReadonlySet<string> | null = () => null
/** The timeline's layout says which instants are drawn this frame (components/timeline/savedLayout drawnIdsAt). */
export function setDrawnSource(source: (f: Frame) => ReadonlySet<string> | null) { drawnAt = source }

/** The instants the timeline shows: the shown ones, less what the tag filter leaves out (docs/prd_habits.md §3.4), keeping the selected, focused, edited and moving. */
function timelineShown(): InstantRecord[] {
  const all = shownInstants()
  const s = v()
  const keep = new Set([s.currentSelectedInstantId, s.focusedInstantId, s.editingInstantId, s.moveMode?.instantId].filter((x): x is string => !!x))
  const hide = tagFilterHidden(useSettings.getState().timelineFilter, useEntities.getState().todos ?? [], keep)
  return hide ? all.filter(i => !hide(i)) : all
}

/** What sits exactly at `ts` (Now too, with `withNow`), by the capture rule at rest. A hidden cursor is on nothing, and so is an instant that isn't drawn. */
function exactHit(ts: number, withNow: boolean): LandingTarget | null {
  if (useUi.getState().cursorHidden) return null
  const f = frame()
  // The layout only knows what is on screen; a typed time or a step off screen goes by `hidden`.
  const drawn = ts >= f.start && ts <= f.end ? drawnAt(f) : null
  const id = findCapture({
    instants: timelineShown().map(i => ({ id: i.id, ts: i.tsEpochMs, hidden: drawn ? !drawn.has(i.id) : i.hidden })),
    now: withNow ? f.now : undefined, center: ts, pxPerMs: f.pxPerMs,
    radiusPx: Math.min(EXACT_LANDING_PX, EXACT_LANDING_MAX_MS * f.pxPerMs),
  })
  return id ? { id, kind: id === NOW_TARGET ? 'now' : 'instant' } : null
}

/** Lands a free cursor that came to rest exactly on Now or an instant: it focuses that instead. */
function landIfExact(animate: boolean): boolean {
  if (v().viewFocusMode !== 'cursor' || v().moveMode) return false
  const hit = exactHit(frame().center, true)
  if (hit) landOn(hit, animate)
  return !!hit
}

/** What a released drag lands on: what the cursor showed it was on (components/timeline/capture). */
export interface LandingTarget { id: string; kind: 'instant' | 'now' }

/** The cursor lands on Now or an instant: it focuses it (the cursor "becomes" it). */
function landOn(target: LandingTarget, animate: boolean) {
  if (target.kind === 'now') focusNow(animate)
  else focusInstant(target.id, animate)
}

/** Within this many px of the cursor, an instant counts as "under" it. */
const UNDER_CURSOR_PX = 20

export function moveCursorByIncrement(direction: 1 | -1) {
  const step = v().timeIncrement
  // A month or a year steps by the calendar: the same day of the month and clock time.
  if (step === '1mo' || step === '1y') {
    const c = frame().center
    moveCursorBy(addCalendarMonths(c, direction * (step === '1y' ? 12 : 1)) - c)
    return
  }
  const ms = incrementOption(step).milliseconds
  // A day's step keeps the clock time across a clock change (that day is 23 or 25 hours).
  if (ms % DAY === 0) { const c = frame().center; moveCursorBy(addCalendarDays(c, direction * (ms / DAY)) - c); return }
  moveCursorBy(direction * ms)
}

function navItems(f: Frame): NavTarget[] {
  const items: NavTarget[] = [{ kind: 'now', ts: f.now }]
  if (v().viewFocusMode === 'cursor') items.push({ kind: 'cursor', ts: f.center })
  for (const i of timelineShown()) if (!i.hidden) items.push({ kind: 'saved', id: i.id, ts: i.tsEpochMs })
  return items
}

function navAnchor(f: Frame): number {
  const s = v()
  if (s.viewFocusMode === 'instant' && s.focusedInstantId) return entities.getInstant(s.focusedInstantId)?.tsEpochMs ?? f.now
  if (s.viewFocusMode === 'cursor') return f.center
  if (s.viewFocusMode === 'span') return f.center
  return f.now
}

export function goToAdjacentInstant(direction: 1 | -1) {
  // One clock reading for both: read twice, Now could land a millisecond before itself and
  // "previous" would go to Now instead of the instant before it.
  const f = frame()
  const target = findAdjacent(navItems(f), navAnchor(f), direction)
  if (!target) return
  if (target.kind === 'saved') focusInstant(target.id)
  else if (target.kind === 'cursor') focusCursorAt(target.ts)
  else focusNow()
}

export function navigateFocusHistory(delta: -1 | 1) {
  const s = v()
  const index = stepFocusHistory(s, delta)
  if (index === null) return
  const id = s.focusHistory[index]
  const inst = entities.getInstant(id)
  if (!inst) return
  engine.beginTransition()
  useView.setState({ focusHistoryIndex: index })
  view.setFocus('instant', { instantId: id, skipHistory: true })
  view.setTimeCenter(inst.tsEpochMs)
}

// ---------------------------------------------------------------------------
// Zoom & pan

export function zoomBy(factor: number) {
  engine.stopMomentum()
  view.setTimeWidth(v().timeWidth * factor)
}

const ZOOM_STEP = 0.1
export const zoomIn = () => zoomBy(1 - ZOOM_STEP)
export const zoomOut = () => zoomBy(1 + ZOOM_STEP)

/** The Zoom button's slider: `ms` on screen. A drag follows the finger; a tapped stop eases there (`animate`). */
export function setZoom(ms: number, animate = false) {
  engine.stopMomentum()
  if (animate) engine.beginTransition()
  view.setTimeWidth(ms)
}

/** Start of a drag: detach from whatever was followed, keeping the current on-screen center. */
export function beginPan() {
  engine.cancelTransition()
  endNaming()
  const f = frame()
  view.setTimeCenter(f.center)
  if (v().viewFocusMode !== 'cursor') view.setFocus('cursor')
}

export function panByPixels(dx: number) {
  const f = frame()
  view.setTimeCenter(panCenterByPixels({ ...f, center: v().timeCenter }, dx))
  refreshLock()
}

/** Mouse wheel / trackpad scroll along the time axis: pans like a drag, without the landing snap. */
export function wheelPan(dPx: number) {
  endNaming()
  if (v().viewFocusMode !== 'cursor') beginPan()
  panByPixels(-dPx)
}

/** Rotate button: flips the orientation for this shape class; back to what the settings give clears the override. */
export function rotate() {
  engine.stopMomentum()
  const { orientation, shape } = useLayout.getState()
  const next = orientation === 'horizontal' ? 'vertical' : 'horizontal'
  const fromSettings = resolveOrientation(useSettings.getState().orientation, null, shape)
  useLayout.setState({ override: next === fromSettings ? null : { orientation: next, shape } })
  recomputeLayout()
}

/** Puts the Agenda where `placement` says for this shape class; back to what the settings give clears the override. */
function placeAgenda(placement: AgendaChoice) {
  const { shape } = useLayout.getState()
  useLayout.setState({ agendaOverride: { placement, shape } })
  recomputeLayout()
  // Compare against the settings alone, now that the layout is resolved.
  if (agendaFromSettings() === useLayout.getState().agendaPlacement) {
    useLayout.setState({ agendaOverride: null })
    recomputeLayout()
  }
  ui.closeAgenda()
}

/**
 * The Agenda's pin, shown while it is on the left: a slide-out drawer becomes a
 * pinned side panel (when there is room), a pinned one a drawer again.
 */
export function toggleAgendaPin() {
  const { agendaPlacement, agendaDocks: docks } = useLayout.getState()
  if (agendaPlacement === 'side') placeAgenda('drawer')
  else if (agendaPlacement === 'drawer' && docks.includes('side')) placeAgenda('side')
}

/**
 * The layout button (horizontal): under the timeline, or on the left, pinned
 * when there is room, else sliding out (opened, so it doesn't just vanish).
 */
export function moveAgenda(to: 'bottom' | 'left') {
  const { agendaDocks: docks } = useLayout.getState()
  if (to === 'bottom') {
    if (docks.includes('bottom')) placeAgenda('bottom')
    return
  }
  placeAgenda(docks.includes('side') ? 'side' : 'drawer')
  if (useLayout.getState().agendaPlacement === 'drawer') ui.openAgenda()
}

/**
 * End of a drag. It lands on what the cursor showed it was about to land on (`land`: the
 * capture, the one rule for "near enough"). Otherwise, released almost at rest (`snap`), it
 * eases to the nearest tick within `tickSnapPx` when the setting is on; `{ snap: false }` (a
 * release with speed) leaves the cursor exactly where the pan stopped. A moving instant (move
 * mode, riding the center) snaps to ticks the same way; it never lands on anything.
 */
export function endPan({ snap = true, land = null }: { snap?: boolean; land?: LandingTarget | null } = {}) {
  if (v().viewFocusMode !== 'cursor') return
  if (land && !v().moveMode) { landOn(land, true); return }
  if (!snap || !useSettings.getState().tickSnap) return
  const f = frame()
  // Reading relative to Now (#50), the ticks are offsets from Now: snap to those.
  const tick = readsRelative(useSettings.getState().zones)
    ? nearestOffsetTick(f.center, f.now, f.pxPerMs, labelSpacingPx(f.orientation))
    : nearestFinestTick(f.center, f.pxPerMs, labelSpacingPx(f.orientation))
  if (tick === f.center || Math.abs(tick - f.center) * f.pxPerMs > getTunables().tickSnapPx) return
  engine.beginTransition(getTunables().tickSnapEaseMs)
  view.setTimeCenter(tick)
  refreshLock()
}

/** Folds the Cursor tag into its arrowhead and hides its line (or shows them again). Nothing else changes. */
export function setCursorHidden(hidden: boolean) {
  if (hidden) { ui.closeTagMenu(); ui.closeTimeInput(); endNaming() }
  useUi.setState({ cursorHidden: hidden })
}
export const toggleCursorHidden = () => setCursorHidden(!useUi.getState().cursorHidden)

export function toggleCursorLock() {
  const f = frame()
  const locking = !v().cursorLocked
  if (v().viewFocusMode !== 'cursor') {
    view.setTimeCenter(f.center)
    view.setFocus('cursor')
  }
  view.setCursorLock(locking, f.center, f.now)
}

// ---------------------------------------------------------------------------
// Selection & editing

/** Selects an instant; if it's under the free cursor (shown), the cursor lands on it instead. */
export function selectInstant(id: string) {
  const inst = entities.getInstant(id)
  // Tapping an instant moves the selection off a selected span (its tools go; one selection's tools at a time).
  if (v().selectedSpanId) view.selectSpan(null)
  const s = v()
  if (inst && s.viewFocusMode === 'cursor' && !s.moveMode && !useUi.getState().cursorHidden) {
    const f = frame()
    if (Math.abs(f.pos(inst.tsEpochMs) - f.mainSize / 2) <= UNDER_CURSOR_PX) {
      focusInstant(id)
      return
    }
  }
  view.selectInstant(id)
}
export const selectSpan = (id: string) => view.selectSpan(id)

/** A tap on empty timeline: clears both selected instants and the selected span, nothing else. */
export function clearSelection() {
  useView.setState({ currentSelectedInstantId: null, secondarySelectedInstantId: null, selectedSpanId: null })
}

export function escape() {
  const s = v()
  if (useUi.getState().agendaPicked) ui.setAgendaPicked(null)
  else if (s.moveMode) cancelMove()
  else {
    // A move still gliding in doesn't start.
    if (s.movePending) { moveSeq++; view.setMovePending(false) }
    view.deselect()
  }
}

/**
 * Android's back button (services/native/nativeApp): closes what was opened last, one thing a
 * press: Help, then a popover, menu or Settings (services/backLayers), the todo capture box, then
 * in the Agenda a habit's page (or the tag review) and an open row, then the drawer, then the
 * timeline's own: a tag's menu or time box, the control bar's menus, lane tools, a bell, naming,
 * a move, the selection. False when nothing was open (the app then goes to the background).
 */
export function back(): boolean {
  const u = useUi.getState()
  if (u.helpOpen) { ui.closeHelp(); return true }
  if (closeTopLayer()) return true
  if (u.captureOpen) { ui.setCapture(false); return true }
  const drawer = useLayout.getState().agendaPlacement === 'drawer'
  if (!drawer || u.agendaOpen) {
    if (u.listTab === 'habits' && u.tagReviewOpen) { ui.setTagReviewOpen(false); return true }
    if (u.listTab === 'habits' && u.habitOpen) { if (repeatOfPage(u.habitOpen)) closeRepeatStats(); else ui.openHabit(null); return true }
    if (u.rowOpen) { ui.openRow(null); return true }
    if (u.listTab === 'instants' && u.agendaPicked) { ui.setAgendaPicked(null); return true }
  }
  if (drawer && u.agendaOpen) { ui.closeAgenda(); return true }
  if (u.timeInput) { ui.closeTimeInput(); return true }
  if (u.tagMenu) { ui.closeTagMenu(); return true }
  if (u.jumpOpen) { ui.setJump(false); return true }
  if (u.timerMenuOpen) { ui.setTimerMenu(false); return true }
  if (u.alarmMenuOpen) { ui.setAlarmMenu(false); return true }
  if (u.laneTools) { ui.closeLaneTools(); return true }
  if (u.tagPicker) { ui.openTagPicker(null); return true }
  if (u.selectedBell) { ui.selectBell(null); return true }
  const s = v()
  if (s.editingInstantId) { endNaming(); return true }
  if (s.editingSpanId) { view.editSpan(null); return true }
  if (s.moveMode || s.movePending || s.secondarySelectedInstantId || s.currentSelectedInstantId || s.selectedSpanId) { escape(); return true }
  return false
}

// ---------------------------------------------------------------------------
// Instants

/**
 * A plain drop (a double-tap on the Cursor tag): an unnamed instant at the cursor (cursor mode) or at Now.
 * Nothing else changes: no focus, selection, editing or view movement. The new id is
 * flagged for a one-time highlight; naming happens later, in one tap, on the chip.
 */
export const dropInstant = undoable('New instant', function dropInstant(opts: { favorite?: boolean } = {}) {
  const ts = v().viewFocusMode === 'cursor' ? cursorTime() : nowTime()
  const id = entities.createInstant(ts, '')
  if (opts.favorite) setFavorite(id, true)
  ui.markDropped(id)
  return id
})

/**
 * A tag's ＋ (the Cursor's, or Now's while following Now): drop an unnamed instant at `ts` (the
 * cursor by default), selected but not focused, with its name box open: the chip's own naming,
 * with its time and tools under it (the tag's ＋ turns into the chip, from the control bar's ＋ too:
 * timeline/plusMorph dropNamed). Leaving it empty keeps
 * it unnamed; moving the cursor, tapping elsewhere or a tool ends naming. Returns the new id.
 */
export const dropAndName = undoable('New instant', function dropAndName(ts: number = cursorTime()): string {
  endNaming()
  const id = entities.createInstant(ts, '')
  view.selectInstant(id)
  view.editInstant(id)
  return id
})

/** Ends naming an instant (keeping what was typed): moving the cursor away does this. */
export function endNaming() {
  if (!v().editingInstantId) return
  const el = typeof document !== 'undefined' ? document.activeElement : null
  // The name box commits on blur.
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.closest('.chip--saved')) el.blur()
  else view.editInstant(null)
}

// ---------------------------------------------------------------------------
// Timer and Stopwatch buttons: quick ways to make instants and spans (domain/quickCreate)

/**
 * Timer: an instant at Now, an alarmed instant `ms` later (its live lane to Now counts
 * down), and the saved span between them (the original length). Returns the end's id.
 */
export const startTimer = undoable('Timer', function startTimer(ms: number) {
  const now = nowTime()
  const label = `${formatTimerLength(ms)} timer`
  const start = entities.createInstant(now, '')
  const end = entities.createInstant(now + ms, label, { alarm: true })
  entities.setFavorite(end, true) // its span to Now is the countdown
  entities.createSpan(start, end, label, { visible: true })
  quick.rememberTimer(ms)
  ui.markDropped(end)
  void primeNotifications() // the first timer asks for notification permission
  showAroundNow([now, now + ms])
  return end
})

/** Narrowest view when showing a stopwatch's run: laps a few seconds apart still get their own chips. */
const STOPWATCH_MIN_WIDTH = 30 * SECOND

/**
 * Follow Now, zoomed so all of `times` are on screen and far enough apart that their chips
 * don't collapse into "+N". Used when a timer or stopwatch is set.
 */
function showAroundNow(times: readonly number[], minWidth = 0) {
  engine.beginTransition()
  view.setFocus('now')
  view.setTimeWidth(widthToShow(nowTime(), times, minWidth))
}

const stopwatch = () => useQuick.getState().stopwatch

/**
 * Focus and select a stopwatch span. For a span to Now the view starts narrow and, being
 * span focus, widens as the span grows, so the whole run stays in frame.
 */
function trackSpan(spanId: string | undefined, startWidth?: number) {
  if (!spanId) return
  engine.beginTransition()
  if (startWidth) view.setTimeWidth(startWidth)
  view.setFocus('span', { spanId })
  view.selectSpan(spanId)
}

/** Stopwatch start: an instant at Now, favorited, so its span to Now is tracked (focused and selected). */
export const startStopwatch = undoable('Start stopwatch', function startStopwatch() {
  if (stopwatchPhase(stopwatch()) !== 'idle') return
  const id = entities.createInstant(nowTime(), stopwatchStartLabel)
  setFavorite(id, true)
  ui.markDropped(id)
  quick.setStopwatch({ marks: [id], stopped: false })
  trackSpan(entities.nowSpanOf(id)?.id, STOPWATCH_MIN_WIDTH)
})

/** Ends an instant's span to Now at `endId` (entities.closeNowSpan); its lane flows to the saved side. */
function closeNowSpan(startId: string, endId: string, label?: string) {
  const sp = entities.nowSpanOf(startId)
  if (sp) noteLaneFlow(sp.id)
  return entities.closeNowSpan(startId, endId, label)
}

/** Closes the tracked span at a new instant at Now (a lap or the stop); returns the new instant's id. */
function closeStopwatchSpan(stopping: boolean) {
  const { marks } = stopwatch()
  const prev = marks[marks.length - 1]
  const id = entities.createInstant(nowTime(), stopping ? stopwatchStopLabel : lapLabel(marks.length))
  const label = stopping && marks.length === 1 ? runLabel(marks[0]) : closedSpanLabel(marks.length, stopping)
  // The lap just ended stops being tracked: its span to Now becomes the lap (its lane flows to
  // the saved side). The start stays favorited through laps (a setting) until the stopwatch
  // stops, when its span to Now becomes the whole run.
  const keepStart = useSettings.getState().stopwatchKeepStart && !stopping
  if (prev !== marks[0] || !keepStart) {
    closeNowSpan(prev, id, label)
    setFavorite(prev, false)
  } else entities.createSpan(prev, id, label, { visible: true })
  if (stopping && marks[0] !== prev) {
    closeNowSpan(marks[0], id, runLabel(marks[0]))
    setFavorite(marks[0], false)
  }
  quick.setStopwatch({ marks: [...marks, id], stopped: stopping })
  return id
}

/** Lap: an instant at Now ends the current lap (saved as a span); tracking moves to the new lap, the view keeps the whole run. */
export const lapStopwatch = undoable('Lap', function lapStopwatch() {
  if (stopwatchPhase(stopwatch()) !== 'running') return
  const id = closeStopwatchSpan(false)
  setFavorite(id, true)
  // Keep the whole run in view: focus the start's span to Now (the run's total, shown next
  // to the current lap's lane).
  trackSpan(entities.nowSpanOf(stopwatch().marks[0])?.id)
})

/**
 * Stop: an instant at Now ends the last lap (saved as a span), and the whole run, start to
 * stop, becomes a "Stopwatch" span that is focused and selected: the stopwatch's reading.
 * Without laps the span the stop closes is already that run.
 */
export const stopStopwatch = undoable('Stop stopwatch', function stopStopwatch() { stopRun() })

/** The stop itself; a todo counting from the stopwatch's start is done at it (`done`: how it was tapped). Returns the stop's id. */
function stopRun(done: { at?: number; origin?: DoneOrigin; outside?: boolean } = {}): string | undefined {
  if (stopwatchPhase(stopwatch()) !== 'running') return
  const { marks } = stopwatch()
  const start = marks[0]
  const stop = closeStopwatchSpan(true)
  const existing = useEntities.getState().spans.find(sp => sp.startInstantId === start && sp.endInstantId === stop)
  const run = existing?.id ?? entities.createSpan(start, stop, runLabel(start), { visible: true })
  focusSpan(run)
  view.selectSpan(run)
  const todo = openTodoOf(entities.getInstant(start))
  if (todo?.startedId === start) {
    if (done.at !== undefined && done.at > (entities.getInstant(start)?.tsEpochMs ?? 0)) entities.setInstantTime(stop, done.at)
    entities.setInstantLabel(stop, '')
    doneTodo(todo.id, { instantId: stop, origin: done.origin, outside: done.outside })
  }
  return stop
}

/** Whether the running stopwatch started at this instant. */
const isRunStart = (id: string) => stopwatchPhase(stopwatch()) === 'running' && stopwatch().marks[0] === id

/**
 * The ■ on a favorite's live lane: an instant at Now ends its span to Now, which becomes a saved
 * span (the same record, so the lane flows to the saved side), and the instant stops being a
 * favorite. A running stopwatch's lane stops the stopwatch. Nothing is selected or focused.
 */
export const stopNowSpan = undoable((id: string) => (entities.getInstant(id)?.todo ? 'Done' : 'Stop'), function stopNowSpan(instantId: string) {
  const inst = entities.getInstant(instantId)
  const sp = entities.nowSpanOf(instantId)
  if (!inst?.favorite || !sp || inst.tsEpochMs > nowTime()) return
  ui.closeLaneTools()
  // On a todo the stop is ✓ Done: the same stop, the new instant its `done`.
  const todo = openTodoOf(inst)
  if (todo) { doneTodo(todo.id); return }
  if (stopwatchPhase(stopwatch()) === 'running' && stopwatch().marks.includes(instantId)) {
    stopStopwatch()
    return
  }
  endNaming()
  const id = entities.createInstant(nowTime())
  ui.markDropped(id)
  closeNowSpan(instantId, id, sp.label)
  setFavorite(instantId, false)
})

/**
 * The pin (lap) on a favorite's live lane (#28): like the stop, an instant at Now ends its span
 * to Now, saved, and the instant stops being a favorite, but the new instant is favorited, so a
 * span to Now runs on from it (the next lap). A running stopwatch's lane laps the stopwatch.
 */
export const lapNowSpan = undoable('Lap', function lapNowSpan(instantId: string) {
  const inst = entities.getInstant(instantId)
  const sp = entities.nowSpanOf(instantId)
  if (!inst?.favorite || !sp || inst.tsEpochMs > nowTime()) return
  // A todo has no lap (Phase 3 makes it ⏸ Pause).
  if (openTodoOf(inst)) return
  ui.closeLaneTools()
  if (stopwatchPhase(stopwatch()) === 'running' && stopwatch().marks.includes(instantId)) {
    lapStopwatch()
    return
  }
  endNaming()
  const id = entities.createInstant(nowTime())
  ui.markDropped(id)
  closeNowSpan(instantId, id, sp.label)
  setFavorite(instantId, false)
  setFavorite(id, true)
})

/** Reset: stop tracking. Everything the stopwatch made stays on the timeline. */
export const resetStopwatch = undoable('Reset stopwatch', function resetStopwatch() {
  const s = stopwatch()
  if (stopwatchPhase(s) === 'running') {
    setFavorite(s.marks[s.marks.length - 1], false)
    setFavorite(s.marks[0], false)
  }
  quick.resetStopwatch()
})

/** A favorite is an instant whose span to Now is tracked: unfavoriting deletes that span. */
export const setFavorite = undoable((_id: string, favorite: boolean) => (favorite ? 'Favorite' : 'Unfavorite'), function setFavorite(id: string, favorite: boolean) {
  const sp = favorite ? undefined : entities.nowSpanOf(id)
  if (sp) forgetSpan(sp.id)
  entities.setFavorite(id, favorite)
})

export function toggleFavorite(id: string) {
  const inst = entities.getInstant(id)
  if (inst) setFavorite(id, !inst.favorite)
}

/**
 * Adds an alarm at the instant (its bell can then be dragged earlier) and selects its bell, so
 * its tools (how long before, sound) are one tap away; returns its id.
 */
export const addAlarm = undoable('Add alarm', function addAlarm(id: string): string | undefined {
  if (!entities.getInstant(id)) return
  const alarmId = entities.addAlarm(id)
  touchOccurrence(id)
  void primeNotifications() // the first bell asks for notification permission
  ui.selectBell(alarmId)
  return alarmId
})

/**
 * A bell's "Add another alarm": a new alarm on the instant at the first free 5-minute step
 * (domain/alarms nextFreeOffset: at it, else 5m, 10m… before while that is ahead, else after), never
 * on top of one already set, and selects its bell to drag or type it elsewhere; returns its id.
 */
export const addAnotherAlarm = undoable('Add alarm', function addAnotherAlarm(id: string): string | undefined {
  const inst = entities.getInstant(id)
  if (!inst) return
  const alarmId = entities.addAlarm(id, { offsetMs: nextFreeOffset(inst, nowTime()) })
  touchOccurrence(id)
  void primeNotifications()
  ui.selectBell(alarmId)
  return alarmId
})

/**
 * Sets one more alarm on an instant, `offsetMs` before it (negative: after), as a picked choice
 * (an Agenda row's chips): nothing selected, one step. Not where one still to ring already is,
 * nor where it would ring in the past.
 */
export const addAlarmAt = undoable('Add alarm', function addAlarmAt(id: string, offsetMs: number): string | undefined {
  const inst = entities.getInstant(id)
  if (!inst || inst.tsEpochMs - offsetMs <= nowTime()) return
  if (liveAlarms(inst).some(a => a.offsetMs === offsetMs)) return
  const alarmId = entities.addAlarm(id, { offsetMs })
  touchOccurrence(id)
  void primeNotifications()
  return alarmId
})

/** Deletes the alarms still to ring at one offset (an Agenda row's lit chip, tapped off). */
export const removeAlarmsAt = undoable('Delete alarm', function removeAlarmsAt(id: string, offsetMs: number) {
  const inst = entities.getInstant(id)
  for (const a of inst ? liveAlarms(inst).filter(x => x.offsetMs === offsetMs) : []) removeAlarm(id, a.id)
})

/** Deletes one alarm; a ringing one is answered first (it was heard). */
export const removeAlarm = undoable('Delete alarm', function removeAlarm(id: string, alarmId: string) {
  const key = ringKey(id, alarmId)
  if (isAlarmRinging(key)) dismiss(key)
  entities.removeAlarm(id, alarmId)
  touchOccurrence(id)
  if (useUi.getState().selectedBell === alarmId) ui.selectBell(null)
})

/**
 * Sets when an alarm rings from its instant: `offsetMs` before it (negative: after it, owner
 * 2026-12-03). It never rings in the past: an offset that would is cut back to Now. Answered
 * alarms stay as they were (history).
 */
export const setAlarmOffset = undoable('Alarm time', function setAlarmOffset(id: string, alarmId: string, offsetMs: number) {
  const inst = entities.getInstant(id)
  const alarm = findAlarm(inst, alarmId)
  if (!inst || !alarm || alarm.answered) return
  entities.setAlarmOffset(id, alarmId, Math.min(offsetMs, inst.tsEpochMs - nowTime()))
  if (!alarm.snoozeOf) touchOccurrence(id)
})

/** What an alarm sounds like (a tone that rings until answered, or the chime: domain/sounds). Answered ones stay as they were. */
export const setAlarmSound = undoable('Alarm sound', function setAlarmSound(id: string, alarmId: string, sound: AlarmSound) {
  const alarm = findAlarm(entities.getInstant(id), alarmId)
  if (!alarm || alarm.answered || alarm.sound === sound) return
  entities.setAlarmSound(id, alarmId, sound)
  if (!alarm.snoozeOf) touchOccurrence(id)
})

/**
 * An off-set bell's 📌: the bell becomes an instant of its own where it rings, in its instant's
 * group, with the alarm (and its sound) at it; the old instant keeps its other alarms. A past
 * bell works too: its alarm moves over as it was (answered, or missed), so history stays. The new
 * instant is selected with its name box open (leaving it empty keeps it unnamed). Returns its id.
 */
export const pinBell = undoable('Pin alarm', function pinBell(id: string, alarmId: string): string | undefined {
  const inst = entities.getInstant(id)
  const alarm = findAlarm(inst, alarmId)
  if (!inst || !alarm || alarm.offsetMs === 0 || isAlarmRinging(ringKey(id, alarmId))) return
  const ts = inst.tsEpochMs - alarm.offsetMs
  removeAlarm(id, alarmId)
  endNaming()
  const newId = entities.createInstant(ts, '')
  const moved = entities.addAlarm(newId, alarm.sound ? { sound: alarm.sound } : {})
  if (alarm.answered) entities.answerAlarms(newId, [moved], alarm.answered)
  if (inst.collectionId) entities.setInstantCollection(newId, inst.collectionId)
  view.selectInstant(newId)
  view.editInstant(newId)
  return newId
})

/** Taps a bell: selects it (its tools show), or lets go of it on a second tap. */
export function selectBell(alarmId: string | null) {
  ui.selectBell(useUi.getState().selectedBell === alarmId ? null : alarmId)
}

/**
 * Hides an instant from the timeline (or shows it again). Its spans stay; it stays in the
 * Agenda. Hiding the selected or focused instant lets go of it so it actually disappears.
 */
/** An instant's own visibility by zoom (its eye: Label / Mark / Hidden), or back to Auto (null). */
export const setInstantVisibility = undoable('Visibility', function setInstantVisibility(id: string, d: Visibility | null) {
  entities.patchInstant(id, () => ({ visibility: d ?? undefined }))
}, { merge: (...[id]: [string, Visibility | null]) => `visibility:${id}` })

export const setInstantHidden = undoable((_id: string, hidden: boolean) => (hidden ? 'Hide' : 'Show'), function setInstantHidden(id: string, hidden: boolean) {
  const inst = entities.getInstant(id)
  if (!inst) return
  // An alarm still to ring is never hidden.
  if (hidden && hasArmedAlarm(inst, nowTime())) return
  entities.setHiddenFlag(id, hidden)
  if (!hidden) return
  const s = v()
  if (s.viewFocusMode === 'instant' && s.focusedInstantId === id) focusCursorAt(inst.tsEpochMs, false)
  const after = v()
  useView.setState({
    currentSelectedInstantId: after.currentSelectedInstantId === id ? null : after.currentSelectedInstantId,
    secondarySelectedInstantId: after.secondarySelectedInstantId === id ? null : after.secondarySelectedInstantId,
  })
})

export const renameInstant = undoable('Rename', function renameInstant(id: string, typed: string) {
  const inst = entities.getInstant(id)
  // An emoji typed first is its tag (docs/prd_habits.md §2.3): "💊 Take meds".
  const split = splitLeadingTag(typed)
  let label = typed
  if (split.tag && inst && !isFixedTime(inst)) {
    setTag(id, split.tag)
    // A todo's plan keeps its todo's name when only the emoji was typed.
    label = split.name || (inst.todo?.role === 'at' ? inst.ownName : '')
  }
  if (inst?.ownName !== label) touchOccurrence(id)
  entities.setInstantLabel(id, label)
  // A todo's `at` carries its name: renaming one renames the other.
  if (inst?.todo?.role === 'at' && label) entities.patchTodo(inst.todo.id, { ownName: label })
  view.editInstant(null)
  if (inst && inst.ownName !== label) entryRenamed(id, inst.ownName)
})

/**
 * An entry's name changed: it may say another of its emoji's names (so it counts for another repeat,
 * or no longer for the one it did), or another choice (so the next one comes sooner or later).
 */
function entryRenamed(id: string, was: string) {
  const inst = entities.getInstant(id)
  if (!inst) return
  const { groups, tags } = useEntities.getState()
  const tag = inst.tag
  if (tag && (!inst.todo || inst.todo.own)) {
    const known = habitNames(tag, { groups: groups ?? [], tags: tags ?? [] })
    const now = nameIn(inst.ownName, known)
    if (now !== nameIn(was, known) && now) {
      const todo = inst.todo ? entities.getTodo(inst.todo.id) : undefined
      const its = nameIn(todo?.ownName, known)
      if (todo && its && its !== now) giveBack(id)
      if (!entities.getInstant(id)?.todo) { countEntry(id); return }
    }
  }
  const todo = inst.todo?.role === 'done' ? entities.getTodo(inst.todo.id) : undefined
  const gaps = entities.getGroup(todo?.seriesId)?.todo?.gaps
  if (!todo || !gaps || choiceIn(was, gaps)?.choice === choiceIn(inst.ownName, gaps)?.choice) return
  noteChoice(todo.id, choiceIn(inst.ownName, gaps)?.choice ?? null)
  doneMoved(todo.id, doneEnd(todo.id, inst.tsEpochMs))
}

/** The choices of the repeat an instant is of (what may be done, each with its gap), if it has any. */
export function gapsOf(inst: Pick<InstantRecord, 'todo' | 'seriesId'>): readonly GapChoice[] | undefined {
  const series = entities.getGroup(inst.seriesId ?? (inst.todo ? entities.getTodo(inst.todo.id)?.seriesId : undefined))
  return series && isDynamic(series) && (!inst.todo || inst.todo.role === 'at' || inst.todo.role === 'done') ? series.todo?.gaps : undefined
}

/** A todo's name says what was (or is to be) done. */
function noteChoice(todoId: string, choice: string | null) {
  const todo = entities.getTodo(todoId)
  const gaps = entities.getGroup(todo?.seriesId)?.todo?.gaps
  const label = todo && withChoice(todo.ownName, gaps, choice)
  if (todo && label && label !== todo.ownName) entities.patchTodo(todoId, { ownName: label })
}

/**
 * Which of its repeat's choices one is (docs/prd_reminders.md §2.2; null: none, the repeat's own gap):
 * on a ✓, what was done, so the next one moves; on one ahead (a forecast too), what it is to be, so
 * those after it do, and Done takes it. It is said by the name ("Med A 8"), nothing else is stored.
 */
export const setChoice = undoable('Which one', function setChoice(id: string, choice: string | null) {
  const inst = entities.getInstant(id)
  const gaps = inst && gapsOf(inst)
  if (!inst || !gaps || (choiceIn(inst.ownName, gaps)?.choice ?? null) === choice || !placeForecast(id)) return
  const label = withChoice(inst.ownName, gaps, choice)
  if (v().editingInstantId === id) view.editInstant(null)
  if (inst.todo?.role === 'done') {
    entities.setInstantLabel(id, label)
    entryRenamed(id, inst.ownName)
    return
  }
  const at = entities.getInstant(id)!
  entities.patchInstant(id, () => ({ ownName: label, seriesEdited: true }))
  if (at.todo) noteChoice(at.todo.id, choice)
}, { merge: (...[id]: [string, string | null]) => `choice:${id}` })

/** An emoji's names, set (docs/prd_reminders.md §2.1). Entries keep theirs: a name is read from what they are called. */
export const setTagNames = undoable('Names', function setTagNames(tag: string, names: readonly string[]) {
  const rec = useEntities.getState().tags.find(t => t.id === tag) ?? { id: tag, usedAt: nowTime(), createdAt: nowTime() }
  const { names: _old, ...rest } = rec
  void _old
  const next = cleanNames(names)
  entities.putTag(next ? { ...rest, names: next } : rest)
})

/** Whether an emoji has names of its own to pick from. */
export const hasNames = (tag: string): boolean => !!useEntities.getState().tags.find(t => t.id === canonicalTag(tag))?.names?.length

/** Adds a name to an emoji's, unless it has it. */
const addTagName = (tag: string, name: string) => setTagNames(tag, [...(useEntities.getState().tags.find(t => t.id === tag)?.names ?? []), name])

/**
 * Calls an entry one of its emoji's names, whatever else it says kept: "8" → "Med A 8" (a plan: its
 * todo, nameTodo). Null: none. `add`: a new one, added to the emoji's.
 */
export const pickName = undoable('Name', function pickName(id: string, name: string | null, add = false) {
  const inst = entities.getInstant(id)
  const tag = inst && familyTag(inst)
  if (!inst || !tag) return
  if (inst.todo && inst.todo.role !== 'done') { nameTodo(inst.todo.id, name, add); return }
  if (add && name) addTagName(tag, name)
  const { groups, tags } = useEntities.getState()
  const label = withName(inst.ownName, habitNames(tag, { groups: groups ?? [], tags: tags ?? [] }), name)
  if (label !== inst.ownName) renameInstant(id, label)
})

/** A note on an instant (#36): free text; empty clears it. Not a change to an occurrence's rule (no seriesEdited). */
export const setInstantNote = undoable('Note', function setInstantNote(id: string, text: string) {
  const note = sanitizeNote(text)
  if (entities.getInstant(id)?.note === note) return
  entities.patchInstant(id, () => ({ note }))
})

export const deleteInstant = undoable('Delete instant', (id: string) => deleteInstantsNow([id]))

/** Deletes instants, their spans and alarms, saving once. A focused one leaves the cursor where it was. */
function deleteInstantsNow(ids: readonly string[]) {
  // Entries that took a todo's place give it back first, the latest first (each reopens the plan before it).
  const own = ids.map(id => entities.getInstant(id)).filter(i => !!i?.todo?.own).sort((x, y) => y!.tsEpochMs - x!.tsEpochMs)
  for (const i of own) giveBack(i!.id)
  const s = v()
  const focused = s.viewFocusMode === 'instant' && !!s.focusedInstantId && ids.includes(s.focusedInstantId) ? s.focusedInstantId : null
  const at = focused ? entities.getInstant(focused)?.tsEpochMs : undefined
  for (const id of ids) {
    const inst = entities.getInstant(id)
    // An occurrence deleted on its own: its date is skipped, so the series doesn't make it again.
    const series = inst?.occurrence ? entities.getGroup(inst.seriesId) : undefined
    if (series && inst?.occurrence) entities.putGroup({ ...series, skips: [...(series.skips ?? []), inst.occurrence] })
    dismissInstant(id)
  }
  const gone = new Set(ids)
  for (const sp of useEntities.getState().spans) {
    if (gone.has(sp.startInstantId) || gone.has(sp.endInstantId)) forgetSpan(sp.id)
  }
  for (const id of ids) view.forgetInstant(id)
  entities.deleteInstants(ids)
  if (!focused) return
  if (at !== undefined) focusCursorAt(at)
  else focusNow()
}

// ---------------------------------------------------------------------------
// Several instants at once (the Agenda's select mode; domain/bulkEdit says what each touches)

/**
 * Puts one emoji on every picked thing, or takes theirs off (undefined): a repeat or a todo as a
 * whole. Others' emoji stay unless `replace`. `name` names a habit that has no name yet. Returns
 * how many got it.
 */
export const bulkTag = undoable('Set emoji', function bulkTag(picked: ReadonlySet<string>, tag: string | undefined, opts: { replace?: boolean; name?: string } = {}): number {
  const now = nowTime()
  const plan = planTag(picked, tag, useEntities.getState(), opts.replace)
  if (plan.count === 0) return 0
  if (tag) {
    entities.touchTag(tag, now)
    // Named before a repeat would name it after itself (tagSeries).
    const name = opts.name?.trim()
    if (name && useEntities.getState().tags.find(t => t.id === tag)?.name === undefined) renameTag(tag, name)
  }
  for (const id of plan.series) { const g = entities.getGroup(id); if (g) tagSeries(g, tag) }
  for (const id of plan.todos) setTodoTagNow(id, tag)
  const plain = new Set(plan.instants)
  // One that took a todo's place isn't that todo's with another emoji, or none (setTag).
  for (const i of pickedInstants(plain, useEntities.getState().instants).sort((a, b) => b.tsEpochMs - a.tsEpochMs)) if (i.todo?.own) giveBack(i.id)
  const before = useEntities.getState().instants.filter(i => plain.has(i.id))
  useEntities.setState(st => ({
    instants: st.instants.map(i => {
      if (!plain.has(i.id)) return i
      const { tag: _old, ...rest } = i
      void _old
      return tag ? { ...rest, tag } : rest
    }),
  }))
  if (tag) {
    before.forEach(stopwatchTakesHabit)
    // Any entry counts (countEntry): the latest of them does, as those before it would change nothing.
    const last = before.sort((a, b) => b.tsEpochMs - a.tsEpochMs)[0]
    if (last) countEntry(last.id)
  }
  return plan.count
})

/** Moves every picked instant to a group (a repeat's occurrence takes its series, a todo's instant its todo). */
export const bulkMoveToGroup = undoable('Move to group', function bulkMoveToGroup(picked: ReadonlySet<string>, collectionId: string) {
  const done = new Set<string>()
  for (const i of pickedInstants(picked, useEntities.getState().instants)) {
    const whole = i.seriesId ?? i.todo?.id
    if (whole && done.has(whole)) continue
    if (whole) done.add(whole)
    setInstantCollection(i.id, collectionId)
  }
})

/** Changes every picked instant's name (words added at its end, or replaced), each as typing it would. Returns how many. */
export const bulkRename = undoable('Rename', function bulkRename(picked: ReadonlySet<string>, edit: RenameEdit): number {
  const { instants } = useEntities.getState()
  const at = new Map(instants.map(i => [i.id, i.tsEpochMs]))
  const { changes } = planRename(picked, edit, instants)
  // The latest first: it is the one a repeat counted from done goes by (entryRenamed).
  for (const c of changes.sort((a, b) => at.get(b.id)! - at.get(a.id)!)) renameInstant(c.id, c.to)
  return changes.length
})

/** Deletes every picked instant; an open todo's schedule goes instead (the todo is back on the list), and one ahead of a repeat counted from done is skipped (deleteOccurrences). */
export const bulkDelete = undoable('Delete instants', function bulkDelete(picked: ReadonlySet<string>) {
  const plan = planDelete(picked, useEntities.getState(), nowTime())
  for (const id of plan.todos) backToList(id)
  // Soonest first: each one's next is counted from it.
  for (const i of pickedInstants(new Set(plan.skips), useEntities.getState().instants).sort((a, b) => a.tsEpochMs - b.tsEpochMs)) skipOccurrence(i.id)
  deleteInstantsNow(plan.instants)
})

/** One of a repeat's ones past the next, after done (domain/series virtualOccurrences): a forecast. Changing it stores it (placeForecast). */
export function isProjection(inst: Pick<InstantRecord, 'virtual' | 'seriesId'>): boolean {
  const series = inst.virtual ? entities.getGroup(inst.seriesId) : undefined
  return !!series && nextAfterDone(series)
}

/** What a forecast is forecast from: the next one due of its series (else the last done). Null when it isn't a forecast. */
export function forecastHead(inst: Pick<InstantRecord, 'virtual' | 'seriesId'>): InstantRecord | null {
  const series = isProjection(inst) ? entities.getGroup(inst.seriesId) : undefined
  return series ? chain(series)?.head ?? null : null
}

/** Where a repeat counted from done stands (domain/series chainOf). */
const chain = (series: SeriesRecord) => {
  const { instants, todos } = useEntities.getState()
  return chainOf(series, storedInstants(instants), todos ?? [])
}

/**
 * A forecast made real where it is (about to be moved, skipped, or its choice made): an occurrence
 * with a todo of its own, changed by hand (`seriesEdited`), so it stays put while the ones around it
 * are worked out again (docs/prd_reminders.md §2.3). It keeps its id. Returns whether it is stored.
 */
function placeForecast(id: string): boolean {
  const inst = entities.getInstant(id)
  if (!inst) return false
  if (!isProjection(inst)) return !inst.virtual
  const series = entities.getGroup(inst.seriesId)!
  entities.patchInstant(id, () => ({ seriesEdited: true, favorite: false }))
  const made = todoOccurrences([entities.getInstant(id)!], [series], newTodoId, Date.now())
  entities.addTodos(made.todos)
  if (made.instants[0].todo) entities.setInstantTodo(id, made.instants[0].todo)
  return true
}

/** After done, every N minutes or hours: each one's time comes from the one before, so one moved is moved alone, with no rule to change. */
const movesAlone = (series: SeriesRecord | undefined) => !!series && nextAfterDone(series) && isMinutesRepeat(series.repeat)

/** A repeat's open ones moved past each other: the first of them in time is the one to do (its key the first). */
function orderKeys(seriesId: string) {
  const series = entities.getGroup(seriesId)
  if (!series || !nextAfterDone(series)) return
  const open = storedInstants(useEntities.getState().instants)
    .filter(i => i.seriesId === seriesId && !!i.occurrence && i.todo?.role === 'at' && entities.getTodo(i.todo.id)?.status === 'open')
    .sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  const keys = open.map(i => i.occurrence!).sort()
  open.forEach((i, k) => {
    if (i.occurrence === keys[k]) return
    entities.patchInstant(i.id, () => ({ occurrence: keys[k] }))
    entities.patchTodo(i.todo!.id, { occurrence: keys[k] })
  })
}

/** Whether an instant is one of a repeat counted from done that is still ahead and not counting: skipped, or put back, on its own. */
const aheadAfterDone = (inst: InstantRecord | undefined, now: number): SeriesRecord | undefined => {
  const series = inst?.occurrence ? entities.getGroup(inst.seriesId) : undefined
  if (!inst || !series || !nextAfterDone(series) || inst.tsEpochMs <= now || (inst.todo && inst.todo.role !== 'at')) return undefined
  return inst.todo && entities.getTodo(inst.todo.id)?.startedId ? undefined : series
}

/** Whether Skip is offered: one ahead of a repeat counted from done (a forecast too), not skipped already. */
export function canSkip(inst: InstantRecord): boolean {
  return !!aheadAfterDone(inst, nowTime()) && (!inst.todo || entities.getTodo(inst.todo.id)?.status === 'open')
}

/**
 * Skips one ahead (asleep then, a meeting; docs/prd_reminders.md §2.3): it stays where it was, not
 * to do, its alarms gone, and the ones after it keep their times: the next is counted from when this
 * one would have been. ↶ Reset takes it back.
 */
export const skipOccurrence = undoable('Skip', function skipOccurrence(id: string) {
  const now = nowTime()
  const inst = entities.getInstant(id)
  if (!inst || !canSkip(inst) || !placeForecast(id)) return
  const at = entities.getInstant(id)!
  const todoId = at.todo?.id
  if (!todoId) return
  silenceTodo(todoId)
  entities.patchInstant(id, i => ({ seriesEdited: true, alarms: i.alarms?.some(a => a.answered) ? i.alarms.filter(a => a.answered) : undefined }))
  entities.patchTodo(todoId, { status: 'dropped', closedAt: now, startedId: undefined })
  makeNextAfterDone(todoId, at.tsEpochMs)
})

/**
 * Whether ↶ Reset is offered: one ahead of a repeat counted from done that was moved, given a choice
 * or skipped, with something to work it out from again.
 */
export function canReset(inst: InstantRecord): boolean {
  if (inst.virtual || !inst.seriesEdited || !inst.todo || !aheadAfterDone(inst, nowTime())) return false
  return entities.getTodo(inst.todo.id)?.status === 'dropped' || !isFirstEver(inst)
}

/** Nothing of its repeat came before it: no last one to count it from. */
function isFirstEver(inst: InstantRecord): boolean {
  const { todos, instants } = useEntities.getState()
  const others = (todos ?? []).filter(t => t.seriesId === inst.seriesId && t.id !== inst.todo?.id)
  return !lastClosed(others, instants) && !others.some(t => t.status === 'open' && (t.occurrence ?? '') <= (inst.occurrence ?? ''))
}

/** ↶ Reset: one changed or skipped ahead goes, and is worked out again from the one before it. */
export const resetOccurrence = undoable('Reset', function resetOccurrence(id: string) {
  const inst = entities.getInstant(id)
  if (!inst || !canReset(inst)) return
  const series = entities.getGroup(inst.seriesId)!
  const todoId = inst.todo!.id
  const selected = v().currentSelectedInstantId === id
  // Those made after it from its skipping go too: they are counted again.
  const { todos, instants } = useEntities.getState()
  const first = firstOpen((todos ?? []).filter(t => t.seriesId === series.id && t.id !== todoId))
  const wasNext = !first?.occurrence || first.occurrence > inst.occurrence!
  if (wasNext) dropLaterOnes(series.id, { id: todoId, occurrence: inst.occurrence })
  if (isFirstEver(inst)) {
    // The first there was: to do again, where it is.
    const { sound } = series
    entities.patchTodo(todoId, { status: 'open', closedAt: undefined })
    entities.patchInstant(id, () => ({ alarms: series.alarms.length > 0 ? series.alarms.map(offsetMs => ({ id: newAlarmId(), offsetMs, ...(sound ? { sound } : {}) })) : undefined, seriesEdited: undefined }))
    return
  }
  const last = lastClosed((todos ?? []).filter(t => t.seriesId === series.id && t.id !== todoId), instants)
  dismissInstant(id)
  for (const sp of useEntities.getState().spans) if (sp.startInstantId === id || sp.endInstantId === id) forgetSpan(sp.id)
  const focused = v().viewFocusMode === 'instant' && v().focusedInstantId === id
  view.forgetInstant(id)
  entities.setInstantTodo(id, null)
  entities.deleteInstant(id)
  entities.removeTodo(todoId)
  if (wasNext && last) makeNextAfterDone(last.todo.id, doneEnd(last.todo.id, last.ts))
  // What is there now, in its place: the next one, or its forecast.
  const again = wasNext ? chain(series)?.head
    : virtualOccurrences([series], useEntities.getState().instants, nowTime(), nowTime(), inst.tsEpochMs + 400 * DAY, useEntities.getState().todos ?? [])
      .sort((a, b) => Math.abs(a.tsEpochMs - slotOf(series, inst)) - Math.abs(b.tsEpochMs - slotOf(series, inst)))[0]
  if (!again || !(selected || focused)) { if (focused) focusCursorAt(inst.tsEpochMs); return }
  holdVirtual(again)
  if (focused) focusInstant(again.id, false)
  else selectInstant(again.id)
})

/** From a forecast to the next one due (forecastHead), focused, its tools there. */
export function goToForecastHead(instantId: string) {
  const inst = entities.getInstant(instantId)
  const head = inst ? forecastHead(inst) : null
  if (head) focusInstant(head.id)
}

/** A sunrise or sunset that was saved (changed: an alarm, a name, the eye), not a repeat's occurrence. */
export const isSavedSun = (inst: InstantRecord) => !inst.virtual && !inst.seriesId && isAtSun(inst)

/**
 * A saved sunrise or sunset back to computed: the saved one goes, with what made it saved (its
 * alarms, name, visibility; spans to it). The sky's own sun there shows again in its place, held
 * and still selected or focused if it was (the same id when it was a computed one first, so
 * nothing jumps); another place's sun just goes, as the rest of that place's do.
 */
export const revertToComputed = undoable('Back to computed', function revertToComputed(id: string) {
  const inst = entities.getInstant(id)
  if (!inst || !isSavedSun(inst)) return
  const computed = computedSunFor(inst, useSettings.getState().skyLocation, useEntities.getState().instants)
  const s = v()
  const wasSelected = s.currentSelectedInstantId === id
  const wasFocused = s.viewFocusMode === 'instant' && s.focusedInstantId === id
  dismissInstant(id)
  for (const sp of useEntities.getState().spans) {
    if (sp.startInstantId === id || sp.endInstantId === id) forgetSpan(sp.id)
  }
  if (computed?.id === id) {
    // The view keeps referring to the id: the computed one takes it over at once.
    entities.deleteInstant(id)
    entities.holdInstant(computed)
    return
  }
  view.forgetInstant(id)
  entities.deleteInstant(id)
  if (computed) {
    entities.holdInstant(computed)
    if (wasFocused) focusInstant(computed.id, false)
    if (wasSelected || wasFocused) selectInstant(computed.id)
  } else if (wasFocused) focusCursorAt(inst.tsEpochMs)
})

// ---------------------------------------------------------------------------
// Your groups (domain/collections): each instant is in one, Default unless moved; switched off,
// a group's instants leave the timeline and the lists.

/** A new group; returns its id. */
export const createCollection = undoable('New group', function createCollection(label: string): string {
  const id = newCollectionId()
  entities.putCollection({ id, label: label.trim() || 'New group' })
  return id
})

export const renameCollection = undoable('Rename group', function renameCollection(id: string, label: string) {
  const c = useEntities.getState().collections.find(x => x.id === id)
  if (c && label.trim()) entities.putCollection({ ...c, label: label.trim() })
})

/** Switches a group on or off (shows or hides its instants). */
export const setCollectionShown = undoable((_id: string, shown: boolean) => (shown ? 'Show group' : 'Hide group'), function setCollectionShown(id: string, shown: boolean) {
  const c = useEntities.getState().collections.find(x => x.id === id)
  if (!c) return
  const { hidden: _h, ...rest } = c
  void _h
  entities.putCollection(shown ? rest : { ...rest, hidden: true })
})

/**
 * Deletes a group (never Default). What was in it moves to Default, or, with `withInstants`, is
 * deleted too: its instants (their spans with them) and its repeating series.
 */
export const deleteCollection = undoable('Delete group', function deleteCollection(id: string, opts: { withInstants?: boolean } = {}) {
  if (id === DEFAULT_COLLECTION) return
  if (opts.withInstants) {
    const { groups } = useEntities.getState()
    const seriesGroup = seriesGroupLookup(groups ?? [])
    const doomed = storedInstants(useEntities.getState().instants).filter(i => collectionOf(i, seriesGroup) === id).map(i => i.id)
    for (const s of groups ?? []) if (s.collectionId === id) entities.removeGroup(s.id)
    for (const iid of doomed) deleteInstant(iid)
    for (const t of useEntities.getState().todos ?? []) if (t.collectionId === id) entities.removeTodo(t.id)
  }
  entities.removeCollection(id)
})

/** Moves an instant to a group; a repeat's occurrence moves its whole series. */
export const setInstantCollection = undoable('Move to group', function setInstantCollection(id: string, collectionId: string) {
  const inst = entities.getInstant(id)
  if (!inst) return
  const series = entities.getGroup(inst.seriesId)
  if (series) {
    const { collectionId: _c, ...rest } = series
    void _c
    entities.putGroup(collectionId === DEFAULT_COLLECTION ? rest : { ...rest, collectionId })
    return
  }
  // A todo's instants follow it: moving one moves the todo and all of them.
  const todo = inst.todo ? entities.getTodo(inst.todo.id) : undefined
  if (todo) {
    entities.patchTodo(todo.id, { collectionId: collectionId === DEFAULT_COLLECTION ? undefined : collectionId })
    for (const i of todoInstants(todo.id)) entities.setInstantCollection(i.id, collectionId)
    return
  }
  entities.setInstantCollection(id, collectionId)
})

// ---------------------------------------------------------------------------
// Move mode: the instant follows the cursor until confirmed or cancelled.

/** Moves an instant; alarms it already answered whose time is ahead again (of `now`) ring again (domain/alarms rearmAfterMove). */
function setInstantTime(id: string, ts: number, now = Date.now()) {
  const before = entities.getInstant(id)
  entities.setInstantTime(id, ts)
  if (before?.todo?.role === 'done') {
    // A ✓ moved (recorded late, or by hand): what rang stays where it rang, and a repeat counted from done counts from here.
    const alarms = keepRingTimes(before.alarms, ts - before.tsEpochMs)
    if (alarms) entities.patchInstant(id, () => ({ alarms }))
    doneMoved(before.todo.id, entryEnd(id, ts), before.tsEpochMs)
    return
  }
  const inst = entities.getInstant(id)
  const alarms = inst && rearmAfterMove(inst, now)
  if (alarms) entities.patchInstant(id, () => ({ alarms }))
}

/**
 * Puts an instant at a typed date and time (its Agenda row): as a move would land it, alarms
 * re-armed if ahead again; an occurrence is then changed on its own. Not a sunrise, sunset or clock change.
 */
export const setInstantAt = undoable('Change time', function setInstantAt(id: string, ts: number) {
  const inst = entities.getInstant(id)
  if (!inst || isFixedTime(inst) || !Number.isFinite(ts) || inst.tsEpochMs === ts) return
  placeForecast(id)
  setInstantTime(id, ts)
  movedOccurrence(id)
}, { merge: (...[id]: [string, number]) => `time:${id}` })

export function enterMove(id: string) {
  const inst = entities.getInstant(id)
  // A sunrise, sunset or clock change is where the world puts it: it never moves.
  if (!inst || isFixedTime(inst)) return
  // A repeat's occurrence: it alone, or with its later ones (an interval repeat's default; owner 2026-12-12).
  const series = inst.occurrence ? entities.getGroup(inst.seriesId) : undefined
  // After done, one ahead moves alone: those after it follow by themselves.
  const which = series && !movesAlone(series) && !isProjection(inst) ? (isIntervalRepeat(series.repeat) ? 'future' : 'one') : undefined
  startMoveAfterGlide(inst.tsEpochMs, { instantId: id, originalCenter: frame().center, ...(which ? { series: which, ...(which === 'future' ? blockRiders(inst) : {}) } : movesAlone(series) ? forecastRiders(series!, inst) : {}) })
}

/**
 * Whether the selected instant can be brought to the cursor: a free cursor in sight, and an instant
 * that moves (not a sunrise, sunset or clock change).
 */
export function canMoveToCursor(id: string): boolean {
  const inst = entities.getInstant(id)
  const s = v()
  return !!inst && !isFixedTime(inst) && s.viewFocusMode === 'cursor' && !s.moveMode && !s.movePending && !useUi.getState().cursorHidden
}

/**
 * Move to cursor (owner 2026-12-25): the instant comes to where the cursor is, in one go, instead
 * of the view going to the instant (enterMove). It lands as a move does: focused, alarms ahead
 * again re-armed, a repeat's occurrence changed on its own (Apply to all future is offered).
 */
export const moveToCursor = undoable('Move to cursor', function moveToCursor(id: string): boolean {
  const inst = entities.getInstant(id)
  if (!inst || !canMoveToCursor(id)) return false
  const ts = viewTargetCenter()
  const by = ts - inst.tsEpochMs
  if (by === 0) return false
  const name = truncateText(namesIn().of(inst), 22)
  ui.closeLaneTools()
  placeForecast(id)
  setInstantTime(id, ts)
  movedOccurrence(id)
  focusInstant(id)
  ui.showToast(MOVE_UI.moved(name, formatDurationShort(Math.abs(by)), by < 0), { label: HISTORY_COPY.undo, run: undo })
  return true
})

/** How far past a moving occurrence its computed later ones ride along at least (they are computed for the view only). */
const BLOCK_REACH_MS = 30 * DAY

/**
 * The later occurrences riding along with occurrence `inst` moved as a block: the stored ones
 * still ahead that weren't changed on their own (as Apply to all future will remake them), and
 * the computed ones past the horizon, as far as the view could take them.
 */
function blockRiders(inst: InstantRecord): Pick<MoveMode, 'riders' | 'virtuals'> {
  const series = entities.getGroup(inst.seriesId)
  if (!series || !inst.occurrence) return {}
  const now = Date.now()
  const all = useEntities.getState().instants
  const later = storedInstants(all).filter(i => i.seriesId === series.id && i.id !== inst.id && !!i.occurrence && i.occurrence > inst.occurrence! && i.tsEpochMs > now && !i.seriesEdited && !i.alarms?.some(a => a.answered))
  const f = frame()
  const virtuals = virtualOccurrences([series], all, now, inst.tsEpochMs + 1, inst.tsEpochMs + Math.max(BLOCK_REACH_MS, 8 * (f.end - f.start)), useEntities.getState().todos ?? [])
  return { riders: Object.fromEntries([...later, ...virtuals].map(i => [i.id, i.tsEpochMs - inst.tsEpochMs])), virtuals }
}

/**
 * After done, the forecasts worked out from `inst` ride along while it moves (owner 2026-12-27), as they
 * will follow it once it lands: those after it, up to the next one put ahead by hand, which stays.
 */
function forecastRiders(series: SeriesRecord, inst: InstantRecord): Pick<MoveMode, 'riders' | 'virtuals'> {
  const now = Date.now()
  const { instants, todos } = useEntities.getState()
  const placed = storedInstants(instants).filter(i => i.seriesId === series.id && i.id !== inst.id && i.todo?.role === 'at' && i.tsEpochMs > inst.tsEpochMs && entities.getTodo(i.todo.id)?.status === 'open')
  const f = frame()
  const to = Math.min(inst.tsEpochMs + Math.max(BLOCK_REACH_MS, 8 * (f.end - f.start)), ...placed.map(i => i.tsEpochMs - 1))
  const virtuals = virtualOccurrences([series], instants, now, inst.tsEpochMs + 1, to, todos ?? [])
  return virtuals.length > 0 ? { riders: Object.fromEntries(virtuals.map(i => [i.id, i.tsEpochMs - inst.tsEpochMs])), virtuals } : {}
}

/** Move mode on a repeat's occurrence: move it alone, or with its later ones (they ride along). */
export function setMoveSeries(which: 'one' | 'future') {
  const mm = v().moveMode
  const inst = mm && entities.getInstant(mm.instantId)
  if (!mm?.series || !inst || mm.series === which) return
  const { riders: _r, virtuals: _v, ...rest } = mm
  void _r
  void _v
  view.setMoveMode({ ...rest, series: which, ...(which === 'future' ? blockRiders(inst) : {}) })
}

/** Bumped by each move started and by Escape: a glide that ends after either starts no move. */
let moveSeq = 0

/**
 * Starts a move: the view glides to the instant (it may be far from the cursor, a move starting
 * from a plain selection), and only once it arrives does move mode start, so the instant never
 * rides the gliding center: only the view moves (owner 2026-12-01). A drag during the glide ends
 * it and the move starts at once.
 */
function startMoveAfterGlide(ts: number, mm: MoveMode) {
  const seq = ++moveSeq
  // The Cursor's ＋ stays away during the glide, so it never pushes the instant aside on the way.
  view.setMovePending(true)
  engine.beginTransition()
  view.setTimeCenter(ts)
  view.setFocus('cursor')
  engine.afterTransition(() => {
    if (seq !== moveSeq) return
    view.setMovePending(false)
    if (v().moveMode || v().viewFocusMode !== 'cursor') return
    view.setMoveMode(mm)
  })
}

/**
 * Moves a span (its tools' Move): both ends move together and keep every length, so whatever is
 * chained to them through saved spans rides along too (domain/spans spanChain; owner 2026-12-01).
 * Its start leads (it follows the cursor); the rest keep their distance from it. Not when anything
 * in the chain is a sunrise, sunset, clock change or season (they never move).
 */
export function enterSpanMove(spanId: string) {
  const sp = entities.getSpan(spanId)
  const lead = sp && !sp.endIsNow ? entities.getInstant(sp.startInstantId) : undefined
  if (!sp || !lead) return
  const chain = [...spanChain(useEntities.getState().spans, [sp.startInstantId, sp.endInstantId])]
    .map(id => entities.getInstant(id))
    .filter((i): i is InstantRecord => !!i)
  if (chain.some(isFixedTime)) return
  // The start rides like the rest (offset 0): the span is what moves, not its start (its chip shows no instant move tools).
  const riders = Object.fromEntries(chain.map(i => [i.id, i.tsEpochMs - lead.tsEpochMs]))
  startMoveAfterGlide(lead.tsEpochMs, { instantId: lead.id, originalCenter: frame().center, riders, spanId })
}

/** Whether a span can be moved: it ends at an instant, and nothing chained to it is a fixed time. */
export function canMoveSpan(spanId: string): boolean {
  const sp = entities.getSpan(spanId)
  if (!sp || sp.endIsNow) return false
  return ![...spanChain(useEntities.getState().spans, [sp.startInstantId, sp.endInstantId])].some(id => {
    const i = entities.getInstant(id)
    return !!i && isFixedTime(i)
  })
}

/**
 * Where the view is headed: the cursor's time once any transition (a tick snap easing there)
 * ends. Not `timeCenter` alone: following Now (NOW pressed during a move) or a locked cursor, the
 * view's center is worked out from the clock and `timeCenter` still holds where it was before.
 */
function viewTargetCenter(): number {
  const e = useEntities.getState()
  return resolveViewTarget(v(), e.instants, e.spans, nowTime()).center
}

/** Ends a move at `ts`: the moving instant goes there and its riders keep their distance. */
function landMove(mode: MoveMode, ts: number) {
  // Forecasts riding along are only drawn so: they are worked out again from where it lands.
  const mm: MoveMode = mode.series !== 'future' && mode.virtuals ? { ...mode, riders: undefined, virtuals: undefined } : mode
  const was = entities.getInstant(mm.instantId)?.tsEpochMs ?? ts
  for (const id of [mm.instantId, ...Object.keys(mm.riders ?? {})]) if (mm.series !== 'future') placeForecast(id)
  setInstantTime(mm.instantId, ts)
  movedOccurrence(mm.instantId)
  if (mm.series === 'future') {
    // Its time becomes the rule from it on. The later ones stored land where they rode (the computed
    // ones follow the rule), keeping their ids, so no chip fades out and in again.
    const stored = Object.keys(mm.riders ?? {}).filter(id => id !== mm.instantId && entities.getInstant(id))
    for (const id of stored) setInstantTime(id, ts + mm.riders![id])
    view.setMoveMode(null)
    applyToFutureOccurrences(mm.instantId, stored, ts - was)
    return
  }
  for (const [id, off] of Object.entries(mm.riders ?? {})) {
    if (id === mm.instantId) continue
    setInstantTime(id, ts + off)
    movedOccurrence(id)
  }
  view.setMoveMode(null)
}

export const confirmMove = undoable('Move', function confirmMove() {
  const mm = v().moveMode
  if (!mm) return
  // Where the view is headed (a tick snap may still be easing there, or it follows Now), not where this frame is.
  landMove(mm, viewTargetCenter())
  if (mm.spanId && entities.getSpan(mm.spanId)) focusSpan(mm.spanId, false)
  else focusInstant(mm.instantId, false)
})

/** Move mode, typed: put the moving instant at `ts` and finish the move. */
export const moveInstantTo = undoable('Move', function moveInstantTo(ts: number) {
  const mm = v().moveMode
  if (!mm) return
  view.setTimeCenter(ts)
  landMove(mm, ts)
  if (mm.spanId && entities.getSpan(mm.spanId)) focusSpan(mm.spanId, false)
  else focusInstant(mm.instantId)
})

/** Move mode, typed as a clock time: same day as where the instant is being moved to. */
/** Move mode, typed as a clock time on a day (`dayTs`: any time that day; default the cursor's). */
export function moveInstantToClock(hours24: number, minutes: number, seconds: number, dayTs = frame().center) {
  moveInstantTo(atClockTimeOnDay(dayTs, hours24, minutes, seconds))
}

/**
 * Move mode, typed as an offset from where it was (the move lane's chip, a moving span's clock):
 * the cursor glides there and the move goes on, so the offset can be typed again or the timeline
 * dragged; ✓ or Enter lands it. The moving instant's record keeps where it was until then.
 */
export function moveInstantBy(offsetMs: number) {
  const mm = v().moveMode
  const inst = mm && entities.getInstant(mm.instantId)
  if (!inst) return
  engine.beginTransition()
  view.setTimeCenter(inst.tsEpochMs + offsetMs)
}

/** Move mode, typed as an offset from Now. */
export const moveInstantFromNow = (offsetMs: number) => moveInstantTo(nowTime() + offsetMs)

export function cancelMove() {
  const mm = v().moveMode
  if (!mm) return
  view.setMoveMode(null)
  focusInstant(mm.instantId)
}

// ---------------------------------------------------------------------------
// Spans

/**
 * Saves an implied span. Endpoints reuse an instant at exactly that time if one
 * exists; otherwise new instants are created. The earlier time is its start, whichever
 * was picked first (the selection lane runs from the previous selection, which may be
 * later): a span runs forward, and a habit counts the span its entry starts. The new span is
 * focused and its label editor opened.
 */
export const saveSpanBetween = undoable('Save span', function saveSpanBetween(aTs: number, bTs: number) {
  const ensure = (ts: number) =>
    useEntities.getState().instants.find(i => i.tsEpochMs === ts)?.id ?? entities.createInstant(ts, '')
  const aId = ensure(Math.min(aTs, bTs))
  const bId = ensure(Math.max(aTs, bTs))
  const spanId = entities.createSpan(aId, bId, '', { visible: true })
  focusSpan(spanId, false)
  view.editSpan(spanId)
})

/** Saves a span between two possibly-live times, resolved at the moment of the click. */
export function saveSpanRefs(a: TimeRef, b: TimeRef) {
  const now = Date.now()
  const center = frame().center
  saveSpanBetween(resolveTimeRef(a, now, center), resolveTimeRef(b, now, center))
}

export const renameSpan = undoable('Rename span', function renameSpan(id: string, label: string) {
  entities.setSpanLabel(id, label)
  view.editSpan(null)
})

/** Deletes a span. A span to Now is its instant's favorite, so deleting one unfavorites the instant. */
export const deleteSpan = undoable('Delete span', function deleteSpan(id: string) {
  const sp = entities.getSpan(id)
  if (sp?.endIsNow) return setFavorite(sp.startInstantId, false)
  forgetSpan(id)
  entities.deleteSpan(id)
})

/** A saved span drawn as a box (the default) or a line (its tools' toggle). */
export const setSpanLook = undoable('Span look', function setSpanLook(id: string, look: 'box' | 'line') {
  entities.setSpanLook(id, look)
})

/** What a saved span's reading says (#27; its eye's Read as and Time mode): domain/spanReading. */
export const setSpanReading = undoable('Span reading', function setSpanReading(id: string, reading: SpanReadingKind) {
  entities.setSpanReading(id, reading)
})

/** A tap on a selected span's time: remaining or elapsed, as a CDJ's TIME MODE. A double tap's two flips cancel out, leaving nothing to undo. */
export const flipSpanTimeMode = undoable('Time mode', function flipSpanTimeMode(id: string) {
  entities.setSpanReading(id, flipTimeMode(entities.getSpan(id)?.reading ?? 'length'))
}, { merge: id => `timeMode:${id}` })

/** A span's long lengths (a favorite's: its span to Now's) counted in weeks, or the usual way (its eye's Count in). */
export const setSpanUnits = undoable('Count in', function setSpanUnits(id: string, units: LengthUnits | undefined) {
  entities.setSpanUnits(id, units)
})

export const toggleSpanVisible = undoable((id: string) => (entities.getSpan(id)?.visible ? 'Hide span' : 'Show span'), function toggleSpanVisible(id: string) {
  const sp = entities.getSpan(id)
  if (!sp) return
  // A favorite's span to Now hidden stays a favorite: in the Favorites list, off the timeline.
  entities.setSpanVisible(id, !sp.visible)
})

/** A favorite's lane on the timeline or not (the Favorites list keeps it either way). */
export const setFavoriteLaneShown = undoable((_id: string, shown: boolean) => (shown ? 'Show on timeline' : 'List only'), function setFavoriteLaneShown(instantId: string, shown: boolean) {
  const sp = entities.nowSpanOf(instantId)
  if (sp) entities.setSpanVisible(sp.id, shown)
})

/** The zooms a favorite's lane shows at (domain/laneZoom; undefined: any zoom). One step per drag of a handle. */
export const setFavoriteLaneZoom = undoable('Lane zoom', function setFavoriteLaneZoom(instantId: string, zoom: LaneZoom | undefined) {
  const sp = entities.nowSpanOf(instantId)
  if (!sp) return
  entities.setSpanZoom(sp.id, zoom)
  if (zoom && sp.visible === false) entities.setSpanVisible(sp.id, true)
}, { merge: (...[id]: [string, LaneZoom | undefined]) => `lane-zoom:${id}` })

/** Double-click on a span: focus and fit it, or rename if it's already focused. */
/**
 * Types a saved span's length: its end moves to that far from its start (the same side as
 * before). A timer's end is its alarm, so this sets the timer's length.
 */
export const setSpanLength = undoable('Span length', function setSpanLength(spanId: string, ms: number) {
  const sp = entities.getSpan(spanId)
  if (!sp || sp.endIsNow) return
  const start = entities.getInstant(sp.startInstantId)
  const end = entities.getInstant(sp.endInstantId)
  // Typing a length moves its end: not a sunrise, sunset or clock change.
  if (!start || !end || isFixedTime(end)) return
  const dir = end.tsEpochMs >= start.tsEpochMs ? 1 : -1
  setInstantTime(end.id, start.tsEpochMs + dir * Math.max(0, ms))
  if (v().viewFocusMode === 'span' && v().focusedSpanId === spanId) focusSpan(spanId)
})

/**
 * Types the length of the span being moved (its move bar's clock; owner 2026-12-01): its end goes
 * that far from its start, as setSpanLength does, and the move goes on with the end riding at its
 * new distance. Whatever else is chained keeps its place in the move.
 */
export const setMovingSpanLength = undoable('Span length', function setMovingSpanLength(ms: number) {
  const mm = v().moveMode
  const sp = mm?.spanId ? entities.getSpan(mm.spanId) : undefined
  if (!mm || !sp || !mm.riders) return
  setSpanLength(sp.id, ms)
  const lead = entities.getInstant(mm.instantId)
  const end = entities.getInstant(sp.endInstantId)
  if (!lead || !end) return
  view.setMoveMode({ ...mm, riders: { ...mm.riders, [end.id]: end.tsEpochMs - lead.tsEpochMs } })
})

/**
 * Moving a span, typed as a clock time (the clocks right of its start's and end's chips): its
 * start there (the whole move goes there, every length kept), or its end there (its length, from
 * where its start now is). The move goes on either way.
 */
export function setMovingSpanEnd(which: 'start' | 'end', hours24: number, minutes: number, seconds: number, dayTs: number) {
  const mm = v().moveMode
  if (!mm?.spanId) return
  const ts = atClockTimeOnDay(dayTs, hours24, minutes, seconds)
  if (which === 'start') {
    engine.beginTransition()
    view.setTimeCenter(ts)
    return
  }
  setMovingSpanLength(Math.max(0, ts - viewTargetCenter()))
}

export function activateSpan(id: string) {
  const s = v()
  if (s.viewFocusMode === 'span' && s.focusedSpanId === id) view.editSpan(id)
  else focusSpan(id)
}

// ---------------------------------------------------------------------------
// Time entry

/** Applies an "±hh:mm:ss" offset relative to Now or the selected instant. */
export function applyDurationInput(text: string, reference: 'now' | 'selected'): boolean {
  let delta: number
  try {
    delta = parseDurationInput(text)
  } catch {
    return false
  }
  const base = reference === 'now' ? frame().now : entities.getInstant(v().currentSelectedInstantId)?.tsEpochMs
  if (typeof base !== 'number') return false
  landCursorAt(base + delta)
  return true
}

/** Moves the cursor to a wall-clock time on a day (`dayTs`: any time that day; default the cursor's). */
export function applyClockInput(hour12: number, minutes: number, seconds: number, pm: boolean, dayTs = frame().center) {
  landCursorAt(atClockTimeOnDay(dayTs, to24h(hour12, pm), minutes, seconds))
}

/** Moves the cursor `offsetMs` from Now or the selected instant (a typed offset of any length). */
export function applyOffset(offsetMs: number, reference: 'now' | 'selected'): boolean {
  const base = reference === 'now' ? frame().now : entities.getInstant(v().currentSelectedInstantId)?.tsEpochMs
  if (typeof base !== 'number') return false
  landCursorAt(base + offsetMs)
  return true
}

/** Sends the cursor to a typed time, landing on an instant only if one is exactly there. */
function landCursorAt(ts: number) {
  const hit = v().moveMode ? null : exactHit(ts, false)
  if (hit) focusInstant(hit.id)
  else focusCursorAt(ts)
}

// ---------------------------------------------------------------------------
// Alarms

export {
  dismiss as dismissAlarm,
  silence as silenceAlarms,
  clearChime,
} from '../services/AlarmScheduler.ts'

/**
 * Snooze from the app (by ring key): another alarm on the same instant rings `minutes` from now
 * (a warning never past its instant), and the view goes to the instant, where its bell now is.
 * Returns the ring key of the alarm that rings next.
 */
export const snoozeAlarm = (...args: Parameters<typeof snoozeAlarmNow>) => untracked(() => snoozeAlarmNow(...args))
function snoozeAlarmNow(key: string, minutes = snoozeMinutesFor(key)): string | undefined {
  return snoozeAlarmUntil(key, nowTime() + minutes * MINUTE)
}

/**
 * Snoozes an alarm until `at` (a ringing bell dragged later), and goes to its instant. `exact` (a
 * typed length): exactly then, even past the instant (domain/alarms snoozeLanding).
 */
export const snoozeAlarmUntil = (...args: Parameters<typeof snoozeAlarmUntilNow>) => untracked(() => snoozeAlarmUntilNow(...args))
function snoozeAlarmUntilNow(key: string, at: number, exact = false): string | undefined {
  const next = snoozeUntil(key, at, exact)
  if (next) {
    const { instantId, alarmId } = parseRingKey(next)
    revealInstant(instantId)
    // Zoomed out, if need be, until where it rings now and Now both show.
    const inst = entities.getInstant(instantId)
    const alarm = inst?.alarms?.find(a => a.id === alarmId)
    if (inst && alarm) revealTimes([nowTime(), inst.tsEpochMs - alarm.offsetMs])
  }
  return next
}

/** Where snoozing an alarm (by ring key) until `at` would land, for the snooze buttons' labels. */
export function snoozeLandingFor(key: string, at: number, exact = false): SnoozeLanding | null {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  const alarm = findAlarm(inst, alarmId)
  return inst && alarm ? snoozeLanding(inst, alarm, at, getTunables().snoozeJoinSec * SECOND, exact) : null
}

/**
 * Cancels all of an instant's alarms (services/AlarmScheduler; adding one back is a tap). On an
 * occurrence, that day's only, offering "Apply to all future" (which then takes no alarms).
 */
export const cancelAlarms = undoable('Cancel alarms', function cancelAlarms(instantId: string) {
  cancelAlarmsNow(instantId)
  touchOccurrence(instantId)
  if (entities.getInstant(instantId)?.seriesId) cancelledOccurrence = instantId
})

/**
 * A ringing card's "Dismiss all N": the instant's alarms are answered (those still to ring
 * cancelled), as cancelAlarms does, but it is an answer, so not undoable (dismissing never is).
 */
export const dismissAllAlarms = (instantId: string) => untracked(() => cancelAlarms(instantId))

// ---------------------------------------------------------------------------
// Repeating series (TLC-2; domain/series). Occurrences are ordinary instants made a rolling
// window ahead; editing one edits that one (and offers "Apply to all future").

/**
 * The occurrence whose alarms were just cancelled: applying it to all future takes no alarms
 * (the ones that rang stay on it as history, but aren't the rule any more).
 */
let cancelledOccurrence: string | null = null

/** Marks an occurrence as edited on its own (rule changes leave it alone) and offers to apply the edit to all future ones. */
function touchOccurrence(id: string) {
  const inst = entities.getInstant(id)
  // A ✓ holding its repeat's slot (its plan's place) is what happened, not a change to the rule.
  if (!inst?.seriesId || inst.todo?.role === 'done') return
  cancelledOccurrence = null
  if (!inst.seriesEdited) entities.patchInstant(id, () => ({ seriesEdited: true }))
  ui.showSeriesHint(id)
}

/** touchOccurrence for one just moved. After done, its time is no rule: the ones after it follow, with nothing to apply. */
function movedOccurrence(id: string) {
  const inst = entities.getInstant(id)
  const series = inst?.seriesId ? entities.getGroup(inst.seriesId) : undefined
  if (!inst || !series || !nextAfterDone(series)) { touchOccurrence(id); return }
  if (inst.todo?.role !== 'done') {
    if (!inst.seriesEdited) entities.patchInstant(id, () => ({ seriesEdited: true }))
    if (!movesAlone(series) && firstOpen((useEntities.getState().todos ?? []).filter(t => t.seriesId === series.id))?.id === inst.todo?.id) ui.showSeriesHint(id)
  }
  orderKeys(series.id)
}

/**
 * Makes the occurrences due within the horizon (14 days, as far as the Android app gets alarms
 * ahead): called on start, hourly and when series change. Further ahead they are only computed,
 * for the timeline (components/timeline/timelineInstants).
 */
export function syncSeries() {
  const now = Date.now()
  const { groups } = useEntities.getState()
  if (!groups || groups.length === 0) return
  // Repairs data from a bug that made a second copy of occurrences (one per series and date).
  const dupes = duplicateOccurrences(storedInstants(useEntities.getState().instants))
  if (dupes.length > 0) { for (const id of dupes) { dismissInstant(id); view.forgetInstant(id) } entities.deleteInstants(dupes) }
  // Repairs a repeating todo whose emoji missed its template (tagged while plain and made a todo
  // after, or a tagged todo's plan repeated before its emoji was passed on): its todos' emoji is its own.
  for (const g of groups) {
    if (g.kind !== 'series' || !g.todo) continue
    const tag = g.todo.tag ?? g.tag ?? (useEntities.getState().todos ?? []).find(t => t.seriesId === g.id && t.tag)?.tag
    if (tag && (g.tag || g.todo.tag !== tag || (useEntities.getState().todos ?? []).some(t => t.seriesId === g.id && t.tag !== tag))) tagSeries(g, tag)
  }
  const { instants } = useEntities.getState()
  const made = planOccurrences(useEntities.getState().groups ?? groups, instants, now, now + OCCURRENCE_HORIZON_MS, { instant: newInstantId, alarm: newAlarmId })
  // A repeating todo's occurrences each get a todo record of their own.
  const withTodos = todoOccurrences(made, groups, newTodoId, now)
  entities.addTodos(withTodos.todos)
  entities.addInstants(withTodos.instants)
}

/**
 * After a series' rule changed: its untouched occurrences ahead take the new time, name and
 * alarms in place (keeping their ids, so a selected one stays selected); those the rule no longer
 * has, or whose new time has passed, go; then any new dates are made.
 */
function refreshSeries(seriesId: string) {
  const series = entities.getGroup(seriesId)
  if (!series) return
  const now = Date.now()
  const gone: string[] = []
  // A held virtual occurrence of it is out of date: let it go (the timeline computes it afresh).
  gone.push(...useEntities.getState().instants.filter(i => i.virtual && i.seriesId === seriesId).map(i => i.id))
  for (const inst of remakeable(series, storedInstants(useEntities.getState().instants), now)) {
    const next = refreshOccurrence(series, inst, now, newAlarmId)
    // `alarms` explicitly: a rule with none clears them (the patch merges).
    if (next) entities.patchInstant(inst.id, () => ({ ...next, alarms: next.alarms }))
    else gone.push(inst.id)
  }
  for (const id of gone) { dismissInstant(id); view.forgetInstant(id) }
  entities.deleteInstants(gone)
  syncSeries()
}

/**
 * A repeat that took effect at an instant in the past (`from`, its time) fills in the occurrences
 * it would have had since (domain/series backfillOccurrences; owner 2026-12-11), up to now or to
 * its first occurrence after `from` that wasn't filled in (made ahead of its time: real history).
 * Filled-in ones there that nothing was done to are made again, so a rule picked step by step
 * (every 15 min, then 20) leaves only the last one's. `keep`: the occurrence the rule was changed from.
 */
function fillPast(seriesId: string, from: number, keep?: string) {
  const series = entities.getGroup(seriesId)
  const now = Date.now()
  if (!series || !(from < now)) return
  const { instants, spans } = useEntities.getState()
  const stored = storedInstants(instants)
  const spanEnds = new Set(spans.flatMap(sp => [sp.startInstantId, sp.endInstantId]))
  const upto = Math.min(now, ...stored.filter(i => i.seriesId === seriesId && i.id !== keep && !i.filled && i.tsEpochMs > from).map(i => i.tsEpochMs - 1))
  const stale = staleFills(seriesId, stored, from, upto, spanEnds, keep)
  if (stale.length > 0) { for (const id of stale) view.forgetInstant(id); entities.deleteInstants(stale) }
  entities.addInstants(backfillOccurrences(series, from, upto, storedInstants(useEntities.getState().instants), { instant: newInstantId, alarm: newAlarmId }))
}

/**
 * The app's current zone (the timeline's) changed, by arrival or picked (services/zoneWatch):
 * repeats on "wherever I am" are planned again, their untouched occurrences ahead moving to the
 * same wall-clock time in the new zone.
 * Repeats fixed to a zone (the default: the zone they were made in) keep their moments.
 */
export function refreshLocalSeries() {
  for (const s of useEntities.getState().groups ?? []) if (s.zone === LOCAL_ZONE) refreshSeries(s.id)
}

/**
 * Makes a virtual instant real (stored), keeping its id, so a selection or focus on it carries
 * over. Changes do this by themselves (store/entities); this is for the rest. Returns the id, or
 * undefined when it names nothing.
 */
export const materializeOccurrence = undoable('Save occurrence', function materializeOccurrence(id: string): string | undefined {
  const held = entities.getInstant(id)
  if (held) { if (held.virtual) entities.patchInstant(id, () => ({})); return id }
  const sun = parseSunVirtualId(id)
  if (sun) return materializeSunEvent(id, sun.event, sun.ts)
  const shiftTs = parseDstVirtualId(id)
  if (shiftTs !== null) {
    const shift = dstShifts(shiftTs - MINUTE, shiftTs + MINUTE).find(s => s.ts === shiftTs)
    if (!shift) return
    entities.addInstants([{ id, tsEpochMs: shiftTs, ownName: describeShift(shift), favorite: false }])
    return id
  }
  const season = parseSeasonVirtualId(id)
  if (season) {
    entities.addInstants([{ id, tsEpochMs: season.ts, ownName: seasonName(season.kind, useSettings.getState().skyLocation?.lat), favorite: false }])
    return id
  }
  const v = parseVirtualId(id)
  if (!v) return
  const series = entities.getGroup(v.seriesId)
  // After done, the ones past the next are forecasts: one is made when the last is done, or it is changed (placeForecast).
  if (!series || nextAfterDone(series)) return
  const have = storedInstants(useEntities.getState().instants).find(i => i.seriesId === series.id && i.occurrence === v.date)
  if (have) return have.id
  const made = todoOccurrences([newOccurrence(series, v.date, { instant: () => id, alarm: newAlarmId })], [series], newTodoId, Date.now())
  entities.addTodos(made.todos)
  entities.addInstants(made.instants)
  return id
})

/**
 * A computed sunrise or sunset, stored: an instant named for it that remembers it is one (`sun`,
 * at the location in Settings), so its alarms ring relative to it and repeating it follows each
 * day's sun.
 */
function materializeSunEvent(id: string, event: SunEvent, ts: number): string | undefined {
  const loc = useSettings.getState().skyLocation
  if (!loc) return
  const have = storedInstants(useEntities.getState().instants).find(i => i.sun?.event === event && i.tsEpochMs === ts && isAtSun(i))
  if (have) return have.id
  // Only the sky's place's own sunrise or sunset: an id computed for a place since left names a
  // time that isn't one here.
  const sun = { event, lat: loc.lat, lon: loc.lon, ...(loc.name ? { place: loc.name } : {}) }
  if (!isAtSun({ tsEpochMs: ts, sun })) return
  entities.addInstants([{ id, tsEpochMs: ts, ownName: sunEventName(event), favorite: false, sun }])
  return id
}

/**
 * Repeats an instant (it becomes its series' first occurrence), or, on an occurrence, changes
 * how its series repeats from now on.
 */
export const repeatInstant = undoable('Repeat', function repeatInstant(id: string, repeat: Repeat, opts: { time?: string } = {}) {
  const inst = entities.getInstant(id)
  if (!inst) return
  if (inst.seriesId && entities.getGroup(inst.seriesId)) {
    let series = entities.getGroup(inst.seriesId)!
    const zone = seriesZone(series)
    const toMinutes = isMinutesRepeat(repeat)
    // Another interval, with earlier ones still ahead: they keep the old one, this and later take it (the series splits here).
    if (toMinutes && isMinutesRepeat(series.repeat) && series.repeat.every !== repeat.every && inst.occurrence && occursAheadBefore(series, inst.occurrence, Date.now())) {
      const [old, rest] = splitSeries(series, inst.occurrence, {}, undefined, inst.tsEpochMs)
      joinSeries(series.id, inst.occurrence, rest.id)
      entities.putGroup(old)
      series = rest
    }
    const shapeChanges = toMinutes !== isMinutesRepeat(series.repeat)
    // Switched between days and minutes: it runs from this occurrence at its time (so this one
    // stays one), and its key takes the new shape. Sun times are daily: minutes run on the clock.
    const time = opts.time ?? (shapeChanges ? clockKey(inst.tsEpochMs, zone) : series.time)
    const asked: SeriesRecord = { ...series, ...(shapeChanges ? { from: dateKey(inst.tsEpochMs, zone) } : {}), repeat, time }
    if (toMinutes) delete asked.sun
    // On the calendar nothing is counted by what was done.
    if (asked.todo?.gaps && !takesGaps(repeat)) { const { gaps: _g, ...todo } = asked.todo; void _g; asked.todo = todo }
    const { series: next, ts } = fitToOccurrence(series, asked, inst.tsEpochMs)
    // Made more often than hourly with no sound of its own: it chimes (owner 2026-12-10).
    if (isFrequent(repeat) && !isFrequent(series.repeat) && !series.sound) next.sound = useSettings.getState().alarmRings.frequentSound
    const saved = recountEnds(next)
    // Before the series is saved, which makes its occurrences at once (services/seriesSync): this
    // one must have its place by then.
    keepOccurrence(id, saved, ts, toMinutes || shapeChanges)
    entities.putGroup(saved)
    refreshSeries(series.id)
    // Changed from an occurrence gone by: the new rule fills in from it.
    fillPast(series.id, inst.tsEpochMs, id)
    return
  }
  // The instant is the first occurrence before the series exists: saving the series makes its
  // occurrences at once (services/seriesSync), and this date must already be taken.
  const made = seriesFromInstant(inst, repeat)
  // A todo's `at` repeated: a repeating todo (each occurrence a todo of its own, with its length).
  const todo = inst.todo?.role === 'at' ? entities.getTodo(inst.todo.id) : undefined
  const series: SeriesRecord = todo
    // Its emoji is the template's (each todo made takes it), never the series' own.
    ? { ...(({ tag: _t, ...r }) => { void _t; return r })(made), todo: { ...(todo.durationMs ? { durationMs: todo.durationMs } : {}), ...(todo.tag ? { tag: todo.tag } : {}) }, ...(todo.collectionId ? { collectionId: todo.collectionId } : {}) }
    : made
  if (opts.time) series.time = opts.time
  if (isMinutesRepeat(repeat)) delete series.sun
  // More often than hourly, with alarms that have no sound of their own: they chime (an alarm set to Tone 3 keeps it).
  if (isFrequent(repeat) && !series.sound) {
    const sound = useSettings.getState().alarmRings.frequentSound
    series.sound = sound
    if (inst.alarms?.length) entities.patchInstant(id, i => ({ alarms: (i.alarms ?? []).map(a => (a.sound || a.answered ? a : { ...a, sound })) }))
  }
  const occurrence = occurrenceKeyOf(series, inst.tsEpochMs)
  entities.patchInstant(id, () => ({ seriesId: series.id, occurrence, seriesEdited: false }))
  if (todo) entities.patchTodo(todo.id, { seriesId: series.id, occurrence })
  entities.putGroup(series)
  syncSeries()
  fillPast(series.id, inst.tsEpochMs, id)
})

/**
 * Repeat > Once on an occurrence: the series stops after it (later occurrences go). If nothing
 * else was ever made by it, this is a plain instant again and the series is gone.
 */
export const stopRepeating = undoable('Stop repeating', function stopRepeating(id: string) {
  const inst = entities.getInstant(id)
  const series = entities.getGroup(inst?.seriesId)
  if (!inst?.occurrence || !series) return
  const date = inst.occurrence
  entities.putGroup(endAt(series, date))
  for (const i of useEntities.getState().instants) {
    if (i.seriesId === series.id && i.occurrence && i.occurrence > date) deleteInstant(i.id)
  }
  if (useEntities.getState().instants.some(i => i.seriesId === series.id && i.id !== id)) return
  entities.patchInstant(id, () => ({ seriesId: undefined, occurrence: undefined, seriesEdited: undefined, collectionId: series.collectionId }))
  if (inst.todo) entities.patchTodo(inst.todo.id, { seriesId: undefined, occurrence: undefined })
  entities.removeGroup(series.id)
  ui.showSeriesHint(null)
})

/**
 * "Apply to all future": an edited occurrence's name, time of day and alarms (and a repeating
 * todo's length) become the rule from its date on, and
 * moved to another date (past midnight too), so do the later ones, as many days (domain/series
 * moveSeriesDays; their keys follow). Occurrences before it that are still ahead keep the old rule: the series splits
 * there (the old one ends the day before; this one and later ones join a new series). A block
 * move (move mode, all later ones): `moved`, the later occurrences already moved onto the new rule,
 * re-keyed to it so they stay; `shiftMs`, how far they went, which its end (a moment) goes too, so
 * a repeat of 10 stays 10. Saving a series makes its missing occurrences at once (services/
 * seriesSync), so the occurrences are re-keyed first, and a split saves the old part (ending before
 * this one) before the new one: never a moment where either would remake the other's.
 */
export const applyToFutureOccurrences = undoable('Apply to all future', function applyToFutureOccurrences(id: string, moved: readonly string[] = [], shiftMs: number = 0) {
  const inst = entities.getInstant(id)
  const series = entities.getGroup(inst?.seriesId)
  if (!inst?.occurrence || !series) return
  const rule = ruleFromOccurrence(inst, seriesZone(series))
  // What this one is to be (its choice) isn't the repeat's name.
  if (series.todo?.gaps) rule.ownName = withChoice(rule.ownName, series.todo.gaps, choiceIn(series.ownName, series.todo.gaps)?.choice ?? null)
  // A minutes repeat's time is its beat's or window's start, not this slot's (minutesRule).
  if (isMinutesRepeat(series.repeat)) Object.assign(rule, minutesRule(series, inst))
  if (cancelledOccurrence === id) rule.alarms = []
  cancelledOccurrence = null
  ui.showSeriesHint(null)
  const date = inst.occurrence
  // A repeating todo's occurrence: its length goes to the later ones too (after the series is saved).
  const todo = inst.todo?.role === 'at' ? entities.getTodo(inst.todo.id) : undefined
  const carryLength = () => { if (todo?.seriesId) setTodoLength(todo.id, todo.durationMs ?? null, 'later') }
  const days = daysMoved(series, inst)
  const wasTs = days !== 0 ? occurrenceTs(series, date) : NaN
  const shift = shiftMs !== 0 || !Number.isFinite(wasTs) ? shiftMs : inst.tsEpochMs - wasTs
  const shiftEnd = (x: SeriesRecord): SeriesRecord => {
    const y = shift !== 0 && x.untilTs !== undefined ? { ...x, untilTs: x.untilTs + shift } : x
    if (days === 0) return y
    // What Ends counted from: the one moved, or one that stays where it is (then the end it made is kept, moved along).
    const ends = y.endsBy?.since === wasTs ? { ...y, endsBy: { ...y.endsBy, since: inst.tsEpochMs, ...(y.endsBy.until ? { until: addDaysToKey(y.endsBy.until, days) } : {}) } } : fixEnds(y)
    return moveSeriesDays(ends, date, days)
  }
  const rekey = (next: SeriesRecord) => {
    if (isMinutesRepeat(series.repeat)) { for (const k of [id, ...moved]) rekeyOccurrence(k, next); return }
    if (days !== 0) shiftOccurrenceKeys(series.id, next, date, days, new Set([id, ...moved]))
  }
  if (!occursAheadBefore(series, date, Date.now())) {
    const next: SeriesRecord = shiftEnd({ ...series, ...rule })
    rekey(next)
    entities.patchInstant(id, () => ({ seriesEdited: false }))
    entities.putGroup(next)
    refreshSeries(series.id)
    carryLength()
    return
  }
  const [old, split] = splitSeries(series, date, rule, undefined, inst.tsEpochMs)
  const next = shiftEnd(split)
  // Occurrences move to the new series (on its keys) before it is saved, and the old part is saved
  // first: these dates must already be taken, and the old one ended, when either is planned.
  joinSeries(series.id, date, next.id)
  entities.patchInstant(id, () => ({ seriesEdited: false }))
  rekey(next)
  entities.putGroup(old)
  entities.putGroup(next)
  refreshSeries(next.id)
  carryLength()
})

/** Pauses a series (its untouched occurrences ahead go; none are made) or runs it again. */
export const setSeriesPaused = undoable((_id: string, paused: boolean) => (paused ? 'Pause series' : 'Resume series'), function setSeriesPaused(seriesId: string, paused: boolean) {
  const series = entities.getGroup(seriesId)
  if (!series) return
  entities.putGroup({ ...series, paused })
  if (paused) refreshSeries(seriesId)
  else syncSeries()
})

/**
 * Deletes an occurrence on its own (its date is skipped), or it and all later ones (the series
 * ends the day before; earlier occurrences stay as history).
 */
export const deleteOccurrences = undoable((_id: string, which: 'this' | 'later') => (which === 'later' ? 'Delete this and later' : 'Delete occurrence'), function deleteOccurrences(id: string, which: 'this' | 'later') {
  const inst = entities.getInstant(id)
  const series = entities.getGroup(inst?.seriesId)
  // After done, one ahead is skipped rather than gone: the next is counted from when it would have been.
  if (inst && which === 'this' && canSkip(inst)) { skipOccurrence(id); return }
  if (!inst?.occurrence || !series || which === 'this') { deleteInstant(id); return }
  const date = inst.occurrence
  entities.putGroup(endBefore(series, date))
  for (const i of useEntities.getState().instants) {
    if (i.seriesId === series.id && i.occurrence && i.occurrence >= date) deleteInstant(i.id)
  }
  // From its first one: nothing of it is left, so the repeat itself goes (no row in the Alarms tab).
  if (!useEntities.getState().instants.some(i => i.seriesId === series.id)) entities.removeGroup(series.id)
})

/**
 * The Alarm button (TLC-3): an alarm at a wall-clock time, with warnings before it (and at the
 * time itself unless `onTime` is false), once (an instant at `at`) or repeating (a series from today). Remembered as a recent alarm. Goes to it.
 * Returns the instant (the first occurrence of a series).
 */
export const setAlarm = undoable('Set alarm', function setAlarm(a: {
  time: string; at: number; repeat: Repeat | null; from?: string; warnings: number[]; label: string; onTime?: boolean; sun?: SunEvent; sound?: AlarmSound; todo?: { durationMs?: number }; zone?: string
  /** How a repeat ends (the Ends options), counted from its first one (`at`). */
  ends?: RepeatEnds
  /** Remembered with a recent alarm: it started now. */
  startsNow?: true
}): string | undefined {
  const offsets = pickerOffsets(a.warnings, a.onTime !== false)
  if (offsets.length === 0) return
  void primeNotifications()
  quick.rememberAlarm({
    time: a.time, repeat: a.repeat, warnings: a.warnings, label: a.label, ...(a.onTime === false ? { onTime: false } : {}), ...(a.sun ? { sun: a.sun } : {}), ...(a.sound ? { sound: a.sound } : {}), ...(a.todo ? { todo: a.todo } : {}),
    ...(a.repeat && a.ends && relativeEnds(a.ends) ? { ends: relativeEnds(a.ends)! } : {}), ...(a.repeat && a.startsNow ? { startsNow: true as const } : {}),
  })
  const sound = a.sound ? { sound: a.sound } : {}
  // At sunrise or sunset (the location in Settings): it follows the sun, and is named for it unless named.
  const loc = useSettings.getState().skyLocation
  const sun = a.sun && loc ? { event: a.sun, lat: loc.lat, lon: loc.lon, ...(loc.name ? { place: loc.name } : {}) } : undefined
  const label = a.label || (sun ? sunEventName(sun.event) : '')
  if (!a.repeat) {
    const id = entities.createInstant(a.at, label)
    // A todo (the picker's Todo switch): the instant is its `at`.
    const todo = a.todo ? makeTodo({ label, durationMs: a.todo.durationMs }, newTodoId(), nowTime(), nextOrder(useEntities.getState().todos ?? [])) : null
    if (todo) entities.putTodo(todo)
    entities.patchInstant(id, () => ({ alarms: offsets.map(offsetMs => ({ id: newAlarmId(), offsetMs, ...sound })), ...(sun ? { sun } : {}), ...(todo ? { todo: { id: todo.id, role: 'at' as const } } : {}) }))
    revealInstant(id)
    return id
  }
  const made: SeriesRecord = {
    id: newGroupId(), kind: 'series', ownName: label, time: a.time, repeat: a.repeat, alarms: offsets, zone: a.zone ?? displayZone(), from: a.from ?? dateKey(Date.now(), seriesZone({ zone: a.zone ?? displayZone() })), ...(sun ? { sun } : {}), ...sound,
    ...(a.todo ? { todo: a.todo.durationMs ? { durationMs: a.todo.durationMs } : {} } : {}),
  }
  // Sun times are daily: a repeat every N minutes or hours runs on the clock.
  if (isMinutesRepeat(made.repeat)) delete made.sun
  const series = a.ends && hasEnds(a.ends) ? withEnds(made, a.ends, a.at) : made
  entities.putGroup(series)
  syncSeries()
  const first = useEntities.getState().instants
    .filter(i => i.seriesId === series.id && i.tsEpochMs > Date.now())
    .sort((x, y) => x.tsEpochMs - y.tsEpochMs)[0]
  if (first) revealInstant(first.id)
  return first?.id
})

/**
 * Edits a series from the Alarms tab: its name, time of day, repeat and alarms. Its untouched
 * occurrences ahead take the change in place (refreshSeries); ones changed on their own keep
 * theirs.
 */
export const updateSeries = undoable('Edit series', function updateSeries(seriesId: string, patch: Partial<Pick<SeriesRecord, 'ownName' | 'time' | 'repeat' | 'alarms' | 'sun' | 'sound' | 'todo' | 'zone'>>) {
  const series = entities.getGroup(seriesId)
  if (!series) return
  const next = { ...series, ...patch }
  if ('todo' in patch && !patch.todo) delete next.todo
  if (next.todo?.gaps && !takesGaps(next.repeat)) { const { gaps: _g, ...todo } = next.todo; void _g; next.todo = todo }
  entities.putGroup(recountEnds(next))
  refreshSeries(seriesId)
  // Made a repeating todo: its occurrences ahead that have no todo yet get one.
  if (next.todo) {
    const now = Date.now()
    const plain = storedInstants(useEntities.getState().instants).filter(i => i.seriesId === seriesId && !i.todo && i.tsEpochMs > now)
    const made = todoOccurrences(plain, [next], newTodoId, now)
    entities.addTodos(made.todos)
    for (const i of made.instants) if (i.todo) entities.setInstantTodo(i.id, i.todo)
  }
})

/**
 * Whose clock a series' time is on (#9): a zone (fixed) or LOCAL_ZONE (wherever the phone is). Its
 * time of day stays ("07:00"); its untouched occurrences ahead move to it.
 */
export const setSeriesZone = undoable('Repeat time zone', function setSeriesZone(seriesId: string, zone: string) {
  const series = entities.getGroup(seriesId)
  if (!series || series.zone === zone) return
  entities.putGroup(recountEnds({ ...series, zone }))
  refreshSeries(seriesId)
})

/** Ends a series now: its occurrences ahead go (those that passed stay as history). */
export const endSeries = undoable('End series', function endSeries(seriesId: string) {
  const series = entities.getGroup(seriesId)
  if (!series) return
  const next = useEntities.getState().instants
    .filter(i => i.seriesId === seriesId && i.occurrence && i.tsEpochMs > Date.now())
    .sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
  if (next) deleteOccurrences(next.id, 'later')
  else if (isMinutesRepeat(series.repeat)) entities.putGroup(fixEnds({ ...series, untilTs: Math.min(series.untilTs ?? Infinity, Date.now()) }))
  else entities.putGroup(fixEnds({ ...series, until: dateKey(Date.now(), seriesZone(series)) }))
})

/**
 * Sets how a series ends (the Ends options, any together: Occurrences, Duration, Until; none to
 * run on), Occurrences and Duration counted from `since` (the occurrence the picker is on; else
 * what they counted from before, else now). Only the rule changes: occurrences past the new end
 * go, and ones it lets back in are made.
 */
export const setSeriesEnds = undoable('Repeat ends', function setSeriesEnds(seriesId: string, ends: RepeatEnds, since?: number) {
  const series = entities.getGroup(seriesId)
  if (!series) return
  const from = since ?? series.endsBy?.since ?? Date.now()
  // Counted from done, those before the one it counts from aren't among its Occurrences.
  const kept = series.endsBy?.count !== undefined && series.endsBy.since === from ? series.endsBy.before : undefined
  entities.putGroup(withEnds(series, ends, from, kept ?? (nextAfterDone(series) ? madeBefore(series, storedInstants(useEntities.getState().instants), from) : 0)))
  refreshSeries(seriesId)
  // Over, and now it runs on: its next one is made.
  const next = entities.getGroup(seriesId)
  if (!next || !nextAfterDone(next)) return
  const c = chain(next)
  const last = c?.head.todo
  if (c && last && c.left > 0 && last.role === 'done' && entities.getTodo(last.id)?.status === 'done') makeNextAfterDone(last.id, entryEnd(c.head.id, c.head.tsEpochMs))
})

// --- Occurrence keys: dates, or a minutes repeat's slots ---------------------------------------

/** The key an occurrence at `ts` has in `series`: its date, or for a repeat every N minutes or hours its slot. */
const occurrenceKeyOf = (series: SeriesRecord, ts: number) => (isMinutesRepeat(series.repeat) ? slotKey(ts, seriesZone(series)) : dateKey(ts, seriesZone(series)))

/** A split series' occurrences from `date` (a key) on, and their todos, join the new part. */
function joinSeries(seriesId: string, date: string, nextId: string) {
  for (const i of storedInstants(useEntities.getState().instants)) {
    if (i.seriesId === seriesId && i.occurrence && i.occurrence >= date) entities.patchInstant(i.id, () => ({ seriesId: nextId }))
  }
  for (const t of useEntities.getState().todos ?? []) {
    if (t.seriesId === seriesId && t.occurrence && t.occurrence >= date) entities.patchTodo(t.id, { seriesId: nextId })
  }
}

/** An occurrence's key after its series' rule changed shape (days ↔ minutes) or its beat moved. */
function rekeyOccurrence(id: string, series: SeriesRecord) {
  const inst = entities.getInstant(id)
  if (!inst) return
  const occurrence = occurrenceKeyOf(series, inst.tsEpochMs)
  if (inst.occurrence === occurrence) return
  entities.patchInstant(id, () => ({ occurrence }))
  if (inst.todo) entities.patchTodo(inst.todo.id, { occurrence })
}

/**
 * The keys (dates) of a series' occurrences from `date` on after it moved `n` days: those moved with
 * it take the date they are on, the rest (changed on their own) and the todos keep their place, `n`
 * days on. `next`: the series they are in by now (itself, or the one split off).
 */
function shiftOccurrenceKeys(seriesId: string, next: SeriesRecord, date: string, n: number, moved: ReadonlySet<string>) {
  const todosDone = new Set<string>()
  for (const i of storedInstants(useEntities.getState().instants)) {
    if (i.seriesId !== next.id || !i.occurrence || i.occurrence < date) continue
    const occurrence = moved.has(i.id) ? occurrenceKeyOf(next, i.tsEpochMs) : addDaysToKey(i.occurrence, n)
    entities.patchInstant(i.id, () => ({ occurrence }))
    if (i.todo && !todosDone.has(i.todo.id)) { todosDone.add(i.todo.id); entities.patchTodo(i.todo.id, { occurrence }) }
  }
  for (const t of useEntities.getState().todos ?? []) {
    if (t.seriesId === seriesId && t.occurrence && t.occurrence >= date && !todosDone.has(t.id)) entities.patchTodo(t.id, { occurrence: addDaysToKey(t.occurrence, n) })
  }
}

/** A series that ends with occurrence `key` (inclusive). */
function endAt(series: SeriesRecord, key: string): SeriesRecord {
  if (!isSlotKey(key)) return fixEnds({ ...series, until: series.until && series.until < key ? series.until : key })
  const ts = occurrenceTs(series, key)
  return Number.isFinite(ts) ? fixEnds({ ...series, untilTs: Math.min(series.untilTs ?? Infinity, ts) }) : series
}

/** A series that ends just before occurrence `key`: the day before, or a moment before a slot. */
function endBefore(series: SeriesRecord, key: string): SeriesRecord {
  if (isSlotKey(key)) {
    const ts = occurrenceTs(series, key)
    return Number.isFinite(ts) ? fixEnds({ ...series, untilTs: Math.min(series.untilTs ?? Infinity, ts - 1) }) : series
  }
  const prev = dateKey(occurrenceTs(series, key) - DAY, seriesZone(series))
  return fixEnds({ ...series, until: series.until && series.until < prev ? series.until : prev })
}

/**
 * A minutes repeat's rule changed on an occurrence at `was` (another interval, quiet hours): its beat
 * runs through that occurrence, so the next one is one interval after it (every 3 hours made every 6 on
 * the 9:00 one: 3:00, never 12:00), and `ts` is where the occurrence goes: where it is, or, still ahead
 * and now in quiet hours, when they end. The beat starts as far back as it can, for earlier ones still
 * ahead; when some of those are from before the last quiet hours, the beat stays as it was for them
 * and this one goes to the nearest time on it.
 */
function fitToOccurrence(old: SeriesRecord, next: SeriesRecord, was: number): { series: SeriesRecord; ts: number } {
  const r = next.repeat
  if (!isMinutesRepeat(r)) return { series: next, ts: was }
  const zone = seriesZone(next)
  const now = Date.now()
  const ts = was > now ? holdQuiet(r, was, zone) : was
  if (Number.isFinite(occurrenceTs(next, slotKey(ts, zone)))) return { series: next, ts }
  const first = beatStart(r, Math.floor(ts / MINUTE) * MINUTE, firstSlotTs(old), zone)
  const earlier = isMinutesRepeat(old.repeat) && first > now && !occurrencesBetween(old, now, first - 1, 1).next().done
  if (!earlier) return { series: { ...next, time: clockKey(first, zone), from: dateKey(first, zone) }, ts }
  const step = Math.max(r.every * MINUTE, DAY)
  const near = [...occurrencesBetween(next, Math.max(now, ts - step), ts + step)].sort((a, b) => Math.abs(a.ts - ts) - Math.abs(b.ts - ts))[0]
  return { series: next, ts: near?.ts ?? ts }
}

/** The occurrence kept in its series by keepOccurrence though its rule leaves it out: back in it once a rule takes it again. */
let keptAside: string | null = null

/**
 * The occurrence a series' rule is being changed on never goes with the change (it is what the picker is
 * open on): it takes its place in `series` (`ts`, its key), another occurrence nothing was done to giving
 * way; when the rule leaves it out (its day unticked), it stays where it is as one changed on its own.
 */
function keepOccurrence(id: string, series: SeriesRecord, ts: number, rekey: boolean) {
  const inst = entities.getInstant(id)
  if (!inst) return
  const now = Date.now()
  const occurrence = rekey ? occurrenceKeyOf(series, ts) : inst.occurrence
  const same = useEntities.getState().instants.filter(i => i.id !== id && i.seriesId === series.id && i.occurrence === occurrence)
  const spare = new Set(remakeable(series, same, now).filter(i => !i.todo || openTodoOf(i)).map(i => i.id))
  const taken = same.some(i => !spare.has(i.id))
  const out = ts > now && (taken || !occurrence || !occursOn(series, occurrence))
  if (!out && spare.size > 0) {
    const todos = same.flatMap(i => (i.todo ? [i.todo.id] : []))
    for (const k of spare) { dismissInstant(k); view.forgetInstant(k) }
    entities.deleteInstants([...spare])
    for (const k of todos) entities.removeTodo(k)
  }
  const back = keptAside === id && !out
  keptAside = out ? id : keptAside === id ? null : keptAside
  entities.patchInstant(id, () => ({
    ...(!out && ts !== inst.tsEpochMs ? { tsEpochMs: ts } : {}),
    ...(taken ? {} : { occurrence }),
    ...(out ? { seriesEdited: true } : back ? { seriesEdited: false } : {}),
  }))
  if (inst.todo && !taken) entities.patchTodo(inst.todo.id, { occurrence })
}

/** "Apply to all future" on a minutes repeat's occurrence: its beat restarts there (moved, the beat moves with it; its quiet hours stay). */
function minutesRule(series: SeriesRecord, inst: InstantRecord): Partial<SeriesRecord> {
  const zone = seriesZone(series)
  return { time: clockKey(inst.tsEpochMs, zone), from: dateKey(inst.tsEpochMs, zone) }
}

/** How long an alarm's Snooze is, minutes (by ring key): its repeating todo's own, else the usual. */
export function snoozeMinutesFor(key: string): number {
  const todo = openTodoOf(entities.getInstant(parseRingKey(key).instantId))
  return snoozeMinOf(entities.getGroup(todo?.seriesId))
}

/** What a ringing alarm's card offers (by ring key). */
export function ringingChoicesFor(key: string): RingingChoices | null {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  const alarm = findAlarm(inst, alarmId)
  return inst && alarm ? ringingChoices(inst, alarm, nowTime(), snoozeMinutesFor(key) * MINUTE, getTunables().snoozeJoinSec * SECOND) : null
}

// ---------------------------------------------------------------------------
// Todos (docs/prd_todos.md; domain/todos): a record of a thing to do, and quick ways to make the
// ordinary instants, spans and alarms it ties together. Only ▶ Start starts one counting
// (startTodo): its alarm answered any other way (Silence, unanswered, a chime) leaves it waiting.

/** A todo's instants, in time order. */
const todoInstants = (todoId: string): InstantRecord[] =>
  useEntities.getState().instants.filter(i => i.todo?.id === todoId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)

/** The open todo an instant belongs to, if any. */
export function openTodoOf(inst: InstantRecord | undefined): TodoRecord | undefined {
  const t = inst?.todo ? entities.getTodo(inst.todo.id) : undefined
  return t?.status === 'open' ? t : undefined
}

/** Whether any of an instant's alarms has rung (answered, ringing, or due). */
const hasRung = (inst: InstantRecord, now: number) =>
  (inst.alarms ?? []).some(a => !!a.answered || isAlarmRinging(ringKey(inst.id, a.id)) || !isArmed(inst, a, now))

/** Answers a todo's ringing alarms and takes its chimes' cards away (it is about to be started, moved, done or put back). */
/**
 * A todo closed (done, Won't do, deleted): whatever rings or chimed for any of its instants is
 * answered, its cards go, and its notifications go, in the browser and in the Android app
 * (owner 2026-12-12).
 */
function silenceTodo(todoId: string) {
  const mine = todoInstants(todoId)
  const now = Date.now()
  const from = now - useAlarms.getState().autoDismissMs
  for (const i of mine) {
    // Set to ring late (ringOverdue), and it hasn't yet: as if never set.
    if (rangLate(i) && i.alarms!.every(a => a.answered || isArmed(i, a, now))) unringLate(i.id)
    quietTodoAlarms(i.id)
    // One due that the page hasn't rung yet (just opened, after a Done on its notification): it won't.
    const due = (entities.getInstant(i.id)?.alarms ?? []).filter(a => !a.answered && !isArmed(i, a, now) && ringTime(i, a) >= from).map(a => a.id)
    if (due.length > 0) entities.answerAlarms(i.id, due, 'dismissed')
  }
  clearTodoNotifications(todoId, mine.flatMap(i => (i.alarms ?? []).map(a => ringKey(i.id, a.id))))
}

function quietTodoAlarms(instantId: string) {
  for (const r of useAlarms.getState().ringing) if (r.instantId === instantId) dismiss(ringKey(r.instantId, r.alarmId))
  for (const c of useAlarms.getState().chimes) if (c.instantId === instantId) clearChimeCard(ringKey(c.instantId, c.alarmId))
  clearChimeNotifications(instantId)
}

/** Deletes an instant's alarms still to ring, as if never set (those that rang stay as history). */
function dropArmedAlarms(inst: InstantRecord, now: number) {
  for (const a of inst.alarms ?? []) if (isArmed(inst, a, now)) entities.removeAlarm(inst.id, a.id)
}

/** Stops a todo counting, saving nothing (as unfavoriting does). */
function stopCounting(todoId: string) {
  for (const i of todoInstants(todoId)) if (i.favorite) setFavorite(i.id, false)
  if (entities.getTodo(todoId)?.startedId) entities.patchTodo(todoId, { startedId: undefined })
}

/**
 * Ends the stretch a todo is counting at `endId` (its ⏸ or ✓): the span to Now becomes the saved
 * span to it (the favorite's stop), or, its lane hidden (unfavorited while it counted), a span is
 * saved from where it started. It stops counting.
 */
function endStretch(todoId: string, counting: InstantRecord, endId: string, label: string) {
  // A stopwatch's stop has saved it already.
  const saved = useEntities.getState().spans.some(sp => !sp.endIsNow && sp.startInstantId === counting.id && sp.endInstantId === endId)
  if (entities.nowSpanOf(counting.id)) closeNowSpan(counting.id, endId, label)
  else if (!saved) entities.createSpan(counting.id, endId, label, { visible: true })
  if (entities.getInstant(counting.id)?.favorite) setFavorite(counting.id, false)
  entities.patchTodo(todoId, { startedId: undefined })
}

/**
 * The alarms a todo's new `at` gets: what Settings › Alarms gives a new alarm (its warnings, and
 * the one at its time), without warnings whose time has already gone.
 */
function todoAlarms(ts: number, now: number): AlarmRecord[] {
  const { alarmRings } = useSettings.getState()
  const offsets = pickerOffsets(alarmRings.warnings, alarmRings.onTime)
  return offsets.filter(o => o === 0 || ts - o > now).map(offsetMs => ({ id: newAlarmId(), offsetMs }))
}

/** What a todo is called (domain/names): its name, its habit's, else its `at`'s time; '' when nothing says. */
const todoName = (todo: TodoRecord, at?: InstantRecord): string => namesIn().todo(todo, at).text
/** Its name or its habit's in words, '' when it has neither (a ✓ beside its emoji doesn't repeat the emoji). */
const saidName = (todo: TodoRecord): string => { const n = namesIn().todo(todo); return n.kind === 'emoji' ? '' : n.text }

/** A todo's `at` at `ts`, with its alarms, in its group. Returns its id. */
function createTodoAt(todo: TodoRecord, ts: number): string {
  const id = entities.createInstant(ts, todo.ownName)
  const alarms = todoAlarms(ts, nowTime())
  entities.patchInstant(id, () => ({
    todo: { id: todo.id, role: 'at' as const }, ...(alarms.length > 0 ? { alarms } : {}), ...(todo.collectionId ? { collectionId: todo.collectionId } : {}),
  }))
  void primeNotifications() // the first todo with a time asks for notification permission
  return id
}

/**
 * The Todos tab's Add box and the capture box (N): a name, and maybe a time, a day, a length and
 * a repeat ("laundry 4p 20m", "feed cats 7a daily"; domain/todos parseTodoInput). A time
 * schedules it straight away; a repeat makes a repeating todo (a series marked as todos). Capture
 * never interrupts: nothing else changes (no selection, the view stays put). Returns the todo's id.
 */
export const addTodo = undoable('New todo', function addTodo(text: string): string | undefined {
  const input = parseTodoInput(text)
  if (!input.label.trim()) return
  const now = nowTime()
  const first = windowFirst(input.repeat, todoInputAt(input, now, getTodoTimes()), now)
  return addTodoFrom({ ...input, startClock: first.startClock }, first.at, now)
})

/**
 * Makes one todo: a series when it repeats (and has a time; every N minutes or hours from now
 * without one), else a record and its `at`. A repeat's typed end ("for 4h", "10 times", "until
 * 6p") counts from its first one; one more often than hourly chimes (owner 2026-12-10).
 */
function addTodoFrom(typed: { label: string; durationMs?: number; repeat?: Repeat; ends?: TodoEnds; startClock?: string }, at: number | null, now: number): string | undefined {
  // An emoji first is its tag (docs/prd_habits.md §2.3): "💊 take meds 8a daily".
  const split = splitLeadingTag(typed.label)
  const tag = split.tag
  const input = tag ? { ...typed, label: split.name || typed.label } : typed
  if (tag) entities.touchTag(tag, now)
  if (input.repeat && at !== null) {
    const { alarmRings } = useSettings.getState()
    const zone = displayZone()
    // Every N minutes or hours from now: its beat counts from the first one's day.
    const from = isMinutesRepeat(input.repeat) && !input.startClock ? dateKey(at, zone) : dateKey(now, zone)
    const made: SeriesRecord = {
      // A monthly, yearly or every-N repeat goes from its first date (domain/series anchorRepeat).
      // Within hours of the day typed, its time is when they start (`at` is its first one from now).
      id: newGroupId(), kind: 'series', ownName: input.label, time: input.startClock ?? clockKey(at, zone), zone, repeat: anchorRepeat(input.repeat, dateKey(at, zone)),
      alarms: pickerOffsets(alarmRings.warnings, alarmRings.onTime), from, todo: { ...(input.durationMs ? { durationMs: input.durationMs } : {}), ...(tag ? { tag } : {}) },
      ...(isFrequent(input.repeat) ? { sound: alarmRings.frequentSound } : {}),
    }
    const first = nextOccurrence(made, now)?.ts ?? at
    const series = input.ends ? withEnds(made, todoEnds(input.ends, first), first) : made
    void primeNotifications()
    entities.putGroup(series)
    syncSeries()
    return storedInstants(useEntities.getState().instants)
      .filter(i => i.seriesId === series.id && i.todo)
      .sort((x, y) => x.tsEpochMs - y.tsEpochMs)[0]?.todo?.id
  }
  const todo = makeTodo({ label: input.label, durationMs: input.durationMs, tag }, newTodoId(), now, nextOrder(useEntities.getState().todos ?? []))
  entities.putTodo(todo)
  if (at !== null) createTodoAt(todo, at)
  return todo.id
}

/**
 * Many todos at once (docs/prd_todo_import_widgets.md): the rows the Add box read from a pasted
 * list or from dictation (domain/todoImport readTodoText), as the user left them. A done row
 * ("- [x]") comes in done, with nothing on the timeline. Returns the new todos' ids.
 */
export const addTodoRows = undoable('Add todos', function addTodoRows(rows: readonly ImportRow[]): string[] {
  const now = nowTime()
  const ids: string[] = []
  for (const r of rows) {
    if (!r.label.trim()) continue
    const id = addTodoFrom({ label: r.label.trim(), durationMs: r.durationMs, repeat: r.repeat, ends: r.ends, startClock: r.startClock }, r.done ? null : r.at, now)
    if (!id) continue
    if (r.done) entities.patchTodo(id, { status: 'done', closedAt: now })
    ids.push(id)
  }
  return ids
})

/** Schedule an unscheduled todo (or reschedule one: Later). */
export const scheduleTodo = undoable('Schedule todo', function scheduleTodo(todoId: string, ts: number) {
  const todo = entities.getTodo(todoId)
  if (!todo || todo.status !== 'open') return
  if (todoAt(todoInstants(todoId))) { rescheduleTodo(todoId, ts); return }
  createTodoAt(todo, ts)
})

/**
 * Later: the plan changed, so its `at` moves to `ts` (Snooze is "remind me again"; this is "do
 * it then"). It stops counting (nothing saved), its ringing alarms go quiet, pending snoozes go,
 * and its alarms re-arm at the new time (domain/alarms rearmAfterMove), with one at its time
 * if none is left; the planned block follows.
 */
export const rescheduleTodo = undoable('Move todo', function rescheduleTodo(todoId: string, ts: number) {
  const todo = entities.getTodo(todoId)
  const at = todoAt(todoInstants(todoId))
  if (!todo || todo.status !== 'open') return
  if (!at) { createTodoAt(todo, ts); return }
  stopCounting(todoId)
  quietTodoAlarms(at.id)
  for (const a of entities.getInstant(at.id)?.alarms ?? []) if (a.snoozeOf && !a.answered) entities.removeAlarm(at.id, a.id)
  setInstantTime(at.id, ts)
  // One at its time unless one is left there, ahead or due: moved to a time already gone (a Snooze
  // from the Android notification replayed after it came due), its own unanswered alarm is due,
  // and another would ring beside it, a card each.
  const moved = entities.getInstant(at.id)
  if (moved && !(moved.alarms ?? []).some(a => a.offsetMs === 0 && !a.answered)) entities.addAlarm(at.id)
  // An occurrence moved on its own: the series' rule changes leave it alone.
  if (moved?.seriesId && !moved.seriesEdited) entities.patchInstant(at.id, () => ({ seriesEdited: true }))
  if (v().moveMode?.instantId === at.id) view.setMoveMode(null)
})

/** Takes a todo's `at` out of time: deleted if none of its alarms rang (a plan that never happened isn't history), else kept as `was`. */
function unscheduleAt(at: InstantRecord, now: number) {
  stopCounting(at.todo!.id)
  const rang = hasRung(at, now)
  quietTodoAlarms(at.id)
  if (!rang) {
    // Unlinked first: an occurrence's record stays (deleting its `at` skips the date).
    entities.setInstantTodo(at.id, null)
    deleteInstant(at.id)
    return
  }
  const kept = entities.getInstant(at.id)
  if (kept) dropArmedAlarms(kept, now)
  entities.setInstantTodo(at.id, { id: at.todo!.id, role: 'was' })
}

/** Back to the list: unscheduled again, name kept. */
export const backToList = undoable('Unschedule', function backToList(todoId: string) {
  const at = todoAt(todoInstants(todoId))
  if (at) unscheduleAt(at, nowTime())
})

/**
 * The trash on a scheduled todo's chip deletes its schedule, not the todo: Back to the list (its
 * `at` goes if it never rang, else stays as `was`). Then a toast offers the second step, Delete
 * todo ("Laundry is back on the list · Delete todo").
 */
export const deleteTodoSchedule = undoable('Unschedule', function deleteTodoSchedule(todoId: string) {
  const todo = entities.getTodo(todoId)
  if (!todo || todo.status !== 'open') return
  const at = todoAt(todoInstants(todoId))
  if (!at) return
  const name = todoName(todo, at)
  backToList(todoId)
  ui.showToast(TODO_COPY.backOnList(name), {
    label: TODO_COPY.deleteTodo, danger: true, run: () => deleteTodo(todoId),
  })
})

/**
 * Makes an instant a todo (the ☐ first on a selected chip's strip): a record named for
 * it, the instant its `at` (docs/prd_todos.md). A todo at a time rings (dismissing it starts the
 * count), so one still to come gets an alarm at its time if it has none there; one already past
 * is waiting (in the Todos tab's Now), or counting if it is a favorite. On an occurrence its
 * series becomes a repeating todo (each occurrence ahead its own record), as Repeat on a todo
 * does. A habit it had goes to its todo: a plan only shows it, and counts once done. `name`: an
 * unnamed one opens its name box (the strip's ☐). Returns the todo's id.
 */
export const makeInstantTodo = undoable('Make a todo', function makeInstantTodo(id: string, opts: { name?: boolean } = {}): string | undefined {
  let inst = entities.getInstant(id)
  if (!inst || inst.todo || isFixedTime(inst)) return
  // A held virtual (a repeat's far occurrence) becomes real.
  if (inst.virtual) { entities.patchInstant(id, () => ({})); inst = entities.getInstant(id)! }
  const now = nowTime()
  const series = entities.getGroup(inst.seriesId)
  if (series && !series.todo) updateSeries(series.id, { todo: {} })
  inst = entities.getInstant(id)!
  // The series gave it its own record already (an occurrence ahead).
  let todoId = inst.todo?.id
  if (!todoId) {
    const todo = makeTodo({
      label: inst.ownName ?? '', collectionId: inst.collectionId, tag: inst.tag,
      ...(series && inst.occurrence ? { seriesId: series.id, occurrence: inst.occurrence } : {}),
    }, newTodoId(), now, nextOrder(useEntities.getState().todos ?? []))
    entities.putTodo(todo)
    entities.setInstantTodo(id, { id: todo.id, role: 'at' })
    if (inst.tag) entities.setInstantTag(id, undefined)
    todoId = todo.id
  }
  // An occurrence keeps its series' alarms (the rule's, as every other occurrence).
  const made = entities.getInstant(id)!
  if (!series && made.tsEpochMs > now && !(made.alarms ?? []).some(a => a.offsetMs === 0 && isArmed(made, a, now))) {
    entities.addAlarm(id)
    void primeNotifications()
  }
  // A series tagged while plain: its emoji is its todos' now (their ✓s count, the plans only show it).
  const became = series && !series.todo && series.tag ? entities.getGroup(series.id) : undefined
  if (became && series?.tag) tagSeries(became, series.tag)
  if (opts.name && !made.ownName) view.editInstant(id)
  return todoId
})

/**
 * ✓ Done (the lane's stop on a counting todo, the ringing card, a Todos row, the chip's tool): a
 * `done` instant at Now ("✓ Feed cats"). Counting, the span to Now becomes the saved span to it
 * (the favorite's ordinary stop: entities.closeNowSpan), its stretch; otherwise nothing was timed
 * and no span is made. Its alarms answered or cancelled; done before its time, a plan that never
 * rang is let go. The record is done, and it is celebrated (glow, confetti, a ding): at `origin`,
 * the box that was tapped, when given. `at`: when it was done (a charged tap's moment), else Now.
 * `then`: done when it was due (doneThen), one passed since too. `outside`: done on a notification
 * or a widget with the page asleep, which may have passed it before hearing. `quiet`: no toast (a card says it).
 */
export const doneTodo = undoable('Done', function doneTodo(tapped: string, opts: { at?: number; origin?: DoneOrigin; instantId?: string; then?: boolean; entry?: boolean; choice?: string; outside?: boolean; quiet?: boolean } = {}): string | undefined {
  const todoId = dueFirst(tapped, opts.at)
  const todo = entities.getTodo(todoId)
  if (!todo || (todo.status !== 'open' && !((opts.then || opts.outside) && todo.status === 'passed'))) return
  // An instant that was already dropped for it (a tag matching it, docs/prd_habits.md §2.6) is its ✓, where it is.
  const own = opts.instantId ? entities.getInstant(opts.instantId) : undefined
  const now = own ? own.tsEpochMs : opts.at ?? nowTime()
  const mine = todoInstants(todoId)
  const at = todoAt(mine)
  const called = todoName(todo, at)
  const counting = countingInstant(mine, now, todo.startedId)
  // Counting from a running stopwatch's start: the stopwatch stops, and its stop is the ✓.
  if (counting && !own && isRunStart(counting.id)) return stopRun({ at: opts.at, origin: opts.origin, outside: opts.outside })
  // An entry of its habit (countEntry) may be being named: it goes on.
  if (!opts.entry) endNaming()
  ui.closeLaneTools()
  // Whatever is ringing or chimed for it goes: its cards, and its notifications here and on Android.
  silenceTodo(todoId)
  // No length and never worked on: the ✓ takes its plan's place (owner 2026-12-14), only what happened is kept.
  // An entry does too before the plan's time, length or not: that plan never happened.
  const early = !!own && !counting && !!at && at.tsEpochMs > now && !hasRung(at, now)
  const plan = at && (early || takesPlanPlace(todo, mine, useEntities.getState().spans, now)) ? at : undefined
  // Ending a stretch it reads "✅ Laundry"; done with nothing worked it keeps the todo's name, its chip the checked box.
  // What was done, of its repeat's choices: the one tapped, else the one its plan says.
  const gaps = gapsOf({ seriesId: todo.seriesId })
  const said = opts.choice ?? choiceIn(own?.ownName, gaps)?.choice
  if (said) noteChoice(todoId, said)
  const named = said ? withChoice(todo.ownName, gaps, said) : todo.ownName
  const name = doneLabel(named || (counting ? saidName(todo) : ''), !!counting)
  const doneId = plan ? donePlan(plan, own, now) : own ? own.id : entities.createInstant(now, name)
  // The ✓ is the actual: it holds the todo's tag (its plans only show it).
  entities.patchInstant(doneId, i => ({ todo: { id: todoId, role: 'done' as const, ...(own && !counting ? { own: true as const } : {}) }, ...(todo.collectionId ? { collectionId: todo.collectionId } : {}),
    ...(todo.tag && !i.tag ? { tag: todo.tag } : {}), ...((plan && !own) || (own && !opts.entry && !own.ownName.trim()) ? { ownName: name } : {}) }))
  if (plan) entities.patchTodo(todoId, { plannedTs: plan.tsEpochMs })
  if (todo.tag) entities.touchTag(todo.tag, now)
  if (counting) endStretch(todoId, counting, doneId, named)
  const after = at && !plan ? entities.getInstant(at.id) : undefined
  if (after && !counting) {
    if (after.tsEpochMs > now && !hasRung(after, now)) {
      // Done before its time: the plan never happened.
      entities.setInstantTodo(after.id, null)
      // Counted from done, its date isn't skipped: the next one may well be on it.
      const series = entities.getGroup(after.seriesId)
      if (series && nextAfterDone(series)) entities.patchInstant(after.id, () => ({ occurrence: undefined }))
      deleteInstant(after.id)
    } else dropArmedAlarms(after, now)
  }
  entities.patchTodo(todoId, { status: 'done', closedAt: now, startedId: undefined })
  // The next one counts from when it ended: an entry already timed ends with its span.
  const moved = makeNextAfterDone(todoId, own ? entryEnd(own.id, now) : now, undefined, !opts.outside)
  ui.markDropped(doneId)
  // Not when it was done on a notification or a widget (owner 2026-12-27): confetti and a ding on opening the app later are only in the way.
  if (!opts.outside) ui.celebrate(doneId, todoId, opts.origin)
  // Recorded late (done at 9 but tapped at 11): one tap puts it where it was planned.
  const was = plan && !own && !opts.then && now - plan.tsEpochMs >= getTunables().lateShiftMin * MINUTE ? plan.tsEpochMs : undefined
  const itWasAt = was !== undefined ? { label: TODO_UI.itWasAt(formatClockCompact(was, false)), run: () => setInstantAt(doneId, was) } : undefined
  // With choices and none said (its box, a widget): which one, a tap each; until then the next comes after the repeat's own gap.
  const which = gaps && !opts.entry && !choiceIn(name, gaps) ? gaps.map(g => ({ label: g.choice, run: () => setChoice(doneId, g.choice) })) : []
  const [action, ...more] = [...which, ...(itWasAt ? [itWasAt] : [])]
  const movedOn = moved !== undefined ? ` · ${CHOICE_UI.movedOn(formatClockOnDay(moved, nowTime()))}` : ''
  if (!opts.quiet && (action || movedOn)) ui.showToast(`${TODO_COPY.doneName(said ? named : called)} ${formatClockCompact(now, false)}${movedOn}${which.length > 0 ? ` · ${CHOICE_UI.which}` : ''}`, action, more, 10_000)
  return doneId
})

/** When the next one would be with `choice` done now (undefined: the repeat's own gap), for the ringing card's Done buttons; null when there is none. */
export function nextIfDone(todoId: string, choice?: string): number | null {
  const series = entities.getGroup(entities.getTodo(todoId)?.seriesId)
  if (!series || series.paused || !nextAfterDone(series)) return null
  const now = nowTime()
  const gap = series.todo?.gaps?.find(g => g.choice === choice)?.ms
  const plan = planNext(series, now, gap, aheadOf(chain(series)).filter(a => a.inst.tsEpochMs > now || !a.skipped), gap)
  return plan ? plan.make?.ts ?? plan.keep?.to ?? plan.keep?.inst.tsEpochMs ?? null : null
}

/** What is stored beside a repeat's one to do, for what comes after it (domain/series planNext). */
const aheadOf = (c: Chain | null): PlannedAhead[] => (c ? [...c.before, ...c.ahead] : [])

/** A repeat's one to do now, for a Done given while the page wasn't running (services/native). */
export const dueTodoOf = (seriesId: string): string | undefined =>
  firstOpen((useEntities.getState().todos ?? []).filter(t => t.seriesId === seriesId))?.id

/** The ring key of the page's own alarm for the one the Android app set by itself at `at` (domain/nativeRepeats parseNativeNext). */
export function nativeNextKey(seriesId: string, at: number, offsetMs = 0): string | undefined {
  const inst = storedInstants(useEntities.getState().instants).find(i => i.seriesId === seriesId && i.todo?.role === 'at' && Math.abs(i.tsEpochMs - at) < MINUTE)
  const alarm = inst?.alarms?.find(a => a.offsetMs === offsetMs && !a.answered)
  return inst && alarm ? ringKey(inst.id, alarm.id) : undefined
}

/** Done on a later one of a repeat counted from done, still ahead at `then`: it is the one to do now that was done. */
function dueFirst(todoId: string, then = nowTime()): string {
  const todo = entities.getTodo(todoId)
  const series = entities.getGroup(todo?.seriesId)
  if (!todo || todo.status !== 'open' || todo.startedId || !series || !nextAfterDone(series)) return todoId
  const at = todoAt(todoInstants(todoId))
  if (!at || at.tsEpochMs <= then) return todoId
  return firstOpen((useEntities.getState().todos ?? []).filter(t => t.seriesId === series.id))?.id ?? todoId
}

/** When a todo's ✓ ended: an entry already timed, with its span; else `ts`. */
const doneEnd = (todoId: string, ts: number) => {
  const done = todoInstants(todoId).find(i => i.todo?.role === 'done')
  return done?.todo?.own ? entryEnd(done.id, done.tsEpochMs) : ts
}

/** When an entry ended: its longest saved span's end, else its own time (`ts`). */
const entryEnd = (id: string, ts: number) => {
  const { instants, spans } = useEntities.getState()
  return ts + (entryDurations([id], instants, spans, [], nowTime()).get(id) ?? 0)
}

/**
 * The plan of a todo done with nothing worked (takesPlanPlace) becomes its ✓: moved to `now`, its
 * alarms answered or cancelled, those that rang staying where they rang. With an instant already
 * dropped for it (`own`, a tag matching it), that one takes the plan's slot in its repeat and its
 * alarms' history, and the plan goes. Returns the ✓'s id.
 */
function donePlan(plan: InstantRecord, own: InstantRecord | undefined, now: number): string {
  dropArmedAlarms(plan, now)
  const kept = entities.getInstant(plan.id) ?? plan
  if (!own) {
    entities.patchInstant(plan.id, () => ({ tsEpochMs: now, alarms: keepRingTimes(kept.alarms, now - kept.tsEpochMs) }))
    return plan.id
  }
  const rang = keepRingTimes(kept.alarms, own.tsEpochMs - kept.tsEpochMs) ?? []
  // Gone first, so its repeat's slot is never held twice; not skipped (the ✓ holds it).
  for (const sp of useEntities.getState().spans) if (sp.startInstantId === plan.id || sp.endInstantId === plan.id) forgetSpan(sp.id)
  view.forgetInstant(plan.id)
  // Unlinked first: a repeat's todo left with no instant would go with it.
  entities.setInstantTodo(plan.id, null)
  entities.deleteInstant(plan.id)
  entities.patchInstant(own.id, i => ({
    ...(kept.seriesId && kept.occurrence ? { seriesId: kept.seriesId, occurrence: kept.occurrence } : {}),
    ...(rang.length > 0 ? { alarms: [...(i.alarms ?? []), ...rang] } : {}),
    ...(kept.note && !i.note ? { note: kept.note } : {}),
  }))
  return own.id
}

/** Done boxes charging (completeTodo), by todo: a second tap while one charges does nothing (`true`: travelling to Now). */
const charging = new Map<string, ReturnType<typeof setTimeout> | true>()

/**
 * Done ahead of its time, never started: its chip travels along the timeline to Now first
 * (components/timeline/doneTravel: a wind-up, then a swoosh to the Now line), and it pops there.
 * Resolves to where it landed (the pop's origin), or null when its chip isn't on screen to travel
 * (then it charges where it was tapped, as any Done). Registered by the timeline.
 */
type DoneTravel = (todoId: string, atId: string, zoomed: boolean) => Promise<DoneOrigin | null>
let doneTravel: DoneTravel | null = null
export function setDoneTravel(fn: DoneTravel | null) { doneTravel = fn }

/**
 * A tap on a todo's Done box (its Todos row, its selected chip, its lane's ✓): the box charges
 * for the `doneChargeMs` tunable (domain/doneBurst: motes rush in, it fills and greens), then
 * pops, and only then is the todo done (doneTodo), dated at the tap. With reduced motion, no
 * charge, or no box to charge, it is done at once. `then`: done at that time instead (doneThen).
 */
export function completeTodo(tapped: string, origin?: DoneOrigin, choice?: string, then?: number) {
  const todoId = dueFirst(tapped)
  if (charging.has(todoId)) return
  const todo = entities.getTodo(todoId)
  if (!todo || (todo.status !== 'open' && !(then !== undefined && todo.status === 'passed'))) return
  const ms = getTunables().doneChargeMs
  const past = then !== undefined ? { at: then, then: true } : {}
  if (!origin || !origin.box || ms <= 0 || reducedMotion()) {
    doneTodo(todoId, { origin, choice, ...past })
    return
  }
  const at = nowTime()
  const mine = todoInstants(todoId)
  const plan = todoAt(mine)
  if (doneTravel && plan && plan.tsEpochMs > at + SECOND && !countingInstant(mine, at, todo.startedId) && !hasRung(plan, at)) {
    charging.set(todoId, true)
    const zoomed = revealTimes([at, plan.tsEpochMs])
    void doneTravel(todoId, plan.id, zoomed).then(landed => {
      charging.delete(todoId)
      if (landed) { doneTodo(todoId, { at, origin: landed, choice }); return }
      completeTodo(todoId, origin, choice)
    }, () => { charging.delete(todoId); doneTodo(todoId, { at, origin, choice }) })
    return
  }
  ui.charge(todoId, origin)
  charging.set(todoId, setTimeout(() => {
    charging.delete(todoId)
    if (!doneTodo(todoId, { at, origin, choice, ...past })) ui.endCharge(todoId)
  }, ms))
}

/**
 * A todo whose time is gone by, done when it was due and only recorded now (owner 2026-12-26; its
 * Todos row's Done then): its ✓ is at its time. One passed since (its repeat's next one came) too.
 */
export function doneThen(todoId: string, origin?: DoneOrigin) {
  const at = todoAt(todoInstants(todoId))
  if (at && at.tsEpochMs <= nowTime()) completeTodo(todoId, origin, undefined, at.tsEpochMs)
}

/** Won't do: the record is dropped; it stops counting (nothing saved) and alarms still to ring are cancelled. */
export const wontDoTodo = undoable("Won't do", function wontDoTodo(todoId: string) {
  const todo = entities.getTodo(todoId)
  if (!todo || todo.status !== 'open') return
  const now = nowTime()
  stopCounting(todoId)
  const at = todoAt(todoInstants(todoId))
  // One ahead of a repeat counted from done is skipped: it stays where it was, and the next is counted from then.
  if (at && canSkip(at)) { skipOccurrence(at.id); return }
  silenceTodo(todoId)
  if (at) {
    if (at.tsEpochMs > now && !hasRung(at, now)) unscheduleAt(at, now)
    else {
      const kept = entities.getInstant(at.id)
      if (kept) dropArmedAlarms(kept, now)
    }
  }
  entities.patchTodo(todoId, { status: 'dropped', closedAt: now })
  makeNextAfterDone(todoId, now)
})

/**
 * ▶ Start: it counts on the timeline until its ✓ (docs/prd_todos.md §4.4), the only way a todo
 * starts. `fromAlarm` (its ringing card at its time, or its chime's): it counts from its time,
 * the scheduled one (its `at` is favorited). Its plan still ahead (a warning's Start now, its
 * chip's ▶ early) moves to Now. Its time gone by (its alarm silenced, unanswered, or none) counts
 * from Now: a ▶ instant at Now (role `start`), so the plan stays where it was. Unscheduled, an
 * `at` at Now. Its ringing alarms are answered and those still to ring cancelled (she is on it).
 */
export const startTodo = undoable('Start todo', function startTodo(todoId: string, opts: { fromAlarm?: boolean } = {}) {
  const todo = entities.getTodo(todoId)
  if (!todo || todo.status !== 'open') return
  const now = nowTime()
  const at = todoAt(todoInstants(todoId))
  if (countingInstant(todoInstants(todoId), now, todo.startedId)) return
  let id: string
  if (at) {
    quietTodoAlarms(at.id)
    const kept = entities.getInstant(at.id)
    if (kept) dropArmedAlarms(kept, now)
    if (at.tsEpochMs > now) {
      entities.setInstantTime(at.id, now)
      if (kept?.seriesId && !kept.seriesEdited) entities.patchInstant(at.id, () => ({ seriesEdited: true }))
      id = at.id
    } else if (opts.fromAlarm) id = at.id
    else {
      id = entities.createInstant(now, TODO_COPY.startName(todoName(todo, at)))
      entities.patchInstant(id, () => ({ todo: { id: todoId, role: 'start' as const }, ...(todo.collectionId ? { collectionId: todo.collectionId } : {}) }))
    }
  } else {
    // Back on the list: a paused one (it has stretches) goes on from a ▶ instant; a new one's `at` is at Now.
    const resumed = todoInstants(todoId).length > 0
    id = entities.createInstant(now, resumed ? TODO_COPY.startName(todoName(todo)) : todo.ownName)
    entities.patchInstant(id, () => ({ todo: { id: todoId, role: resumed ? 'start' as const : 'at' as const }, ...(todo.collectionId ? { collectionId: todo.collectionId } : {}) }))
  }
  setFavorite(id, true)
  entities.patchTodo(todoId, { startedId: id })
  ui.markDropped(id)
})

/**
 * ⏸ Pause (docs/prd_todos.md §4.4): the stretch counting now is saved, ending at a ⏸ instant at
 * Now ("⏸ Laundry", a Mark), and the todo goes back on the list, paused, at its top (owner,
 * 2026-11-22: not a todo waiting in Now): its `at` stays as history (`was`), its alarms still to
 * ring cancelled. ▶ Start counts a new stretch; Schedule gives it a time again. No celebration.
 * Not counting: nothing.
 */
export const pauseTodo = undoable('Pause todo', function pauseTodo(todoId: string) {
  const todo = entities.getTodo(todoId)
  if (!todo || todo.status !== 'open') return
  const now = nowTime()
  const counting = countingInstant(todoInstants(todoId), now, todo.startedId)
  if (!counting) return
  endNaming()
  ui.closeLaneTools()
  const pauseName = TODO_COPY.pauseName(todoName(todo, todoAt(todoInstants(todoId))) || formatClockCompact(counting.tsEpochMs, false))
  // Counting from a running stopwatch's start: it stops, and its stop is the ⏸.
  const id = isRunStart(counting.id) ? closeStopwatchSpan(true) : entities.createInstant(now, pauseName)
  entities.setInstantLabel(id, pauseName)
  entities.patchInstant(id, () => ({ todo: { id: todoId, role: 'pause' as const }, ...(todo.collectionId ? { collectionId: todo.collectionId } : {}) }))
  endStretch(todoId, counting, id, todo.ownName)
  const at = todoAt(todoInstants(todoId))
  if (at) {
    quietTodoAlarms(at.id)
    const kept = entities.getInstant(at.id)
    if (kept) dropArmedAlarms(kept, now)
    entities.setInstantTodo(at.id, { id: todoId, role: 'was' })
  }
  entities.patchTodo(todoId, { order: firstOrder(useEntities.getState().todos ?? []) })
})

/**
 * Not a todo (the struck-through box in a todo chip's tools, a Todos row's ⋯): the opposite of
 * makeInstantTodo. Not once it was worked on (a stretch saved, or counting): that time is the todo's.
 * Otherwise: The instant stays as it is (time, name, alarms, favorite), no longer a todo,
 * and its record goes; instants the todo made (✓ done, ▶ start) stay as history, their links
 * cleared. On an occurrence its series stops being a repeating todo, and its occurrences ahead
 * become plain too.
 */
export const untodo = undoable('Not a todo', function untodo(instantId: string) {
  const inst = entities.getInstant(instantId)
  const todoId = inst?.todo?.id
  if (!inst || !todoId) return
  if (hasStretches(todoInstants(todoId), useEntities.getState().spans, nowTime(), entities.getTodo(todoId)?.startedId)) return
  const ids = [todoId]
  const series = entities.getGroup(inst.seriesId)
  const tag = series ? undefined : entities.getTodo(todoId)?.tag
  if (series?.todo) {
    updateSeries(series.id, { todo: undefined })
    const now = Date.now()
    for (const i of storedInstants(useEntities.getState().instants)) {
      if (i.seriesId === series.id && i.todo?.role === 'at' && i.tsEpochMs > now && entities.getTodo(i.todo.id)?.status === 'open' && !ids.includes(i.todo.id)) ids.push(i.todo.id)
    }
  }
  for (const id of ids) {
    for (const i of todoInstants(id)) entities.setInstantTodo(i.id, null)
    entities.removeTodo(id)
  }
  // Its habit goes back onto it.
  if (tag && !inst.tag) entities.setInstantTag(instantId, tag, nowTime())
  // Its emoji goes back onto the plain series (and its occurrences).
  const plain = series?.todo?.tag ? entities.getGroup(series.id) : undefined
  if (plain && series?.todo?.tag) tagSeries(plain, series.todo.tag)
})

/**
 * Snooze on a todo's card at its time: the todo itself moves to its snooze (5 minutes) from now (its plan,
 * alarms and block with it: rescheduleTodo), rather than a bell added (owner, 2026-11-21). A warning's
 * snooze stays a reminder (snoozeAlarm).
 */
export const snoozeTodo = (...args: Parameters<typeof snoozeTodoNow>) => untracked(() => snoozeTodoNow(...args))
function snoozeTodoNow(key: string, minutes = snoozeMinutesFor(key)) {
  const todo = openTodoOf(entities.getInstant(parseRingKey(key).instantId))
  if (!todo) return
  snoozeTodoUntil(todo.id, Math.round((nowTime() + minutes * MINUTE) / SECOND) * SECOND)
}

/**
 * A snooze from off the card: the Android notification's Snooze (and its auto-snooze of an
 * unanswered alarm), or the page's own auto-snooze. On a todo's alarm at its time the todo itself
 * moves until `at` (rescheduleTodo), as the card's Snooze does (domain/todos todoSnoozed); any
 * other alarm gets a snooze (services/AlarmScheduler snoozeUntil). Nothing is revealed: the app
 * may not be on screen. Returns the key that rings next (the notification keeps naming it by the
 * first: domain/nativeNotifications replayAlarmActions).
 */
export const snoozeElsewhere = (...args: Parameters<typeof snoozeElsewhereNow>) => untracked(() => snoozeElsewhereNow(...args))
function snoozeElsewhereNow(key: string, at = Date.now() + snoozeMinutesFor(key) * MINUTE): string | undefined {
  const { instantId, alarmId } = parseRingKey(key)
  const todoId = todoSnoozed(entities.getInstant(instantId), alarmId, useEntities.getState().todos ?? [])
  if (!todoId) return snoozeUntil(key, at)
  rescheduleTodo(todoId, Math.round(at / SECOND) * SECOND)
  const moved = todoAt(todoInstants(todoId))
  const next = moved && (moved.alarms ?? []).find(a => a.offsetMs === 0 && !a.answered)
  return moved && next ? ringKey(moved.id, next.id) : undefined
}

/**
 * Ignore on a todo's chime (owner 2026-12-27: a chime todo is answered as a ringing one is): not
 * started, it waits in Now. It answered itself as it sounded, so what is left is to take its card
 * and notification away, and the one that would sound because it wasn't answered (auto snooze).
 */
export const ignoreChime = (key: string) => untracked(() => {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  const root = findAlarm(inst, alarmId)?.snoozeOf ?? alarmId
  const now = Date.now()
  for (const a of inst?.alarms ?? []) if (isArmed(inst!, a, now) && a.snoozeOf === root && !isSnooze(a, inst!.alarms)) entities.removeAlarm(instantId, a.id)
  for (const c of useAlarms.getState().chimes) if (c.instantId === instantId) clearChimeCard(ringKey(c.instantId, c.alarmId))
  clearChimeNotifications(instantId)
})

/** An answer given on a notification longer ago than this gets no card. */
const ANSWERED_CARD_MS = 60 * MINUTE

/** Shows how a todo's alarm was answered on its notification (RingingAlarms AnsweredCard; owner 2026-12-27); one card a repeat, its latest. */
function noteAnswered(todoId: string, how: AnsweredElsewhere['how']) {
  const series = entities.getTodo(todoId)?.seriesId
  useAlarms.setState(s => ({ answered: [...s.answered.filter(a => a.todoId !== todoId && (!series || entities.getTodo(a.todoId)?.seriesId !== series)), { todoId, how }] }))
}

/** Takes that card away (its OK, or it is old). */
export const clearAnswered = (todoId: string) => useAlarms.setState(s => ({ answered: s.answered.filter(a => a.todoId !== todoId) }))

/** Done with the page asleep: on its alarm's notification (a card says so, and what it set), or a widget. */
export function doneElsewhere(todoId: string, at: number, choice?: string) {
  const plan = todoAt(todoInstants(todoId))
  const card = !!plan?.alarms?.some(a => plan.tsEpochMs - a.offsetMs <= at) && nowTime() - at <= ANSWERED_CARD_MS
  const done = doneTodo(todoId, { at, choice, outside: true, quiet: card })
  const which = done && entities.getInstant(done)?.todo?.id
  if (card && which) noteAnswered(which, 'done')
}

/** The open todo whose alarm (not a warning before it) a ring key names. */
function todoRung(key: string): string | undefined {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  const alarm = findAlarm(inst, alarmId)
  return inst?.todo?.role === 'at' && alarm && alarm.offsetMs <= 0 ? openTodoOf(inst)?.id : undefined
}

/** Snooze on an Android notification: as the card's, and a card says until when. */
export function snoozeFromNotification(key: string, at?: number): string | undefined {
  const todoId = todoRung(key)
  const next = snoozeElsewhere(key, at)
  if (todoId && (at ?? Infinity) > nowTime()) noteAnswered(todoId, 'snooze')
  return next
}

/** Whether a chime (by ring key) can still be answered from its notification: an open todo's. */
export function isChimeOpen(key: string): boolean {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  return findAlarm(inst, alarmId)?.answered === 'chimed' && !!openTodoOf(inst)
}

/** Dismiss on an Android notification: a ringing alarm's, or Ignore on a todo's chime (over already, or set to sound again by itself). */
export function dismissElsewhere(key: string) {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  const alarm = findAlarm(inst, alarmId)
  const todoId = todoRung(key)
  if (todoId && nowTime() - (inst!.tsEpochMs - alarm!.offsetMs) <= ANSWERED_CARD_MS) noteAnswered(todoId, 'stopped')
  if (inst && alarm && (alarm.answered === 'chimed' || (alarm.snoozeOf && !isSnooze(alarm, inst.alarms) && isArmed(inst, alarm, Date.now())))) ignoreChime(key)
  else dismiss(key)
}

/**
 * Not answered, a repeating todo's alarm rings again after its snooze when its series snoozes by itself (docs/prd_reminders.md
 * §2.4), until it is done, ignored or skipped: another alarm on the same instant, the todo's time
 * where it was, never in the repeat's quiet hours. The one before last goes, so they don't pile up.
 * `at`: when, as the Android app already set it. Returns the key that rings next, or undefined when
 * this alarm doesn't ring again (a plain one, a warning before its time, a todo done or counting).
 */
export const nagElsewhere = (key: string, at?: number): string | undefined => untracked(() => {
  const { instantId, alarmId } = parseRingKey(key)
  const inst = entities.getInstant(instantId)
  const alarm = findAlarm(inst, alarmId)
  const todo = openTodoOf(inst)
  if (!inst || !alarm || alarm.answered || alarm.offsetMs > 0 || !todo || todo.startedId) return undefined
  const again = at ?? nagAt(entities.getGroup(todo.seriesId), Date.now())
  if (again === null) return undefined
  const root = alarm.snoozeOf ?? alarmId
  for (const a of inst.alarms ?? []) if (a.answered && a.snoozeOf === root && a.id !== alarmId) entities.removeAlarm(instantId, a.id)
  if (isChime(soundOf(alarm, useSettings.getState().alarmRings.sound))) chimed(key)
  else dismiss(key)
  return ringKey(instantId, entities.addAlarm(instantId, { offsetMs: inst.tsEpochMs - Math.round(again / SECOND) * SECOND, snoozeOf: root, ...(alarm.sound ? { sound: alarm.sound } : {}) }))
})

/**
 * A todo's ringing card's box (a length, a time, "tomorrow"), by ring key: the todo moves there
 * (snoozeTodoUntil), except from a warning landing before its time, which stays a reminder, exactly
 * as typed (domain/todos typedSnoozeMoves).
 */
export const snoozeTodoTyped = (...args: Parameters<typeof snoozeTodoTypedNow>) => untracked(() => snoozeTodoTypedNow(...args))
function snoozeTodoTypedNow(key: string, ts: number) {
  const inst = entities.getInstant(parseRingKey(key).instantId)
  const todo = openTodoOf(inst)
  if (inst && todo && typedSnoozeMoves(inst, parseRingKey(key).alarmId, ts)) snoozeTodoUntil(todo.id, ts)
  else snoozeAlarmUntil(key, ts, true)
}

/** A todo's ringing card's box at its time: it moves there, shown with Now as a snooze is. */
export const snoozeTodoUntil = (...args: Parameters<typeof snoozeTodoUntilNow>) => untracked(() => snoozeTodoUntilNow(...args))
function snoozeTodoUntilNow(todoId: string, ts: number) {
  rescheduleTodo(todoId, ts)
  const at = todoAt(todoInstants(todoId))
  if (!at) return
  revealInstant(at.id)
  revealTimes([nowTime(), at.tsEpochMs])
}

/**
 * Opens a done, dropped or passed todo again (a mistaken tap): its instant is its todo again,
 * where it was (owner, 2026-11-22), so it waits (or is paused, if it was), or is scheduled if
 * its time is still ahead; ▶ Start goes on. With none, it is back on the list. Its ✓ and
 * stretches stay as history.
 */
export const reopenTodo = undoable('Open again', function reopenTodo(todoId: string) {
  const todo = entities.getTodo(todoId)
  if (!todo || todo.status === 'open') return
  entities.patchTodo(todoId, { status: 'open', closedAt: undefined, startedId: undefined, plannedTs: undefined, order: nextOrder(useEntities.getState().todos ?? []) })
  // Its ✓ took its plan's place: it is the plan again, where it was planned.
  const mine = todoInstants(todoId)
  const doneAt = mine.find(i => i.todo?.role === 'done')?.tsEpochMs
  const done = todo.plannedTs !== undefined && !todoAt(mine) ? mine.filter(i => i.todo?.role === 'done').sort((a, b) => b.tsEpochMs - a.tsEpochMs)[0] : undefined
  const series = entities.getGroup(todo.seriesId)
  if (done && todo.plannedTs !== undefined) {
    const at = todo.plannedTs
    // Still ahead, it rings then, as it would have.
    const again = alarmsAgain(series, at, nowTime())
    entities.patchInstant(done.id, i => ({
      tsEpochMs: at, todo: { id: todoId, role: 'at' as const }, alarms: again.length > 0 ? [...(keepRingTimes(i.alarms, at - i.tsEpochMs) ?? []), ...again] : keepRingTimes(i.alarms, at - i.tsEpochMs),
      ...(isDoneNameOf(i.ownName, todo.ownName) || isDoneNameOf(i.ownName, saidName(todo)) ? { ownName: todo.ownName } : {}), ...(i.tag === todo.tag ? { tag: undefined } : {}),
    }))
  }
  // After done: the next one made when it closed goes again (made anew when it is done again).
  if (series && nextAfterDone(series)) {
    dropLaterOnes(series.id, todo, doneAt)
    // One you changed goes too when it comes before this one, which is the one to do again: they would be two.
    const plan = todoAt(todoInstants(todoId))
    const { todos, instants } = useEntities.getState()
    const open = new Set((todos ?? []).filter(t => t.seriesId === series.id && t.status === 'open' && t.id !== todoId && !t.startedId).map(t => t.id))
    if (plan) dropOccurrences(storedInstants(instants).filter(i => i.todo?.role === 'at' && open.has(i.todo.id) && i.tsEpochMs > (doneAt ?? Infinity) && i.tsEpochMs <= plan.tsEpochMs).map(i => i.id))
  }
})

/**
 * A repeating todo's open occurrences after `after` that nothing was done to (no edit, alarm answered,
 * stretch); with `ts`, those after that time too: one done before it was due keeps its plan's key,
 * and the next one, counted from when it was done, may come before that.
 */
function laterOpenOccurrences(seriesId: string, after?: Pick<TodoRecord, 'id' | 'occurrence'>, ts = Infinity): string[] {
  const key = after?.occurrence
  const { instants, todos, spans } = useEntities.getState()
  const open = new Set((todos ?? []).filter(t => t.seriesId === seriesId && t.status === 'open').map(t => t.id))
  return storedInstants(instants).filter(i => i.seriesId === seriesId && i.todo?.role === 'at' && open.has(i.todo.id) && !!i.occurrence && i.todo.id !== after?.id && (key === undefined || i.occurrence > key || i.tsEpochMs > ts)
    && !i.seriesEdited && !wasAnswered(i) && !spans.some(sp => sp.startInstantId === i.id || sp.endInstantId === i.id)).map(i => i.id)
}

/**
 * A repeating todo whose next one comes after done (SeriesTodo.after; an air filter): closed (done
 * or dropped) at `ts`, its series counts again from then (domain/series restartAfterDone) and its
 * next one is made, one step on (as long as what was done asks for: domain/series planNext). One put
 * ahead by hand stays, and is the next when no other fits before it. Not while one that has come is
 * still open, nor past its end: a count of Occurrences counts those made; Duration and Until as they
 * say. Returns where one put ahead moved to, when it would have come too soon. `follow`: the next one
 * as it was counted until now (doneMoved): it moves to where the new one would be made, the same one still.
 * `ring`: due by then already, it rings now (ringOverdue); not after a Done given while the page slept,
 * when the Android app rang it. `waits`: one that has come is still to do (it stays, moved on when it
 * would come too soon), so none is made before it. After a Done given while the page slept, one moved
 * on by it rings if it was ahead then, even if its time has come since.
 */
function makeNextAfterDone(todoId: string, ts: number, follow?: { inst: InstantRecord; moved?: boolean }, ring = true, waits = false): number | undefined {
  const moved = makeNext(todoId, ts, follow, waits, ring ? Date.now() : ts)
  const seriesId = entities.getTodo(todoId)?.seriesId
  if (ring && seriesId) ringOverdue(seriesId)
  return moved
}

/** How soon one found overdue rings: just ahead, so it is set like any other. */
const RING_OVERDUE_MS = 2 * SECOND

/**
 * A repeat's one to do counted to a time long gone (its ✓ moved back, one logged after the fact):
 * nothing rings an alarm that old, and the ones after it only come once it is done, so the repeat
 * would go quiet for good. It rings now, keeping its time, as Auto snooze does. One a few minutes
 * late rings by itself (domain/alarms findDueAlarms).
 */
function ringOverdue(seriesId: string) {
  const now = Date.now()
  const series = entities.getGroup(seriesId)
  if (!series || series.paused || !nextAfterDone(series)) return
  const { todos, instants } = useEntities.getState()
  const open = new Map((todos ?? []).filter(t => t.seriesId === seriesId && t.status === 'open').map(t => [t.id, t]))
  const at = storedInstants(instants).filter(i => i.todo?.role === 'at' && open.has(i.todo.id)).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
  const alarms = at?.alarms ?? []
  if (!at || alarms.length === 0 || open.get(at.todo!.id)!.startedId) return
  // Answered before, still to ring, or due so lately that it rings anyway.
  const recent = now - useAlarms.getState().autoDismissMs + RING_OVERDUE_MS
  if (alarms.some(a => a.answered || at.tsEpochMs - a.offsetMs > recent)) return
  const last = alarms.reduce((a, b) => (b.offsetMs < a.offsetMs ? b : a))
  entities.answerAlarms(at.id, alarms.map(a => a.id), 'snoozed')
  const rings = Math.ceil((now + RING_OVERDUE_MS) / SECOND) * SECOND
  entities.addAlarm(at.id, { offsetMs: at.tsEpochMs - rings, snoozeOf: last.id, ...(last.sound ? { sound: last.sound } : {}) })
}

/**
 * Rung late by ringOverdue, and not answered since: nobody did anything to it, so it still follows
 * its ✓ and goes with it. (A todo's Snooze moves the todo, so nothing else leaves its alarm 'snoozed'.)
 */
const rangLate = (inst: InstantRecord): boolean =>
  !!inst.alarms?.some(a => !a.answered && a.snoozeOf && inst.alarms!.some(r => r.id === a.snoozeOf && r.answered === 'snoozed' && r.offsetMs <= 0))
  && inst.alarms.every(a => !a.answered || a.answered === 'snoozed')

/** Whether any of an instant's alarms was answered, by someone or by itself. */
const wasAnswered = (inst: InstantRecord): boolean => !!inst.alarms?.some(a => a.answered) && !rangLate(inst)

/** One rung late moves after all: its alarms as they were made, to ring (or be found overdue) again. */
function unringLate(id: string) {
  const inst = entities.getInstant(id)
  if (!inst || !rangLate(inst)) return
  // Its card goes; the answer that leaves is taken back below.
  quietTodoAlarms(id)
  const alarms = (inst.alarms ?? []).filter(a => !a.snoozeOf).map(({ answered: _a, ...a }) => { void _a; return a })
  entities.patchInstant(id, () => ({ alarms }))
}

function makeNext(todoId: string, ts: number, follow?: { inst: InstantRecord; moved?: boolean }, waits = false, asOf = Date.now()): number | undefined {
  const todo = entities.getTodo(todoId)
  const series = entities.getGroup(todo?.seriesId)
  if (!todo || !series || series.paused || !nextAfterDone(series)) return
  const { todos, instants } = useEntities.getState()
  // One before then, or being done, is still the one to do; those put ahead by hand are looked at below.
  const stored = storedInstants(instants).filter(i => i.id !== follow?.inst.id)
  const open = (todos ?? []).filter(t => t.seriesId === series.id && t.status === 'open' && t.id !== follow?.inst.todo?.id)
  if (open.some(t => { const at = todoAt(stored.filter(i => i.todo?.id === t.id)); return !!t.startedId || !at || at.tsEpochMs <= ts })) return
  // The gap: what was done says it, else the repeat's own. One put ahead by hand may be the next.
  const said = gapIn(series, todoInstants(todoId).find(i => i.todo?.role === 'done')?.ownName)
  const all = chainOf(series, stored, todos ?? [])
  const ahead = all ? [...(openAt(all.head, open) ? [{ inst: all.head, skipped: false, slot: slotOf(series, all.head) }] : []), ...aheadOf(all)] : []
  const plan = planNext(series, ts, todo.status === 'dropped' ? all?.gap : said, ahead.filter(a => a.inst.tsEpochMs > ts || !a.skipped), all?.gap)
  if (!plan) return
  const next = plan.rule
  if (plan.keep) {
    entities.putGroup(next)
    const { inst, to } = plan.keep
    // One stored before it had a todo of its own gets it.
    if (!inst.todo) {
      const out = todoOccurrences([inst], [next], newTodoId, Date.now())
      entities.addTodos(out.todos)
      if (out.instants[0].todo) entities.setInstantTodo(inst.id, out.instants[0].todo)
    }
    if (to === undefined) return
    // The last first: each one's new slot may be the next one's old one.
    for (const m of [{ inst, to, date: plan.keep.date }, ...(plan.then ?? [])].reverse()) {
      // What rang for it is over: it comes later now, and rings again then.
      quietTodoAlarms(m.inst.id)
      setInstantTime(m.inst.id, m.to, asOf)
      // It stands for its new slot, so a sooner one brings it back.
      if (m.date) takeSlot(series, m.inst.id, m.date)
    }
    return to
  }
  if (waits) return
  entities.putGroup(next)
  // As many as its Occurrences were made (each a todo; two could share a date in 0.15.3).
  if ((all?.left ?? Infinity) <= 0) return
  const first = plan.make!
  if (follow && takeSlot(series, follow.inst.id, first.date)) {
    unringLate(follow.inst.id)
    setInstantTime(follow.inst.id, first.ts)
    follow.moved = true
    return
  }
  const there = storedInstants(useEntities.getState().instants).filter(i => i.seriesId === series.id && i.occurrence === first.date)
  // Its slot is held by one already closed (tomorrow's, done today; 0.15.3 could leave several there): that one goes by when it was.
  const closed = there.filter(i => i.todo && entities.getTodo(i.todo.id)?.status !== 'open')
  for (const i of closed) freeSlot(series, i)
  const have = there.find(i => !closed.includes(i))
  // A projection that something stored is the next one: it becomes its todo.
  if (have && !have.todo) {
    const out = todoOccurrences([have], [next], newTodoId, Date.now())
    entities.addTodos(out.todos)
    if (out.instants[0].todo) entities.setInstantTodo(have.id, out.instants[0].todo)
    return
  }
  if (have) return
  const out = todoOccurrences([newOccurrence(next, first.date, { instant: newInstantId, alarm: newAlarmId })], [next], newTodoId, Date.now())
  entities.addTodos(out.todos)
  entities.addInstants(out.instants)
}

/** The alarms still ahead of a plan put back at `planTs`: done before its time, they had been let go. */
function alarmsAgain(series: SeriesRecord | undefined, planTs: number, now: number): AlarmRecord[] {
  const offsets = series ? series.alarms : todoAlarms(planTs, now).map(a => a.offsetMs)
  return offsets.filter(o => planTs - o > now).map(offsetMs => ({ id: newAlarmId(), offsetMs, ...(series?.sound ? { sound: series.sound } : {}) }))
}

/** Whether an instant is one of these open todos' plans. */
const openAt = (inst: InstantRecord, open: readonly TodoRecord[]) => inst.todo ? inst.todo.role === 'at' && open.some(t => t.id === inst.todo!.id) : true

/** Gives a closed occurrence a key of its own, the minute it was at, leaving its repeat's slot free. */
function freeSlot(series: SeriesRecord, inst: InstantRecord) {
  const taken = new Set(useEntities.getState().instants.filter(i => i.seriesId === series.id).map(i => i.occurrence))
  let ts = inst.tsEpochMs
  while (taken.has(slotKey(ts, seriesZone(series)))) ts -= MINUTE
  const occurrence = slotKey(ts, seriesZone(series))
  entities.patchInstant(inst.id, () => ({ occurrence }))
  if (inst.todo) entities.patchTodo(inst.todo.id, { occurrence })
}

/** Gives an open occurrence the slot `date`, one closed there making way; false when another open one has it. */
function takeSlot(series: SeriesRecord, id: string, date: string): boolean {
  const there = storedInstants(useEntities.getState().instants).filter(i => i.id !== id && i.seriesId === series.id && i.occurrence === date)
  if (there.some(i => !i.todo || entities.getTodo(i.todo.id)?.status === 'open')) return false
  for (const i of there) freeSlot(series, i)
  entities.patchInstant(id, () => ({ occurrence: date }))
  const todo = entities.getInstant(id)?.todo
  if (todo) entities.patchTodo(todo.id, { occurrence: date })
  return true
}

/**
 * The next one, counted from `todoId`'s ✓ at `was`: the first still open after it, while it is where
 * it was counted to (only named, or given a choice: not moved by hand), not started or answered.
 */
function countedNext(series: SeriesRecord, todoId: string, was: number): InstantRecord | undefined {
  const { instants, todos, spans } = useEntities.getState()
  const open = new Map((todos ?? []).filter(t => t.seriesId === series.id && t.status === 'open' && t.id !== todoId).map(t => [t.id, t]))
  const next = storedInstants(instants).filter(i => i.seriesId === series.id && !!i.occurrence && i.todo?.role === 'at' && open.has(i.todo.id))
    .sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
  if (!next || next.tsEpochMs <= was || open.get(next.todo!.id)!.startedId || wasAnswered(next)) return undefined
  if (spans.some(sp => sp.startInstantId === next.id || sp.endInstantId === next.id)) return undefined
  return !next.seriesEdited || next.tsEpochMs === slotOf(series, next) ? next : undefined
}

/** Takes away the untouched open ones after `todo` (or after `ts`, when it was done), and their todos (made anew when it is closed again). */
function dropLaterOnes(seriesId: string, todo: Pick<TodoRecord, 'id' | 'occurrence'>, ts?: number, but?: string) {
  dropOccurrences(laterOpenOccurrences(seriesId, todo, ts).filter(id => id !== but))
}

/** Takes these away with their todos, skipping nothing: the repeat may make them again. */
function dropOccurrences(next: string[]) {
  const ids = new Set(next.map(id => entities.getInstant(id)?.todo?.id))
  for (const id of next) { dismissInstant(id); view.forgetInstant(id) }
  entities.deleteInstants(next)
  for (const id of ids) if (id) entities.removeTodo(id)
}

/**
 * A repeating todo's ✓ moved (owner 2026-12-14: done at 9, recorded at 11), counted from done: its
 * next one counts from the ✓'s new time (or its new choice), sooner or later, and is still the same
 * one (its row stays open, its name and choice kept). Only for the latest one closed; one started,
 * answered or moved by hand stays (moved on if it would come too soon). Moved back before another ✓,
 * that one is the latest now, and the next counts from it. `was`: when it was done until now, which
 * the next one there is was counted from.
 */
function doneMoved(todoId: string, ts: number, was = ts) {
  const todo = entities.getTodo(todoId)
  const series = entities.getGroup(todo?.seriesId)
  if (!todo?.occurrence || todo.status === 'open' || !series || series.paused || !nextAfterDone(series)) return
  const { todos, instants } = useEntities.getState()
  const own = (todos ?? []).filter(t => t.seriesId === series.id && t.id !== todoId)
  const last = lastClosed(own, instants)
  if (last && last.ts > Math.max(ts, was)) return
  const from = last && last.ts > ts ? { id: last.todo.id, ts: doneEnd(last.todo.id, last.ts) } : { id: todoId, ts }
  const inst = countedNext(series, todoId, was)
  const follow = inst && { inst, moved: false }
  dropLaterOnes(series.id, todo, was, inst?.id)
  const left = useEntities.getState()
  const open = new Set((left.todos ?? []).filter(t => t.seriesId === series.id && t.status === 'open' && t.id !== todoId).map(t => t.id))
  const waits = !inst && storedInstants(left.instants).some(i => i.todo?.role === 'at' && open.has(i.todo.id) && i.tsEpochMs > ts && i.tsEpochMs <= nowTime())
  makeNextAfterDone(from.id, from.ts, follow, true, waits)
  // Nothing to make in its place (the repeat is over, or one put ahead is next).
  if (follow && !follow.moved) dropLaterOnes(series.id, todo, was)
}

/**
 * When a repeating todo's next one comes (owner 2026-12-12): on its schedule ('schedule', the
 * bins every Tuesday, done or not), or one step after the last was done ('done', an air filter).
 * To after done, the untouched ones planned ahead go but the first still open.
 */
export const setTodoRepeatAfter = undoable('Next from', function setTodoRepeatAfter(seriesId: string, after: 'schedule' | 'done') {
  const series = entities.getGroup(seriesId)
  if (!series?.todo || nextAfterDone(series) === (after === 'done')) return
  const { after: _a, ...todo } = series.todo
  void _a
  if (after === 'schedule') {
    // Its Occurrences and Duration count on from the one to do: what is left of them.
    const c = chain(series)
    const { count, lengthMs, since = 0 } = series.endsBy ?? {}
    const at = c?.head.tsEpochMs ?? since
    const made = c && count !== undefined ? count + (series.endsBy!.before ?? 0) - c.left : 0
    const next = { ...series, todo }
    entities.putGroup(series.endsBy ? withEnds(next, {
      ...series.endsBy, ...(count !== undefined && c ? { count: Math.max(1, c.left + 1) } : {}), ...(lengthMs !== undefined ? { lengthMs: Math.max(1, lengthMs - (at - since)) } : {}),
    }, at, Math.max(0, made - 1)) : next)
    return
  }
  const open = laterOpenOccurrences(seriesId)
    .map(id => entities.getInstant(id)!)
    .sort((a, b) => (a.occurrence! < b.occurrence! ? -1 : 1))
  // The first open one stays (it is the one to do); later ones go, ahead of now only (history stays).
  const now = Date.now()
  const later = open.slice(1).filter(i => i.tsEpochMs > now).map(i => i.id)
  for (const id of later) view.forgetInstant(id)
  entities.deleteInstants(later)
  const next: SeriesRecord = { ...series, todo: { ...todo, after: 'done' } }
  const ends = series.endsBy
  entities.putGroup(ends ? withEnds(next, ends, ends.since, ends.before ?? madeBefore(next, storedInstants(useEntities.getState().instants), ends.since)) : next)
})

/**
 * What may be done each time, with the gap after each (docs/prd_reminders.md §2.2), for a repeat
 * counted from done every so many hours or days; none left, every one comes after the repeat's own.
 */
export const setSeriesGaps = undoable('Choices', function setSeriesGaps(seriesId: string, gaps: readonly GapChoice[]) {
  const series = entities.getGroup(seriesId)
  if (!series?.todo) return
  const { gaps: _g, ...todo } = series.todo
  void _g
  const next = cleanGaps(gaps)
  entities.putGroup({ ...series, todo: next ? { ...todo, gaps: next } : todo })
  recountNext(seriesId)
}, { merge: (...[id]: [string, readonly GapChoice[]]) => `gaps:${id}` })

/**
 * A dynamic interval (owner 2026-12-27; docs/prd_reminders.md §2.2) on a todo's time: what may be done, each with how long
 * until the next, and `usualMs` for anything else ("Otherwise"). Always counted from done; it
 * repeats from now on if it didn't, or not by an interval.
 */
export const setDynamicRepeat = undoable('Dynamic repeat', function setDynamicRepeat(id: string, gaps: readonly GapChoice[], usualMs?: number) {
  const inst = entities.getInstant(id)
  const clean = cleanGaps(gaps) ?? []
  if (!inst || (!inst.todo && !entities.getGroup(inst.seriesId)?.todo)) return
  const had = entities.getGroup(inst.seriesId)?.repeat ?? null
  const repeat = dynamicRepeat(had, clean, usualMs)
  if (had?.kind !== repeat.kind || had.every !== repeat.every) repeatInstant(id, anchorRepeat(repeat, dateKey(inst.tsEpochMs)))
  const seriesId = entities.getInstant(id)?.seriesId
  if (!seriesId) return
  setTodoRepeatAfter(seriesId, 'done')
  setSeriesGaps(seriesId, clean)
})

/** The next one worked out again from the last one closed (its gap changed). */
function recountNext(seriesId: string) {
  const { todos, instants } = useEntities.getState()
  const last = lastClosed((todos ?? []).filter(t => t.seriesId === seriesId), instants)
  if (last) doneMoved(last.todo.id, doneEnd(last.todo.id, last.ts))
}

/** A repeating todo's snooze: how long (`min`), and whether it snoozes by itself when not answered (`auto`). What is left out stays. */
export const setSeriesSnooze = undoable('Snooze', function setSeriesSnooze(seriesId: string, set: { min?: number; auto?: boolean }) {
  const series = entities.getGroup(seriesId)
  if (!series?.todo) return
  const { snoozeMin: _m, autoSnooze: _a, ...todo } = series.todo
  void _m; void _a
  const min = Math.min(SNOOZE_MOST, Math.max(SNOOZE_LEAST, Math.round(set.min ?? snoozeMinOf(series))))
  const auto = set.auto ?? !!series.todo.autoSnooze
  entities.putGroup({ ...series, todo: { ...todo, ...(min === SNOOZE_MINUTES ? {} : { snoozeMin: min }), ...(auto ? { autoSnooze: true as const } : {}) } })
})

/**
 * Deletes a todo: the record goes, and its `at` too if it never rang; every other instant stays
 * as history, its link cleared.
 */
export const deleteTodo = undoable('Delete todo', function deleteTodo(todoId: string) {
  const now = nowTime()
  stopCounting(todoId)
  silenceTodo(todoId)
  for (const i of todoInstants(todoId)) {
    entities.setInstantTodo(i.id, null)
    if (i.todo?.role !== 'at') continue
    if (!hasRung(i, now)) deleteInstant(i.id)
    else { const kept = entities.getInstant(i.id); if (kept) dropArmedAlarms(kept, now) }
  }
  entities.removeTodo(todoId)
})

/** Renames a todo (and its `at`, or its ✓, which carry its name; a ✓ given another choice moves the next one, as its chip's row does). */
export const renameTodo = undoable('Rename todo', function renameTodo(todoId: string, label: string) {
  const split = splitLeadingTag(label.trim())
  if (split.tag) setTodoTagNow(todoId, split.tag)
  const name = split.tag ? split.name : label.trim()
  const was = entities.getTodo(todoId)?.ownName
  if (!name || was === undefined) return
  entities.patchTodo(todoId, { ownName: name })
  const at = todoAt(todoInstants(todoId))
  if (at && at.ownName !== name) { entities.setInstantLabel(at.id, name); touchOccurrence(at.id) }
  // Its ✓ says the same, unless it was given a name of its own.
  const done = todoInstants(todoId).find(i => i.todo?.role === 'done')
  if (done && (done.ownName === was || isDoneNameOf(done.ownName, was)) && was !== name) {
    entities.setInstantLabel(done.id, doneLabel(name, done.ownName !== was))
    entryRenamed(done.id, done.ownName)
  }
})

/**
 * Calls a todo one of its emoji's subcategories (owner 2026-12-27), whatever else its name says kept;
 * null: none. A repeating one's go on its series and every one still to do, as its emoji does: an
 * entry counts for the repeat its name is of. `add`: a new one, added to the emoji's.
 */
export const nameTodo = undoable('Name', function nameTodo(todoId: string, name: string | null, add = false) {
  const todo = entities.getTodo(todoId)
  const tag = todo?.tag
  if (!todo || !tag) return
  if (add && name) addTagName(tag, name)
  const { names: own = [], name: habit = '' } = useEntities.getState().tags.find(t => t.id === tag) ?? {}
  // The habit's own name gives way to one, and comes back when none is left: "Meds" ↔ "Med A".
  const named = (label: string) => {
    const rest = withName(label, own, null)
    return (rest && rest.toLowerCase() !== habit.toLowerCase() ? withName(label, own, name) : name || habit) || label
  }
  const series = entities.getGroup(todo.seriesId)
  if (!series?.todo || todo.status !== 'open') { renameTodo(todoId, named(todo.ownName)); return }
  // All in one write, as an emoji goes on a series (tagSeries): saving it plans again at once.
  const open = new Set((useEntities.getState().todos ?? []).filter(t => t.seriesId === series.id && t.status === 'open').map(t => t.id))
  useEntities.setState(st => ({
    groups: (st.groups ?? []).map(g => (g.id === series.id ? { ...g, ownName: named(g.ownName) } : g)),
    todos: (st.todos ?? []).map(t => (open.has(t.id) ? { ...t, ownName: named(t.ownName) } : t)),
    instants: st.instants.map(i => (i.todo?.role === 'at' && open.has(i.todo.id) ? { ...i, ownName: named(i.ownName) } : i)),
  }))
})

/**
 * Sets or clears a todo's length (its estimate, drawn as the planned block). On a repeating
 * todo's occurrence, `later` sets it on the occurrences after it too, and on those its series
 * makes from now on: what everything on screen does (owner 2026-12-27: always).
 */
export const setTodoLength = undoable('Todo length', function setTodoLength(todoId: string, ms: number | null, which: 'this' | 'later' = 'this') {
  const todo = entities.getTodo(todoId)
  if (!todo) return
  const durationMs = ms && ms > 0 ? ms : undefined
  if (which === 'this' || !todo.seriesId) { entities.patchTodo(todoId, { durationMs }); return }
  for (const t of thisAndLater(useEntities.getState().todos ?? [], todo)) entities.patchTodo(t.id, { durationMs })
  // Its series as it is now (a split moved its `at` to a new one), else the one it was made by.
  const series = entities.getGroup(todoAt(todoInstants(todoId))?.seriesId ?? todo.seriesId)
  if (series?.todo) {
    const template = { ...series.todo }
    if (durationMs) template.durationMs = durationMs
    else delete template.durationMs
    entities.putGroup({ ...series, todo: template })
  }
})

/**
 * Extra time worked on a todo (its panel's Worked box; owner 2026-11-25): a length said without
 * when, added to what it took. Negative takes some away; none left clears it. Any todo, done or
 * not, with stretches or none.
 */
export const addTodoExtra = undoable('Time worked', function addTodoExtra(todoId: string, ms: number) {
  const todo = entities.getTodo(todoId)
  if (!todo || !Number.isFinite(ms)) return
  entities.patchTodo(todoId, { extraMs: addExtra(todo.extraMs, ms) })
})

/** Clears a todo's extra time (it was a mistake). */
export const clearTodoExtra = undoable('Clear time worked', function clearTodoExtra(todoId: string) {
  if (entities.getTodo(todoId)?.extraMs) entities.patchTodo(todoId, { extraMs: undefined })
})

/**
 * Puts a todo's extra time on the timeline as a stretch (owner 2026-11-25): a ▶ instant at `start`
 * and a ⏸ at the end (its extra time later), in its group, and the saved span between them, so it
 * counts as any stretch does; the extra time is spent. `end` given: from `end` minus its extra
 * time instead (at the cursor). The new stretch is shown. Returns its span's id.
 */
export const placeTodoExtra = undoable('Time worked on the timeline', function placeTodoExtra(todoId: string, at: { start: number } | { end: number }): string | null {
  const todo = entities.getTodo(todoId)
  const ms = todo?.extraMs ?? 0
  if (!todo || ms <= 0) return null
  const start = 'start' in at ? at.start : at.end - ms
  if (!Number.isFinite(start)) return null
  const name = todoName(todo) || formatClockCompact(start, false)
  const group = todo.collectionId ? { collectionId: todo.collectionId } : {}
  const a = entities.createInstant(start, TODO_COPY.startName(name))
  entities.patchInstant(a, () => ({ todo: { id: todoId, role: 'start' as const }, ...group }))
  const b = entities.createInstant(start + ms, TODO_COPY.pauseName(name))
  entities.patchInstant(b, () => ({ todo: { id: todoId, role: 'pause' as const }, ...group }))
  const spanId = entities.createSpan(a, b, todo.ownName, { visible: true })
  entities.patchTodo(todoId, { extraMs: undefined })
  if (spanId) showStretch(spanId)
  return spanId ?? null
})

/** Moves an unscheduled todo in its list: before `beforeId`, or to the end. */
export const reorderTodo = undoable('Reorder todos', function reorderTodo(todoId: string, beforeId: string | null) {
  const list = (useEntities.getState().todos ?? []).filter(t => t.status === 'open' && t.id !== todoId).sort((a, b) => a.order - b.order)
  const at = beforeId ? list.findIndex(t => t.id === beforeId) : -1
  const next = [...list]
  const moving = entities.getTodo(todoId)
  if (!moving) return
  next.splice(at < 0 ? next.length : at, 0, moving)
  next.forEach((t, k) => { if (t.order !== k) entities.patchTodo(t.id, { order: k }) })
})

/** Goes to a todo's `at` on the timeline (a Todos row), or its ✓ once done. */
export function showTodo(todoId: string) {
  const mine = todoInstants(todoId)
  // Worked on: its latest stretch (the one counting, if one is).
  const todo = entities.getTodo(todoId)
  const last = todoStretches(mine, useEntities.getState().spans, nowTime(), todo?.startedId).pop()
  if (last?.spanId) { showStretch(last.spanId); return }
  const counting = countingInstant(mine, nowTime(), todo?.startedId)
  const target = counting ?? todoAt(mine) ?? mine.filter(i => i.todo?.role === 'done').pop() ?? mine[mine.length - 1]
  if (target) focusInstant(target.id)
}

/** Goes to one of a todo's stretches (the latest, from its row; any, from its ⋯): focused, the view fit to it. */
export function showStretch(spanId: string) {
  focusSpan(spanId)
}

/**
 * A repeating todo's occurrence still open when the next one arrives is passed (domain/todos
 * passedTodos): it stops counting with nothing saved, its alarms still to ring are cancelled,
 * and nothing is moved or carried over. Run on start and when an occurrence arrives (services/todoSync).
 */
export function passTodos() {
  const now = Date.now()
  const { todos, instants } = useEntities.getState()
  for (const id of passedTodos(todos ?? [], storedInstants(instants), now)) {
    stopCounting(id)
    const at = todoAt(todoInstants(id))
    if (at) { quietTodoAlarms(at.id); const kept = entities.getInstant(at.id); if (kept) dropArmedAlarms(kept, now) }
    entities.patchTodo(id, { status: 'passed', closedAt: now })
  }
}

/** Opens the todo capture box (N): a name and Enter, from anywhere. */
export const openCapture = () => ui.setCapture(true)

/** The todo an instant's box stands for: its own, or for a repeating todo's computed one (no record yet) the series' next to do. */
export function boxTodoId(inst: Pick<InstantRecord, 'todo' | 'seriesId'>): string | null {
  if (inst.todo) return inst.todo.id
  const open = (useEntities.getState().todos ?? []).filter(t => t.seriesId && t.seriesId === inst.seriesId && t.status === 'open' && t.occurrence)
  return open.reduce<TodoRecord | null>((a, t) => (!a || t.occurrence! < a.occurrence! ? t : a), null)?.id ?? null
}

/** Its todo in the Todos tab (a long-press on its box): the tab opens (the drawer too), its row scrolls into view, lit, with its panel open. */
export function findTodo(todoId: string) {
  ui.clearAgendaSearch()
  ui.setListTab('todos')
  if (useLayout.getState().agendaPlacement === 'drawer') ui.openAgenda()
  ui.findTodo(todoId)
}

/**
 * A tap on a todo's row in the Android app's Todos widget: one on the timeline (scheduled, worked
 * on or done there) goes there, as its Todos row does (the drawer closed so it isn't hidden);
 * one with nothing on the timeline (unscheduled) opens the Todos tab at its row.
 */
export function openTodoFromWidget(todoId: string) {
  if (todoInstants(todoId).length === 0) { findTodo(todoId); return }
  showTodo(todoId)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
}

/** The Todos tab, shown (never closed, unlike the Todo button's toggle): the Android app's widgets. */
export function showTodosTab() {
  ui.clearAgendaSearch()
  ui.setListTab('todos')
  if (useLayout.getState().agendaPlacement === 'drawer') ui.openAgenda()
}

/**
 * The Todo button: the Agenda's Todos tab, opening the drawer when the Agenda is one (tapped
 * again while the drawer shows it, it closes).
 */
export const openTodos = () => openListTab('todos')
/** The review of emoji in names (docs/prd_habits.md §2.3), from Settings › Data: the Habits tab with it open. */
export function openTagReview() {
  ui.setListTab('habits')
  ui.openHabit(null)
  ui.setTagReviewOpen(true)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.openAgenda()
}

/** The Alarm button's long-press: the Agenda's Alarms tab (every alarm, like a clock app's list). */
export const openAlarms = () => openListTab('alarms')

/** Shows one of the Agenda's tabs (opening the drawer); again while it shows, closes the drawer. */
function openListTab(tab: ListTab) {
  const drawer = useLayout.getState().agendaPlacement === 'drawer'
  const { agendaOpen, listTab } = useUi.getState()
  if (drawer && agendaOpen && listTab === tab) { ui.closeAgenda(); return }
  ui.setListTab(tab)
  if (drawer) ui.openAgenda()
}

// ---------------------------------------------------------------------------
// Undo and redo (store/history): every operation above that changes saved data is a command.

/** A move or naming in progress is let go first: undo acts on what was done, not on what is half done. */
function beforeHistoryStep() {
  const s = v()
  if (s.moveMode) view.setMoveMode(null)
  if (s.movePending) { moveSeq++; view.setMovePending(false) }
  if (s.editingInstantId) view.editInstant(null)
  if (s.editingSpanId) view.editSpan(null)
  ui.closeLaneTools()
}

/**
 * After an undo or redo: what refers to records no longer there lets go of them (the view's
 * selection and focus, a selected bell, an alarm ringing for an instant that is gone), as an
 * import does. The view stays where it is (undo is data only).
 */
function afterHistoryStep() {
  const { instants, spans } = useEntities.getState()
  const ids = new Set(instants.map(i => i.id))
  const spanIds = new Set(spans.map(sp => sp.id))
  const s = v()
  if ((s.viewFocusMode === 'instant' && s.focusedInstantId && !ids.has(s.focusedInstantId))
    || (s.viewFocusMode === 'span' && s.focusedSpanId && !spanIds.has(s.focusedSpanId))) focusCursorAt(frame().center, false)
  const after = v()
  const refs = [after.currentSelectedInstantId, after.secondarySelectedInstantId, after.focusedInstantId, after.editingInstantId, ...after.focusHistory]
  for (const id of new Set(refs)) if (id && !ids.has(id)) view.forgetInstant(id)
  for (const id of [after.selectedSpanId, after.focusedSpanId, after.editingSpanId]) if (id && !spanIds.has(id)) forgetSpan(id)
  for (const r of useAlarms.getState().ringing) if (!findAlarm(entities.getInstant(r.instantId), r.alarmId)) dismiss(ringKey(r.instantId, r.alarmId))
  for (const c of useAlarms.getState().chimes) if (!findAlarm(entities.getInstant(c.instantId), c.alarmId)) clearChimeCard(ringKey(c.instantId, c.alarmId))
  const { selectedBell, seriesHint } = useUi.getState()
  if (selectedBell && !instants.some(i => i.alarms?.some(a => a.id === selectedBell))) ui.selectBell(null)
  if (seriesHint && !ids.has(seriesHint)) ui.showSeriesHint(null)
}

/**
 * After each operation (undo and redo too): a forecast held because it is selected, was selected
 * before or is focused, whose repeat no longer comes then (a choice picked before it, a Reset, a
 * Done), is let go. Kept, it would show as one still to come. One made there now takes its place.
 */
function dropStaleForecasts() {
  if (v().moveMode) return
  const { instants, todos } = useEntities.getState()
  const held = instants.filter(i => i.virtual && i.seriesId)
  if (held.length === 0) return
  const now = nowTime()
  const stored = storedInstants(instants)
  for (const h of held) {
    const series = entities.getGroup(h.seriesId)
    if (series && !nextAfterDone(series)) continue
    if (series && virtualOccurrences([series], stored, now, now, h.tsEpochMs, todos ?? []).some(i => i.id === h.id && i.tsEpochMs === h.tsEpochMs)) continue
    const s = v()
    const focused = s.viewFocusMode === 'instant' && s.focusedInstantId === h.id
    const selected = s.currentSelectedInstantId === h.id
    const made = stored.find(i => i.seriesId === h.seriesId && i.tsEpochMs === h.tsEpochMs)
    if (focused) { if (made) focusInstant(made.id, false); else focusCursorAt(h.tsEpochMs, false) }
    view.forgetInstant(h.id)
    if (selected && made) selectInstant(made.id)
  }
  releaseVirtuals()
}
useHistory.subscribe(dropStaleForecasts)

/** Takes back the last operation that changed data (the Undo button, Ctrl+Z, U). */
export function undo() {
  beforeHistoryStep()
  const label = history.undo()
  if (!label) return
  afterHistoryStep()
  ui.showToast(HISTORY_COPY.undone(label), { label: HISTORY_COPY.redo, run: redo })
}

/** Does again what undo took back (the Redo button, Ctrl+Shift+Z or Ctrl+Y, Shift+U). */
export function redo() {
  beforeHistoryStep()
  const label = history.redo()
  if (!label) return
  afterHistoryStep()
  ui.showToast(HISTORY_COPY.redone(label), { label: HISTORY_COPY.undo, run: undo })
}

// ---------------------------------------------------------------------------
// Backup: export and import

/** Everything worth keeping as one backup: the settings and the saved instants and spans. */
/**
 * Settings and data in one file. `collections`: only those groups' data (domain/collections
 * dataForCollections); `settings: false` leaves the settings out (sharing a group).
 */
export function exportBackup(date = new Date(), opts: { collections?: ReadonlySet<string>; settings?: boolean } = {}): Backup {
  const { collections } = opts
  // The migration marker is per device, not a preference.
  const preferences: Partial<SettingsState> = { ...useSettings.getState() }
  delete preferences.layoutVersion
  const { autoDismissMs, unattended } = useAlarms.getState()
  const { showImpliedSelectedNow, showImpliedSelectedPrev, timeIncrement } = v()
  const { spans, groups, collections: mine, todos, tags } = useEntities.getState()
  const instants = storedInstants(useEntities.getState().instants)
  const all = { instants, spans, groups: groups ?? [], collections: mine, todos: todos ?? [], tags: tags ?? [] }
  const picked = collections ? dataForCollections(all, collections) : all
  // A group's file carries the tags its instants and todos use.
  const used = new Set([...picked.instants.map(i => i.tag), ...picked.todos.map(t => t.tag), ...picked.groups.map(g => g.todo?.tag)].filter(Boolean))
  const data = collections ? { ...picked, tags: picked.tags.filter(t => used.has(t.id)) } : picked
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: date.toISOString(),
    ...(opts.settings === false ? {} : {
      settings: {
        preferences,
        alarms: { autoDismissMs, unattended },
        view: { showImpliedSelectedNow, showImpliedSelectedPrev, timeIncrement },
      },
    }),
    data,
  }
}

export interface ImportChoice {
  settings: boolean
  data: boolean
  /** Data only: replace everything, or combine with what is here. */
  mode: ImportMode
  /** Combining: where each of the file's groups goes (domain/collections); absent = as in the file. */
  groups?: readonly ImportGroupRow[]
}

/** Applies the chosen parts of a (parsed) backup. */
export function importBackup(backup: Backup, choice: ImportChoice) {
  if (choice.settings && backup.settings) {
    const { preferences, alarms, view: viewPrefs } = backup.settings
    // The migration marker stays this device's: its one-time migrations already ran here.
    useSettings.setState({ ...sanitizeSettings(preferences), layoutVersion: useSettings.getState().layoutVersion })
    useAlarms.setState(sanitizeAlarmPrefs(alarms))
    if (typeof viewPrefs.showImpliedSelectedNow === 'boolean') view.setImpliedVisible('selected-now', viewPrefs.showImpliedSelectedNow)
    if (typeof viewPrefs.showImpliedSelectedPrev === 'boolean') view.setImpliedVisible('selected-prev', viewPrefs.showImpliedSelectedPrev)
    const inc = TIME_INCREMENT_OPTIONS.find(o => o.value === viewPrefs.timeIncrement)
    if (inc) view.setTimeIncrement(inc.value)
  }
  if (choice.data && backup.data) {
    const before = useEntities.getState()
    // Combining maps the file's groups as chosen (new, into yours, or left out); replacing takes the file's.
    const mapped = choice.mode === 'combine' && choice.groups ? mapImport(backup.data, choice.groups) : null
    const merged = importedData(before, mapped ? mapped.data : backup.data, choice.mode)
    const synced = syncFavorites(merged.instants, orderSpans(merged.instants, merged.spans))
    const collections = choice.mode === 'replace'
      ? sanitizeCollections(backup.data.collections ?? [])
      : [...before.collections, ...(mapped?.added ?? [])]
    const todos = merged.todos ?? []
    const next = { instants: syncAlarmVisibility(synced.instants, nowTime()), spans: synced.spans, groups: merged.groups ?? [], collections, todos, tags: syncTags(merged.tags ?? [], synced.instants, todos) }
    putAllData(next)
    // The data was replaced: what undo would put back no longer fits it.
    history.clear()
  }
}

/**
 * Puts `next` in place of all the data (an import, a reset): alarms ringing for instants that go
 * are dismissed, and the view lets go of what went (selection, focus, a move) first.
 */
function putAllData(next: Pick<EntitiesState, 'instants' | 'spans' | 'groups' | 'collections' | 'todos' | 'tags'>) {
  const before = useEntities.getState()
  const instantIds = new Set(next.instants.map(i => i.id))
  const spanIds = new Set(next.spans.map(sp => sp.id))
  const lostFocus = v().viewFocusMode === 'instant' && !!v().focusedInstantId && !instantIds.has(v().focusedInstantId!)
  const mm = v().moveMode
  if (mm && !instantIds.has(mm.instantId)) view.setMoveMode(null)
  for (const r of useAlarms.getState().ringing) if (!instantIds.has(r.instantId)) dismiss(ringKey(r.instantId, r.alarmId))
  for (const sp of before.spans) if (!spanIds.has(sp.id)) forgetSpan(sp.id)
  for (const i of before.instants) if (!instantIds.has(i.id)) view.forgetInstant(i.id)
  if (lostFocus) focusCursorAt(v().timeCenter, false)
  useEntities.setState(next)
}

// ---------------------------------------------------------------------------
// Reset (Settings › Data › Start over; each confirmed by typing "reset")

/**
 * Every setting back to how a new install has it: preferences, places and zones, alarm settings,
 * the view's preferences, recent timers and alarms. Not undoable (settings never are); the data stays.
 */
export function resetSettings() {
  useSettings.setState({ ...sanitizeSettings({}), layoutVersion: useSettings.getState().layoutVersion })
  useAlarms.setState(sanitizeAlarmPrefs({}))
  const fresh = initialViewState()
  view.setImpliedVisible('selected-now', fresh.showImpliedSelectedNow)
  view.setImpliedVisible('selected-prev', fresh.showImpliedSelectedPrev)
  view.setTimeIncrement(fresh.timeIncrement)
  useQuick.setState({ recentTimers: [], recentAlarms: [] })
}

/**
 * All the data gone: instants, spans, repeats, todos, habits and every group, Default emptied and
 * named as new (it always stays). The stopwatch stops. One step that Undo takes back.
 */
export const deleteAllData = undoable('Delete all data', function deleteAllData() {
  ui.openHabit(null)
  ui.openRow(null)
  putAllData({ instants: [], spans: [], groups: [], collections: sanitizeCollections([]), todos: [], tags: [] })
  quick.resetStopwatch()
  useAlarms.setState({ chimes: [] })
})

/**
 * Every alarm gone, rung or still to ring (ringing ones are dismissed first), and repeats make
 * their occurrences with none from now on. Instants, timers and todos stay. One step Undo takes back.
 */
export const deleteAllAlarms = undoable('Delete all alarms', function deleteAllAlarms() {
  for (const r of useAlarms.getState().ringing) dismiss(ringKey(r.instantId, r.alarmId))
  useAlarms.setState({ chimes: [] })
  ui.selectBell(null)
  ui.setTypingBell(null)
  useEntities.setState(s => ({
    instants: s.instants.map(i => {
      if (!i.alarms) return i
      const { alarms: _gone, ...rest } = i
      void _gone
      return rest
    }),
    groups: (s.groups ?? []).map(g => (g.kind === 'series' && g.alarms.length > 0 ? { ...g, alarms: [] } : g)),
  }))
})

// ---------------------------------------------------------------------------
// Habits and emoji tags (docs/prd_habits.md)

/**
 * Puts an emoji tag on an instant, or takes it off (undefined). On a todo's plan (`at`, `was`) the
 * tag is its todo's (and a repeating todo's later ones'): the plan only shows it. Put on an actual
 * near a due todo with the same tag, it offers to make the instant that todo's Done (§2.6).
 */
export const setTag = undoable('Tag', function setTag(instantId: string, tag: string | undefined) {
  const before = entities.getInstant(instantId)
  if (!before) return
  // An entry that took a todo's place, given another emoji (or none), isn't that todo's after all.
  if (before.todo?.own && (before.tag ?? entities.getTodo(before.todo.id)?.tag) !== tag) giveBack(instantId)
  const inst = entities.getInstant(instantId)!
  // A repeat's occurrence (or a repeating todo's plan or ✓): the whole series, past and ahead, at once.
  const series = seriesOfTagged(inst)
  if (series) { tagSeries(series, tag); return }
  if (inst.todo && (inst.todo.role === 'at' || inst.todo.role === 'was')) { setTodoTagNow(inst.todo.id, tag); return }
  if (inst.tag === tag) return
  entities.setInstantTag(instantId, tag, nowTime())
  if (tag) stopwatchTakesHabit(inst)
  if (tag && !countEntry(instantId)) offerDoneMatch(instantId)
})

/**
 * A stopwatch's start tagged (the gym, timed with the stopwatch): its default "Stopwatch" goes,
 * from the start and from the run it starts, so both read as the habit (an unnamed tagged chip
 * says its habit's name; its span lends it, useSpanLabel). A name typed over it stays.
 */
function stopwatchTakesHabit(inst: InstantRecord) {
  if (inst.ownName !== stopwatchStartLabel) return
  entities.setInstantLabel(inst.id, '')
  for (const sp of useEntities.getState().spans) {
    if (sp.startInstantId === inst.id && sp.label === stopwatchStartLabel) entities.setSpanLabel(sp.id, '')
  }
}

/** The run's name for a stopwatch from `start`: "Stopwatch", or none once its start is a habit's or a todo's. */
const runLabel = (start: string) => { const i = entities.getInstant(start); return i?.tag || i?.todo ? '' : stopwatchStartLabel }

/** A todo's tag; a repeating one's goes on its whole series (every one of its todos, their ✓s and what makes the next ones). */
export const setTodoTag = undoable('Tag', (todoId: string, tag: string | undefined) => setTodoTagNow(todoId, tag))
function setTodoTagNow(todoId: string, tag: string | undefined) {
  const todo = entities.getTodo(todoId)
  if (!todo) return
  const series = entities.getGroup(todo.seriesId ?? todoAt(todoInstants(todoId))?.seriesId)
  if (series) { tagSeries(series, tag); return }
  entities.setTodoTag(todoId, tag, nowTime())
  // Its ✓ counts for the habit: it follows.
  for (const i of todoInstants(todoId)) if (i.todo?.role === 'done') entities.setInstantTag(i.id, tag, nowTime())
}

/** The series an instant's tag belongs to: its own (an occurrence), or its repeating todo's. */
function seriesOfTagged(inst: InstantRecord): GroupRecord | undefined {
  if (inst.seriesId) return entities.getGroup(inst.seriesId)
  const todo = inst.todo ? entities.getTodo(inst.todo.id) : undefined
  return todo?.seriesId ? entities.getGroup(todo.seriesId) : undefined
}

/**
 * One emoji for a whole series (owner 2026-12-14: never different per occurrence, and no asking):
 * the series itself (so the ones it makes, and those computed ahead, carry it), every occurrence
 * stored, past and ahead, and for a repeating todo every one of its todos and their ✓s.
 */
function tagSeries(series: GroupRecord, tag: string | undefined) {
  const now = nowTime()
  const repeatingTodo = !!series.todo
  const todoIds = new Set((useEntities.getState().todos ?? []).filter(t => t.seriesId === series.id).map(t => t.id))
  const { tag: _old, ...rest } = series
  void _old
  const todo = series.todo ? (({ tag: _t, ...r }) => { void _t; return tag ? { ...r, tag } : r })(series.todo) : undefined
  const next: GroupRecord = { ...rest, ...(todo ? { todo } : {}), ...(tag && !repeatingTodo ? { tag } : {}) }
  // All in one write: saving a series plans again at once (services/seriesSync), and syncSeries
  // would find its todos still without the emoji and tag them again, without end.
  useEntities.setState(st => ({
    groups: [...(st.groups ?? []).filter(g => g.id !== next.id), next],
    instants: st.instants.map(i => {
      const done = !!i.todo && i.todo.role === 'done' && todoIds.has(i.todo.id)
      // A plain series' occurrences take it; a repeating todo's plans don't (only its ✓s count): one they held goes.
      const mine = done || (!repeatingTodo && i.seriesId === series.id && !i.todo)
      const plan = repeatingTodo && i.seriesId === series.id && (i.todo?.role === 'at' || i.todo?.role === 'was')
      if (plan && i.tag) { const { tag: _p, ...r } = i; void _p; return r }
      if (!mine || i.tag === tag) return i
      if (tag) return { ...i, tag }
      const { tag: _t, ...r } = i
      void _t
      return r
    }),
    todos: (st.todos ?? []).map(t => {
      if (!todoIds.has(t.id) || t.tag === tag) return t
      if (tag) return { ...t, tag }
      const { tag: _t, ...r } = t
      void _t
      return r
    }),
  }))
  if (tag) {
    entities.touchTag(tag, now)
    // A new habit takes the repeat's name ("Take meds"), unless it has one (or was left blank on purpose).
    const rec = useEntities.getState().tags.find(t => t.id === tag)
    const name = splitLeadingTag(series.ownName).name.trim()
    if (rec && rec.name === undefined && name) entities.putTag({ ...rec, name: name.slice(0, 80) })
  }
}

/** The tag typed at the start of a name (§2.3): "💊 Take meds" tags it 💊 and is named "Take meds". */
export function nameAndTag(label: string): { name: string; tag?: string } {
  return splitLeadingTag(label)
}

/**
 * An instant just given a habit's emoji counts for the habit's repeating todo, when its next one
 * is counted from the last time (docs/prd_reminders.md §3; owner 2026-12-24: assumed, not asked):
 * it takes the next one's place, however early, and the next is counted from it. The start of a
 * running stopwatch is that todo started (§2.4); Stop is its ✓. Returns whether the rule spoke for
 * it: false leaves the old offer (offerDoneMatch).
 */
function countEntry(instantId: string): boolean {
  const inst = entities.getInstant(instantId)
  if (!inst?.tag || inst.todo) return true
  const { todos, instants, groups, tags } = useEntities.getState()
  const t = getTunables()
  const now = nowTime()
  const found = entryCountsFor(inst.tag, inst.tsEpochMs, now, { groups: groups ?? [], todos: todos ?? [], instants: storedInstants(instants), tags: tags ?? [] }, { beforeH: t.tagMatchBeforeH, afterH: t.tagMatchAfterH }, inst.ownName)
  if (found === null) return false
  if (found === 'none') return true
  if (isRunStart(instantId)) startWithEntry(found.todoId, inst, now)
  else doneTodo(found.todoId, { instantId, entry: true })
  return true
}

/**
 * A running stopwatch's start becomes where a todo counts from: in its plan's place when that is
 * still ahead, else a ▶ beside the plan that has come. Its emoji is its todo's now: the ✓ is the
 * entry, with the time worked.
 */
function startWithEntry(todoId: string, own: InstantRecord, now: number) {
  const todo = entities.getTodo(todoId)
  if (!todo) return
  const at = todoAt(todoInstants(todoId))
  silenceTodo(todoId)
  const early = !!at && at.tsEpochMs > now && !hasRung(at, now)
  if (early) donePlan(at, own, now)
  else if (at) dropArmedAlarms(entities.getInstant(at.id) ?? at, now)
  const name = early || !at ? todo.ownName : TODO_COPY.startName(todoName(todo))
  entities.patchInstant(own.id, i => ({
    todo: { id: todoId, role: early || !at ? 'at' as const : 'start' as const, own: true as const }, tag: undefined,
    ...(todo.collectionId ? { collectionId: todo.collectionId } : {}), ...(i.ownName.trim() ? {} : { ownName: name }),
  }))
  entities.patchTodo(todoId, { startedId: own.id, ...(early ? { plannedTs: at.tsEpochMs } : {}) })
}

/**
 * The opposite of countEntry (its emoji changed or taken off, or it is deleted): the entry is a
 * plain instant again, and its todo is open again where it was planned, the next one made from it
 * gone. When others were closed since, its todo's record just goes: they say what comes next.
 */
function giveBack(instantId: string) {
  const inst = entities.getInstant(instantId)
  const todo = inst?.todo?.own ? entities.getTodo(inst.todo.id) : undefined
  if (!inst?.todo) return
  const now = nowTime()
  const rang = (inst.alarms ?? []).filter(a => a.answered)
  const named = todo && (inst.ownName === todo.ownName || inst.ownName === TODO_COPY.startName(todoName(todo)))
  entities.patchInstant(instantId, i => ({
    todo: undefined, seriesId: undefined, occurrence: undefined, alarms: i.alarms?.filter(a => !a.answered),
    ...(named && inst.todo?.role !== 'done' ? { ownName: '' } : {}),
  }))
  // Where a todo done since was started: its ✓ stands.
  if (!todo || (inst.todo.role !== 'done' && todo.status !== 'open')) return
  const series = entities.getGroup(todo.seriesId)
  if (series && nextAfterDone(series) && todo.status !== 'open') {
    const own = (useEntities.getState().todos ?? []).filter(t => t.seriesId === series.id && t.id !== todo.id)
    if (lastClosedTs(own, useEntities.getState().instants) > inst.tsEpochMs) {
      for (const i of todoInstants(todo.id)) entities.setInstantTodo(i.id, null)
      entities.removeTodo(todo.id)
      return
    }
    dropLaterOnes(series.id, todo, inst.tsEpochMs)
  }
  const bare = withChoice(todo.ownName, series?.todo?.gaps, null)
  entities.patchTodo(todo.id, { status: 'open', closedAt: undefined, startedId: undefined, plannedTs: undefined, ownName: bare })
  if (todo.plannedTs === undefined || todoAt(todoInstants(todo.id))) return
  // Its plan went when the entry took its place: again where it was, what rang where it rang, the rest to ring if still ahead.
  const planTs = todo.plannedTs
  const id = entities.createInstant(planTs, bare)
  const alarms = [...(keepRingTimes(rang, planTs - inst.tsEpochMs) ?? []), ...alarmsAgain(series, planTs, now)]
  entities.patchInstant(id, () => ({
    todo: { id: todo.id, role: 'at' as const }, ...(alarms.length > 0 ? { alarms } : {}),
    ...(todo.seriesId && todo.occurrence ? { seriesId: todo.seriesId, occurrence: todo.occurrence } : {}),
    ...(todo.collectionId ? { collectionId: todo.collectionId } : {}),
  }))
}

/**
 * §2.6: a tag just put on an instant, near an open todo with that tag (due up to `tagMatchBeforeH`
 * before it or `tagMatchAfterH` after): a toast offers to make the instant that todo's Done.
 */
function offerDoneMatch(instantId: string) {
  const inst = entities.getInstant(instantId)
  if (!inst?.tag || inst.todo) return
  const { todos, instants, groups, tags } = useEntities.getState()
  const t = getTunables()
  const m = matchDueTodo(notOther(todos ?? [], inst.tag, inst.ownName, { groups: groups ?? [], tags: tags ?? [] }), storedInstants(instants), inst.tag, inst.tsEpochMs, t.tagMatchBeforeH, t.tagMatchAfterH)
  if (!m) return
  const todo = entities.getTodo(m.todoId)
  if (!todo) return
  ui.showToast(`${inst.tag} ${HABIT_UI.doneMatch(todoName(todo), m.atTs !== undefined ? formatClockCompact(m.atTs, false) : TODO_COPY.now)}`,
    { label: HABIT_UI.doneMatchAction, run: () => doneTodoWith(m.todoId, instantId) }, undefined, 10_000)
}

/**
 * The instant dropped for a todo is its Done (§2.6): it takes the ✓'s part where it is, and the
 * next one counts from its time. Done late on a schedule, a toast offers to move the next one or
 * count from done from now on (§2.7).
 */
export function doneTodoWith(todoId: string, instantId: string) {
  const plan = todoAt(todoInstants(todoId))
  const done = doneTodo(todoId, { instantId })
  if (done) offerLateShift(todoId, plan?.tsEpochMs, entities.getInstant(done)?.tsEpochMs)
}

/** A repeating todo done more than `lateShiftMin` late on its schedule: move only the next one as late, or count from done from now on. */
function offerLateShift(todoId: string, plannedTs: number | undefined, doneTs: number | undefined) {
  const todo = entities.getTodo(todoId)
  const series = entities.getGroup(todo?.seriesId)
  if (!todo || !series || plannedTs === undefined || doneTs === undefined || nextAfterDone(series)) return
  const late = doneTs - plannedTs
  if (late < getTunables().lateShiftMin * MINUTE) return
  const next = storedInstants(useEntities.getState().instants)
    .filter(i => i.seriesId === todo.seriesId && i.todo?.role === 'at' && i.tsEpochMs > plannedTs && entities.getTodo(i.todo.id)?.status === 'open')
    .sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
  if (!next?.todo) return
  const nextTodo = next.todo.id
  const to = doneTs + (next.tsEpochMs - plannedTs)
  ui.showToast(HABIT_UI.doneLate(todoName(todo, next), formatClockCompact(doneTs, false), formatClockCompact(next.tsEpochMs, false)),
    { label: HABIT_UI.moveNext(formatClockCompact(to, false)), run: () => rescheduleTodo(nextTodo, to) },
    [{ label: HABIT_UI.fromDone, run: () => setTodoRepeatAfter(series.id, 'done') }], 12_000)
}

/** A habit's ＋ (the Habits tab): logs it at Now, tagged, and offers to name it ("182.4"). */
/**
 * Logs a habit now (the Habits tab's ＋): an instant at Now with its emoji, selected with its name
 * box open on the timeline, as the Now tag's ＋ drops one; the drawer closes to show it. Near a due
 * todo of it, a toast offers to make it the todo's Done.
 */
export const logHabit = undoable('Log habit', function logHabit(tag: string): string {
  endNaming()
  const now = nowTime()
  const id = entities.createInstant(now, '')
  entities.setInstantTag(id, tag, now)
  engine.stopMomentum()
  engine.beginTransition()
  view.setFocus('now')
  view.selectInstant(id)
  view.editInstant(id)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
  if (!countEntry(id)) offerDoneMatch(id)
  return id
})

/**
 * A habit made from the Habits tab (＋ New habit): its record, with nothing tagged yet, unnamed
 * unless a name came with it ("🧘 Yoga" typed in the picker). One archived, or listed under Tags, is with the habits again.
 */
export const addHabit = undoable('New habit', function addHabit(tag: string, name?: string) {
  const now = nowTime()
  const had = useEntities.getState().tags.find(t => t.id === tag)
  const { archived: _a, kind: _k, ...rest } = had ?? { id: tag, usedAt: now, createdAt: now }
  void _a
  void _k
  const n = name?.trim().slice(0, 80)
  entities.putTag({ ...rest, ...(n ? { name: n } : {}) })
})

/**
 * A habit's emoji changed: everything holding it takes the new one (domain/habitTags retag). Onto a
 * habit already there, the two become one. Its zoom setting and its page's chart go along (copied:
 * Undo finds them still there), as does a timeline filter on it; its page stays open on the new emoji.
 */
export const changeHabitEmoji = undoable('Change emoji', function changeHabitEmoji(from: string, to: string) {
  if (from === to) return
  useEntities.setState(s => retag({ instants: s.instants, todos: s.todos ?? [], groups: s.groups ?? [], tags: s.tags ?? [] }, from, to))
  const st = useSettings.getState()
  const vis = st.groupVisibility[habitKey(from)]
  if (vis && !st.groupVisibility[habitKey(to)]) settings.setGroupVisibility(habitKey(to), vis)
  if (st.timelineFilter.includes(from)) settings.setTimelineFilter(st.timelineFilter.map(t => (t === from ? to : t)))
  // Its page's chart too (copied, as its zoom setting is).
  const chart = st.habitCharts[from]
  if (chart && !st.habitCharts[to]) settings.setHabitChart(to, chart)
  const as = st.habitNumbers[from]
  if (as && !st.habitNumbers[to]) settings.setHabitNumbers(to, as)
  if (useUi.getState().habitOpen === from) ui.openHabit(to)
})

/** A habit dragged to index `to` of the tab's order (`ids`, as shown): every habit not archived takes a place. */
export const moveHabit = undoable('Reorder habits', function moveHabit(ids: readonly string[], id: string, to: number) {
  const places = movedOrder(ids, id, to)
  useEntities.setState(s => ({ tags: s.tags.map(t => (places.has(t.id) ? { ...t, order: places.get(t.id)! } : t)) }))
})

/** Back to last used first: the places go. */
export const clearHabitOrder = undoable('Sort habits by last used', function clearHabitOrder() {
  useEntities.setState(s => ({ tags: s.tags.map(t => (t.order === undefined ? t : (({ order: _o, ...r }) => { void _o; return r })(t))) }))
})

/**
 * Names a habit. Empty: unnamed again (it shows "Name this…" where a name goes); only spaces: blank
 * on purpose (the habit is its emoji alone, and nothing asks for a name).
 */
export const renameTag = undoable('Name habit', function renameTag(tag: string, name: string) {
  const rec = useEntities.getState().tags.find(t => t.id === tag) ?? { id: tag, usedAt: nowTime(), createdAt: nowTime() }
  const n = name.trim().slice(0, 80)
  const { name: _old, ...rest } = rec
  void _old
  entities.putTag(n || name.length > 0 ? { ...rest, name: n } : rest)
})

/** A habit's page in the Agenda's Habits tab (a long-press on its emoji anywhere). */
export function openHabitPage(tag: string) {
  ui.setListTab('habits')
  ui.setTagReviewOpen(false)
  ui.openHabit(tag)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.openAgenda()
}

/** A repeating todo's stats (its panel): its emoji's habit page, or, without one, a page of its own. */
export function openRepeatStats(seriesId: string) {
  openHabitPage(seriesTag(entities.getGroup(seriesId)) ?? repeatPageId(seriesId))
}

/** Back from a repeating todo's own stats, to the Todos tab it came from. */
export function closeRepeatStats() {
  ui.openHabit(null)
  ui.setListTab('todos')
}

/**
 * A double tap on a habit chart's column: the timeline shows that day, week or month whole (a
 * little room either side), the free cursor at its middle; the drawer closes to show it.
 */
export function showPeriod(start: number, end: number) {
  const { center, width } = periodView(start, end)
  engine.stopMomentum()
  engine.beginTransition()
  endNaming()
  view.setFocus('cursor')
  view.setTimeCenter(center)
  view.setTimeWidth(width)
  refreshLock()
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
}

export const archiveTag = undoable('Archive habit', function archiveTag(tag: string, archived: boolean) {
  const rec = useEntities.getState().tags.find(t => t.id === tag)
  if (!rec) return
  const { archived: _a, ...rest } = rec
  void _a
  entities.putTag(archived ? { ...rest, archived: true } : rest)
})

/** Lists an emoji under Tags instead of Habits, or back (TagRecord.kind). Its place in your order goes. */
export const setTagKind = undoable('Move between Habits and Tags', function setTagKind(tag: string, kind: 'habit' | 'tag') {
  const rec = useEntities.getState().tags.find(t => t.id === tag)
  if (!rec || (rec.kind === 'tag') === (kind === 'tag')) return
  const { kind: _k, order: _o, ...rest } = rec
  void _k
  void _o
  entities.putTag(kind === 'tag' ? { ...rest, kind: 'tag' } : rest)
})

/** Takes a tag off every instant and todo (and series template); its record goes. */
export const removeTagEverywhere = undoable('Delete habit', function removeTagEverywhere(tag: string) {
  useEntities.setState(s => ({
    instants: s.instants.map(i => (i.tag === tag ? (({ tag: _t, ...r }) => { void _t; return r })(i) : i)),
    todos: (s.todos ?? []).map(t => (t.tag === tag ? (({ tag: _t, ...r }) => { void _t; return r })(t) : t)),
    groups: (s.groups ?? []).map(g => {
      const noTodoTag = g.todo?.tag === tag ? { ...g, todo: (({ tag: _t, ...r }) => { void _t; return r })(g.todo) } : g
      return noTodoTag.tag === tag ? (({ tag: _t, ...r }) => { void _t; return r })(noTodoTag) : noTodoTag
    }),
    tags: s.tags.filter(t => t.id !== tag),
  }))
  const f = useSettings.getState().timelineFilter
  if (f.includes(tag)) settings.setTimelineFilter(f.filter(x => x !== tag))
})

/** One reviewed name (§2.3): the emoji it gives as a tag, and the name it leaves. */
export interface TagReviewChoice { row: TagReviewRow; option: number; ticked: boolean }

/** The review of names with emoji (§2.3): ticked ones get their emoji as the tag; every row shown is marked reviewed. */
export const applyTagReview = undoable('Tag names', function applyTagReview(choices: readonly TagReviewChoice[]): number {
  const now = nowTime()
  let n = 0
  for (const c of choices) {
    if (!c.ticked) continue
    const o = c.row.options[Math.min(c.option, c.row.options.length - 1)]
    if (c.row.kind === 'instant') {
      const inst = entities.getInstant(c.row.id)
      if (!inst || inst.tag) continue
      const series = inst.seriesId ? entities.getGroup(inst.seriesId) : undefined
      if (series) {
        // An occurrence: its whole series, and the name it repeats loses the emoji everywhere.
        tagSeries(series, o.tag)
        const old = inst.ownName
        const g = entities.getGroup(series.id)
        if (g && g.ownName === old) entities.putGroup({ ...g, ownName: o.name })
        useEntities.setState(st => ({ instants: st.instants.map(i => (i.seriesId === series.id && i.ownName === old ? { ...i, ownName: o.name } : i)) }))
      } else {
        entities.patchInstant(inst.id, () => ({ tag: o.tag, ownName: o.name }))
      }
      entities.touchTag(o.tag, Math.max(now - 1, inst.tsEpochMs))
    } else {
      const todo = entities.getTodo(c.row.id)
      if (!todo || todo.tag) continue
      entities.patchTodo(todo.id, { tag: o.tag, ...(o.name.trim() ? { ownName: o.name } : {}) })
      const at = todoAt(todoInstants(todo.id))
      if (at && o.name.trim()) entities.setInstantLabel(at.id, o.name)
      entities.touchTag(o.tag, now)
    }
    n++
  }
  settings.markTagReviewed(choices.map(c => c.row.id))
  return n
})

/** The timeline's tag filter (the Zoom dialog's Show; a setting, not undone). */
export function setTimelineFilter(tags: readonly string[]) {
  settings.setTimelineFilter(tags)
}

/**
 * ‹ › on a selected chip (§3.2): the previous or next of its family (a tag's instants, actuals
 * and plans; else a repeat's occurrences), focused (and so selected), the view gliding to it.
 */
export function stepFamily(instantId: string, direction: 1 | -1) {
  const inst = entities.getInstant(instantId)
  if (!inst) return
  const target = familyNeighbor(inst, direction)
  if (!target) return
  holdVirtual(target)
  focusInstant(target.id)
}

/** The tag an instant's family is by: its own, or its todo's on a plan, or (computed, a repeating todo's) its series'. */
export function familyTag(inst: InstantRecord): string | undefined {
  if (inst.tag) return inst.tag
  if (inst.todo && (inst.todo.role === 'at' || inst.todo.role === 'was')) return entities.getTodo(inst.todo.id)?.tag
  if (inst.virtual && !inst.todo) return seriesTag(entities.getGroup(inst.seriesId))
  return undefined
}

/** The family's next (or previous) instant after `inst`, or null at its end. */
export function familyNeighbor(inst: InstantRecord, direction: 1 | -1): InstantRecord | null {
  const tag = familyTag(inst)
  const shown = shownInstants()
  const { groups, instants } = useEntities.getState()
  let members: InstantRecord[]
  // The repeats it walks into past what is stored (their computed ones).
  let repeats: Set<string>
  if (tag) {
    const todos = new Set((useEntities.getState().todos ?? []).filter(t => t.tag === tag).map(t => t.id))
    repeats = new Set((groups ?? []).filter(g => seriesTag(g) === tag).map(g => g.id))
    members = shown.filter(i => i.tag === tag || (!!i.todo && (i.todo.role === 'at' || i.todo.role === 'was') && todos.has(i.todo.id))
      || (i.virtual && !i.todo && !!i.seriesId && repeats.has(i.seriesId)))
  } else if (inst.seriesId) {
    repeats = new Set([inst.seriesId])
    members = shown.filter(i => i.seriesId === inst.seriesId)
  } else return null
  // Past the stored horizon: the first computed one (a tap holds one).
  if (direction > 0 && repeats.size > 0) {
    const last = Math.max(inst.tsEpochMs, ...members.map(i => i.tsEpochMs))
    const next = virtualOccurrences(groups ?? [], instants, nowTime(), last, last + 400 * DAY, useEntities.getState().todos ?? [])
      .filter(i => repeats.has(i.seriesId!) && i.tsEpochMs > last).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
    if (next) members = [...members, next]
  }
  const key = (i: InstantRecord) => [i.tsEpochMs, i.id] as const
  const cmp = (a: InstantRecord, b: InstantRecord) => key(a)[0] - key(b)[0] || (key(a)[1] < key(b)[1] ? -1 : key(a)[1] > key(b)[1] ? 1 : 0)
  const sorted = members.filter(i => !i.hidden || i.id === inst.id).sort(cmp)
  const k = sorted.findIndex(i => i.id === inst.id)
  if (k < 0) return null
  return sorted[k + direction] ?? null
}

/** A todo's `at` instant's id, if it has one. */
export const todoAtId = (todoId: string): string | undefined => todoAt(todoInstants(todoId))?.id
