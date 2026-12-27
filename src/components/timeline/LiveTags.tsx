// Now and the Cursor as arrow tags on the live side of the axis. A tap opens the tag's tools.
// A double-tap on the Cursor tag drops a nameless instant there (it also has a ＋ button); on
// the Now tag it goes to Now, then drops an instant at Now with its name box open. Following
// Now, the Now tag has a ＋ of its own (the Cursor's is gone then): pinned across the axis on
// the Now line, it never moves (chips may pass under it); it turns into the chip it drops, as the
// Cursor's does, and stays in it while that chip is in its place (plusMorph.ts).
import { useRef } from 'react'
import { ArrowsRightLeftIcon, ClockIcon, EyeSlashIcon, LockClosedIcon, LockOpenIcon, MapPinIcon } from '@heroicons/react/20/solid'
import { OffsetIcon } from '../common/OffsetIcon.tsx'
import { useFrameValue } from '../../engine/hooks.ts'
import { LiveText } from '../../engine/LiveText.tsx'
import { DAY, SECOND } from '../../domain/time.ts'
import { YEAR_ZOOM_MS, formatClockCompact, formatDayLabel, formatRelativeShort, formatZoneClock } from '../../domain/format.ts'
import { RELATIVE, readsRelative, timelineZone, zoneShort } from '../../domain/places.ts'
import type { CursorUnit } from '../../domain/cursorPrecision.ts'
import { cursorClock, cursorCoarseDate, cursorOffset, cursorRound, cursorSeconds, cursorUnit, nowName, showsClock } from '../../domain/cursorPrecision.ts'
import { getTunables, useSettings } from '../../store/settings.ts'
import { useEntities, useFavoriteUnits, useSpanNames } from '../../store/entities.ts'
import { referenceName } from '../../domain/spanNames.ts'
import { useView } from '../../store/view.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { ArrowTag } from './ArrowTag.tsx'
import { Marker } from './Marker.tsx'
import { TagMenu } from './TagMenu.tsx'
import type { TagMenuItem } from './TagMenu.tsx'
import { ClockPopover, DurationPopover } from './TimeEntryPopover.tsx'
import { dropNamed, usePlusButton } from './plusMorph.ts'
import { captureAt, captureFlowAt } from './capture.ts'
import { moveToCursor } from './moveToCursor.ts'
import { MOVE_UI } from '../../config/labels.ts'
import { cursorTagPos, liveTagSizes } from './rightSideLayout.ts'
import type { Frame } from '../../engine/viewportEngine.ts'
import { engine, reducedMotion } from '../../engine/viewportEngine.ts'
import type { SpringState } from '../../domain/spring.ts'
import { omegaFor, springSettled, stepSpring } from '../../domain/spring.ts'
import { cursorLift } from '../../domain/tagAvoid.ts'

/** Where the Cursor tag's push out of the Now tag's way flips sides (vertical, a fast pan across Now that doesn't merge), the jump eases out over this, ms. */
const FLIP_SETTLE_MS = 200
const OMEGA_FLIP = omegaFor(FLIP_SETTLE_MS)

/** Longest name shown in the Cursor tag's offset line. */
const NAME_MAX = 10
const shortName = (name: string) => (name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name)

/** The Now and Cursor tags add a date line once this much is on screen (the time alone stops saying which day). */
const TAG_DATE_FROM_MS = 2 * DAY
/** Which date the tags show at this zoom: none, the day, or the day with its year (half a year or more on screen). */
const tagDateMode = (f: Frame): 0 | 1 | 2 => {
  const w = f.end - f.start
  return w < TAG_DATE_FROM_MS ? 0 : w < YEAR_ZOOM_MS ? 1 : 2
}

