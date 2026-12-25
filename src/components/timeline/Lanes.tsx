// Span lanes below the timeline: implied spans for the selection, then saved spans (the focused one first).
import { isFixedTime } from '../../domain/dst.ts'
import { useLayoutEffect, useRef, useState, type ReactNode, type SVGProps } from 'react'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen.ts'
import { ArrowPathIcon, ArrowsRightLeftIcon, CheckIcon, EyeIcon, EyeSlashIcon, MapPinIcon, PencilIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { PauseIcon, StarIcon as StarSolid, StopIcon } from '@heroicons/react/24/solid'
import { LiveText } from '../../engine/LiveText.tsx'
import { useFrameValue } from '../../engine/hooks.ts'
import type { LengthUnits } from '../../domain/format.ts'
import { durationStep, formatClockCompact, formatDuration, formatDurationTo, truncateText } from '../../domain/format.ts'
import type { Repeat } from '../../domain/series.ts'
import { EVERY_DAY, WEEKDAYS, clockKey, dateKey } from '../../domain/series.ts'
import { dispParts } from '../../domain/zones.ts'
import { RepeatPicker } from '../common/RepeatPicker.tsx'
import type { TimeBlock } from '../../domain/blocks.ts'
import { BLOCK_UI, FAVORITE_UI, MARKS, SPAN_NAMES, TODO_UI } from '../../config/labels.ts'
import { useEntities, useSpanNames } from '../../store/entities.ts'
import type { SpanNames } from '../../domain/spanNames.ts'
import { referenceName } from '../../domain/spanNames.ts'
import { SECOND, WEEK } from '../../domain/time.ts'
import type { InstantRecord, SpanReadingKind } from '../../domain/entities.ts'
import type { TimeMode } from '../../domain/spanReading.ts'
import { readingKind, readingUnit, timeMode } from '../../domain/spanReading.ts'
import type { ResolvedSpan, TimeRef } from '../../domain/spans.ts'
import { canStopNowSpan, endpointName, isFavoriteNowSpan, resolveTimeRef, spanEndName, spanHeader } from '../../domain/spans.ts'
import { useView, view } from '../../store/view.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { IconButton } from '../common/IconButton.tsx'
import { HourglassIcon } from '../common/HourglassIcon.tsx'
import { OffsetIcon } from '../common/OffsetIcon.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { doneOrigin } from '../common/doneOrigin.ts'
import type { EndTarget, LaneVariant } from './SpanLane.tsx'
import { SpanLane } from './SpanLane.tsx'
import { TimeEntry } from './TimeEntryPopover.tsx'
import { SpanReading } from './SpanReading.tsx'
import { useSpanLabel } from './useSpanLabel.ts'
import type { BottomLane } from './useBottomLanes.ts'
import { isLiveLane, laneHasControls, liveLaneVariant, savedLaneVariant } from './useBottomLanes.ts'
import { setLaneChipInputs } from './laneChipLayout.ts'
import { engine } from '../../engine/viewportEngine.ts'
import { FavoriteLaneEditor } from '../panels/LaneZoomStrip.tsx'
import { UnitsChoice } from '../common/UnitsChoice.tsx'

// ---------------------------------------------------------------------------
// Shared bits

/**
 * Live length of a span, at the granularity that matters (format durationStep): "1h 5m" zoomed
 * out, "26:13", "26:13.4", "0:04.050" (zoomed in, or under a minute: a stopwatch's first lap).
 * Sub-second readouts ask for frames while they show.
 */
function Duration({ a, b, units }: { a: TimeRef; b: TimeRef; units?: LengthUnits }) {
  return (
    <LiveText
      compute={(f, ctx) => {
        const ms = resolveTimeRef(b, f.now, f.center) - resolveTimeRef(a, f.now, f.center)
        const step = durationStep(ms, { msPerPx: 1 / f.pxPerMs })
        if (step < SECOND) ctx.fast()
        return formatDurationTo(ms, step, units)
      }}
    />
  )
}

/** The longest span name a live lane's chip shows. */
const LIVE_NAME_MAX = 12

/** An implied lane's endpoint: where it is and what it is called. */
interface Endpoint { ref: TimeRef; name: string }
const instantEnd = (names: SpanNames, i: InstantRecord, ref: TimeRef): Endpoint => ({ ref, name: referenceName(names, i) })

/** "Wake up → Sleep · 16:00:00": endpoint names in time order (live, since an endpoint may be the cursor or Now), then the length. */
function ImpliedChip({ a, b }: { a: Endpoint; b: Endpoint }) {
  return (
    <span className="span-chip__text">
      <PinInChip a={a.ref} b={b.ref} />
      <LiveText
        className="span-chip__name"
        compute={f => {
          const aFirst = resolveTimeRef(a.ref, f.now, f.center) <= resolveTimeRef(b.ref, f.now, f.center)
          return aFirst ? `${a.name} → ${b.name}` : `${b.name} → ${a.name}`
        }}
      />
      <span className="span-chip__sep" aria-hidden>·</span>
      <Duration a={a.ref} b={b.ref} />
    </span>
  )
}

/** A live implied lane's chip: just the compact length (its colour says Now or Cursor); the endpoints are for screen readers. */
function LiveImpliedChip({ from, to, a, b }: { from: string; to: string; a: TimeRef; b: TimeRef }) {
  return (
    <span className="span-chip__text">
      <span className="sr-only">{`${from} to ${to} `}</span>
      <Duration a={a} b={b} />
    </span>
  )
}

/**
 * An implied lane's pin (save it as a span): always on its chip, ringed like a live chip's ■
 * stop, on the chip's inside, the side facing the axis (owner 2026-12-01): a live lane's (to the
 * cursor, to Now) at its right end where the stop sits (`chipEnd`, out of the flow); the saved
 * side's (between the selected instants) leading its chip. Neither makes the chip taller.
 */
function PinInChip({ a, b }: { a: TimeRef; b: TimeRef }) {
  const label = 'Save this span'
  return (
    <button type="button" className="span-chip__end-btn" aria-label={label} title={label}
      onClick={e => { e.stopPropagation(); act.saveSpanRefs(a, b) }}
      onDoubleClick={e => e.stopPropagation()}>
      <MapPinIcon className="span-chip__stop" aria-hidden />
    </button>
  )
}

/** A box (a wash with its bar along one side): the draw style toggle's picture. */
function SpanBoxIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden {...props}>
      <rect x="3" y="4" width="11" height="12" rx="1.5" strokeWidth="1.5" fill="currentColor" fillOpacity="0.2" />
      <path d="M16.5 3v14" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/** A thin bar: the other style. */
function SpanLineIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden {...props}>
      <path d="M10 3v14" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/** A deck's playing address bar: lit up to the playhead (elapsed), or from it on (remaining). */
function TimeModeIcon({ mode, ...props }: { mode: TimeMode } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden {...props}>
      <rect x="1.5" y="7" width="17" height="6" rx="1" strokeWidth="1.25" strokeOpacity="0.6" />
      {mode === 'elapsed' ? <path d="M3 10h5" strokeWidth="3.5" /> : <path d="M8 10h9" strokeWidth="3.5" />}
      <path d="M8 4v12" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

/**
 * The eye on a saved span between two instants: how it shows. Its draw style (a box or a line,
 * pictured), what its reading says (the time or a percent, remaining or elapsed, #27),
 * whether a long one counts in weeks (UnitsChoice) and whether it shows on the timeline at all (docs/prd_spans.md; zoom ranges, §5, will join it here).
 */
function SpanShowTool({ spanId, visible, look, reading, long }: { spanId: string; visible: boolean; look: 'box' | 'line'; reading: SpanReadingKind; long: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  const pick = (l: 'box' | 'line') => act.setSpanLook(spanId, l)
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={visible ? EyeIcon : EyeSlashIcon} label={visible ? 'How it shows' : 'How it shows (hidden)'} color="var(--ink)" bare
        pressed={open || !visible} onClick={() => setOpen(o => !o)} />
      {open && (
        <div ref={menuRef} className="popover popover--chip span-show-menu glow-box" role="dialog" aria-label="How it shows" data-no-pan>
          <div className="repeat-menu__title">{SPAN_NAMES.drawAs}</div>
          <div className="span-look" role="radiogroup" aria-label={SPAN_NAMES.drawAs}>
            {(['box', 'line'] as const).map(l => (
              <button key={l} type="button" role="radio" aria-checked={look === l} className={`span-look__opt${look === l ? ' is-on' : ''}`} onClick={() => pick(l)}>
                {l === 'box' ? <SpanBoxIcon className="span-look__icon" /> : <SpanLineIcon className="span-look__icon" />}
                <span>{l === 'box' ? SPAN_NAMES.box : SPAN_NAMES.line}</span>
              </button>
            ))}
          </div>
          <div className="repeat-menu__title">{SPAN_NAMES.readAs}</div>
          <div className="span-look" role="radiogroup" aria-label={SPAN_NAMES.readAs}>
            {(['time', 'percent'] as const).map(u => (
              <button key={u} type="button" role="radio" aria-checked={readingUnit(reading) === u} className={`span-look__opt${readingUnit(reading) === u ? ' is-on' : ''}`}
                onClick={() => act.setSpanReading(spanId, readingKind(u, timeMode(reading)))}>
                {u === 'time' ? <HourglassIcon className="span-look__icon" /> : <span className="span-look__icon span-look__pct" aria-hidden>%</span>}
                <span>{u === 'time' ? SPAN_NAMES.readTime : SPAN_NAMES.readPercent}</span>
              </button>
            ))}
          </div>
          <div className="repeat-menu__title">{SPAN_NAMES.timeMode}</div>
          <div className="span-look" role="radiogroup" aria-label={SPAN_NAMES.timeMode}>
            {(['remain', 'elapsed'] as const).map(m => (
              <button key={m} type="button" role="radio" aria-checked={timeMode(reading) === m} className={`span-look__opt${timeMode(reading) === m ? ' is-on' : ''}`}
                onClick={() => act.setSpanReading(spanId, readingKind(readingUnit(reading), m))}>
                <TimeModeIcon mode={m} className="span-look__icon" />
                <span>{SPAN_NAMES[m]}</span>
              </button>
            ))}
          </div>
          {long && (
            <>
              <div className="repeat-menu__title">{SPAN_NAMES.countIn}</div>
              <UnitsChoice spanId={spanId} />
            </>
          )}
          <button type="button" className="alarm-link glow-box" onClick={() => act.toggleSpanVisible(spanId)}>
            {visible ? 'Hide span' : 'Show span'}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * A favorite's lane: at which zooms it shows, or only in the Favorites list (FavoriteLaneEditor,
 * the same box as on its Agenda row). Hidden, it still shows while its instant is selected.
 */
function FavoriteLaneTool({ instantId }: { instantId: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  const shown = useEntities(s => s.spans.find(x => x.startInstantId === instantId && x.endIsNow)?.visible !== false)
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={shown ? EyeIcon : EyeSlashIcon} label={FAVORITE_UI.laneTool} color="var(--c-favorite)" bare
        pressed={open || !shown} onClick={() => setOpen(o => !o)} />
      {open && (
        <div ref={menuRef} className="popover popover--chip lane-menu glow-box" role="dialog" aria-label={FAVORITE_UI.laneTool} data-no-pan>
          <FavoriteLaneEditor instantId={instantId} />
        </div>
      )}
    </div>
  )
}

/** ⟳ on a saved span: which days it repeats on, then it becomes a repeating block (act.repeatSpan), its menu open. */
function RepeatSpanTool({ spanId, start, end }: { spanId: string; start: number; end: number }) {
  const [open, setOpen] = useState(false)
  const [repeat, setRepeat] = useState<Repeat>({ kind: 'weekly', days: [...EVERY_DAY] })
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  useKeepOnScreen(menuRef, open)
  const day = dispParts(start)
  const weekday = new Date(day.year, day.month - 1, day.day, 12).getDay()
  // A weekday's span most likely repeats on weekdays, a weekend's on that day.
  const onOpen = () => { setRepeat({ kind: 'weekly', days: WEEKDAYS.includes(weekday) ? [...WEEKDAYS] : [weekday] }); setOpen(o => !o) }
  const go = () => {
    setOpen(false)
    const id = act.repeatSpan(spanId, repeat)
    if (id) ui.openBlock(`${id}@${dateKey(start)}`)
  }
  return (
    <div ref={ref} className="skip-tool">
      <IconButton icon={ArrowPathIcon} label={BLOCK_UI.repeatSpan} color="var(--c-alarm)" bare pressed={open} onClick={onOpen} />
      {open && (
        <div ref={menuRef} className="popover popover--chip repeat-menu repeat-menu--span glow-box" role="dialog" aria-label={BLOCK_UI.repeatSpan}>
          <div className="repeat-menu__title">{BLOCK_UI.repeatSpanTitle(`${formatClockCompact(start, false)} – ${formatClockCompact(end, false)}`)}</div>
          <RepeatPicker value={repeat} daysOnly anchor={dateKey(start)} time={clockKey(start)} onChange={r => { if (r) setRepeat(r) }} />
          <p className="repeat-picker__note repeat-menu__note">{BLOCK_UI.repeatSpanNote}</p>
          <div className="repeat-menu__actions"><button type="button" className="alarm-link alarm-link--go glow-box" onClick={go}>{BLOCK_UI.repeatSpanGo}</button></div>
        </div>
      )}
    </div>
  )
}

/**
 * A saved span's tools. A favorite's span to Now has the star instead of the eye and the trash, as
 * on its instant's chip: unfavoriting stops tracking it (the lane goes, nothing is saved); the
 * chip's ■ stop ends it and keeps it.
 */
function SavedSpanTools({ spanId, times, visible, onTypeLength, favoriteOf, look, reading = 'length', long = false }: {
  spanId: string
  /** Its two ends' times (between two saved instants): it may repeat. */
  times?: { start: number; end: number }
  visible: boolean
  onTypeLength?: () => void
  favoriteOf?: InstantRecord
  /** Between two saved instants: drawn as a box or a line (the toggle shows the other). */
  look?: 'box' | 'line'
  /** Its reading: the time or a percent, remaining or elapsed (#27; picked with the look). */
  reading?: SpanReadingKind
  /** Long enough to count in weeks (or already counted so): its eye offers it. */
  long?: boolean
}) {
  return (
    <>
      <IconButton icon={PencilIcon} label="Rename span" color="#a3e635" bare onClick={() => view.editSpan(spanId)} />
      {onTypeLength && <IconButton icon={HourglassIcon} label="Type the length" color="var(--c-cursor)" bare onClick={onTypeLength} />}
      {/* Both ends move together, and whatever is chained to them (act.enterSpanMove). */}
      {look && act.canMoveSpan(spanId) && <IconButton icon={ArrowsRightLeftIcon} label="Move span" color="var(--c-cursor)" bare onClick={() => act.enterSpanMove(spanId)} />}
      {times && act.canRepeatSpan(spanId) && <RepeatSpanTool spanId={spanId} {...times} />}
      {favoriteOf
        ? <>
            <FavoriteLaneTool instantId={favoriteOf.id} />
            <IconButton icon={StarSolid} label={`Unfavorite ${endpointName(favoriteOf)}`} color="var(--c-favorite)" bare pressed
              onClick={() => act.setFavorite(favoriteOf.id, false)} />
          </>
        : look
        ? <SpanShowTool spanId={spanId} visible={visible} look={look} reading={reading} long={long} />
        : <IconButton icon={visible ? EyeIcon : EyeSlashIcon} label={visible ? 'Hide span' : 'Show span'} color="var(--ink)" bare
            pressed={visible} onClick={() => act.toggleSpanVisible(spanId)} />}
      {!favoriteOf && <IconButton icon={TrashIcon} label="Delete span" color="var(--c-danger)" bare onClick={() => act.deleteSpan(spanId)} />}
    </>
  )
}

/**
 * A span being moved (act.enterSpanMove): the span is what moves, so its own tools give way to the
 * move's (its chip, in the cursor colour, already says which span): type its length (the move
 * goes on; how far it has moved is typed on the move lane's chip), confirm, cancel (Enter and Esc
 * too).
 */
function MoveSpanTools({ onType }: { onType?: () => void }) {
  return (
    <div className="span-move-bar glow-box" role="toolbar" aria-label={SPAN_NAMES.moving}>
      {onType && <IconButton icon={HourglassIcon} label="Type the length" color="var(--c-cursor)" bare onClick={onType} />}
      <IconButton icon={CheckIcon} label="Confirm move" color="var(--c-ok)" bare onClick={act.confirmMove} />
      <IconButton icon={XMarkIcon} label="Cancel move" color="var(--c-danger)" bare className="move-cancel" onClick={act.cancelMove} />
    </div>
  )
}

function SavedSpanChip({ r, a, b, editing, short, onFlip, onLengthDoubleClick, beforeLength, carried }: {
  r: ResolvedSpan
  a: TimeRef
  b: TimeRef
  editing: boolean
  short?: boolean
  /** A chip already says its name (its start borrowed it, or repeats it): its length alone. */
  carried?: boolean
  /** A live chip's lap (or a todo's ⏸): left of the time, apart from the stop at the right end. */
  beforeLength?: ReactNode
  /** A tap on the time (a selected span): remaining or elapsed. */
  onFlip?: () => void
  /** Double-tap on the length (a focused span): type it, rather than rename the span. */
  onLengthDoubleClick?: () => void
}) {
  const header = spanHeader(r)
  const label = useSpanLabel(r, !!carried)
  const nameBox = editing ? (
    <InlineInput
      initial={r.span.label}
      ariaLabel="Span name"
      placeholder="Span name"
      onCommit={v => act.renameSpan(r.span.id, v)}
      onCancel={() => view.editSpan(null)}
    />
  ) : undefined
  if (!short) {
    // Saved side: the same reading as the span's label box (name, time left and length, or length).
    return (
      <span className="span-chip__text span-read" title={`${header ?? endpointName(r.start)}: ${endpointName(r.start)} → ${spanEndName(r)}`}>
        <SpanReading name={label.name} implied={label.implied} a={a} b={b} nameSlot={nameBox} onValueDoubleClick={onLengthDoubleClick} onFlip={onFlip} reading={r.span.reading} units={r.span.units} />
      </span>
    )
  }
  // Live chips (spans to Now) name the span, else the instant it runs from.
  const liveName = header ?? (r.span.endIsNow ? endpointName(r.start) : undefined)
  const name = liveName ? truncateText(liveName, LIVE_NAME_MAX) : undefined
  return (
    <span className="span-chip__text">
      {isFavoriteNowSpan(r) && <><StarSolid className="span-chip__star" aria-hidden /><span className="sr-only">Favorite </span></>}
      {nameBox ?? (name ? (
        <>
          <span className="span-chip__name" title={liveName}>{name}</span>
          {!beforeLength && <span className="span-chip__sep" aria-hidden>·</span>}
        </>
      ) : null)}
      {beforeLength}
      <Duration a={a} b={b} units={r.span.units} />
    </span>
  )
}

/**
 * A favorite's span to Now, counting up, has a lap and a stop (the chip's only buttons, so a tap
 * near them can't hit anything worse than the chip), apart so neither is hit for the other
 * (owner 2026-11-22): the lap left of the time, the stop at the chip's right end. Stop: an instant
 * at Now ends the span, which is saved and flows to the saved side; the instant stops being a
 * favorite. Lap (a pin, #28): the same, and the new instant is tracked instead, so a span to Now
 * runs on from it.
 */
function LapButton({ instant }: { instant: InstantRecord }) {
  const lapLabel = `Lap: save ${endpointName(instant)}'s span here and go on from Now`
  return (
      <button
        type="button"
        className="span-chip__end-btn"
        aria-label={lapLabel}
        title={lapLabel}
        onClick={e => { e.stopPropagation(); act.lapNowSpan(instant.id) }}
        onDoubleClick={e => e.stopPropagation()}
      >
        <MapPinIcon className="span-chip__stop" aria-hidden />
      </button>
  )
}

function StopButton({ instant }: { instant: InstantRecord }) {
  const label = `Stop ${endpointName(instant)} here: save its span`
  return (
      <button
        type="button"
        className="span-chip__end-btn"
        aria-label={label}
        title={label}
        onClick={e => { e.stopPropagation(); act.stopNowSpan(instant.id) }}
        onDoubleClick={e => e.stopPropagation()}
      >
        <StopIcon className="span-chip__stop" aria-hidden />
      </button>
  )
}

const instantTarget = (i: InstantRecord): EndTarget => ({ kind: 'instant', id: i.id })

/**
 * A counting todo's lane (docs/prd_todos.md §7.1): its stopwatch controls become the todo's: the
 * lap is ⏸ Pause (the stretch saved, the todo open: act.pauseTodo), left of the time, and the stop
 * reads ✓ Done (the same stop: the new instant is its `done`), at the right end.
 */
function PauseButton({ instant, name }: { instant: InstantRecord; name: string }) {
  const pauseLabel = `${TODO_UI.pause}: ${name} (save this stretch)`
  return (
      <button
        type="button"
        className="span-chip__end-btn"
        aria-label={pauseLabel}
        title={pauseLabel}
        onClick={e => { e.stopPropagation(); if (instant.todo) act.pauseTodo(instant.todo.id) }}
        onDoubleClick={e => e.stopPropagation()}
      >
        <PauseIcon className="span-chip__stop" aria-hidden />
      </button>
  )
}

function DoneButton({ instant, name }: { instant: InstantRecord; name: string }) {
  const label = `${TODO_UI.done}: ${name}`
  return (
      <button
        type="button"
        className="span-chip__end-btn span-chip__end-btn--done"
        aria-label={label}
        title={label}
        onClick={e => { e.stopPropagation(); if (instant.todo) act.completeTodo(instant.todo.id, doneOrigin(e.currentTarget)); else act.stopNowSpan(instant.id) }}
        onDoubleClick={e => e.stopPropagation()}
      >
        <span className="span-chip__done" aria-hidden>{MARKS.todoDone}</span>
      </button>
  )
}

/** A block's chip (domain/blocks): its name and length, "Laundry · 20m". */
/**
 * A block's chip (a todo's plan): its length alone, "15m". Its todo's chip, at its start, names it;
 * close to its start (or in vertical) even the length goes there and the bar draws alone
 * (savedLayout planFolded; laneChipLayout, rightSideLayout).
 */
function BlockChip({ block }: { block: TimeBlock }) {
  return (
    <span className="span-chip__text span-read">
      <span className="mono">{formatDuration(block.end - block.start, { exact: true })}</span>
    </span>
  )
}

function SavedSpanLane({ r, laneKey, top, index, variant, controls, emphasis, live, toolsOpen, a = r.start.tsEpochMs, b = r.end ? r.end.tsEpochMs : 'now', box, carried }: {
  r: ResolvedSpan
  /** Drawn as a box, inset this many nesting steps. */
  box?: { depth: number }
  carried?: boolean
  laneKey: string
  top: number | string
  index: number
  variant: LaneVariant
  controls: boolean
  emphasis?: boolean
  /** On the live side: short chip, tools only after a tap. */
  live?: boolean
  toolsOpen?: boolean
  /** Endpoint times; default to the records' times (override for live endpoints). */
  a?: TimeRef
  b?: TimeRef
}) {
  const editing = useView(s => s.editingSpanId === r.span.id)
  const isSelected = useView(s => s.selectedSpanId === r.span.id)
  const focused = useView(s => s.viewFocusMode === 'span' && s.focusedSpanId === r.span.id)
  // Being moved (its tools' arrows): drawn in the cursor colour, its chip and the move's tools always showing.
  const moving = useView(s => s.moveMode?.spanId === r.span.id)
  const [typingMove, setTypingMove] = useState(false)
  if (typingMove && !moving) setTypingMove(false)
  // A span between two instants can have its length typed (its end moves): a tool, or a double-tap on the length once focused.
  const [typingLength, setTypingLength] = useState(false)
  // Not when its end is a sunrise, sunset or clock change (they never move).
  const lengthTypable = !!r.end && !live && !isFixedTime(r.end)
  // A countdown to a favorite ahead becomes stoppable once it passes (and counts up).
  const stoppable = useFrameValue(f => canStopNowSpan(r, f.now))
  // A counting todo's lane ends in ✓ Done instead of the lap and the stop.
  const todoName = useEntities(s => {
    const link = r.span.endIsNow ? r.start.todo : undefined
    const t = link ? s.todos?.find(x => x.id === link.id) : undefined
    return t?.status === 'open' ? t.label : null
  })
  const typeLength = lengthTypable ? () => setTypingLength(true) : undefined
  const lengthEntry = typingLength && r.end ? (
    <TimeEntry
      title={`Length of ${spanHeader(r) ?? 'span'}`}
      className="popover--chip"
      offset={{
        initialMs: Math.abs(r.end.tsEpochMs - r.start.tsEpochMs),
        from: endpointName(r.start),
        unsigned: true,
        onSubmit: ms => { act.setSpanLength(r.span.id, ms); setTypingLength(false) },
      }}
      onCancel={() => setTypingLength(false)}
    />
  ) : undefined
  // Moving, its clock types its length (the move goes on, its end riding at the new distance).
  const moveEntry = typingMove && r.end ? (
    <TimeEntry
      title={`Length of ${spanHeader(r) ?? 'span'}`}
      className="popover--chip"
      offset={{
        initialMs: Math.abs(r.end.tsEpochMs - r.start.tsEpochMs),
        from: endpointName(r.start),
        unsigned: true,
        onSubmit: ms => { setTypingMove(false); act.setMovingSpanLength(ms) },
      }}
      onCancel={() => setTypingMove(false)}
    />
  ) : undefined
  const withControls = controls || moving
  return (
    <SpanLane
      top={top}
      index={index}
      // Selected (not focused): the selection colour, as its ends' chips; focused keeps the span's green, a brighter shade (CSS).
      variant={moving ? 'cursor' : isSelected && !emphasis && !live ? 'selected' : variant}
      emphasis={emphasis || moving}
      selected={isSelected || !!emphasis || moving}
      layoutKey={laneKey}
      live={live}
      toolsOpen={toolsOpen}
      onDismissTools={ui.closeLaneTools}
      a={a}
      b={b}
      aTarget={instantTarget(r.start)}
      bTarget={r.end ? instantTarget(r.end) : { kind: 'now' }}
      arrows={controls && !moving}
      barOnly={!withControls}
      box={box}
      chip={<SavedSpanChip r={r} a={a} b={b} editing={editing} short={live} carried={carried}
        onFlip={(isSelected || focused) && !editing && !moving ? () => act.flipSpanTimeMode(r.span.id) : undefined} onLengthDoubleClick={focused ? typeLength : undefined}
        beforeLength={stoppable ? (todoName !== null ? <PauseButton instant={r.start} name={todoName} /> : <LapButton instant={r.start} />) : undefined} />}
      chipEnd={stoppable ? (todoName !== null ? <DoneButton instant={r.start} name={todoName} /> : <StopButton instant={r.start} />) : undefined}
      onChipClick={() => (live ? ui.toggleLaneTools(laneKey) : act.selectSpan(r.span.id))}
      onChipDoubleClick={() => act.activateSpan(r.span.id)}
      onBarClick={live ? undefined : () => act.selectSpan(r.span.id)}
      onBarDoubleClick={live ? undefined : () => act.activateSpan(r.span.id)}
      barLabel={live ? undefined : `${spanHeader(r) ?? `${endpointName(r.start)} → ${r.end ? endpointName(r.end) : 'Now'}`}: tap to select`}
      tools={moving ? () => ({ right: <MoveSpanTools onType={lengthTypable ? () => setTypingMove(true) : undefined} /> })
        : controls ? () => ({ right: <SavedSpanTools spanId={r.span.id} times={r.end && !live ? { start: r.start.tsEpochMs, end: r.end.tsEpochMs } : undefined} visible={r.span.visible !== false} onTypeLength={typeLength}
        favoriteOf={isFavoriteNowSpan(r) ? r.start : undefined} look={r.end && !live ? (box ? 'box' : 'line') : undefined}
        reading={r.span.reading} long={!!r.span.units || (!!r.end && Math.abs(r.end.tsEpochMs - r.start.tsEpochMs) >= WEEK)} /> }) : undefined}
      below={moveEntry ?? lengthEntry}
    />
  )
}

/**
 * Move mode's lane: from where the moving instant was to the cursor, its chip how far it has gone
 * ("+20m", "−15m"). A double-tap on the chip (or its clock, after a tap) types how far instead.
 */
function MoveLane({ lane, toolsOpen }: { lane: Extract<BottomLane, { kind: 'moving' }>; toolsOpen: boolean }) {
  const [typing, setTyping] = useState(false)
  const from = typeof lane.a === 'number' ? lane.a : 0
  const name = endpointName(lane.selected)
  return (
    <SpanLane
      top={lane.top}
      index={lane.index}
      variant="cursor"
      layoutKey={lane.key}
      live
      toolsOpen={toolsOpen || typing}
      onDismissTools={ui.closeLaneTools}
      a={lane.a}
      b={lane.b}
      chip={
        <span className="span-chip__text">
          <LiveText compute={(f, ctx) => {
            const ms = f.center - from
            const step = durationStep(Math.abs(ms), { msPerPx: 1 / f.pxPerMs })
            if (step < SECOND) ctx.fast()
            return `${ms < 0 ? '−' : '+'}${formatDurationTo(Math.abs(ms), step)}`
          }} />
        </span>
      }
      chipLabel={`How far ${name} moved: double-tap to type it`}
      onChipClick={() => ui.toggleLaneTools(lane.key)}
      onChipDoubleClick={() => setTyping(true)}
      tools={() => ({ left: <IconButton icon={OffsetIcon} label="Type how far to move it" color="var(--c-cursor)" bare onClick={() => setTyping(true)} /> })}
      below={typing ? (
        <TimeEntry
          title={`Move ${name} by`}
          className="popover--chip"
          offset={{ initialMs: engine.getFrame().center - from, from: 'where it was', onSubmit: ms => { setTyping(false); act.moveInstantBy(ms) } }}
          onCancel={() => setTyping(false)}
        />
      ) : undefined}
    />
  )
}

/**
 * The implied Selected→Cursor lane: its pin is always on its chip (one tap saves it, before the
 * length), and a double-tap on the chip types where the cursor goes, as an offset from the
 * selected instant (act.applyOffset).
 */
function CursorLane({ lane, toolsOpen, from }: { lane: Extract<BottomLane, { kind: 'selected-cursor' }>; toolsOpen: boolean; from: string }) {
  const [typing, setTyping] = useState(false)
  const s = lane.selected
  return (
    <SpanLane
      top={lane.top}
      index={lane.index}
      variant={liveLaneVariant(lane)}
      layoutKey={lane.key}
      live
      toolsOpen={toolsOpen || typing}
      onDismissTools={ui.closeLaneTools}
      a={lane.a}
      b={lane.b}
      aTarget={instantTarget(s)}
      bTarget={{ kind: 'cursor' }}
      arrows
      chip={
        <span className="span-chip__text">
          <span className="sr-only">{`${from} to Cursor `}</span>
          <Duration a={lane.a} b={lane.b} />
        </span>
      }
      chipEnd={<PinInChip a={lane.a} b={lane.b} />}
      chipLabel={`${from} to the cursor: double-tap to type how far`}
      onChipClick={() => ui.toggleLaneTools(lane.key)}
      onChipDoubleClick={() => setTyping(true)}
      below={typing ? (
        <TimeEntry
          title={`Cursor from ${from}`}
          className="popover--chip"
          offset={{ initialMs: engine.getFrame().center - s.tsEpochMs, from, onSubmit: ms => { setTyping(false); act.applyOffset(ms, 'selected') } }}
          onCancel={() => setTyping(false)}
        />
      ) : undefined}
    />
  )
}

/**
 * A todo's plan (a block lane): a tap selects its `at`; a double-tap on its length types how long
 * it takes (act.setTodoLength, as a span's length is typed), on its bar goes to it. Focused, its
 * bar draws over the chips (`over`).
 */
function PlanLane({ lane, over }: { lane: Extract<BottomLane, { kind: 'block' }>; over: boolean }) {
  const b = lane.block
  const todoId = b.key.startsWith('plan:') ? b.key.slice('plan:'.length) : null
  const [typing, setTyping] = useState(false)
  const select = b.instantId ? () => act.selectInstant(b.instantId!) : undefined
  return (
    <SpanLane
      top={lane.top}
      index={lane.index}
      variant="planned"
      layoutKey={lane.key}
      box={{ depth: lane.depth ?? 0 }}
      a={lane.a}
      b={lane.b}
      chip={<BlockChip block={b} />}
      chipLabel={`Planned: ${b.label}, ${formatDuration(b.end - b.start, { exact: true })}. Double-tap to type how long it takes`}
      onChipClick={select}
      onChipDoubleClick={todoId ? () => setTyping(true) : undefined}
      onBarClick={select}
      onBarDoubleClick={b.instantId ? () => act.focusInstant(b.instantId!) : undefined}
      barLabel={`Planned: ${b.label}`}
      over={over}
      below={typing && todoId ? (
        <TimeEntry
          title={TODO_UI.lengthTitle(b.label)}
          className="popover--chip"
          offset={{ initialMs: b.end - b.start, from: b.label, unsigned: true, onSubmit: ms => { act.setTodoLength(todoId, ms, 'later'); setTyping(false) } }}
          onCancel={() => setTyping(false)}
        />
      ) : undefined}
    />
  )
}

// ---------------------------------------------------------------------------
// Bottom lanes

export function BottomLanes({ lanes }: { lanes: BottomLane[] }) {
  const selectedSpanId = useView(s => s.selectedSpanId)
  // A focused todo's plan draws its bar over the chips (only focused: a selection doesn't).
  const focusedInstantId = useView(s => (s.viewFocusMode === 'instant' ? s.focusedInstantId : null))
  const laneTools = useUi(s => s.laneTools)
  const names = useSpanNames()
  // Horizontal: the chips' shared layout (which fold into "N spans") reads the placed lanes.
  useLayoutEffect(() => {
    setLaneChipInputs({ lanes, selectedSpanId })
    engine.requestFrame()
  }, [lanes, selectedSpanId])
  return (
    <>
      {lanes.map(lane => {
        const live = isLiveLane(lane)
        const toolsOpen = laneTools === lane.key
        if (lane.kind === 'moving') return <MoveLane key={lane.key} lane={lane} toolsOpen={toolsOpen} />
        if (lane.kind === 'selected-cursor') return <CursorLane key={lane.key} lane={lane} toolsOpen={toolsOpen} from={referenceName(names, lane.selected)} />
        if (lane.kind === 'selected-now') {
          // Live: a thin lane on the live side with a short chip in red, its pin on the chip.
          const s = lane.selected
          const to = 'Now'
          return (
            <SpanLane
              key={lane.key}
              top={lane.top}
              index={lane.index}
              variant={liveLaneVariant(lane)}
              layoutKey={lane.key}
              live
              toolsOpen={toolsOpen}
              onDismissTools={ui.closeLaneTools}
              a={lane.a}
              b={lane.b}
              aTarget={instantTarget(s)}
              bTarget={{ kind: 'now' }}
              arrows
              chip={<LiveImpliedChip from={referenceName(names, s)} to={to} a={lane.a} b={lane.b} />}
              chipEnd={<PinInChip a={lane.a} b={lane.b} />}
              onChipClick={() => ui.toggleLaneTools(lane.key)}
            />
          )
        }
        if (lane.kind === 'secondary') {
          const { selected: s, secondary: p } = lane
          return (
            <SpanLane
              key={lane.key}
              top={lane.top}
              index={lane.index}
              variant="secondary"
              selected
              layoutKey={lane.key}
              a={lane.a}
              b={lane.b}
              aTarget={instantTarget(p)}
              bTarget={instantTarget(s)}
              arrows
              chip={<ImpliedChip a={instantEnd(names, p, lane.a)} b={instantEnd(names, s, lane.b)} />}
            />
          )
        }
        if (lane.kind === 'block') return <PlanLane key={lane.key} lane={lane} over={!!lane.block.instantId && lane.block.instantId === focusedInstantId} />
        const r = lane.span
        const variant: LaneVariant = live ? 'now' : savedLaneVariant(r)
        const controls = live || laneHasControls(lane, selectedSpanId)
        return (
          <SavedSpanLane key={lane.key} laneKey={lane.key} r={r} a={lane.a} b={lane.b} top={lane.top} index={lane.index}
            variant={variant} controls={controls} emphasis={r.focused} live={live} toolsOpen={toolsOpen}
            box={lane.box && !live ? { depth: lane.depth ?? 0 } : undefined} carried={names.carried.has(r.span.id)} />
        )
      })}
    </>
  )
}
