// Saved instant markers: a line (in the shared lines layer, InstantLines) plus one compact chip,
// placed along the time axis each frame with its animated layout offsets (chipPlacement).
import { CHOICE_UI, HABIT_UI, MARKS, MOVE_UI, NOTE_UI, SPAN_NAMES, TODO_COPY, TODO_UI } from '../../config/labels.ts'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { StarIcon as StarOutline, BellIcon as BellOutline } from '@heroicons/react/24/outline'
import { StarIcon as StarSolid } from '@heroicons/react/24/solid'
import { ArrowPathIcon, ArrowUturnLeftIcon, ArrowsRightLeftIcon, BellIcon as BellSolid, BellSlashIcon, CheckIcon, ClockIcon, EyeIcon, EyeSlashIcon, MapPinIcon, MusicalNoteIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { useFrameValue, useFrameValueWhile } from '../../engine/hooks.ts'
import { LiveText } from '../../engine/LiveText.tsx'
import { formatChipTime } from '../../domain/format.ts'
import { SNOOZE_MARK, chipName, formatDateTime, formatDuration, formatDurationShort, formatRelativeShort, showsSeconds } from '../../domain/format.ts'
import { labelSpacingPx, pickTickTiers } from '../../domain/ticks.ts'
import type { AlarmRecord, InstantRecord } from '../../domain/entities.ts'
import { hasArmedAlarm, openAlarms, ringKey, ringTime } from '../../domain/alarms.ts'
import { bellItemId, isLiveAlarm } from '../../domain/bells.ts'
import { entities, useEntities, useFavoriteUnits, useInstantName, useKnownName, useNames, useSpanNames } from '../../store/entities.ts'
import { useView, view } from '../../store/view.ts'
import { useAlarms } from '../../store/alarms.ts'
import { useLayout } from '../../store/layout.ts'
import { ui, useUi } from '../../store/ui.ts'
import { notePreview } from '../../domain/notes.ts'
import { useFitLines } from '../../hooks/useFitBelow.ts'
import { getTunables, useSettings } from '../../store/settings.ts'
import { sunPlaceShort } from '../../domain/places.ts'
import { soundOf } from '../../domain/sounds.ts'
import { SoundChips, SoundSettingsButton } from '../common/SoundPicker.tsx'
import { AlarmBellIcon, BellPlusIcon } from '../common/BellIcons.tsx'
import { NotTodoIcon, TodoBoxIcon } from '../common/TodoIcons.tsx'
import { HourglassIcon } from '../common/HourglassIcon.tsx'
import { OffsetIcon } from '../common/OffsetIcon.tsx'
import { doneOrigin } from '../common/doneOrigin.ts'
import { doneEndsStretch, hasStretches, stripDoneMark } from '../../domain/todos.ts'
import { emojiNumberPx, numberText } from '../../domain/habits.ts'
import { useLongPress } from '../../hooks/useLongPress.ts'
import { GEOMETRY, GEOMETRY_VERTICAL } from './geometry.ts'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen.ts'
import { bellDragAt, consumeBellDragClick, startBellDrag, useBellDraggable } from './bellDrag.ts'
import * as act from '../../store/actions.ts'
import { IconButton } from '../common/IconButton.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { NoteText } from '../common/NoteText.tsx'
import { NoteEditor } from '../common/NoteEditor.tsx'
import { ChevronDoubleLeftIcon, ChevronDownIcon, DocumentPlusIcon, DocumentTextIcon } from '@heroicons/react/24/outline'
import { ClusterChip } from './ClusterChip.tsx'
import { TimeEntry } from './TimeEntryPopover.tsx'
import { measureChipSizes } from './chipFit.ts'
import { FamilySteps, TagSlot, TagStrip } from './TagSlot.tsx'
import { useIconShown, useStripOpen, useTagName, useTagShown } from '../../hooks/useTags.ts'
import { ChipTagPicker } from './TagSlot.tsx'
import { ChoiceRow } from './ChoiceRow.tsx'
import { useChoiceRow } from '../../hooks/useChoiceRow.ts'
import { HabitEmoji } from '../common/HabitEmoji.tsx'
import { ONE_LINE, chipFit } from '../../domain/chipFit.ts'
import type { ChipFitWay, ChipSizes } from '../../domain/chipFit.ts'
import { chipToolsBelow, useChipWidth, useChipWidths, useSavedLayoutStructure } from './savedLayout.ts'
import { InstantLines } from './InstantLines.tsx'
import { useTimelineInstants } from './timelineInstants.ts'
import { InstantRepeatEditor } from '../common/InstantRepeatEditor.tsx'
import { useInstantSeries } from '../../hooks/useInstantSeries.ts'
import { canRepeat } from '../../domain/instantTools.ts'
import { sunEventName } from '../../domain/sun.ts'
import { isAtSun } from '../../domain/sunEvents.ts'
import { VisibilityEditor } from '../panels/VisibilityEditor.tsx'
import { isAtDstShift } from '../../domain/dst.ts'
import { isAtSeason } from '../../domain/seasons.ts'
import type { ChipOffsets } from './chipPlacement.ts'
import { useChipPlacement } from './chipPlacement.ts'
import { useMorphChip } from './plusMorph.ts'
import { captureAt } from './capture.ts'
import type { Frame } from '../../engine/viewportEngine.ts'
import { DAY, HOUR } from '../../domain/time.ts'
import { engine, reducedMotion } from '../../engine/viewportEngine.ts'
import { dispParts } from '../../domain/zones.ts'
import { tapCount } from '../../hooks/touchDoubleClick.ts'

/** Vertical: the tools row under a chip stays this far in from the right edge, px. */
const TOOLS_EDGE = 6

/** Text about a fixed time changes only with the clock's second, not with pans or zooms. */
const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)

const starColor = 'var(--c-favorite)'
const bellColor = 'var(--c-alarm)'

// ---------------------------------------------------------------------------
// Saved instants: a line plus one compact chip ("Take Meds 6:00p · 20m ago").

type SpanEndState = 'focused' | 'selected' | null
const spanEndClass = (e: SpanEndState) => (e === 'selected' ? 'is-span-end is-span-sel' : 'is-span-end')

interface SavedFlags {
  selected: boolean
  focused: boolean
  secondary: boolean
  /** An end of the focused span, or of the selected one (its chip and line take the span's colour). */
  spanEnd: SpanEndState
  editing: boolean
  moving: boolean
  /** Zoomed in far enough that every chip shows seconds. */
  fineSeconds: boolean
  /** Becoming a mark: it shrinks away, then goes (useCollapsingChips). */
  leaving?: boolean
}

interface ChipProps {
  /** An unnamed start's name borrowed from the span(s) it starts (domain/spanNames), or ''. */
  borrowed?: string
  /** Riding along with a moved span: this far (ms) from the cursor; its time reads where it is going. */
  ride?: number
  inst: InstantRecord
  /** Snoozes folded into this chip, and their ids (comma-joined to keep props primitive). */
  foldCount: number
  foldedIds: string
  /** Bells before or after the instant folded into its chip (too close to stand apart: zoomed out): alarm ids, comma-joined, earliest first. */
  bellFolded: string
  /** A todo's ✓ folded into this chip (its `at`; too close to stand apart): the ✓ instant's id, or ''. */
  doneFolded: string
  /** Its todo's plan folded into this chip (close to its start, or vertical: savedLayout planFolded): its length, ms, or 0. */
  planFolded: number
  /** A saved span from this instant, too short on screen for a label of its own (savedLayout spanFolded): its length, ms, or 0. */
  spanFolded: number
  selected: boolean
  focused: boolean
  editing: boolean
  moving: boolean
  fineSeconds: boolean
  /** Shrinking away into a mark: no longer measured (savedLayout useChipWidth). */
  leaving?: boolean
}

/** A chip's sizes against its room (vertical, with a note): measured by the chip, the room from its placement (SavedMarker). */
interface ChipFitRef { sizes: ChipSizes | null; room: number; refit: () => void }