/** "Rice +00:10": whole seconds, so it only changes once a second. */
/** The value last written to each element's inline style property: a frame writes only what changed. */
const lastWritten = new WeakMap<HTMLElement | SVGElement, Map<string, string>>()
function writeStyle(el: HTMLElement | SVGElement | null, prop: 'translate' | 'opacity' | 'scale', value: string) {
  if (!el) return
  let props = lastWritten.get(el)
  if (!props) { props = new Map(); lastWritten.set(el, props) }
  if (props.get(prop) === value) return
  props.set(prop, value)
  el.style[prop] = value
}

/** "Now +3d", "Rice -1h 5m"; "≈ Now" when it rounds to nothing at this zoom, "at Now" exactly on it (domain/cursorPrecision). */
const offsetText = (name: string, from: number, to: number, unit: CursorUnit) => {
  const off = cursorOffset(from, to, unit)
  // Nothing between them: exactly on it (an exact time), or too close to tell at this zoom.
  if (off) return `${name} ${off}`
  // Today needs no "≈": it is today.
  return unit <= SECOND ? `at ${name}` : name === 'Today' ? name : `≈ ${name}`
}

function clockPopover(anchor: 'now' | 'cursor') {
  return (
    <ClockPopover
      initialTs={anchor === 'now' ? act.nowTime() : act.cursorTime()}
      onCancel={ui.closeTimeInput}
      onSubmit={(h, m, s, pm, day) => { act.applyClockInput(h, m, s, pm, day); ui.closeTimeInput() }}
    />
  )
}

/**
 * A tag's line in the second zone (#9; Settings › Places, on by default): "4:50p LA", "2:00a Sun NY".
 * The free cursor's (`unit`) is rounded exactly as its own clock is (domain/cursorPrecision
 * `cursorRound`): the same moment, to the same step, seconds and all.
 */
function SecondTime({ at, unit }: { at: (f: Frame) => number; unit?: (f: Frame) => CursorUnit }) {
  const on = useSettings(s => s.tagsShowSecondary)
  const zone = useSettings(s => s.zones.secondary)
  const places = useSettings(s => s.places)
  if (!on || !zone || zone === RELATIVE) return null
  const text = (f: Frame) => {
    const u = unit?.(f)
    return u === undefined
      ? formatZoneClock(at(f), zone, zoneShort(places, zone))
      : formatZoneClock(cursorRound(at(f), u), zone, zoneShort(places, zone), cursorSeconds(u))
  }
  return <>{' '}<LiveText className="tl-tag__zone2" compute={text} /></>
}

/**
 * Whose Now it is, while the second labels are another zone's: "NOW (NY)" (the timeline's zone; the
 * second time beside it names its own). Nothing with one zone or relative labels: there is no doubt.
 */
function NowZone() {
  const zones = useSettings(s => s.zones)
  const places = useSettings(s => s.places)
  if (!zones.secondary || zones.secondary === RELATIVE) return null
  return <span className="tl-tag__zone1"> ({zoneShort(places, timelineZone(zones))})</span>
}

export function NowTag() {
  const focused = useView(s => s.viewFocusMode === 'now')
  const menuOpen = useUi(s => s.tagMenu === 'now')
  // The Now tag's popover: a time to go to, or an offset from Now (owner 2026-12-03).
  const input = useUi(s => (s.timeInput?.kind === 'clock' && s.timeInput.anchor === 'now' ? 'clock' : s.timeInput?.kind === 'duration' && s.timeInput.reference === 'now' && s.timeInput.anchor === 'now' ? 'offset' : null))
  const dateMode = useFrameValue(tagDateMode)
  // Reading relative to Now (#50), NOW is the offset (it is where the offsets count from): the
  // clock goes second, small.
  const relative = useSettings(s => readsRelative(s.zones))
  const plusRef = useRef<HTMLButtonElement>(null)
  const plusAway = useUi(s => s.plusHidden)
  usePlusButton(plusRef, focused)
  // Its tools move the cursor, as the Cursor tag's do, in its menu's style and colour: a time, an offset from Now.
  const items: TagMenuItem[] = [
    { label: 'Type a time…', icon: ClockIcon, onSelect: () => ui.openTimeInput({ kind: 'clock', anchor: 'now' }) },
    { label: 'Offset from Now…', icon: OffsetIcon, onSelect: () => ui.openTimeInput({ kind: 'duration', reference: 'now', anchor: 'now' }) },
  ]
  const popover = input === 'clock' ? clockPopover('now') : input === 'offset' ? (
    <DurationPopover title="Offset from Now" from="Now" initialMs={0} onCancel={ui.closeTimeInput}
      onSubmit={ms => { if (act.applyOffset(ms, 'now')) ui.closeTimeInput() }} />
  ) : undefined
  return (
    <Marker className={`is-now${focused ? ' is-focused' : ''}${menuOpen || input ? ' has-popover' : ''}`} ariaLabel="Now" getPos={f => f.pos(f.now)}>
      <ArrowTag
        hint={focused ? 'Tap to go to a time or an offset; double-tap to add a named instant at Now' : 'Tap to go to a time or an offset; double-tap to go to Now'}
        measure="now"
        onClick={() => ui.toggleTagMenu('now')}
        onDoubleClick={() => { ui.closeTagMenu(); act.activateNow(dropNamed) }}
        menuOpen={menuOpen}
        onDismissMenu={ui.closeTagMenu}
        menu={<TagMenu label="Now tools" items={items} onClose={ui.closeTagMenu} className="tl-tag__menu--cursor" />}
        popover={popover}
        action={focused ? { label: 'Drop an instant at Now and name it', ref: plusRef, hidden: plusAway, onClick: dropNamed } : undefined}
      >
        {/* The spaces keep words apart in the accessible name; flex layout ignores them. */}
        <span className="tl-tag__caption">NOW<NowZone /></span>{' '}
        {/* Always the time; zoomed out to days, the date too. */}
        <LiveText className={relative ? 'tl-tag__sub' : undefined} compute={f => formatClockCompact(f.now, true)} />
        <SecondTime at={f => f.now} />
        {dateMode > 0 && <>{' '}<LiveText className="tl-tag__date" compute={f => formatDayLabel(f.now, f.now, dateMode === 2)} /></>}
      </ArrowTag>
    </Marker>
  )
}