function SavedChip({ inst, borrowed = '', ride, foldCount, foldedIds, bellFolded, doneFolded, planFolded, spanFolded, selected, focused, editing, moving, fineSeconds, leaving, belowRef, moveTimeRef, way, fitRef }: ChipProps & { belowRef: React.RefCallback<HTMLDivElement>; moveTimeRef: React.RefObject<HTMLSpanElement | null>; way: ChipFitWay; fitRef: React.RefObject<ChipFitRef> }) {
  const ts = inst.tsEpochMs
  // A todo's `at` leads with its state (☐ open, ✓ done, ↷ passed, – won't do: config/labels).
  // A repeating todo's computed one (past what is stored, or after done past its next) has no record yet: an open box, only drawn.
  // A ✓ that ends no stretch (done with nothing worked) is its checked box, as its plan was; one ending a stretch reads "✅ Laundry".
  const todoStatus = useEntities(s => (inst.todo?.role === 'at' ? s.todos?.find(t => t.id === inst.todo!.id)?.status
    : inst.todo?.role === 'done' ? (doneEndsStretch(inst, s.instants, s.spans) ? undefined : 'done' as const)
    : inst.virtual && !inst.todo && inst.seriesId && s.groups?.some(g => g.id === inst.seriesId && g.kind === 'series' && !!g.todo) ? 'open' as const : undefined))
  const openTodo = todoStatus === 'open' && inst.todo ? inst.todo.id : null
  // Counting already (its `at`, or a ▶ start, a favorite): no ▶ Start.
  // Worked on (a stretch saved, or counting now): it can't stop being a todo.
  // Its length (the planned block), typed from its ⌛ tool while selected.
  const todoLength = useEntities(s => (openTodo ? s.todos?.find(t => t.id === openTodo)?.durationMs : undefined))
  const [typingLength, setTypingLength] = useState(false)
  if (typingLength && (!selected || !openTodo || moving)) setTypingLength(false)
  const moveSeries = useView(s => (moving && s.moveMode?.instantId === inst.id ? s.moveMode.series : undefined))
  const notTodoTool = useSettings(s => s.tunables.notTodoTool === 1)
  const todoWorked = useEntities(s => !!openTodo && hasStretches(s.instants.filter(i => i.todo?.id === openTodo), s.spans, Date.now(), s.todos?.find(t => t.id === openTodo)?.startedId))
  const doneFoldTs = useEntities(s => (doneFolded ? s.instants.find(i => i.id === doneFolded)?.tsEpochMs : undefined))
  const celebrating = useUi(s => s.celebrating?.instantId === inst.id || (!!doneFolded && s.celebrating?.instantId === doneFolded))
  // Its todo's ✓ is springing out of a box drawn over this chip's (components/timeline/Celebration).
  const popping = useUi(s => !!inst.todo && s.celebrating?.todoId === inst.todo.id && !!s.celebrating.origin?.box)
  // Only alarms and a selected chip's tools care whether it is past: others don't watch the clock.
  const isPast = useFrameValueWhile(!!inst.alarms || selected, f => ts < f.now, false)
  const armed = useFrameValueWhile(!!inst.alarms, f => hasArmedAlarm(inst, f.now), false)
  const ringingIds = useAlarms(useShallow(s => s.ringing.filter(r => r.instantId === inst.id).map(r => r.alarmId)))
  const draggingBell = useUi(s => s.draggingBell)
  const selectedBell = useUi(s => s.selectedBell)
  const seriesHint = useUi(s => s.seriesHint === inst.id)
  // Moving a span: its start's and end's chips each have a clock to their right, to type that end's time.
  const moveSpanId = useView(s => s.moveMode?.spanId ?? null)
  const spanMoveEnd = useEntities(s => {
    const sp = moveSpanId ? s.spans.find(x => x.id === moveSpanId) : undefined
    return !sp ? null : sp.startInstantId === inst.id ? 'start' : sp.endInstantId === inst.id ? 'end' : null
  })
  const [typingEnd, setTypingEnd] = useState(false)
  if (typingEnd && !spanMoveEnd) setTypingEnd(false)
  const groupRef = useRef<HTMLDivElement>(null)
  const chipRef = useRef<HTMLDivElement>(null)
  // A bell is dragged only while its instant is selected; otherwise a drag on it pans (bellDrag).
  const bellDraggable = useBellDraggable(inst.id, selectedBell && inst.alarms?.some(a => a.id === selectedBell) ? selectedBell : undefined)
  // The layout measures the chip with its bell (the group); the ＋ flows into the chip itself.
  useChipWidth(groupRef, inst.id, !leaving)
  useMorphChip(chipRef, inst.id)
  // The typed name: the chip draws the others itself, each in its own look (its habit's, its span's, its note's).
  const { ownName } = inst
  const name = chipName(inst.todo?.role === 'done' && todoStatus ? stripDoneMark(ownName) : ownName)
  const vertical = useLayout(s => s.orientation === 'vertical')
  // 1: later is down (vertical) or right; -1: up or left.
  const dir = useLayout(s => s.dir)
  const unnamed = !ownName
  // What it is called in its tools' words (its chip shows the same, each kind in its own look).
  const known = useKnownName(inst)
  // Its emoji tag (docs/prd_habits.md): its own, or its todo's (hollow) on a plan; an unnamed one says the tag's name.
  const tagShown = useTagShown(inst)
  const tagName = useTagName(tagShown?.tag)
  const stripOpen = useStripOpen(inst, selected && !moving, !!tagShown)
  const pickerOpen = useUi(s => s.tagPicker === inst.id) && selected
  // Which one it is: its emoji's names, its repeat's choices (docs/prd_reminders.md).
  const choiceRow = useChoiceRow(inst, selected && !moving, stripOpen)
  // One ahead of a repeat counted from done, changed or skipped by hand: ↶ puts it back.
  const resettable = selected && !moving && act.canReset(inst)
  // Its main part: a button, but a plain box while it is being named (it holds the name's text box).
  const MainTag = editing ? 'span' : 'button'

  // The bell beside the chip: its alarms at the instant (still to ring, or ringing). One reads
  // as a bell; more as their count, "2🔔".
  const atInstant = (inst.alarms ?? []).filter(a => a.offsetMs === 0 && !a.answered && a.id !== draggingBell && (!isPast || ringingIds.includes(a.id)))
  const ringingHere = atInstant.find(a => ringingIds.includes(a.id))
  // The selected one (a bell just added among others at the instant) is the one its tools edit.
  const bellAlarm = ringingHere ?? atInstant.find(a => a.id === selectedBell) ?? atInstant[0]
  const bellCount = atInstant.length
  const showBell = bellCount > 0
  // Bells too close to stand apart (zoomed out) sit on the chip too, one bell a side listing
  // their offsets ("🔔1m, 15m"): warnings before the chip, snoozes after it.
  const folded = useMemo(() => {
    const ids = bellFolded ? bellFolded.split(',') : []
    return ids.map(id => inst.alarms?.find(a => a.id === id)).filter((a): a is AlarmRecord => !!a)
  }, [bellFolded, inst.alarms])
  // The bell whose tools show: the one at the instant, or a folded one.
  const toolAlarm = bellAlarm && selectedBell === bellAlarm.id ? bellAlarm : folded.find(a => a.id === selectedBell)
  const bellSelected = !!toolAlarm
  // A selected bell's tools close on a press anywhere else.
  usePopoverDismiss(groupRef, () => ui.selectBell(null), bellSelected)
  const onBell = () => {
    if (consumeBellDragClick()) return
    if (ringingHere) act.dismissAlarm(ringKey(inst.id, ringingHere.id))
    else if (bellAlarm) act.selectBell(bellAlarm.id)
  }
  const foldedBells = (alarms: AlarmRecord[], compact: boolean) => alarms.length > 0 && (
    <FoldedBells inst={inst} alarms={alarms} compact={compact} selected={alarms.some(a => a.id === selectedBell)} ringing={alarms.find(a => ringingIds.includes(a.id))} />
  )
  // Focused, its distance to Now goes under its time (chipWhen below), not "· ago" beside it.
  // Zoomed out past hours (ticks an hour or coarser), "· in 3d 8h" is noise: only a selected chip keeps it.
  const coarse = useFrameValue(f => pickTickTiers(f.pxPerMs, labelSpacingPx(f.orientation))[0].ms >= HOUR)
  // Counted in weeks: a favorite's distance to Now, and the span folded into the chip.
  const units = useFavoriteUnits(inst)
  const spanUnits = useEntities(s => (spanFolded > 0 ? s.spans.find(sp => sp.units && !sp.endIsNow && sp.startInstantId === inst.id)?.units : undefined))
  const showRelative = !focused && (selected || (!coarse && (!!inst.favorite || showBell)))
  // At a sunrise or sunset (and still on it): a sun before its name.
  const atSun = useMemo(() => isAtSun({ tsEpochMs: ts, sun: inst.sun }), [ts, inst.sun])
  // Whose sun it is ("LA"): sunsets of several places can share the timeline (a place left, a sun repeat made elsewhere).
  const sunPlace = useSettings(s => (atSun && inst.sun ? sunPlaceShort(inst.sun, s.places) : null))
  // At a clock change (daylight saving): never moved or deleted (its name says what it is: config/labels).
  const atShift = useMemo(() => isAtDstShift({ id: inst.id, tsEpochMs: ts }), [inst.id, ts])
  // At a solstice or equinox: likewise.
  const atSeason = useMemo(() => isAtSeason({ id: inst.id, tsEpochMs: ts }), [inst.id, ts])
  const fixed = atSun || atShift || atSeason
  const withSeconds = fineSeconds || selected || focused

  // Move mode: a second tap on the chip (or its clock tool) types the time instead of dragging.
  const [typing, setTyping] = useState(false)
  // Its note being typed (#36): the note's card under the chip is the box. Closes when the chip is let go.
  const [noteOpen, setNoteOpen] = useState(false)
  if (noteOpen && !selected && !focused) setNoteOpen(false)
  // Its note folded away under the chip (this session); the note mark at the chip's end unfolds it.
  const noteFolded = useUi(s => !!s.notesFolded[inst.id])
  // Unnamed (and saying no span's name), its note's first words stand in its name's place.
  const preview = useMemo(() => (unnamed && !borrowed && inst.note ? notePreview(inst.note) : ''), [unnamed, borrowed, inst.note])
  // Whether the chip was focused when a double-tap began (its first tap may focus it).
  const firstTap = useRef<{ wasFocused: boolean } | null>(null)
  const onTap = (e: React.MouseEvent) => {
    // A virtual instant (a repeat's far occurrence, a sunrise or sunset) is held while selected; only a change stores it.
    act.holdVirtual(inst)
    if (tapCount(e.nativeEvent) <= 1) firstTap.current = { wasFocused: act.isInstantFocused(inst.id) }
    if (bellSelected) ui.selectBell(null)
    if (moving) setTyping(true)
    else act.selectInstant(inst.id)
  }
  if (typing && !moving) setTyping(false)

  const zoomToFold = () => {
    const times = [ts, ...foldedIds.split(',').map(id => entities.getInstant(id)?.tsEpochMs).filter((t): t is number => typeof t === 'number')]
    act.zoomToTimes(times)
  }

  const toolButtons = bellSelected && !moving && toolAlarm ? (
    <BellTools inst={inst} alarm={toolAlarm} canAdd={!isPast} />
  ) : selected && !moving && act.isProjection(inst) ? (
    // A repeat after done, past its next one: a forecast (done on time each time). It can be moved
    // (a meeting) or skipped (asleep), and then stays so, the ones after it following
    // (docs/prd_reminders.md §2.3); its other button goes to the next one due, which has the tools.
    <>
      <FamilySteps inst={inst} />
      <IconButton icon={ArrowsRightLeftIcon} label={CHOICE_UI.move} color="var(--c-cursor)" bare onClick={() => act.enterMove(inst.id)} />
      {act.canSkip(inst) && <SkipTool inst={inst} />}
      {act.forecastHead(inst) && (
        <button type="button" className="chip-forecast-head glow-box" title={HABIT_UI.toForecastHeadTitle} onClick={() => act.goToForecastHead(inst.id)}>
          <ChevronDoubleLeftIcon aria-hidden />{HABIT_UI.toForecastHead}
        </button>
      )}
    </>
  ) : resettable && todoStatus === 'dropped' ? (
    // Skipped: all there is to do is to take that back.
    <>
      <FamilySteps inst={inst} />
      <ResetTool inst={inst} />
    </>
  ) : selected && !moving ? (
    <>
      {/* ‹ › first: its habit's or its repeat's previous and next (docs/prd_habits.md §3.2). */}
      <FamilySteps inst={inst} />
      {/* A todo: Not a todo (its box is its Done; Start is in the Todos tab, a long-press on the box away), not once it was worked on.
          Only with Settings › Advanced's switch (owner 2026-12-12: the row was getting long; it is always in the todo's panel). */}
      {openTodo && !todoWorked && notTodoTool && <IconButton icon={NotTodoIcon} label={`${TODO_UI.notTodo}: keep it as a plain instant`} color="var(--c-todo)" bare onClick={() => act.untodo(inst.id)} />}
      {/* How long it takes (its plan's length): typed, as a span's length is. */}
      {openTodo && <IconButton icon={HourglassIcon} label={TODO_UI.lengthTool} color="var(--c-planned)" bare pressed={typingLength} onClick={() => setTypingLength(true)} />}
      {!inst.favorite && <IconButton icon={StarOutline} label="Favorite" color={starColor} bare onClick={() => act.toggleFavorite(inst.id)} />}
      {/* Another alarm is added from a bell's tools (owner 2026-12-12: BellPlusIcon there), so the row stays short. */}
      {!isPast && openAlarms(inst).length === 0 && <IconButton icon={BellOutline} label="Set alarm" color={bellColor} bare onClick={() => act.addAlarm(inst.id)} />}
      {openAlarms(inst).length > 0 && <CancelTool inst={inst} />}
      {/* A sunrise or sunset never moves. Shown whenever selected: no control waits for focus (owner 2026-12-01). */}
      {!fixed && <IconButton icon={ArrowsRightLeftIcon} label="Move instant" color="var(--c-cursor)" bare onClick={() => act.enterMove(inst.id)} />}
      {/* A sunrise or sunset already shows every day: repeating one only means something with an alarm on it. */}
      {canRepeat(inst) && <RepeatTool inst={inst} />}
      {resettable && <ResetTool inst={inst} bare />}
      {/* The eye: how far out it stays (chip, mark, gone), or hidden everywhere. */}
      <VisibilityTool inst={inst} />
      {/* A sunrise or sunset isn't deleted (the sun still sets): a computed one is pinned (📌), a saved one goes back to computed (↶).
          A todo's schedule is deleted, not the todo: it goes back to the list, and a toast offers the rest. */}
      {openTodo && !inst.seriesId && inst.todo?.role === 'at'
        ? <IconButton icon={TrashIcon} label="Delete the schedule: back to the todo list" color="var(--c-danger)" bare onClick={() => act.deleteTodoSchedule(openTodo)} />
        : inst.seriesId && !inst.todo?.own
        ? <DeleteOccurrenceTool inst={inst} />
        : atSun && act.isSavedSun(inst)
        ? <RevertSunTool inst={inst} />
        // A computed one (a sunrise or sunset, a repeat's far occurrence): 📌 keeps it, as any change would.
        : inst.virtual && !atShift && !atSeason
        ? <IconButton icon={MapPinIcon} label="Pin: keep it on the timeline" color="var(--c-cursor)" bare onClick={() => act.materializeOccurrence(inst.id)} />
        : !fixed && <IconButton icon={TrashIcon} label="Delete instant" color="var(--c-danger)" bare onClick={() => act.deleteInstant(inst.id)} />}
    </>
  ) : moving ? (
    <>
      {/* A repeat's occurrence: lit, its later ones move with it (an interval repeat's default), else it alone (owner 2026-12-12). */}
      {moveSeries && (
        <IconButton icon={ArrowPathIcon} label={moveSeries === 'future' ? MOVE_UI.allFuture : MOVE_UI.thisOne} color="var(--c-cursor)" bare pressed={moveSeries === 'future'} className="move-series-toggle"
          onClick={() => act.setMoveSeries(moveSeries === 'future' ? 'one' : 'future')} />
      )}
      <IconButton icon={ClockIcon} label="Type the time" color="var(--c-cursor)" bare pressed={typing} onClick={() => setTyping(true)} />
      <IconButton icon={CheckIcon} label="Confirm move" color="var(--c-ok)" bare onClick={act.confirmMove} />
      <IconButton icon={XMarkIcon} label="Cancel move" color="var(--c-danger)" bare className="move-cancel" onClick={act.cancelMove} />
    </>
  ) : null
  // Tools sit in a row under the chip (beside a moving chip in horizontal, whose badge is under it);
  // a selected bell's start under the bell in vertical.
  const toolsBelow = toolButtons !== null && chipToolsBelow({ moving, vertical })
  // Its note (#36), while it is selected (a bell's tools aside) or focused and not folded away: the
  // body of one card with the chip and its tools (the chip its header, the tools where they always
  // are, the note under them), drawn over the chips below, taking no room.
  // Being named it looks as it does selected or focused (only its name is a text box), so its card stays.
  const noteShown = (noteOpen || (!!inst.note && !noteFolded)) && (selected || focused) && !moving && !bellSelected
  // Focused but not selected (no tools), the card is the chip and its note. With its note folded
  // away, a chip that has one keeps the card around its tools, so they stay put as the note folds.
  const card = noteShown || (!!inst.note && toolsBelow && !moving && !bellSelected)
  // Folded away, the card is still there but drawn as nothing (no frame; its note kept for its width
  // alone), so its tools stay exactly where they are with the note open (owner 2026-12-11).
  const cardFolded = card && !noteShown
  const bellTools = bellSelected && !moving
  // While the chip is being named, a tool keeps the pointer from taking focus (the row would
  // shift as the name box closes, under the tap), ends naming (the name commits), then acts.
  // Bells after the instant, folded in: after the chip along time (owner 2026-12-11). Horizontal,
  // right of it; vertical, under it (over it with the future up), or on a row of their own under
  // its tools while those are under it, so the tools never cover them (the tools keep one line).
  const afters = folded.filter(a => a.offsetMs < 0)
  const aftersInTools = vertical && dir === 1 && toolsBelow && afters.length > 0
  const tools = toolButtons && (
    <div className="tl-col__tools"
      onMouseDown={editing ? e => e.preventDefault() : undefined}
      onClickCapture={editing ? () => act.endNaming() : undefined}>
      {toolButtons}
    </div>
  )

  // Vertical, with its note (its width kept to the room on screen): one line; two (selected or
  // focused); its folded bells a count (domain/chipFit).
  const lineFit = vertical && !!inst.note && !moving && ride === undefined
  const lines2 = lineFit && (selected || focused) && way.twoLine
  const compactBells = lineFit && way.compactBells
  useLayoutEffect(() => {
    const group = groupRef.current
    const chip = chipRef.current
    const fit = fitRef.current
    if (!lineFit || !group || !chip) { if (fit.sizes) { fit.sizes = null; fit.refit() } return }
    const measure = () => {
      if (chip.classList.contains('chip--editing')) return
      const m = measureChipSizes(group, chip)
      if (!m) return
      chip.style.setProperty('--chip-fixed', `${m.fixed}px`)
      const was = fit.sizes
      if (!was || was.bellsFull !== m.bellsFull || was.bellsCompact !== m.bellsCompact || was.one !== m.one || was.two !== m.two) { fit.sizes = m; fit.refit() }
    }
    // Whatever changes a width: the chip, its parts (a time growing a digit), its bells.
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(chip)
    for (const el of chip.querySelectorAll(':scope > *, .chip__main > *, .chip__line2 > *')) ro.observe(el)
    for (const el of group.querySelectorAll(':scope > .chip-bell')) ro.observe(el)
    return () => ro.disconnect()
  })
  // Its time and how far from Now: after its name, or on a line of its own under it (two lines: SavedMarker).
  const timePart = (
    <>
        {focused && !moving ? (
          // Focused: how far it is from Now under its time ("20m ago", "in 1h 5m").
          <span className="chip__when">
            <span className="chip__time"><LiveText watch={chipZoom} compute={f => formatChipTime(ts, f.now, f.end - f.start, withSeconds)} /></span>
            <LiveText className="chip__rel" watch={bySecond} compute={f => formatRelativeShort(ts - f.now, units)} />
          </span>
        ) : (
          <span className="chip__time">
            {moving ? <LiveText compute={f => formatChipTime(f.center, f.now, f.end - f.start, true)} />
              : ride !== undefined ? <LiveText compute={f => formatChipTime(f.center + ride, f.now, f.end - f.start, true)} />
              : <LiveText watch={chipZoom} compute={f => formatChipTime(ts, f.now, f.end - f.start, withSeconds)} />}
          </span>
        )}
        {sunPlace && <span className="chip__sun-place" title={`${sunEventName(inst.sun!.event)} at ${inst.sun!.place ?? sunPlace}`}>({sunPlace})</span>}
        {/* Its plan, folded in: how long it takes, right after when ("8:45p ⌛ 15m"); its bar draws alone. */}
        {planFolded > 0 && (
          <span className="chip__plan" title={`Planned: ${formatDuration(planFolded, { exact: true })}`}>
            <HourglassIcon className="chip__plan-icon" aria-hidden />{formatDuration(planFolded, { exact: true })}
          </span>
        )}
        {spanFolded > 0 && !(planFolded > 0) && (
          <span className="chip__plan chip__plan--span" title={`Span: ${formatDuration(spanFolded, { exact: true })}`}>
            <HourglassIcon className="chip__plan-icon" aria-hidden />{formatDurationShort(spanFolded, spanUnits)}
          </span>
        )}
        {showRelative && !moving && (ride !== undefined ? <LiveText className="chip__rel" compute={f => `· ${formatRelativeShort(f.center + ride - f.now, units)}`} />
          : <LiveText className="chip__rel" watch={bySecond} compute={f => `· ${formatRelativeShort(ts - f.now, units)}`} />)}
        {/* Its ✓, folded in: when it was done, "· +12m". */}
        {doneFoldTs !== undefined && <span className="chip__rel">· {TODO_COPY.foldAfter(formatDurationShort(doneFoldTs - ts))}</span>}
        {moving && <LiveText className="chip__rel" compute={f => `· ${formatRelativeShort(f.center - f.now)}`} />}
    </>
  )
  const applyHint = (
    <button type="button" className="tl-col__apply glow-box" onClick={() => act.applyToFutureOccurrences(inst.id)}
      title={`Make every later occurrence like this one: name, time of day and alarms${openTodo ? ', and how long it takes' : ''}`}>
      {REPEAT_MARK} Apply to all future
    </button>
  )

  return (
    <div ref={groupRef} className={`tl-col__chip${foldCount > 0 ? ' has-fold' : ''}${card && !cardFolded ? ' has-card' : ''}${inst.note ? (selected || focused ? ' has-note' : ' has-mark') : ''}${lines2 ? ' is-two-line' : ''}${compactBells ? ' has-bell-counts' : ''}`} style={vertical ? ({ left: GEOMETRY_VERTICAL.chipStart } as CSSProperties) : undefined}>
      {foldedBells(folded.filter(a => a.offsetMs > 0), compactBells)}
      {showBell && (
        <button type="button" data-no-pan={bellDraggable || undefined}
          className={`chip-bell glow-box${ringingHere ? ' is-ringing' : ''}${toolAlarm === bellAlarm ? ' is-selected' : ''}`}
          aria-label={ringingHere ? 'Dismiss alarm (drag later to snooze)' : 'Alarm: drag earlier to ring before, tap for its tools'}
          title={ringingHere ? 'Tap to dismiss; drag later to snooze until there' : 'Drag earlier to ring before the instant; tap for its tools'}
          onPointerDown={bellAlarm ? e => startBellDrag(e, inst.id, bellAlarm.id) : undefined}
          onClick={onBell}>
          {bellCount > 1 && <span className="chip-bell__count">{bellCount}</span>}
          <AlarmBellIcon alarms={atInstant} />
        </button>
      )}
      <div ref={chipRef} className={`chip chip--saved glow-box glow-text${editing ? ' chip--editing' : ''}${focused ? ' chip--full' : ''}${ownName || borrowed || preview || editing || tagShown ? '' : ' chip--empty'}${armed || ringingIds.length > 0 ? ' has-alarm' : ''}${todoStatus ? ` is-todo is-todo-${todoStatus}` : ''}${celebrating ? ' is-celebrating' : ''}${popping ? ' is-done-popping' : ''}`}>
        {inst.favorite && (
          <IconButton icon={StarSolid} label="Unfavorite" color={starColor} bare pressed onClick={() => act.toggleFavorite(inst.id)} />
        )}
        {/* The star, a todo's box, then the emoji (owner 2026-12-27), as on the Agenda's rows. A selected
            open todo's box is its Done, as on its Todos row; a long-press finds it there. */}
        {selected && openTodo && !moving ? <TodoBoxButton todoId={openTodo} name={known ?? 'todo'} />
          : todoStatus && <TodoBoxMark inst={inst} status={todoStatus} onTap={editing ? undefined : onTap} onDoubleTap={() => act.activateInstant(inst.id, firstTap.current?.wasFocused)} />}
        {!moving && <TagSlot inst={inst} selected={selected} stripOpen={stripOpen} />}
        {/* Its note's first words stand in for a name: tapped while selected, they name it (no "name…" beside them). */}
        {unnamed && selected && !editing && !(preview && !borrowed) && !tagName && (
          <button type="button" className="chip__name-hint" aria-label="Name this instant" onClick={() => view.editInstant(inst.id)}>name…</button>
        )}
        {/* Being named, the chip stays as it is (selected or focused), only its name is a text box
            (owner 2026-12-03); not a button then, so typing a space doesn't press it. */}
        <MainTag
          {...(editing ? {} : {
            type: 'button' as const,
            title: `${known ?? 'Instant'} · ${formatDateTime(ts)}. Click to select; double-click to focus, then again to rename`,
            onClick: onTap,
            onDoubleClick: () => act.activateInstant(inst.id, firstTap.current?.wasFocused),
          })}
          className="chip__main"
        >
            {editing ? (
              <InlineInput
                initial={ownName}
                ariaLabel="Instant name"
                multiline
                placeholder={tagName || 'Name'}
                className="chip__name chip__name-input"
                onCommit={v => act.renameInstant(inst.id, v)}
                onCancel={() => view.editInstant(null)}
              />
            ) : !unnamed ? <span className="chip__name">{name}</span>
              : tagName ? <span className={`chip__name chip__name--borrowed chip__name--tag${tagShown?.planned ? ' is-planned' : ''}`}
                  title={`${tagName}: its tag's name. Tap again to name this instant`}
                  onClick={selected ? e => { e.stopPropagation(); view.editInstant(inst.id) } : undefined}>{tagName}</span>
              : borrowed ? <span className="chip__name chip__name--borrowed" title={`${borrowed}: its span's name. Tap name… to name this instant`}>{borrowed}</span>
              : preview && <span className="chip__name chip__name--note" title={NOTE_UI.previewTitle}
                  onClick={selected ? e => { e.stopPropagation(); view.editInstant(inst.id) } : undefined}>{preview}</span>}
            {inst.seriesId && <span className="chip__repeat" aria-label="repeats">{REPEAT_MARK}</span>}
            {!lines2 && timePart}
        </MainTag>
        {/* It has a note (#36): a page at its end. Selected or focused, it folds the note away or back; else a tap selects the chip with its note shown. */}
        {inst.note && (
          // Selected or focused it is the note's fold, an accordion's: the page and a chevron (down open, right folded).
          <button type="button" className={`chip__note-mark${noteShown ? ' is-open' : ''}${selected || focused ? ' is-toggle' : ''}`}
            onMouseDown={editing ? e => e.preventDefault() : undefined}
            aria-label={selected || focused ? (noteShown ? NOTE_UI.fold : NOTE_UI.unfold) : NOTE_UI.mark}
            title={selected || focused ? (noteShown ? NOTE_UI.fold : NOTE_UI.unfold) : NOTE_UI.mark}
            aria-expanded={selected || focused ? noteShown : undefined}
            onClick={e => {
              e.stopPropagation()
              if (editing) act.endNaming()
              if (selected || focused) { setNoteOpen(false); ui.toggleNoteFolded(inst.id) }
              // Else one tap shows the note: the chip selected, its note unfolded.
              else { onTap(e); if (noteFolded) ui.toggleNoteFolded(inst.id) }
            }}>
            <DocumentTextIcon aria-hidden />
            {(selected || focused) && <ChevronDownIcon className="chip__note-chev" aria-hidden />}
          </button>
        )}
        {lines2 && (
          <span className="chip__line2" onClick={onTap} onDoubleClick={() => act.activateInstant(inst.id, firstTap.current?.wasFocused)}>
            {timePart}
          </span>
        )}
      </div>
      {/* No note yet (#36): a page just past the chip's end adds one (owner 2026-12-11: beside the chip,
          not among its tools; once there is one, the chip's own note mark takes its place). Takes no room. */}
      {!inst.note && (selected || focused) && !moving && !noteOpen && !bellSelected && (
        <button type="button" className="chip__note-add" data-no-pan aria-label={NOTE_UI.tool} title={NOTE_UI.add}
          onMouseDown={editing ? e => e.preventDefault() : undefined}
          onClick={e => { e.stopPropagation(); if (editing) act.endNaming(); setNoteOpen(true) }}>
          <DocumentPlusIcon aria-hidden />
        </button>
      )}
      {!vertical ? foldedBells(afters, compactBells)
        : !aftersInTools && afters.length > 0 && <div className={`tl-col__after-bells${dir === 1 ? '' : ' is-above'}`}>{foldedBells(afters, false)}</div>}
      {/* Vertical: a chip running off the edge pulls this back on screen, over its end (SavedMarker pullTools). */}
      {spanMoveEnd && ride !== undefined && (
        <span ref={moveTimeRef} className="chip__move-time">
          <IconButton icon={ClockIcon} label={spanMoveEnd === 'start' ? SPAN_NAMES.typeStart : SPAN_NAMES.typeEnd} color="var(--c-cursor)" bare
            pressed={typingEnd} onClick={() => setTypingEnd(true)} />
        </span>
      )}
      {/* Under the chip and its tools while they show (owner 2026-12-11); beside a plain chip otherwise. */}
      {seriesHint && !editing && !(toolsBelow || noteShown) && applyHint}
      {/* The quick strip over the chip (☐, habits: §2.1); it folds away once a name is being typed (CSS). */}
      {stripOpen && !pickerOpen && <TagStrip inst={inst} />}
      {/* On phones it is a sheet (TagPickerSheet, mounted with the app) instead: here it would move with the chip as the keyboard resizes the screen. */}
      {choiceRow && !pickerOpen && <ChoiceRow inst={inst} names={choiceRow.names} gaps={choiceRow.gaps} raised={stripOpen} />}
      {pickerOpen && <ChipTagPicker inst={inst} current={tagShown?.tag} />}
      {foldCount > 0 && (
        <button type="button" className="tl-col__fold glow-box glow-text" aria-label={`${foldCount} snooze${foldCount > 1 ? 's' : ''}, zoom to fit`} onClick={zoomToFold}>
          {SNOOZE_MARK}{foldCount}
        </button>
      )}
      {(toolsBelow || noteShown) && (
        <div ref={belowRef} className={`tl-col__below${card ? ' tl-col__below--card' : ''}${cardFolded ? ' is-folded' : ''}${bellTools ? ' tl-col__below--bell' : ''}${moving ? ' tl-col__below--start' : ''}`}>
          {/* Vertical, moving: the badge leads the move's tools, from the chip's left edge, so a wide chip never pushes ✗ off screen. */}
          {moving && <span className="tl-col__badge tl-col__badge--inline glow-box glow-text">{MOVE_UI.badge}</span>}
          {/* The card frames the chip too (one width, owner 2026-12-11): its head is where the chip sits; a tap there is the chip's. */}
          {card && <div className="tl-col__card-head" aria-hidden onClick={onTap} onDoubleClick={() => act.activateInstant(inst.id, firstTap.current?.wasFocused)} />}
          {toolsBelow && tools}
          {aftersInTools && <div className="tl-col__after-row">{foldedBells(afters, false)}</div>}
          {seriesHint && !editing && applyHint}
          {(noteShown || cardFolded) && (noteOpen
            ? <NoteEditor initial={inst.note ?? ''} onCommit={text => { act.setInstantNote(inst.id, text); setNoteOpen(false) }} onCancel={() => setNoteOpen(false)} />
            : <NoteCard note={inst.note!} lines={focused ? 10 : 4} onOpen={() => setNoteOpen(true)} hidden={cardFolded} />)}
        </div>
      )}
      {!toolsBelow && tools}
      {typingEnd && spanMoveEnd && ride !== undefined && (
        <TimeEntry
          title={spanMoveEnd === 'start' ? SPAN_NAMES.typeStart : SPAN_NAMES.typeEnd}
          className="popover--chip"
          clock={{ initialTs: engine.getFrame().center + ride, onSubmit: (t, day) => { setTypingEnd(false); act.setMovingSpanEnd(spanMoveEnd, t.h, t.m, t.s, day) } }}
          onCancel={() => setTypingEnd(false)}
        />
      )}
      {typingLength && openTodo && (
        <TimeEntry
          title={TODO_UI.lengthTitle(known ?? 'todo')}
          className="popover--chip"
          offset={{ initialMs: todoLength ?? 0, from: known ?? 'todo', unsigned: true, onSubmit: ms => { act.setTodoLength(openTodo, ms, 'later'); setTypingLength(false) } }}
          onCancel={() => setTypingLength(false)}
        />
      )}
      {moving && typing && (
        <TimeEntry
          title={`Move ${known ?? 'instant'} to`}
          className="popover--chip"
          clock={{ initialTs: act.cursorTime(), onSubmit: (t, day) => act.moveInstantToClock(t.h, t.m, t.s, day) }}
          offset={{ initialMs: act.cursorTime() - act.nowTime(), from: 'Now', onSubmit: act.moveInstantFromNow }}
          onCancel={() => setTyping(false)}
        />
      )}
    </div>
  )
}