export function CursorTag() {
  // Shown for the free cursor and while the cursor sits on a focused instant (then in the "on an instant" colour); never in Now or move mode.
  const freeCursor = useView(s => s.viewFocusMode === 'cursor' && !s.moveMode && !s.movePending)
  // Reading relative to Now (#50): the offset from Now first and big, the clock second.
  const relative = useSettings(s => readsRelative(s.zones))
  const focusedId = useView(s => (s.viewFocusMode === 'instant' && !s.moveMode ? s.focusedInstantId : null))
  const focusedInst = useEntities(s => (focusedId ? s.instants.find(i => i.id === focusedId) : undefined))
  const onUnits = useFavoriteUnits(focusedInst)
  const visible = freeCursor || !!focusedInst
  const locked = useView(s => s.cursorLocked)
  const selectedId = useView(s => s.currentSelectedInstantId)
  const selected = useEntities(s => s.instants.find(i => i.id === selectedId))
  const names = useSpanNames()
  const menuOpen = useUi(s => s.tagMenu === 'cursor')
  const timeInput = useUi(s => s.timeInput)
  /** The time the tag shows: where the cursor would land (an instant it is about to land on), else the cursor's. */
  const shownTime = (f: Frame) => {
    const cap = captureAt(f)
    return cap?.preview ? cap.ts : f.center
  }
  /**
   * What the tag can honestly say at this zoom (domain/cursorPrecision): an instant it is about to
   * land on has an exact time; the free cursor only the unit that spans `cursorUnitPx`.
   */
  const unitAt = (f: Frame): CursorUnit => (captureAt(f)?.preview ? SECOND : cursorUnit(1 / f.pxPerMs, getTunables().cursorUnitPx))
  const unit = useFrameValue(unitAt)
  // The selected-offset line only shows once the selected instant is a second or more from the cursor (never "+00:00.000" under it).
  const selectedTs = selected?.tsEpochMs
  const selectedAway = useFrameValue(f => selectedTs !== undefined && Math.abs(shownTime(f) - selectedTs) >= SECOND)
  const dateMode = useFrameValue(tagDateMode)
  // The ＋ never moves. While the cursor is on an instant it is inside that instant's chip
  // (plusMorph.ts): still here, measurable, but not drawn.
  const plusRef = useRef<HTMLButtonElement>(null)
  const plusAway = useUi(s => s.plusHidden)
  const hidden = useUi(s => s.cursorHidden)
  usePlusButton(plusRef, visible && !hidden)
  // On an instant or Now, or about to land on it (capture.ts): the cursor glides onto its line on
  // the capture flow, the same motion that takes the ＋ into an instant's chip and the tag into
  // Now's. The tag keeps clear of the Now tag as a continuous function of the distance between
  // them (domain/tagAvoid): it arcs over Now in horizontal and is pushed along the time axis in
  // vertical; there the push flips sides where the cursor crosses Now, which the merge into Now
  // hides (or, on a fast pan that doesn't merge, eases out).
  const cursorPos = (f: Frame) => f.mainSize / 2 + captureFlowAt(f).lean
  const avoid = useRef<{ seq: number; last: number; res: SpringState; perf: number; plus: string; merging: boolean }>(
    { seq: -1, last: 0, res: { x: 0, v: 0 }, perf: NaN, plus: '', merging: false })
  const placeTag = (f: Frame, label: HTMLDivElement) => {
    const a = avoid.current
    if (a.seq === f.seq) return
    a.seq = f.seq
    const flow = captureFlowAt(f)
    const merge = flow.kind === 'now' ? flow.s : 0
    const mid = f.mainSize / 2 + flow.lean
    let lift = 0
    if (!hidden) {
      if (f.orientation === 'horizontal') {
        const { now, cursor } = liveTagSizes('horizontal')
        lift = cursorLift(mid - f.pos(f.now), now, cursor) * (1 - merge)
      } else {
        const raw = cursorTagPos(f) - mid
        // The push flips sides as the cursor crosses Now: carry the jump and let it ease out.
        if (raw * a.last < 0) a.res = { x: a.res.x + a.last - raw, v: a.res.v }
        a.last = raw
        if (a.res.x !== 0 && !reducedMotion()) {
          const dt = Number.isNaN(a.perf) ? 16 : Math.min(32, Math.max(0, f.perf - a.perf))
          a.res = stepSpring(a.res, 0, dt, OMEGA_FLIP)
          if (springSettled(a.res, 0, 0.1)) a.res = { x: 0, v: 0 }
          else engine.requestFrame()
        } else a.res = { x: 0, v: 0 }
        lift = raw + a.res.x
      }
    }
    a.perf = f.perf
    // Written on the parts that move, not as custom properties on the label: those are
    // inherited, so the whole tag would restyle every frame. The lift moves the tag out of the
    // Now tag's way (up in horizontal, along the time axis in vertical); merging into Now, the
    // tag sinks into the Now tag and fades, the arrowheads meet.
    const fade = merge > 0 ? (1 - merge).toFixed(3) : ''
    writeStyle(label.querySelector('.tl-tag'), 'translate', lift !== 0 ? `0 ${(f.orientation === 'horizontal' ? -lift : lift).toFixed(2)}px` : '')
    writeStyle(label.querySelector('.tl-tag__arrow'), 'opacity', fade)
    writeStyle(label.querySelector('.tl-tag__box'), 'opacity', fade)
    writeStyle(label.querySelector('.tl-tag__hide'), 'opacity', fade)
    writeStyle(label.querySelector('.tl-tag__box'), 'scale', merge > 0 ? (1 - 0.3 * merge).toFixed(3) : '')
    const merging = merge > 0.5
    if (merging !== a.merging || label.classList.contains('is-merging') !== merging) { a.merging = merging; label.classList.toggle('is-merging', merging) }
    // The ＋ never moves: it stays put while the tag leans onto a line or moves out of Now's way.
    const plus = plusRef.current
    const pin = f.orientation === 'horizontal' ? `${(-flow.lean).toFixed(2)}px ${lift.toFixed(2)}px` : `0 ${(-flow.lean - lift).toFixed(2)}px`
    if (plus && (pin !== a.plus || plus.style.translate !== pin)) { a.plus = pin; plus.style.translate = pin }
  }
  if (!visible) return null

  const name = selected ? shortName(referenceName(names, selected)) : ''
  const onInstant = !freeCursor && focusedInst ? focusedInst : null
  const items: TagMenuItem[] = onInstant ? [
    { label: 'Save span to Now', icon: MapPinIcon, onSelect: () => act.saveSpanRefs(onInstant.tsEpochMs, 'now') },
    { label: 'Type a time…', icon: ClockIcon, onSelect: () => ui.openTimeInput({ kind: 'clock', anchor: 'cursor' }) },
    { label: 'Offset from Now…', icon: OffsetIcon, onSelect: () => ui.openTimeInput({ kind: 'duration', reference: 'now' }) },
  ] : [
    { label: locked ? 'Unlock from Now' : 'Lock offset to Now', icon: locked ? LockClosedIcon : LockOpenIcon, onSelect: act.toggleCursorLock },
    { label: 'Save span to Now', icon: MapPinIcon, onSelect: () => act.saveSpanRefs('center', 'now') },
    ...(selected ? [{ label: `Save span to ${name}`, icon: MapPinIcon, onSelect: () => act.saveSpanRefs(selected.tsEpochMs, 'center') }] : []),
    // The selected instant comes here (owner 2026-12-26: an item among the rest, with the chip's Move icon).
    ...(selected && selectedAway && act.canMoveToCursor(selected.id) ? [{ label: MOVE_UI.toHere(name), icon: ArrowsRightLeftIcon, onSelect: () => moveToCursor(selected.id) }] : []),
    { label: 'Type a time…', icon: ClockIcon, onSelect: () => ui.openTimeInput({ kind: 'clock', anchor: 'cursor' }) },
    { label: 'Offset from Now…', icon: OffsetIcon, onSelect: () => ui.openTimeInput({ kind: 'duration', reference: 'now' }) },
    ...(selected ? [{ label: `Offset from ${name}…`, icon: OffsetIcon, onSelect: () => ui.openTimeInput({ kind: 'duration', reference: 'selected' }) }] : []),
  ]

  let popover = null
  if (timeInput?.kind === 'clock' && timeInput.anchor === 'cursor') popover = clockPopover('cursor')
  else if (timeInput?.kind === 'duration' && !(timeInput.reference === 'now' && timeInput.anchor === 'now') && (timeInput.reference === 'now' || (selected && !onInstant))) {
    const reference = timeInput.reference
    popover = (
      <DurationPopover
        title={reference === 'now' ? 'Offset from Now' : `Offset from ${name}`}
        from={reference === 'now' ? 'Now' : name}
        initialMs={act.cursorTime() - (reference === 'now' ? act.nowTime() : selected!.tsEpochMs)}
        onCancel={ui.closeTimeInput}
        onSubmit={ms => { if (act.applyOffset(ms, reference)) ui.closeTimeInput() }}
      />
    )
  }

  return (
    <Marker className={`is-cursor${onInstant ? ' is-on-instant' : ''}${menuOpen || popover ? ' has-popover' : ''}${hidden ? ' is-collapsed' : ''}`}
      ariaLabel="Cursor" getPos={cursorPos} frameStyle={placeTag}
      frameClass={f => { const c = captureAt(f); return !onInstant && c?.preview && c.kind === 'instant' ? 'is-capturing' : null }}>
      {/* Folded away: the arrowhead stays on the axis, and tapping it brings the tag back. */}
      {hidden && (
        <button type="button" className="tl-tag__show" data-no-pan aria-label="Show the cursor" title="Show the cursor (H)"
          onClick={() => act.setCursorHidden(false)} />
      )}
      <ArrowTag
        className={hidden ? 'is-collapsed' : undefined}
        inert={hidden}
        extra={(
          <button type="button" className="tl-tag__hide glow-box" data-no-pan aria-label="Hide the cursor" title="Hide the cursor (H)"
            onClick={() => act.setCursorHidden(true)}>
            <EyeSlashIcon aria-hidden />
          </button>
        )}
        srName="Cursor"
        measure="cursor"
        hint={onInstant ? 'Tap for tools' : 'Tap for tools; double-tap to drop an instant here'}
        action={{
          label: 'Drop an instant at the cursor and name it',
          ref: plusRef,
          hidden: plusAway || !!onInstant,
          onClick: dropNamed,
        }}
        onClick={() => ui.toggleTagMenu('cursor')}
        onDoubleClick={() => { if (onInstant) return; ui.closeTagMenu(); act.dropInstant() }}
        menuOpen={menuOpen}
        onDismissMenu={ui.closeTagMenu}
        menu={<TagMenu label="Cursor tools" items={items} onClose={ui.closeTagMenu} className="tl-tag__menu--cursor" />}
        popover={popover ?? undefined}
      >
        {/* Zoomed out to days, which day (and year) it is, over the time. */}
        {(dateMode > 0 || (!onInstant && !showsClock(unit))) && (
          <>
            <LiveText className="tl-tag__date" compute={f => (onInstant ? null : cursorCoarseDate(shownTime(f), unitAt(f))) ?? formatDayLabel(onInstant ? onInstant.tsEpochMs : shownTime(f), f.now, dateMode === 2)} />{' '}
          </>
        )}
        {onInstant && relative ? (
          // Reading relative to Now (#50): the offset first and big, the clock second.
          <>
            <LiveText compute={f => formatRelativeShort(onInstant.tsEpochMs - f.now, onUnits)} />{' '}
            <span className="tl-tag__sub">{formatClockCompact(onInstant.tsEpochMs, true)}</span>
            <SecondTime at={() => onInstant.tsEpochMs} />
          </>
        ) : onInstant ? (
          <>
            {formatClockCompact(onInstant.tsEpochMs, true)}{' '}
            <SecondTime at={() => onInstant.tsEpochMs} />{' '}
            <LiveText className="tl-tag__sub" compute={f => formatRelativeShort(onInstant.tsEpochMs - f.now, onUnits)} />
          </>
        ) : relative ? (
          <>
            <LiveText compute={f => offsetText(nowName(unitAt(f)), f.now, shownTime(f), unitAt(f))} />
            {showsClock(unit) && <>{' '}<LiveText className="tl-tag__sub" compute={f => cursorClock(shownTime(f), unitAt(f))} /><SecondTime at={shownTime} unit={unitAt} /></>}
          </>
        ) : (
          <>
            {showsClock(unit) && <><LiveText compute={f => cursorClock(shownTime(f), unitAt(f))} /><SecondTime at={shownTime} unit={unitAt} />{' '}</>}
            <LiveText className="tl-tag__sub" compute={f => offsetText(nowName(unitAt(f)), f.now, shownTime(f), unitAt(f))} />
          </>
        )}
        {!onInstant && selected && selectedAway && (
          <>
            {' '}
            <LiveText className="tl-tag__sub" compute={f => offsetText(name, selected.tsEpochMs, shownTime(f), unitAt(f))} />
          </>
        )}
      </ArrowTag>
    </Marker>
  )
}