/**
 * A todo's box where it isn't its Done (not selected, closed, or a repeat's computed one): a tap is
 * the chip's (none while it is being named), a long-press shows it in the Todos tab, as a hold on the
 * emoji beside it does its habit.
 */
function TodoBoxMark({ inst, status, onTap, onDoubleTap }: { inst: InstantRecord; status: keyof typeof TODO_STATUS_TEXT; onTap?: (e: React.MouseEvent) => void; onDoubleTap: () => void }) {
  const press = useLongPress(() => { const id = act.boxTodoId(inst); if (id) act.findTodo(id) }, () => {})
  return (
    <span className="chip__todo-hold" data-no-pan {...press} onClick={e => { press.onClick(); onTap?.(e) }} onDoubleClick={onTap && onDoubleTap}>
      <TodoBoxIcon className="chip__todo" state={status} role="img" aria-label={TODO_STATUS_TEXT[status]} />
    </span>
  )
}

/** A selected open todo's box: a tap is Done; a long-press opens the Todos tab at its row (act.findTodo). */
function TodoBoxButton({ todoId, name }: { todoId: string; name: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  const press = useLongPress(() => act.findTodo(todoId), () => act.completeTodo(todoId, ref.current ? doneOrigin(ref.current) : undefined))
  return (
    <button ref={ref} type="button" className="chip__todo-btn" data-no-pan aria-label={`${TODO_UI.done}: ${name} (long-press: show it in the Todos tab)`} title={`${TODO_UI.done} (long-press: show it in the Todos tab)`}
      {...press}><TodoBoxIcon aria-hidden /></button>
  )
}

/**
 * Cancel all of an instant's alarms (the opposite of a snooze): one tap; adding one back is a tap
 * too. On a scheduled todo too: it stays planned, ringing nothing (its trash puts it back on the list).
 */
function CancelTool({ inst }: { inst: InstantRecord }) {
  const all = openAlarms(inst).length
  return (
    <IconButton icon={BellSlashIcon} label={all > 1 ? `Cancel all ${all} alarms` : 'Cancel this alarm'} color={bellColor} bare
      onClick={() => act.cancelAlarms(inst.id)} />
  )
}

/** A todo's state on its chip, for screen readers (its box draws it). */
const TODO_STATUS_TEXT = { open: 'todo', done: 'done', passed: TODO_COPY.passed, dropped: TODO_COPY.dropped } as const

/**
 * What a chip's time text depends on: the zoom band (time / date and time / date / with year:
 * domain/format formatChipTime) and the year, so the text is only rewritten when one changes.
 */
const chipZoom = (f: { start: number; end: number; now: number }) => {
  const w = f.end - f.start
  return (w < 2 * DAY ? 0 : w < 60 * DAY ? 1 : w < 180 * DAY ? 2 : 3) * 10_000 + dispParts(f.now).year
}

/** The mark on an occurrence of a repeating series (config/labels). */
const REPEAT_MARK = MARKS.repeat

/**
 * An instant's note (#36): the body of its chip's card, under the tools, its text clipped to
 * `lines` and to the room left on screen (links open); a tap on the rest of it opens it to edit in
 * place (NoteEditor).
 */
function NoteCard({ note, lines, onOpen, hidden = false }: { note: string; lines: number; onOpen: () => void; hidden?: boolean }) {
  // Ends where the timeline does (horizontal, near the control bar): as many whole lines as fit there, then "…"; a tap reads it all.
  const ref = useRef<HTMLDivElement>(null)
  const fit = useFitLines(ref, lines, note)
  return (
    // Folded away (`hidden`): kept, unseen, for the card's width alone.
    <div ref={ref} className="chip-note" role="button" tabIndex={hidden ? -1 : 0} aria-hidden={hidden || undefined} title={NOTE_UI.open} data-no-pan
      onClick={e => { e.stopPropagation(); onOpen() }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onOpen() } }}>
      <NoteText note={note} className="chip-note__text note-text" lines={fit} />
    </div>
  )
}

/** The eye on a selected chip: its Visibility (components/panels/VisibilityEditor) in a popover. */
function VisibilityTool({ inst }: { inst: InstantRecord }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={inst.hidden ? EyeSlashIcon : EyeIcon} label={inst.hidden ? 'Visibility (hidden)' : 'Visibility'} color="var(--ink-dim)" bare pressed={open}
        onClick={() => setOpen(o => !o)} />
      {open && (
        <div ref={menuRef} className="popover popover--chip visibility-menu glow-box" role="dialog" aria-label="Visibility">
          <div className="repeat-menu__title">Visibility</div>
          <VisibilityEditor inst={inst} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}

/**
 * Repeat: makes an instant repeat (it becomes the first occurrence of a series), or, on an
 * occurrence, changes how its series repeats from now on, pauses it, or ends it.
 */
function RepeatTool({ inst }: { inst: InstantRecord }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  const { series, rule } = useInstantSeries(inst)
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={ArrowPathIcon} label={series ? `Repeats ${rule}: change` : 'Repeat'} color="var(--c-alarm)" bare pressed={open || !!series}
        onClick={() => setOpen(o => !o)} />
      {open && (
        <div ref={menuRef} className="popover popover--chip repeat-menu glow-box" role="dialog" aria-label="Repeat">
          <InstantRepeatEditor inst={inst} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}

/**
 * A saved sunrise or sunset back to computed (↶, red like a delete): at once when nothing is lost
 * but the saving itself (a name, the eye); asks first when alarms still to ring or spans go too.
 */
function RevertSunTool({ inst }: { inst: InstantRecord }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const spans = useEntities(s => s.spans.filter(sp => sp.startInstantId === inst.id || sp.endInstantId === inst.id).length)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  const alarms = openAlarms(inst).length
  const name = sunEventName(inst.sun!.event).toLowerCase()
  const label = `Back to the computed ${name}`
  const count = (n: number, what: string) => (n === 0 ? '' : n === 1 ? what : `${n} ${what}s`)
  const lost = [count(alarms, 'alarm'), count(spans, 'span')].filter(Boolean).join(' and ')
  const verb = alarms + spans > 1 ? 'go' : 'goes'
  const revert = () => { setOpen(false); act.revertToComputed(inst.id) }
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={ArrowUturnLeftIcon} label={lost ? `${label}…` : label} color="var(--c-danger)" bare pressed={open} onClick={() => (lost ? setOpen(o => !o) : revert())} />
      {open && (
        <div ref={menuRef} className="popover popover--chip skip-menu skip-menu--danger glow-box" role="menu" aria-label={label}>
          <button type="button" role="menuitem" className="skip-menu__item" onClick={revert}>
            Back to computed <span className="skip-menu__note">its {lost} {verb} too</span>
          </button>
        </div>
      )}
    </div>
  )
}

/** Skips one ahead of a repeat counted from done: a word, as no icon says it. */
function SkipTool({ inst }: { inst: InstantRecord }) {
  return <button type="button" className="chip-forecast-head glow-box" title={CHOICE_UI.skipTitle} onClick={() => act.skipOccurrence(inst.id)}>{CHOICE_UI.skip}</button>
}

/** ↶ Reset: one changed or skipped by hand is worked out again. Among all the tools its icon alone, so the row fits a phone. */
function ResetTool({ inst, bare }: { inst: InstantRecord; bare?: boolean }) {
  if (bare) return <IconButton icon={ArrowUturnLeftIcon} label={`${CHOICE_UI.reset}: ${CHOICE_UI.resetTitle.toLowerCase()}`} color="var(--c-todo)" bare onClick={() => act.resetOccurrence(inst.id)} />
  return (
    <button type="button" className="chip-forecast-head glow-box" title={CHOICE_UI.resetTitle} onClick={() => act.resetOccurrence(inst.id)}>
      <ArrowUturnLeftIcon aria-hidden />{CHOICE_UI.reset}
    </button>
  )
}

/** Delete, on an occurrence: this one, or this and all later ones (earlier ones stay as history). */
function DeleteOccurrenceTool({ inst }: { inst: InstantRecord }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={TrashIcon} label="Delete…" color="var(--c-danger)" bare pressed={open} onClick={() => setOpen(o => !o)} />
      {open && (
        <div ref={menuRef} className="popover popover--chip skip-menu glow-box" role="menu" aria-label="Delete">
          <button type="button" role="menuitem" className="skip-menu__item" onClick={() => { act.deleteOccurrences(inst.id, 'this'); setOpen(false) }}>
            {act.canSkip(inst) ? <>{CHOICE_UI.skipThis} <span className="skip-menu__note">{CHOICE_UI.skipNote}</span></> : 'Delete this one'}
          </button>
          <button type="button" role="menuitem" className="skip-menu__item" onClick={() => { act.deleteOccurrences(inst.id, 'later'); setOpen(false) }}>
            This and all later <span className="skip-menu__note">earlier ones stay</span>
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Bells on one side of their instant folded into its chip (too close to stand apart, zoomed out):
 * one bell listing their offsets, nearest first, "🔔1m, 15m". A ringing one is dismissed by a tap;
 * a lone one is selected (its tools) and drags out along time like any bell; more zoom in on them.
 */
function FoldedBells({ inst, alarms, compact, selected, ringing }: { inst: InstantRecord; alarms: AlarmRecord[]; compact: boolean; selected: boolean; ringing: AlarmRecord | undefined }) {
  // A bell is dragged only while its instant is selected; otherwise a drag on it pans (bellDrag).
  const bellDraggable = useBellDraggable(inst.id, alarms.length === 1 ? alarms[0].id : undefined)
  const nearest = [...alarms].sort((a, b) => Math.abs(a.offsetMs) - Math.abs(b.offsetMs))
  const offsets = nearest.map(a => formatDuration(Math.abs(a.offsetMs), { exact: true })).join(', ')
  const lone = alarms.length === 1 ? alarms[0] : null
  const when = `${offsets} ${alarms[0].offsetMs > 0 ? 'before' : 'after'}`
  const onTap = () => {
    if (consumeBellDragClick()) return
    if (ringing) act.dismissAlarm(ringKey(inst.id, ringing.id))
    else if (lone) act.selectBell(lone.id)
    else act.zoomToTimes([inst.tsEpochMs, ...alarms.map(a => ringTime(inst, a))])
  }
  const label = ringing ? `Alarm ${when}, ringing: tap to dismiss` : lone ? `Alarm ${when}: drag to move, tap for its tools` : `Alarms ${when}: tap to show them`
  return (
    <button type="button" data-no-pan={(lone && bellDraggable) || undefined} data-count={alarms.length} className={`chip-bell${compact ? '' : ' chip-bell--offset'} glow-box${ringing ? ' is-ringing' : ''}${selected ? ' is-selected' : ''}${lone ? '' : ' is-zoom'}`}
      aria-label={label} title={label}
      onPointerDown={lone ? e => startBellDrag(e, inst.id, lone.id) : undefined}
      onClick={onTap}>
      {/* Short of room (domain/chipFit): a count and a bell, as alarms at the instant read; the offsets kept unseen, for their width. */}
      {compact && alarms.length > 1 && <span className="chip-bell__count">{alarms.length}</span>}
      <AlarmBellIcon alarms={alarms} />
      <span className="chip-bell__offset" hidden={compact}>{offsets}</span>
      {alarms.some(a => a.snoozeOf) && <span className="chip-bell__snooze" aria-hidden>{SNOOZE_MARK}</span>}
    </button>
  )
}

/**
 * A selected bell's tools: type how long before its instant it rings, pick its sound, or delete
 * it. (Making its instant a todo is first on the chip's strip: TagSlot, owner 2026-12-23.)
 */
function BellTools({ inst, alarm, canAdd }: { inst: InstantRecord; alarm: AlarmRecord; canAdd: boolean }) {
  const name = useInstantName(inst)
  // In the store (ui.typingBell), so the box stays open when the bell folds into its chip or out.
  const typing = useUi(s => s.typingBell === alarm.id)
  const setTyping = (on: boolean) => ui.setTypingBell(on ? alarm.id : null)
  return (
    <>
      <IconButton icon={OffsetIcon} label="Type when it rings, before or after" color={bellColor} bare pressed={typing} onClick={() => setTyping(true)} />
      {!alarm.answered && <SoundTool inst={inst} alarm={alarm} />}
      {alarm.offsetMs !== 0 && <PinBellTool inst={inst} alarm={alarm} />}
      {/* Another alarm on its instant (selected, its tools one tap away): here, not among the chip's tools (owner 2026-12-12). */}
      {canAdd && <IconButton icon={BellPlusIcon} label="Add another alarm" color={bellColor} bare onClick={() => act.addAnotherAlarm(inst.id)} />}
      <IconButton icon={TrashIcon} label="Delete alarm" color="var(--c-danger)" bare onClick={() => act.removeAlarm(inst.id, alarm.id)} />
      {typing && (
        <TimeEntry
          title={`When it rings, from ${name}`}
          className="popover--chip"
          offset={{ initialMs: -alarm.offsetMs, from: name, before: true, onSubmit: ms => { act.setAlarmOffset(inst.id, alarm.id, -ms); setTyping(false) } }}
          onCancel={() => setTyping(false)}
        />
      )}
    </>
  )
}

/** An off-set bell's 📌: it becomes an instant of its own where it rings (a past one too). */
function PinBellTool({ inst, alarm }: { inst: InstantRecord; alarm: AlarmRecord }) {
  return <IconButton icon={MapPinIcon} label="Make an instant here" color={bellColor} bare onClick={() => act.pinBell(inst.id, alarm.id)} />
}

/** A bell's sound (domain/sounds): a tone that rings until answered, or the chime. */
function SoundTool({ inst, alarm }: { inst: InstantRecord; alarm: AlarmRecord }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const fallback = useSettings(s => s.alarmRings.sound)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={MusicalNoteIcon} label="Sound" color={bellColor} bare pressed={open} onClick={() => setOpen(o => !o)} />
      {open && (
        <div ref={menuRef} className="popover popover--chip repeat-menu glow-box" role="dialog" aria-label="Sound">
          <div className="repeat-menu__title sound-pick__title">Sound<SoundSettingsButton onLeave={() => setOpen(false)} /></div>
          <SoundChips value={soundOf(alarm, fallback)} onChange={s => { act.setAlarmSound(inst.id, alarm.id, s); setOpen(false) }} />
        </div>
      )}
    </div>
  )
}

/** Distance from the axis to the first chip row (column), px: a bell's stub runs this far plus its row's offset. */
const AXIS_GAP = { horizontal: GEOMETRY.chipTop - GEOMETRY.axis, vertical: GEOMETRY_VERTICAL.chipStart - GEOMETRY_VERTICAL.axis }

/**
 * A bell before its instant (TLC-1): at the time it rings, in the chips' layout, with a short
 * stub to the axis (a small instant line) and a thin line along the axis back to its instant.
 * Drag it along time; tap it for its tools. A past one (history) is hollow.
 */
const BellMarker = memo(function BellMarker({ inst, alarm, siblings, past, selected, ringing, dragging }:
  { inst: InstantRecord; alarm: AlarmRecord; siblings: string; past: boolean; selected: boolean; ringing: boolean; dragging: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const stubRef = useRef<HTMLDivElement>(null)
  const linkRef = useRef<HTMLDivElement>(null)
  // A bell is dragged only while its instant is selected; otherwise a drag on it pans (bellDrag).
  const bellDraggable = useBellDraggable(inst.id, alarm.id)
  const vertical = useLayout(s => s.orientation === 'vertical')
  // Its tools close on a press anywhere else.
  usePopoverDismiss(ref, () => ui.selectBell(null), selected)
  // Where a bell of this instant rings (the drag's time while dragged).
  const ringOf = (a: AlarmRecord) => {
    const d = bellDragAt()
    return d && d.alarmId === a.id ? d.ringTs : ringTime(inst, a)
  }
  const ringTs = () => ringOf(alarm)
  // Another alarm only on an instant still ahead.
  const ahead = useFrameValueWhile(selected, f => inst.tsEpochMs > f.now, false)
  // The instant's other bells drawn: each draws its line only as far as the next one nearer the instant.
  const others = useMemo(() => {
    const ids = new Set(siblings.split(','))
    return (inst.alarms ?? []).filter(a => ids.has(a.id))
  }, [inst.alarms, siblings])
  useChipPlacement(ref, bellItemId(alarm.id), false, f => f.pos(ringTs()), (f, _target, current) => {
    // The stub reaches from the bell back to the axis, whatever row it sits in.
    const stub = stubRef.current
    if (stub) {
      const len = `${Math.max(0, AXIS_GAP[f.orientation] + current.cross)}px`
      const prop = f.orientation === 'horizontal' ? 'height' : 'width'
      if (stub.style[prop] !== len) { stub.style.height = ''; stub.style.width = ''; stub.style[prop] = len }
    }
    // The line along the axis, from the bell's time on to the next bell nearer its instant (or the
    // instant), from either side (warnings before it, snoozes after it). Each stretch reads as
    // how many bells reach over it: one is dashed, more solid.
    const link = linkRef.current
    if (link) {
      const mine = ringTs()
      const ts = inst.tsEpochMs
      const side = Math.sign(ts - mine) // +1: before the instant
      let to = ts
      let shared = false
      for (const o of others) {
        const r = ringOf(o)
        if (Math.sign(ts - r) !== side) continue
        if ((r - mine) * side > 0 && (to - r) * side > 0) to = r
        if ((mine - r) * side > 0) shared = true
      }
      link.classList.toggle('is-solid', shared)
      const a = f.pos(mine)
      const b = f.pos(to)
      const lo = Math.max(-100_000, Math.min(a, b))
      const len = Math.min(200_000, Math.abs(b - a))
      const transform = f.orientation === 'horizontal' ? `translate3d(${lo.toFixed(1)}px,0,0)` : `translate3d(0,${lo.toFixed(1)}px,0)`
      if (link.style.transform !== transform) link.style.transform = transform
      const prop = f.orientation === 'horizontal' ? 'width' : 'height'
      const size = `${len.toFixed(1)}px`
      if (link.style[prop] !== size) { link.style.width = ''; link.style.height = ''; link.style[prop] = size }
    }
  })
  // "15m before end of Drive to airport": an unnamed end is named by its span.
  const name = useInstantName(inst)
  const key = ringKey(inst.id, alarm.id)
  const onTap = () => {
    if (consumeBellDragClick()) return
    if (ringing) act.dismissAlarm(key)
    else act.selectBell(alarm.id)
  }
  const when = alarm.offsetMs >= 0
    ? `${formatDuration(alarm.offsetMs, { exact: true })} before ${name}`
    : `${alarm.snoozeOf ? 'snoozed ' : ''}${formatDuration(-alarm.offsetMs, { exact: true })} after ${name}`
  const label = past
    ? `Past alarm ${when}`
    : `Alarm ${when}${ringing ? ', ringing: tap to dismiss, drag later to snooze' : ': drag to move, tap for its tools'}`
  return (
    <>
      <div ref={linkRef} className={`tl-bell-link${past ? ' is-past' : ''}`} aria-hidden />
      <div ref={ref} className={`tl-col tl-col--label tl-bell${selected ? ' is-selected' : ''}${past ? ' is-past' : ''}${dragging ? ' is-dragging' : ''}${inst.virtual ? ' is-virtual' : ''}`} role="group" aria-label={label} data-bell-of={inst.id}>
        <div className="tl-col__chip" style={vertical ? ({ left: GEOMETRY_VERTICAL.chipStart } as CSSProperties) : undefined}>
          <div ref={stubRef} className="tl-bell__stub" aria-hidden />
          <button type="button" data-no-pan={(!past && bellDraggable) || undefined} className={`chip-bell glow-box${ringing ? ' is-ringing' : ''}${selected ? ' is-selected' : ''}`}
            aria-label={label} title={label}
            onPointerDown={past ? undefined : e => startBellDrag(e, inst.id, alarm.id)}
            onClick={onTap}>
            <AlarmBellIcon alarms={[alarm]} past={past} />
            {alarm.snoozeOf && <span className="chip-bell__snooze" aria-hidden>{SNOOZE_MARK}</span>}
          </button>
          {/* How long before its instant: while dragged (live) or selected. */}
          {(dragging || selected) && (
            <LiveText className="tl-bell__offset glow-text" compute={f => {
              const before = inst.tsEpochMs - ringTs()
              return `${before >= 0 ? '−' : '+'}${formatDuration(Math.abs(before), { msPerPx: 1 / f.pxPerMs, exact: true })}`
            }} />
          )}
          {selected && (
            <div className="tl-col__below tl-col__below--bell">
              <div className="tl-col__tools">
                {past
                  ? <><PinBellTool inst={inst} alarm={alarm} /><IconButton icon={TrashIcon} label="Delete alarm" color="var(--c-danger)" bare onClick={() => act.removeAlarm(inst.id, alarm.id)} /></>
                  : <BellTools inst={inst} alarm={alarm} canAdd={ahead} />}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
})

/**
 * A chip that the layout placed: moved along the time axis to its line each frame, plus its
 * animated layout offsets. Its line is drawn by InstantLines (clustered and folded instants keep theirs).
 */
const SavedMarker = memo(function SavedMarker({ inst, ride, borrowed, refName, boxEnd, foldCount, foldedIds, bellFolded, doneFolded, planFolded, spanFolded, bellLinked, selected, focused, secondary, spanEnd, editing, moving, fineSeconds, captured, leaving }:
  { inst: InstantRecord; ride?: number; borrowed: string; refName: string; boxEnd: boolean; foldCount: number; foldedIds: string; bellFolded: string; doneFolded: string; planFolded: number; spanFolded: number; bellLinked: boolean; captured: boolean } & SavedFlags) {
  const ts = inst.tsEpochMs
  const name = refName
  const dropped = useUi(s => s.droppedId === inst.id)
  // The Cursor tag's ＋ is still growing into this chip: the chip shows once it arrives.
  const morphTarget = useUi(s => s.plusMorph?.id === inst.id && s.plusMorph.phase === 'in')
  const stateClass = `${moving ? 'is-moving' : focused ? 'is-focused' : captured ? 'is-capture' : selected ? 'is-selected' : spanEnd ? spanEndClass(spanEnd) : secondary ? 'is-secondary' : ''}${dropped ? ' is-dropped' : ''}${morphTarget ? ' is-morph-target' : ''}`
  const ref = useRef<HTMLDivElement>(null)
  // The row of tools under the chip, and its width (a ResizeObserver's): many tools (a repeating
  // todo's) make it wider than the chip, and it is pulled back on screen by its own end.
  const belowEl = useRef<HTMLDivElement>(null)
  const belowWidth = useRef(0)
  const repull = useRef(() => {})
  const belowRef = useCallback((el: HTMLDivElement | null) => {
    belowEl.current = el
    if (!el || typeof ResizeObserver === 'undefined') return
    const seen = new ResizeObserver(entries => { belowWidth.current = Math.ceil(entries?.[0]?.borderBoxSize?.[0]?.inlineSize ?? el.offsetWidth); repull.current() })
    seen.observe(el)
    return () => { seen.disconnect(); belowEl.current = null; belowWidth.current = 0 }
  }, [])
  const moveTimeRef = useRef<HTMLSpanElement>(null)
  const vertical = useLayout(s => s.orientation === 'vertical')
  // Vertical: a chip wider than the room runs off the right edge; pull its tools row back on screen.
  const chipWidth = useChipWidths(s => s.widths[inst.id])
  const alarmStubRef = useRef<HTMLDivElement>(null)
  // How it fits (vertical, with a note; domain/chipFit): the chip measures its sizes, its
  // placement gives the room; React hears only a change.
  const [way, setWay] = useState<ChipFitWay>(ONE_LINE)
  const wayNow = useRef<ChipFitWay>(ONE_LINE)
  const fitRef = useRef<ChipFitRef>({ sizes: null, room: Infinity, refit: () => {} })
  fitRef.current.refit = () => {
    const prev = wayNow.current
    const next = chipFit(prev, fitRef.current.sizes, fitRef.current.room, selected || focused)
    if (next.twoLine !== prev.twoLine || next.compactBells !== prev.compactBells) { wayNow.current = next; setWay(next) }
  }
  // The last placement, so a change of width alone (its tools or clock appearing, its text growing) re-pulls them.
  const lastPlaced = useRef<{ f: Frame; target: ChipOffsets } | null>(null)
  useLayoutEffect(() => {
    repull.current = () => { const p = lastPlaced.current; if (p) pullTools(engine.getFrame(), p.target) }
    repull.current()
  })
  const onPlaced = (f: Frame, target: ChipOffsets, current: ChipOffsets) => {
    lastPlaced.current = { f, target }
    // Tied to bells before it: a stub runs across from the axis (where their line ends) to the
    // chip, whatever row it sits in or however far it slid.
    const stub = alarmStubRef.current
    if (stub) {
      const horizontal = f.orientation === 'horizontal'
      const transform = horizontal ? `translate(${(-current.shift).toFixed(1)}px,${(-current.cross).toFixed(1)}px)` : `translate(${(-current.cross).toFixed(1)}px,${(-current.shift).toFixed(1)}px)`
      if (stub.style.transform !== transform) stub.style.transform = transform
      const len = `${Math.max(0, AXIS_GAP[f.orientation] + current.cross).toFixed(1)}px`
      const prop = horizontal ? 'height' : 'width'
      if (stub.style[prop] !== len) { stub.style.height = ''; stub.style.width = ''; stub.style[prop] = len }
    }
    pullTools(f, target)
  }
  const pullTools = (f: Frame, target: ChipOffsets) => {
    // A moving span's start or end clock, at the group's right end: pulled back as far as the group runs off.
    const clock = moveTimeRef.current
    if (clock) {
      const over = f.orientation === 'vertical' && chipWidth ? Math.max(0, GEOMETRY_VERTICAL.chipStart + target.cross + chipWidth - (f.crossSize - TOOLS_EDGE)) : 0
      const t = over > 0 ? `translateX(${-over}px)` : ''
      if (clock.style.transform !== t) clock.style.transform = t
    }
    // A chip with its note (open or folded; selected or focused) keeps to the room left on screen,
    // its card too, so neither its fold nor the card runs off the edge, and a card is never pulled
    // off its chip as plain tools are (vertical; --card-room, used only on .has-note). It draws over
    // the span lanes' bars, as a selected chip does (owner 2026-12-11: no arrows over it to clear).
    const group = ref.current?.querySelector<HTMLElement>('.tl-col__chip.has-note')
    if (group && f.orientation === 'vertical') {
      const px = Math.floor(f.crossSize - TOOLS_EDGE - GEOMETRY_VERTICAL.chipStart - target.cross)
      const room = `${px}px`
      if (group.style.getPropertyValue('--card-room') !== room) group.style.setProperty('--card-room', room)
      if (fitRef.current.room !== px) { fitRef.current.room = px; fitRef.current.refit() }
    } else if (f.orientation === 'vertical' && ref.current?.querySelector('.tl-col__chip.has-mark')) {
      // A plain chip with a note keeps to a fixed room (timeline.css .has-mark), whatever its placement.
      const px = Math.floor(f.crossSize - TOOLS_EDGE - GEOMETRY_VERTICAL.chipStart)
      if (fitRef.current.room !== px) { fitRef.current.room = px; fitRef.current.refit() }
    }
    const el = belowEl.current
    if (!el) return
    // A bell's tools and a moving chip's start at the chip's left edge, so they never need pulling back.
    const pull = f.orientation === 'vertical' && chipWidth && !el.classList.contains('tl-col__below--bell') && !el.classList.contains('tl-col__below--start') && !el.classList.contains('tl-col__below--card')
      ? Math.max(0, GEOMETRY_VERTICAL.chipStart + target.cross + Math.max(chipWidth, belowWidth.current) - (f.crossSize - TOOLS_EDGE)) : 0
    const transform = pull > 0 ? `translateX(${-pull}px)` : ''
    if (el.style.transform !== transform) el.style.transform = transform
  }
  // A moving chip rides the cursor; one riding along with a moved span keeps its distance from it.
  useChipPlacement(ref, inst.id, false, moving ? f => f.mainSize / 2 : ride !== undefined ? f => f.pos(f.center + ride) : f => f.pos(ts), onPlaced)
  const linked = bellLinked && !moving

  return (
    <div ref={ref} className={`tl-col tl-col--label ${stateClass}${boxEnd ? ' is-box-end' : ''}${inst.virtual ? ' is-virtual' : ''}${leaving ? ' is-leaving' : ''}`} role="group" aria-label={`Instant ${name}`} aria-hidden={leaving || undefined} data-instant={inst.id}>
      {linked && <div ref={alarmStubRef} className="tl-col__alarm-stub" aria-hidden />}
      <SavedChip inst={inst} borrowed={borrowed} ride={ride} foldCount={foldCount} foldedIds={foldedIds} bellFolded={bellFolded} doneFolded={doneFolded} planFolded={planFolded} spanFolded={spanFolded} belowRef={belowRef} moveTimeRef={moveTimeRef} way={way} fitRef={fitRef}
        selected={selected} focused={focused} editing={editing} moving={moving} fineSeconds={fineSeconds} leaving={leaving} />
      {/* Horizontal: under the chip, its tools beside it (vertical: in the row under it, SavedChip). */}
      {moving && !vertical && <div className="tl-col__badge glow-box glow-text">{MOVE_UI.badge}</div>}
    </div>
  )
})

/**
 * A tagged instant zoomed out to where it would be a Mark (docs/prd_habits.md §3.3): its emoji
 * alone, a small round chip on its line (hollow on a plan). A tap selects it (a Label again), a
 * double tap focuses it. Placed by the chips' layout like any chip.
 */
const EmojiMarker = memo(function EmojiMarker({ inst, leaving }: { inst: InstantRecord; leaving: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // Its habit's emoji, or a sunrise's or sunset's icon (fixed: no habit page behind it).
  const shown = useIconShown(inst)
  const known = useKnownName(inst)
  const px = useSettings(st => st.tunables.emojiStepPx)
  const ts = inst.tsEpochMs
  const size = typeof px === 'number' ? px : 28
  // A pin while on its line (no row out): its tail points at the line's end, turned toward it as
  // the marker slides along time (habits.css .chip-emoji__shape). Written only when it changes.
  const pin = useRef('')
  useChipPlacement(ref, inst.id, false, f => f.pos(ts), (f, _t, cur) => {
    const el = ref.current
    if (!el) return
    const on = Math.abs(cur.cross) < 1
    const reach = (size / 2) * Math.SQRT2
    const rot = Math.max(-55, Math.min(55, (Math.atan2(f.orientation === 'vertical' ? cur.shift : -cur.shift, reach) * 180) / Math.PI))
    const key = on ? `${rot.toFixed(1)}|${(-cur.shift).toFixed(1)}` : ''
    if (key === pin.current) return
    pin.current = key
    el.toggleAttribute('data-pinned', on)
    if (on) { el.style.setProperty('--pin-rot', `${rot.toFixed(1)}deg`); el.style.setProperty('--pin-x', `${(-cur.shift).toFixed(1)}px`) }
  })
  if (!shown) return null
  const label = known === shown.tag ? shown.tag : [shown.tag, known].filter(Boolean).join(' ')
  // Its number ("⚖️ 182.4"), and what it is besides: a todo's plan (☐) and an alarm still to ring (🔔), so they read zoomed out too.
  // eslint-disable-next-line no-restricted-syntax -- the number typed as its name
  const num = numberText(inst.ownName)
  const bell = inst.alarms?.some(a => !a.answered)
  const face = (
    <>
      <span className="chip-emoji__shape" aria-hidden />
      <span className="chip-emoji__face">{shown.tag}</span>
      {num && <span className="chip-emoji__num">{num}</span>}
      {shown.planned && <TodoBoxIcon className="chip-emoji__todo" aria-hidden />}
      {bell && <BellSolid className="chip-emoji__bell" aria-hidden />}
    </>
  )
  return (
    <div ref={ref} className={`tl-col tl-col--label tl-col--emoji${leaving ? ' is-leaving' : ''}`} data-instant={inst.id} aria-hidden={leaving || undefined}>
      <div className="tl-col__chip">
        {shown.fixed ? (
          <button type="button" className={`chip-emoji is-sun${num ? ' has-num' : ''}`} data-no-pan aria-label={label} title={label}
            style={{ '--emoji-px': `${size}px`, '--emoji-num-px': `${emojiNumberPx(size)}px` } as React.CSSProperties}
            onClick={e => { e.stopPropagation(); act.tapInstant(inst) }} onDoubleClick={() => act.activateInstant(inst.id)}>
            {face}
          </button>
        ) : (
          <HabitEmoji tag={shown.tag} className={`chip-emoji${shown.planned ? ' is-planned is-todo' : ''}${num ? ' has-num' : ''}`} data-no-pan aria-label={label} title={`${label}: hold for its habit`}
            style={{ '--emoji-px': `${size}px`, '--emoji-num-px': `${emojiNumberPx(size)}px` } as React.CSSProperties}
            onTap={() => act.tapInstant(inst)} onDoubleClick={() => act.activateInstant(inst.id)}>
            {face}
          </HabitEmoji>
        )}
      </div>
    </div>
  )
})

/** How long a label becoming a mark takes to shrink away, ms (timeline.css chip-collapse). */
const CHIP_COLLAPSE_MS = 260

/**
 * Labels that just became marks (any instant: one rule, domain/displayGroups): kept a moment
 * longer (same key, so they stay mounted where they were) while they shrink away. Worked out
 * during render, so a chip never unmounts for a frame in between.
 */
function useCollapsingChips(chipIds: readonly string[], marks: Readonly<Record<string, true>>, emojis?: readonly string[]): string[] {
  const key = chipIds.join(',')
  const [track, setTrack] = useState({ key, ids: chipIds, leaving: [] as string[] })
  if (track.key !== key) {
    const shown = new Set(chipIds)
    // Into a Mark, or (a tagged one) into its emoji (§3.3).
    const gone = reducedMotion() ? [] : track.ids.filter(id => !shown.has(id) && (marks[id] || emojis?.includes(id)))
    setTrack({ key, ids: chipIds, leaving: [...new Set([...track.leaving.filter(id => !shown.has(id)), ...gone])] })
  }
  useEffect(() => {
    if (track.leaving.length === 0) return
    const ids = track.leaving
    const t = setTimeout(() => setTrack(s => ({ ...s, leaving: s.leaving.filter(id => !ids.includes(id)) })), CHIP_COLLAPSE_MS)
    return () => clearTimeout(t)
  }, [track.leaving])
  return track.leaving
}

export function SavedInstantColumns({ lineEnds }: { lineEnds?: Readonly<Record<string, number>> } = {}) {
  const layout = useSavedLayoutStructure()
  const leaving = useCollapsingChips(layout.chipIds, layout.marks, layout.emojiIds)
  const emojiLeaving = useCollapsingChips(layout.emojiIds, layout.marks)
  const instants = useTimelineInstants()
  const spans = useEntities(s => s.spans)
  const v = useView(useShallow(s => ({
    mode: s.viewFocusMode,
    focusedInstantId: s.focusedInstantId,
    focusedSpanId: s.focusedSpanId,
    selectedSpanId: s.selectedSpanId,
    selected: s.currentSelectedInstantId,
    secondary: s.secondarySelectedInstantId,
    editing: s.editingInstantId,
    // Moving a span, its start rides along like the rest: no instant is "moving" (no badge or move tools).
    moving: s.moveMode && !s.moveMode.spanId ? s.moveMode.instantId : null,
    movedFrom: s.moveMode?.instantId ?? null,
    riders: s.moveMode?.riders,
  })))

  const fineSeconds = useFrameValue(f => showsSeconds(pickTickTiers(f.pxPerMs, labelSpacingPx(f.orientation))[0].ms, getTunables().secondsBelowTickMs))

  // The selected span's ends, then the focused span's (focus wins where they share one).
  const spanEnds = useMemo(() => {
    const out = new Map<string, Exclude<SpanEndState, null>>()
    const mark = (id: string | null, state: Exclude<SpanEndState, null>) => {
      const sp = id ? spans.find(s => s.id === id) : undefined
      if (!sp) return
      out.set(sp.startInstantId, state)
      if (!sp.endIsNow) out.set(sp.endInstantId, state)
    }
    mark(v.selectedSpanId, 'selected')
    if (v.mode === 'span') mark(v.focusedSpanId, 'focused')
    return out
  }, [spans, v.mode, v.focusedSpanId, v.selectedSpanId])

  const byId = useMemo(() => new Map(instants.map(i => [i.id, i])), [instants])
  // Borrowed names (an unnamed start says its span's name) and box ends (their chips take its colour).
  const names = useSpanNames()
  const called = useNames()
  const moving = v.movedFrom ? byId.get(v.movedFrom) : undefined
  const focusedId = v.mode === 'instant' ? v.focusedInstantId : null
  // The instant a held drag is about to land on (it lights up like a focused one).
  const capturedId = useFrameValue(f => { const c = captureAt(f); return c?.preview ? c.id : null })

  // Line colours, by state (the same order of precedence as the chips).
  const lineClass = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [id, state] of spanEnds) out[id] = spanEndClass(state)
    if (v.secondary) out[v.secondary] = 'is-secondary'
    // Riding along with a moved span: in the moving colour.
    for (const id of Object.keys(v.riders ?? {})) out[id] = 'is-moving'
    if (v.selected) out[v.selected] = 'is-selected'
    if (capturedId) out[capturedId] = 'is-focused'
    if (focusedId) out[focusedId] = 'is-focused'
    if (v.moving) out[v.moving] = 'is-moving'
    return out
  }, [spanEnds, v.secondary, v.riders, v.selected, capturedId, focusedId, v.moving])

  // Alarms by id, for the bells before their instants.
  const alarmsById = useMemo(() => {
    const out = new Map<string, { inst: InstantRecord; alarm: AlarmRecord }>()
    for (const inst of instants) for (const alarm of inst.alarms ?? []) out.set(alarm.id, { inst, alarm })
    return out
  }, [instants])
  const selectedBell = useUi(s => s.selectedBell)
  const draggingBell = useUi(s => s.draggingBell)
  const ringingKeys = useAlarms(useShallow(s => s.ringing.map(r => ringKey(r.instantId, r.alarmId))))
  const ringingSet = useMemo(() => new Set(ringingKeys), [ringingKeys])
  // Each instant's drawn bells: their lines meet, and its chip ties into them.
  const bellsByInstant = useMemo(() => {
    const out = new Map<string, string[]>()
    for (const id of layout.bellIds) {
      const b = alarmsById.get(id)
      if (b) out.set(b.inst.id, [...(out.get(b.inst.id) ?? []), id])
    }
    return out
  }, [layout.bellIds, alarmsById])
  // Bells that are history (answered or missed) draw hollow.
  const pastIds = useFrameValue(f => layout.bellIds.filter(id => {
    const b = alarmsById.get(id)
    return !!b && !isLiveAlarm(b.inst, b.alarm, f.now, ringingSet)
  }).join(','))

  // Snooze ids per chip that shows them.
  const foldedIds = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const [snooze, anchor] of Object.entries(layout.folded)) (out[anchor] ??= []).push(snooze)
    return out
  }, [layout.folded])

  return (
    <>
      <InstantLines instants={instants} lineClass={lineClass} movingId={v.moving} ghostTs={moving ? moving.tsEpochMs : null} lineEnds={lineEnds} riders={v.riders} />
      {[...layout.chipIds, ...leaving].map(id => {
        const inst = byId.get(id)
        if (!inst) return null
        return (
          <SavedMarker
            key={id}
            inst={inst}
            ride={v.riders?.[id]}
            borrowed={names.borrowed.get(id) ?? ''}
            refName={called.of(inst)}
            boxEnd={names.boxEnds.has(id)}
            foldCount={layout.foldCount[id] ?? 0}
            foldedIds={(foldedIds[id] ?? []).join(',')}
            bellFolded={layout.bellFolded[id] ?? ''}
            doneFolded={layout.doneFolded[id] ?? ''}
            planFolded={layout.planFolded[id] ?? 0}
            spanFolded={layout.spanFolded[id] ?? 0}
            bellLinked={bellsByInstant.has(id)}
            selected={v.selected === id}
            focused={focusedId === id}
            secondary={v.secondary === id}
            spanEnd={spanEnds.get(id) ?? null}
            editing={v.editing === id}
            moving={v.moving === id}
            fineSeconds={fineSeconds}
            captured={capturedId === id}
            leaving={leaving.includes(id)}
          />
        )
      })}
      {[...layout.emojiIds, ...emojiLeaving].map(id => {
        const inst = byId.get(id)
        return inst ? <EmojiMarker key={`emoji:${id}`} inst={inst} leaving={emojiLeaving.includes(id)} /> : null
      })}
      {layout.bellIds.map(id => {
        const b = alarmsById.get(id)
        if (!b) return null
        return (
          <BellMarker key={id} inst={b.inst} alarm={b.alarm}
            siblings={(bellsByInstant.get(b.inst.id) ?? []).filter(o => o !== id).join(',')}
            past={pastIds.split(',').includes(id)}
            selected={selectedBell === id}
            dragging={draggingBell === id}
            ringing={ringingSet.has(ringKey(b.inst.id, id))} />
        )
      })}
      {layout.clusters.map(c => (
        <ClusterChip
          key={c.id}
          id={c.id}
          topPriority={c.topPriority}
          members={c.memberIds.map(m => byId.get(m)).filter((i): i is InstantRecord => !!i)}
        />
      ))}
    </>
  )
}
