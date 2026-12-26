// The Agenda's Todos tab (docs/prd_todos.md §6; domain/todos todoSections):
//   [ Add a todo… (laundry 4p 20m) ]
//   Now:          rang and not done: the counting one first ("25m", ✓), then waiting ones
//                 ("since 7:00a", and Done then: done at that time, not now).
//   Today:        scheduled later today, in time order (time, length, ⟳ for repeats).
//   Upcoming:     after today (folded past a week, as the Alarms tab's are).
//   Unscheduled:  drag to reorder; Schedule on each.
//   Done:         the last day's done, won't do and passed, newest first, "4 done today".
// An open row has a green ▶ Start and its stopwatch button (its panel: Schedule or Move on top, then
// its Duration, Repeat and Time worked each folded to a line, stretches, Unschedule, Won't do, Delete; while it is open a ✎ Rename unfolds left of ▶); a long-press on a todo chip's box
// finds its row here. A row's box is its Done (a done one's box opens it again); a tap on the row
// goes to its instant on the timeline, or, unscheduled, opens its panel (the drawer stays). Copy states facts, never
// judgements (config/labels TODO_COPY): "since 7:00a", "passed", "31m · planned 20m"; no red for
// open todos.
import { NothingFound } from './AgendaSearch.tsx'
import { useAgendaSearch } from '../../hooks/useAgendaSearch.ts'
import { TagPickRow } from '../common/TagPicker.tsx'
import { HabitEmoji } from '../common/HabitEmoji.tsx'
import { useTagName } from '../../hooks/useTags.ts'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { ArrowPathIcon, Bars2Icon, CalendarDaysIcon, ChartBarIcon, ChevronDownIcon, ClockIcon, PauseIcon, PencilIcon, PlayIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { LiveText } from '../../engine/LiveText.tsx'
import { useFrameValue } from '../../engine/hooks.ts'
import { CHOICE_UI, HABIT_UI, MARKS, TODO_COPY, TODO_UI } from '../../config/labels.ts'
import type { TodoRow } from '../../domain/todos.ts'
import type { InstantRecord } from '../../domain/entities.ts'
import { doneOrigin } from '../common/doneOrigin.ts'
import { TODO_DURATIONS_MIN, instantsOf, parsePlaceTime, parseWhen, quickChoices, todoActual, todoReading, todoStretches, todoEndsText, hasStretches } from '../../domain/todos.ts'
import { genieKeyframes, genieMs } from '../../domain/genie.ts'
import { todoIndex, useTodoSections } from '../../hooks/useTodos.ts'
import type { SeriesRecord } from '../../domain/series.ts'
import { clockKey, dateKey, describeRepeat, describeRepeatShort, endsOf, endsText, nextAfterDone } from '../../domain/series.ts'
import { RepeatPicker } from '../common/RepeatPicker.tsx'
import { formatClockCompact, formatDuration, formatDurationShort, formatMonthDay } from '../../domain/format.ts'
import { parseTimerInput } from '../../domain/quickCreate.ts'
import { DAY, MINUTE } from '../../domain/time.ts'
import { useEntities } from '../../store/entities.ts'
import { getTodoTimes, getTunables } from '../../store/settings.ts'
import { useLayout } from '../../store/layout.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { IconButton } from '../common/IconButton.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { NotTodoIcon, ScheduleIcon, TodoBoxIcon } from '../common/TodoIcons.tsx'
import { HourglassIcon } from '../common/HourglassIcon.tsx'
import { PhraseBox } from '../common/PhraseBox.tsx'
import { RepeatChoices, RingAgain } from './RepeatChoices.tsx'
import { TodoImportPreview } from './TodoImportPreview.tsx'
import { useImportRows } from '../../hooks/useImportRows.ts'
import { isList, readTodoText } from '../../domain/todoImport.ts'
import { TimeEntry } from '../timeline/TimeEntryPopover.tsx'
import { reducedMotion } from '../../engine/viewportEngine.ts'
import { dispParts, dispTime, sameDispDay } from '../../domain/zones.ts'
import { useDragReorder } from '../../hooks/useDragReorder.ts'

const byMinute = (f: { now: number }) => Math.floor(f.now / 60_000)
/** When, plainly: the clock time today, else with its date ("Nov 22 9:00a"). */
const whenText = (ts: number, now: number) => (sameDispDay(ts, now) ? clock(ts) : `${formatMonthDay(ts, now)} ${clock(ts)}`)
const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)
const clock = (ts: number) => formatClockCompact(ts, false)
const length = (ms: number) => formatDurationShort(ms)
/** Upcoming todos further off than this fold under "N later". */
const UPCOMING_SHOWN_MS = 7 * DAY

/** A row that goes somewhere: in the drawer, close it so the result is not hidden behind it. */
function go(todoId: string) {
  act.showTodo(todoId)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
}

/** How long it takes: an hourglass and the length ("⌛ 20m"). */
function Duration({ ms, exact }: { ms: number; exact?: boolean }) {
  const text = exact ? formatDuration(ms, { exact: true }) : length(ms)
  return <span className="todo-dur" aria-label={`takes ${text}`}><HourglassIcon aria-hidden className="todo-dur__icon" />{text}</span>
}

/** Parts of a line, " · " between them. */
const dotted = (parts: ReactNode[]) => parts.filter(Boolean).map((p, k) => <span key={k}>{k > 0 && ' · '}{p}</span>)

// ---------------------------------------------------------------------------
// Adding

/**
 * The Add box: a name and Enter makes a todo. A time and a length in it are read as the Alarm
 * picker reads times and Timer reads lengths ("book appt 3p", "laundry 20m", "feed cats 7a daily");
 * what it read shows under it as you type. `onAdded`: the capture box closes then.
 */
export function AddBox({ autoFocus, onAdded, onCancel, takesDraft }: { autoFocus?: boolean; onAdded?: () => void; onCancel?: () => void; takesDraft?: boolean }) {
  const [text, setText] = useState('')
  // Text from outside (the Android app's quick add): shown here, read, added only on Add.
  const draft = useUi(s => (takesDraft ? s.todoDraft : null))
  const boxRef = useRef<HTMLTextAreaElement>(null)
  // From quick add: always shown for approval first, even a single todo (owner 2026-11-25).
  const [fromDraft, setFromDraft] = useState(false)
  useEffect(() => {
    if (draft === null) return
    setFromDraft(true)
    setText(t => (t.trim() ? `${t}\n${draft}` : draft))
    ui.setTodoDraft(null)
    boxRef.current?.focus()
  }, [draft])
  const rows = useMemo(() => readTodoText(text, Date.now(), getTodoTimes()), [text])
  const pick = useImportRows(rows)
  // A list, or speech that splits: each todo shown before any is made.
  const many = rows.length > 1 || (rows.length === 1 && (rows[0].done || isList(text) || fromDraft))
  const one = rows.length === 1 ? rows[0] : null
  const read = one && !many ? [
    one.at !== null ? whenText(one.at, Date.now()) : '',
    one.durationMs ? <Duration ms={one.durationMs} exact /> : '',
    one.repeat ? [describeRepeatShort(one.repeat), todoEndsText(one.ends)].filter(Boolean).join(', ') : '',
  ].filter(Boolean) : []
  const clear = () => { setText(''); pick.reset(); setFromDraft(false) }
  const submit = () => {
    if (!text.trim()) { onCancel?.(); return }
    act.addTodoRows(many ? pick.chosen : rows)
    clear()
    onAdded?.()
  }
  return (
    <form className="todo-add" onSubmit={e => { e.preventDefault(); submit() }}>
      <textarea
        ref={boxRef}
        rows={1}
        className="todo-add__input glow-box"
        value={text}
        onChange={e => { setText(e.target.value); pick.reset() }}
        onKeyDown={e => {
          e.stopPropagation()
          if (e.key === 'Escape') { clear(); onCancel?.() }
          // Enter adds; Shift+Enter is a new line (a list typed by hand).
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
        }}
        placeholder={TODO_UI.addPlaceholder}
        aria-label={TODO_UI.addLabel}
        autoFocus={autoFocus}
        enterKeyHint="done"
        autoComplete="off"
      />
      <button type="submit" className="todo-add__go glow-box" aria-label={many ? TODO_UI.importAdd(pick.chosen.length) : 'Add todo'} disabled={!text.trim() || (many && pick.chosen.length === 0)}><PlusIcon aria-hidden /></button>
      {read.length > 0 && one && <span className="todo-add__read" aria-live="polite">{dotted([one.label, ...read])}</span>}
      {many && <span className="todo-add__read todo-add__read--many" aria-live="polite">{TODO_UI.importCount(rows.length)}</span>}
      {many && <TodoImportPreview state={pick} onAdd={submit} onCancel={() => { clear(); onCancel?.() }} />}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Its panel (the row's stopwatch button, owner 2026-11-22): Schedule or Move on top (an
// unscheduled or paused one is scheduled; one with a time is moved: act.rescheduleTodo), its
// length, its stretches, then Rename, Not a todo, Unschedule, Won't do and Delete. Each pick is
// one line of presets and under it a box that says what it does (components/common/PhraseBox,
// styled as the ringing card's snooze box).

/** Titled Schedule (or Move): quick times on one line (In 15m, In 1h, Tonight, Tomorrow; each its time under it); under them the time entry's button and "Schedule [3p]" ("in" / "at" once typed). */
function WhenPick({ todoId, verb: verbKey, onClose }: { todoId: string; verb: 'schedule' | 'reschedule'; onClose: () => void }) {
  const verb = TODO_UI[verbKey]
  const [picking, setPicking] = useState(false)
  const now = Date.now()
  const times = getTodoTimes()
  const put = (ts: number) => { act.scheduleTodo(todoId, ts); onClose() }
  return (
    <div className="todo-dur-pick todo-when-pick" role="group" aria-labelledby={`when-${todoId}`}>
      <span className="todo-dur-pick__label" id={`when-${todoId}`}><CalendarDaysIcon aria-hidden className="todo-dur__icon" />{verb}</span>
      <div className="todo-when__line">
        {quickChoices(now, times).map(c => (
          <button key={c.key} type="button" className="alarm-link todo-when__quick glow-box" onClick={() => put(c.ts)}>
            {c.label} <span className="alarm-link__at">{clock(c.ts)}</span>
          </button>
        ))}
      </div>
      <div className="todo-when__typed-row">
        {/* The time entry (a time and date, or from Now), left of the box. */}
        <IconButton icon={ClockIcon} label={TODO_UI.pickTime} color="var(--c-cursor)" bare pressed={picking} onClick={() => setPicking(p => !p)} />
        <PhraseBox<{ ts: number; kind: 'in' | 'at' }>
        word={(typing, read) => (typing ? (read?.kind === 'at' ? TODO_UI.whenAt : TODO_UI.whenIn) : verb)}
        name={read => (read ? `${verb} ${read.kind === 'at' ? TODO_UI.whenAt : TODO_UI.whenIn}` : verb)}
        placeholder={TODO_UI.whenPlaceholder}
        parse={text => {
          const ts = parseWhen(text, Date.now(), times)
          return ts === null ? null : { ts, kind: parseTimerInput(text) !== null ? 'in' : 'at' }
        }}
        go={read => TODO_UI.whenGo(whenText(read.ts, Date.now()))}
        goLabel={read => TODO_UI.whenGoLabel(verb, whenText(read.ts, Date.now()))}
        onSubmit={read => put(read.ts)}
        onEscape={onClose}
      />
      </div>
      {picking && (
        <TimeEntry
          title={`${verb}: when`}
          className="popover--inline"
          clock={{ initialTs: now + 60 * 60_000, onSubmit: (t, day) => { const d = dispParts(day); put(dispTime(d.year, d.month, d.day, t.h, t.m, t.s)) } }}
          offset={{ initialMs: 60 * 60_000, from: 'Now', unsigned: true, onSubmit: ms => put(Date.now() + ms) }}
          onCancel={() => setPicking(false)}
        />
      )}
    </div>
  )
}

/**
 * How long it takes: — (none), 5m, 15m, 30m, 1h on one line, and under them "Takes [25m]". A
 * repeating todo's sets the later ones too unless "⟳ Later ones too" is unticked.
 */
function LengthPick({ todoId, current, repeats, onClose }: { todoId: string; current: number | null; repeats: boolean; onClose: () => void }) {
  const [later, setLater] = useState(true)
  const setLength = (ms: number | null) => { act.setTodoLength(todoId, ms, repeats && later ? 'later' : 'this'); onClose() }
  const custom = current !== null && !TODO_DURATIONS_MIN.some(m => m * MINUTE === current)
  return (
    <div className="todo-dur-pick" role="group" aria-labelledby={`dur-${todoId}`}>
      <span className="todo-dur-pick__head">
        <span className="todo-dur-pick__label" id={`dur-${todoId}`}><HourglassIcon aria-hidden className="todo-dur__icon" />{TODO_UI.duration}</span>
        {repeats && (
          <button type="button" className={`alarm-link todo-dur-pick__scope glow-box${later ? ' is-on' : ''}`} aria-pressed={later}
            title={TODO_UI.lengthLaterTitle} onClick={() => setLater(v => !v)}>{MARKS.repeat} {TODO_UI.lengthLater}</button>
        )}
      </span>
      <div className="todo-when__line">
        <button type="button" className={`alarm-link glow-box${current === null ? ' is-on' : ''}`} aria-pressed={current === null}
          aria-label={TODO_UI.noDuration} title={TODO_UI.noDuration} onClick={() => setLength(null)}>—</button>
        {TODO_DURATIONS_MIN.map(min => (
          <button key={min} type="button" className={`alarm-link glow-box${current === min * MINUTE ? ' is-on' : ''}`} aria-pressed={current === min * MINUTE}
            onClick={() => setLength(min * MINUTE)}>{length(min * MINUTE)}</button>
        ))}
      </div>
      <PhraseBox<number>
        word={() => TODO_UI.takes}
        name={() => TODO_UI.takes}
        placeholder={custom ? formatDuration(current, { exact: true }) : TODO_UI.lengthPlaceholder}
        parse={text => parseTimerInput(text)}
        go={ms => TODO_UI.lengthGo(formatDuration(ms, { exact: true }))}
        goLabel={ms => TODO_UI.lengthGoLabel(formatDuration(ms, { exact: true }))}
        onSubmit={setLength}
        onEscape={onClose}
      />
    </div>
  )
}

/** Sucks `el` into `target` (domain/genie): a counting todo's Done going into its checkbox. It stays gone (the row changes as the todo is done). */
function genieInto(el: HTMLElement, target: Element) {
  if (reducedMotion() || typeof el.animate !== 'function') return
  const a = el.getBoundingClientRect()
  const b = target.getBoundingClientRect()
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  el.classList.add('is-genie')
  el.animate(genieKeyframes(dx, dy, { w: a.width, h: a.height }, { w: b.width, h: b.height }),
    { duration: genieMs(dx, dy), easing: 'cubic-bezier(0.4, 0, 0.75, 0.6)', fill: 'forwards' })
}

/**
 * A todo's history (its panel): its stretches, oldest first, when each ran and how long, then,
 * once it is done, its ✓ instant ("✓ Done 3:42p"; owner 2026-11-23). A tap on one goes to it on
 * the timeline.
 */
function StretchList({ todoId, startedId, done }: { todoId: string; startedId?: string; done: boolean }) {
  const instants = useEntities(s => s.instants)
  const spans = useEntities(s => s.spans)
  const mine = instantsOf(todoIndex(instants), todoId)
  const list = todoStretches(mine, spans, Date.now(), startedId)
  // Its last ✓ (a todo opened again and done again has more than one).
  const doneAt = done ? mine.filter(i => i.todo?.role === 'done').reduce<InstantRecord | null>((a, i) => (!a || i.tsEpochMs > a.tsEpochMs ? i : a), null) : null
  if (list.length === 0 && !doneAt) return null
  const leave = () => { if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda() }
  const now = Date.now()
  // Seconds for a short one ("1:09:12p – 1:09:40p"), else to the minute; the date if not today.
  const when = (ts: number, short: boolean) => {
    const c = formatClockCompact(ts, short)
    return sameDispDay(ts, now) ? c : `${formatMonthDay(ts, now)} ${c}`
  }
  return (
    <div className="todo-stretches" role="list" aria-label="Stretches">
      {list.length > 0 && <span className="todo-dur-pick__label">{TODO_COPY.stretchesHead(list.length)}</span>}
      {list.map((s, k) => (
        <button key={s.spanId ?? `live-${k}`} type="button" role="listitem" className="todo-stretch glow-box"
          onClick={() => { if (s.spanId) act.showStretch(s.spanId); else act.showTodo(todoId); leave() }}>
          <span className="mono">{when(s.start, (s.end ?? Date.now()) - s.start < 10 * MINUTE)} – {s.end === null ? TODO_COPY.now : formatClockCompact(s.end, s.end - s.start < 10 * MINUTE)}</span>
          {s.end === null
            ? <LiveText className="todo-stretch__len mono" watch={bySecond} compute={f => length(f.now - s.start)} />
            : <span className="todo-stretch__len mono">{length(s.end - s.start)}</span>}
        </button>
      ))}
      {doneAt && (
        <button type="button" role="listitem" className="todo-stretch todo-stretch--done glow-box" title={TODO_COPY.doneAtTitle}
          onClick={() => { act.revealInstant(doneAt.id); leave() }}>
          <span>{TODO_COPY.doneAt(when(doneAt.tsEpochMs, false))}</span>
        </button>
      )}
    </div>
  )
}

/** A stretch's range, plainly: "2:00p – 2:25p" (the date before the start when not today). */
const rangeText = (start: number, end: number) => `${whenText(start, Date.now())} – ${clock(end)}`
/** Quick lengths for time worked. */
const WORKED_MIN = [5, 15, 30, 60] as const
/** The cursor, to the minute (the Ending at cursor button's range follows it). */
const cursorMinute = (f: { center: number }) => Math.floor(f.center / 60_000)

/**
 * A section folded away to one line until asked for (owner 2026-12-26: the panel had far too much in
 * it): its title, what it is set to, and an arrow that turns as it opens.
 */
function Fold({ icon, title, now, className = '', open: startOpen = false, children }: { icon: ReactNode; title: string; now: ReactNode; className?: string; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <div className={`todo-dur-pick todo-fold${open ? ' is-open' : ''} ${className}`.trim()} role="group" aria-label={title}>
      <button type="button" className="todo-fold__btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="todo-dur-pick__label">{icon}{title}</span>
        <span className="todo-fold__now">{now}</span>
        <ChevronDownIcon className="todo-fold__chev" aria-hidden />
      </button>
      {open && <div className="todo-fold__body">{children}</div>}
    </div>
  )
}

/**
 * Time worked that isn't on the timeline (owner 2026-11-25): +5m … +1h and "Worked [25m]" add to
 * it, said without when; it counts in what the todo took. Once there is some: "25m not on the
 * timeline" (× clears it), then put it on the timeline as a stretch: Ending at cursor, or from a
 * typed time ("From [2p]", "until 3p"), or the time entry's clock and date.
 */
function WorkedPick({ todoId, extraMs }: { todoId: string; extraMs: number }) {
  const [picking, setPicking] = useState(false)
  const cursor = useFrameValue(cursorMinute) * 60_000
  const leave = () => { if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda() }
  const place = (at: { start: number } | { end: number }) => { if (act.placeTodoExtra(todoId, at)) { setPicking(false); leave() } }
  return (
    <Fold icon={<HourglassIcon aria-hidden className="todo-dur__icon" />} title={TODO_UI.workedHead} className="todo-worked-pick" open={extraMs > 0}
      now={extraMs > 0 ? `${formatDuration(extraMs, { exact: true })} ${TODO_UI.extra}` : ''}>
      <div className="todo-when__line">
        {WORKED_MIN.map(min => (
          <button key={min} type="button" className="alarm-link glow-box" title={TODO_UI.workedAddTitle(length(min * MINUTE))}
            onClick={() => act.addTodoExtra(todoId, min * MINUTE)}>{TODO_UI.workedAdd(length(min * MINUTE))}</button>
        ))}
      </div>
      <PhraseBox<number>
        word={() => TODO_UI.worked}
        name={() => TODO_UI.worked}
        placeholder={TODO_UI.workedPlaceholder}
        parse={text => parseTimerInput(text)}
        go={ms => TODO_UI.workedGo(formatDuration(ms, { exact: true }))}
        goLabel={ms => TODO_UI.workedGoLabel(formatDuration(ms, { exact: true }))}
        onSubmit={ms => act.addTodoExtra(todoId, ms)}
      />
      {extraMs > 0 && (
        <div className="todo-worked__extra">
          <span className="todo-worked__amount">
            <Duration ms={extraMs} exact /> {TODO_UI.extra}
            <button type="button" className="todo-worked__clear" aria-label={TODO_UI.extraClear} title={TODO_UI.extraClear}
              onClick={() => act.clearTodoExtra(todoId)}><XMarkIcon aria-hidden /></button>
          </span>
          <span className="todo-dur-pick__label">{TODO_UI.placeHead}</span>
          <div className="todo-when__line">
            <button type="button" className="alarm-link todo-when__quick glow-box" title={TODO_UI.placeCursorTitle}
              onClick={() => place({ end: act.cursorTime() })}>
              {TODO_UI.placeCursor} <span className="alarm-link__at">{rangeText(cursor - extraMs, cursor)}</span>
            </button>
          </div>
          <div className="todo-when__typed-row">
            <IconButton icon={ClockIcon} label={TODO_UI.placePick} color="var(--c-cursor)" bare pressed={picking} onClick={() => setPicking(p => !p)} />
            <PhraseBox<{ start: number; end: number; until: boolean }>
              word={(_typing, read) => (read?.until ? TODO_UI.placeUntil : TODO_UI.placeFrom)}
              name={() => TODO_UI.placeHead}
              placeholder={TODO_UI.placePlaceholder}
              parse={text => {
                const r = parsePlaceTime(text, extraMs, Date.now())
                return r && { ...r, until: /^\s*(until|till|til|to|ending|ends?)\b/i.test(text) }
              }}
              go={r => TODO_UI.placeGo(rangeText(r.start, r.end))}
              goLabel={r => TODO_UI.placeGoLabel(rangeText(r.start, r.end))}
              onSubmit={r => place({ start: r.start })}
            />
          </div>
          {picking && (
            <TimeEntry
              title={TODO_UI.placePick}
              className="popover--inline"
              clock={{ initialTs: cursor - extraMs, onSubmit: (t, day) => { const d = dispParts(day); place({ start: dispTime(d.year, d.month, d.day, t.h, t.m, t.s) }) } }}
              onCancel={() => setPicking(false)}
            />
          )}
        </div>
      )}
    </Fold>
  )
}

/** "Daily at 7:00a", "Every 3 hours · from done": a gap in minutes or hours from when it was done has no time of its own. */
function repeatLine(series: SeriesRecord, when: string) {
  const after = nextAfterDone(series)
  const how = [describeRepeat(series.repeat, series.from), endsText(series, Date.now())].filter(Boolean).join(', ')
  return [after && series.repeat.kind === 'minutes' ? how : TODO_UI.repeatsLine(how, when), after ? TODO_UI.afterDoneLine : '', series.paused ? TODO_UI.paused : ''].filter(Boolean).join(' · ')
}

/**
 * How it repeats (owner 2026-12-03), folded away (owner 2026-12-26): its line says how ("Daily at
 * 7:00a", "Doesn't repeat"), and opens the picker under it, as a chip's ⟳ tool does: its
 * `at` repeats (a repeating todo, each occurrence a todo of its own), or, on an occurrence, its
 * series changes from now on (Once stops it after this one), pauses or ends.
 */
function RepeatPick({ at }: { at: InstantRecord }) {
  const series = useEntities(s => (at.seriesId ? s.groups?.find(g => g.id === at.seriesId) : undefined))
  const when = clock(at.tsEpochMs)
  return (
    <Fold icon={<ArrowPathIcon aria-hidden className="todo-dur__icon" />} title={TODO_UI.repeat} className="todo-repeat-pick"
      now={series ? repeatLine(series, when) : TODO_UI.noRepeat}>
      {/* The picker itself, Once | Calendar | Interval (owner 2026-12-11). Todos
          repeat like everything else (owner 2026-12-10): every N minutes or hours too. */}
      <RepeatPicker value={series?.repeat ?? null} allowOnce anchor={dateKey(at.tsEpochMs)} onChange={r => (r ? act.repeatInstant(at.id, r) : act.stopRepeating(at.id))}
        time={series?.time ?? clockKey(at.tsEpochMs)}
        ends={series ? endsOf(series) : undefined} onEnds={series ? e => act.setSeriesEnds(series.id, e, series.endsBy?.since ?? at.tsEpochMs) : undefined}
        start={at.tsEpochMs} from={series?.from} zone={series?.zone} />
      {series && (
        // When the next one comes: on its schedule, or one repeat after this one is done (owner 2026-12-12).
        <div className="todo-next-pick" role="group" aria-label={TODO_UI.nextOne}>
          <span className="todo-next-pick__label">{TODO_UI.nextOne}</span>
          <div className="repeat-units">
            {(['schedule', 'done'] as const).map(w => {
              const on = (w === 'done') === nextAfterDone(series)
              return (
                <button key={w} type="button" className={`repeat-unit${on ? ' is-on' : ''}`} aria-pressed={on}
                  title={w === 'done' ? TODO_UI.afterDoneTitle : TODO_UI.onScheduleTitle} onClick={() => act.setTodoRepeatAfter(series.id, w)}>
                  {w === 'done' ? TODO_UI.afterDone : TODO_UI.onSchedule}
                </button>
              )
            })}
          </div>
        </div>
      )}
      {series && <RepeatChoices series={series} />}
      {series && <RingAgain series={series} />}
      {series && (
        <div className="todo-when__line">
          <button type="button" className="alarm-link glow-box" onClick={() => act.setSeriesPaused(series.id, !series.paused)}>
            {series.paused ? TODO_UI.resumeSeries : TODO_UI.pauseSeries}
          </button>
          <button type="button" className="alarm-link glow-box" title={CHOICE_UI.statsTitle(series.label)} onClick={() => act.openRepeatStats(series.id)}><ChartBarIcon aria-hidden /> {CHOICE_UI.stats}</button>
          <button type="button" className="alarm-link alarm-link--all glow-box" onClick={() => act.endSeries(series.id)}>{TODO_UI.endSeries}</button>
        </div>
      )}
    </Fold>
  )
}

function TodoPanel({ row, verb, onClose }: { row: TodoRow; verb: 'schedule' | 'reschedule' | null; onClose: () => void }) {
  // Worked on (a stretch saved, or counting): it can't stop being a todo.
  const worked = useEntities(s => hasStretches(instantsOf(todoIndex(s.instants), row.todo.id), s.spans, Date.now(), row.todo.startedId))
  const [confirm, setConfirm] = useState(false)
  const id = row.todo.id
  const open = row.todo.status === 'open'
  // Repeating needs a time of day: an open todo with one (its `at`).
  const at = open ? row.at : undefined
  return (
    <div className="todo-when" onClick={e => e.stopPropagation()}>
      {verb && <WhenPick todoId={id} verb={verb} onClose={onClose} />}
      {open && <LengthPick todoId={id} current={row.todo.durationMs ?? null} repeats={!!row.todo.seriesId} onClose={onClose} />}
      {at && <RepeatPick at={at} />}
      <WorkedPick todoId={id} extraMs={row.todo.extraMs ?? 0} />
      <StretchList todoId={id} startedId={row.todo.startedId} done={row.todo.status === 'done'} />
      <div className="todo-when__chips todo-when__actions">
        {/* Not a todo: its instant stays on the timeline as a plain one (alarms and all). */}
        {open && row.at && !worked && (
          <button type="button" className="alarm-link glow-box" onClick={() => { act.untodo(row.at!.id); onClose() }}
            title={TODO_UI.notTodoTitle}><NotTodoIcon aria-hidden /> {TODO_UI.notTodo}</button>
        )}
        {verb === 'reschedule' && <button type="button" className="alarm-link glow-box" onClick={() => { act.backToList(id); onClose() }}>{TODO_UI.unschedule}</button>}
        {/* Letting it go, at the right: Won't do, and the trash in a red box (a second tap deletes). */}
        <span className="todo-when__end">
          {open && <button type="button" className="alarm-link alarm-link--wont glow-box" onClick={() => { act.wontDoTodo(id); onClose() }}>{TODO_UI.wontDo}</button>}
          {confirm
            ? <button type="button" className="alarm-link alarm-link--danger glow-box" onClick={() => act.deleteTodo(id)}>{TODO_UI.deleteTodo}</button>
            : <button type="button" className="alarm-link alarm-link--trash glow-box" aria-label={`${TODO_UI.deleteTodo} (tap again)`} title={TODO_UI.deleteTodo}
              onClick={() => setConfirm(true)}><TrashIcon aria-hidden /></button>}
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Rows

const TodoRowView = memo(function TodoRowView({ row, drag }: { row: TodoRow; drag?: (e: ReactPointerEvent) => void }) {
  const { todo, state, at } = row
  // Its panel (the stopwatch button; a tap on an unscheduled row): Schedule / Move, length and the rest.
  const [panel, setPanel] = useState(false)
  const [renaming, setRenaming] = useState(false)
  // The emoji picker under the row, from its emoji (or its ＋), as on an Agenda row and a chip (owner 2026-12-26: no section of its own).
  const [picking, setPicking] = useState(false)
  const togglePanel = () => { if (panel) setPicking(false); setPanel(!panel) }
  const series = useEntities(s => (todo.seriesId ? s.groups?.find(g => g.id === todo.seriesId) : undefined))
  // Its stretches, live while it counts ("25m"), and how it went once done ("31m · planned 20m").
  const spans = useEntities(s => s.spans)
  const instants = useEntities(s => s.instants)
  const mine = instantsOf(todoIndex(instants), todo.id)
  const flare = useUi(s => s.celebrating?.todoId === todo.id)
  // Its ✓ is springing out of a box drawn over this one (components/timeline/Celebration): this
  // one keeps out of it until that fades.
  const popping = useUi(s => s.celebrating?.todoId === todo.id && !!s.celebrating.origin?.box)
  // Looked for (a long-press on its box somewhere): lit, its panel open.
  const foundN = useUi(s => (s.foundTodo?.id === todo.id ? s.foundTodo.n : 0))
  const found = foundN > 0
  useEffect(() => { if (foundN > 0) setPanel(true) }, [foundN])
  const open = todo.status === 'open'
  // On the list (no time): unscheduled, or paused (back on the list with its stretches).
  const offList = state === 'unscheduled' || state === 'paused'
  // What its panel does with time: Schedule one off the list, Move one with a time; nothing while it counts or once closed.
  const verb = open && state !== 'counting' ? (offList ? 'schedule' : 'reschedule') : null
  const checkRef = useRef<HTMLButtonElement>(null)
  // Done on a counting row: the button goes into the box, which charges and pops (as a tap on it does).
  const doneFromButton = (el: HTMLElement) => {
    const box = checkRef.current
    if (box) genieInto(el, box)
    act.completeTodo(todo.id, box ? doneOrigin(box) : undefined)
  }
  const tagName = useTagName(todo.tag)
  // Made from an unnamed instant: it reads as its time, as the instant does.
  const name = todo.label || (at ? clock(at.tsEpochMs) : '')
  const dur = todo.durationMs ? <Duration ms={todo.durationMs} /> : null
  // Its time went by a while ago (or it passed): Done then, at that time; its box is done now, or opens it again.
  const then = at && ((state === 'waiting' && Date.now() - at.tsEpochMs >= getTunables().lateShiftMin * MINUTE) || todo.status === 'passed') ? (
    <button type="button" className="todo-row__then" title={TODO_UI.doneThenTitle(whenText(at.tsEpochMs, Date.now()))} aria-label={`${name}: ${TODO_UI.doneThenTitle(whenText(at.tsEpochMs, Date.now()))}`}
      onClick={e => { e.stopPropagation(); act.doneThen(todo.id, checkRef.current ? doneOrigin(checkRef.current) : undefined) }}>{TODO_UI.doneThen}</button>
  ) : null
  const sub: ReactNode = (() => {
    if (state === 'waiting' && at) return <>{dotted([TODO_COPY.since(clock(at.tsEpochMs)), dur])}{then}</>
    if (todo.status === 'passed' && at) return <>{dotted([TODO_COPY.passed, whenText(at.tsEpochMs, Date.now())])}{then}</>
    if (state === 'paused') return dotted([TODO_COPY.soFar(length(todoActual(mine, spans, Date.now(), undefined, todo.extraMs).ms)), todo.durationMs ? TODO_COPY.planned(length(todo.durationMs)) : ''])
    if (state === 'scheduled' && at) return dotted([whenText(at.tsEpochMs, Date.now()), dur, series ? `${MARKS.repeat} ${describeRepeatShort(series.repeat)}` : ''])
    if (state === 'unscheduled') return todo.extraMs ? dotted([TODO_COPY.soFar(length(todo.extraMs)), dur]) : (dur ?? '')
    return null
  })()
  // Nothing on the timeline to go to: a tap schedules it instead (and the drawer stays).
  const tap = () => {
    if (renaming) return
    if (state === 'unscheduled') togglePanel()
    else go(todo.id)
  }
  return (
    // Open, its panel joins it: one purple box around the row and its options, the row tinted.
    <div className={`todo-item${panel || picking ? ' is-open glow-box' : ''}`}>
      <div className={`todo-row glow-box is-${state}${flare ? ' is-celebrating' : ''}${found ? ' is-found' : ''}${renaming ? ' is-renaming' : ''}${drag ? ' has-grip' : ''}`} role="button" tabIndex={0} data-todo={todo.id}
        onClick={tap} onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) tap() }}>
        {/* Its box: Done (a closed one's opens it again). */}
        <button ref={checkRef} type="button" className={`todo-check is-${open ? 'open' : todo.status}${popping ? ' is-popping' : ''}`}
          aria-label={open ? `${TODO_UI.done}: ${name}` : `Open ${name} again`} title={open ? TODO_UI.done : TODO_UI.openAgain}
          onClick={e => { e.stopPropagation(); if (open) act.completeTodo(todo.id, doneOrigin(e.currentTarget)); else act.reopenTodo(todo.id) }}>
          <TodoBoxIcon state={open ? 'open' : (todo.status as 'done' | 'passed' | 'dropped')} aria-hidden />
        </button>
        <span className="todo-row__main">
          <span className="todo-row__line">
            {/* Its emoji: a tap changes it (a hold opens its habit). While it has none, a dotted ＋ in its place as long as the panel is open. */}
            {todo.tag
              ? <HabitEmoji tag={todo.tag} className={`todo-row__tag${picking ? ' is-open' : ''}`} aria-label={`${todo.tag} ${tagName ?? ''}`.trim()} title={HABIT_UI.tapToChange}
                aria-expanded={picking} onTap={() => setPicking(o => !o)} />
              : <button type="button" className={`todo-row__tag-add${panel ? ' is-shown' : ''}${picking ? ' is-open' : ''}`} aria-label={HABIT_UI.addTag} title={HABIT_UI.addTag}
                aria-expanded={picking} aria-hidden={!panel} tabIndex={panel ? 0 : -1} onClick={e => { e.stopPropagation(); setPicking(o => !o) }}><PlusIcon aria-hidden /></button>}
            {renaming ? (
              <span className="todo-row__rename" onClick={e => e.stopPropagation()}>
                <InlineInput initial={todo.label} ariaLabel="Todo name" multiline className="todo-row__input chip-input glow-box" onCommit={v => { act.renameTodo(todo.id, v); setRenaming(false) }} onCancel={() => setRenaming(false)} />
              </span>
            ) : <span className="todo-row__name" title={name}>{name || tagName}</span>}
          </span>
          {state === 'counting' ? (
            <LiveText className="todo-row__sub mono" watch={bySecond}
              compute={f => [length(todoActual(mine, spans, f.now, todo.startedId, todo.extraMs).ms), todo.durationMs ? TODO_COPY.planned(length(todo.durationMs)) : ''].filter(Boolean).join(' · ')} />
          ) : sub !== null ? (
            sub && <span className="todo-row__sub">{sub}</span>
          ) : (
            <span className="todo-row__sub">{todoReading(todo, todoActual(mine, spans, Date.now(), undefined, todo.extraMs), length)}</span>
          )}
        </span>
        <span className="todo-row__tools" onClick={e => e.stopPropagation()}>
          {/* Rename: only while its panel is open, left of ▶ (or Done). Always mounted, so it can
              unfold: a vertical line that widens to the left into the button, and folds back. */}
          <button type="button" className={`todo-btn todo-btn--rename glow-box${panel && !renaming ? ' is-shown' : ''}`}
            aria-label={`${TODO_UI.rename}: ${name}`} title={TODO_UI.rename}
            aria-hidden={!panel || renaming} tabIndex={panel && !renaming ? 0 : -1}
            onClick={() => { setRenaming(true); setPanel(false); setPicking(false) }}><PencilIcon aria-hidden /></button>
          {/* ▶ Start: it counts until its ⏸ or ✓ (from now; one not due yet moves to Now; a paused one goes on). */}
          {open && state !== 'counting' && (
            <button type="button" className="todo-btn todo-btn--start glow-box" aria-label={`${TODO_UI.start}: ${name}`} title={state === 'paused' ? TODO_UI.startAgainTitle : TODO_UI.startTitle}
              onClick={() => act.startTodo(todo.id)}><PlayIcon aria-hidden /></button>
          )}
          {/* Counting: Done (as its box) and ⏸ Pause (the stretch saved, back on the list), ⏸ where ▶ is. */}
          {state === 'counting' && (
            <button type="button" className="todo-btn todo-btn--done glow-box" onClick={e => doneFromButton(e.currentTarget)}>{TODO_UI.done}</button>
          )}
          {state === 'counting' && (
            <button type="button" className="todo-btn todo-btn--pause glow-box" aria-label={`${TODO_UI.pause}: ${name}`} title={TODO_UI.pauseTitle}
              onClick={() => act.pauseTodo(todo.id)}><PauseIcon aria-hidden /></button>
          )}
          {/* Schedule (or Move), its length and the rest, in one panel. */}
          <button type="button" className={`todo-btn todo-btn--menu glow-box${panel ? ' is-on' : ''}`} aria-expanded={panel}
            aria-label={verb ? TODO_UI.menu(TODO_UI[verb]) : TODO_UI.more} title={verb ? TODO_UI.menuTitle(TODO_UI[verb]) : TODO_UI.more}
            onClick={togglePanel}><ScheduleIcon aria-hidden /></button>
        </span>
        {/* Its grip: the row's right edge, its whole height (out of the flow, so tools wrapping under a long name never move it). */}
        {drag && <span className="todo-row__grip" aria-label="Drag to reorder" onPointerDown={drag} onClick={e => e.stopPropagation()} data-no-pan><Bars2Icon aria-hidden /></span>}
      </div>
      {/* One picked, it folds away, as a chip's strip does. A repeating todo's goes on its whole series (owner 2026-12-14). */}
      {picking && (
        <div className="todo-when todo-when--tag" onClick={e => e.stopPropagation()}>
          <TagPickRow id={`tag-${todo.id}`} current={todo.tag} onSet={tag => { act.setTodoTag(todo.id, tag); setPicking(false) }} />
        </div>
      )}
      {panel && <TodoPanel row={row} verb={verb} onClose={() => { setPanel(false); setPicking(false) }} />}
    </div>
  )
})

/**
 * Unscheduled todos in their order, dragged by their grip to reorder: the row follows the
 * pointer and the others make room; let go and it takes that place (act.reorderTodo).
 */
function UnscheduledRows({ rows, fixed }: { rows: TodoRow[]; fixed: boolean }) {
  const listRef = useRef<HTMLDivElement>(null)
  const { dragging, start, offsetOf } = useDragReorder(listRef, '.todo-drag', (id, to) => {
    const others = rows.filter(r => r.todo.id !== id)
    act.reorderTodo(id, to >= others.length ? null : others[to].todo.id)
  }, 6)
  return (
    <div ref={listRef} className="todo-list">
      {rows.map((r, k) => (
        <div key={r.todo.id} className={`todo-drag${dragging === r.todo.id ? ' is-dragging' : ''}`} style={dragging ? { transform: `translateY(${offsetOf(k)}px)` } : undefined}>
          <TodoRowView row={r} drag={rows.length > 1 && !fixed ? start(r.todo.id, k) : undefined} />
        </div>
      ))}
    </div>
  )
}

export function TodosList() {
  const minute = useFrameValue(byMinute)
  // A todo to find (a long-press on its box): it shows as long as the tab does, a repeat's later one or one done long ago too.
  const found = useUi(st => st.foundTodo)
  const [keep, setKeep] = useState(found?.id)
  if (found && found.id !== keep) setKeep(found.id)
  const all = useTodoSections(minute, keep)
  const search = useAgendaSearch()
  const s = useMemo(() => {
    if (!search.on) return all
    const keep = (rows: TodoRow[]) => rows.filter(r => search.has(r.todo.label, search.habit(r.todo.tag), r.at?.note))
    return { ...all, active: keep(all.active), now: keep(all.now), today: keep(all.today), upcoming: keep(all.upcoming), unscheduled: keep(all.unscheduled), done: keep(all.done) }
  }, [all, search])
  const [showAll, setShowAll] = useState(false)
  const now = minute * 60_000
  // Unfold the far ones if the one to find is there, then scroll its row, and its panel under it, into view.
  const listRef = useRef<HTMLDivElement>(null)
  const foundFar = !!found && s.upcoming.some(r => r.todo.id === found.id && (r.at?.tsEpochMs ?? 0) - now > UPCOMING_SHOWN_MS)
  if (foundFar && !showAll) setShowAll(true)
  useEffect(() => {
    if (!found) return
    const id = requestAnimationFrame(() => {
      const row = [...(listRef.current?.querySelectorAll<HTMLElement>('.todo-row') ?? [])].find(el => el.dataset.todo === found.id)
      row?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(id)
  }, [found])
  const near = s.upcoming.filter(r => (r.at?.tsEpochMs ?? 0) - now <= UPCOMING_SHOWN_MS)
  // A search looks at the far ones too.
  const upcoming = showAll || search.on ? s.upcoming : near
  const empty = s.active.length + s.now.length + s.today.length + s.upcoming.length + s.unscheduled.length + s.done.length === 0
  return (
    <div ref={listRef} className="todos-list alarms-list">
      {/* What was just added shows, whatever was searched. */}
      <AddBox takesDraft onAdded={ui.clearAgendaSearch} />
      {empty && search.on && <NothingFound />}
      {empty && !search.on && <p className="alarms-empty">No todos yet. Type one above and press Enter, or press <b>N</b> anywhere. Add a time ("3p") to be reminded, a length ("20m") to plan it.</p>}
      {/* Counting now, then what rang and waits. */}
      {s.active.length > 0 && <h3 className="alarms-list__head">{TODO_UI.sections.active}</h3>}
      {s.active.map(r => <TodoRowView key={r.todo.id} row={r} />)}
      {s.now.length > 0 && <h3 className="alarms-list__head">{TODO_UI.sections.now}</h3>}
      {s.now.map(r => <TodoRowView key={r.todo.id} row={r} />)}
      {s.today.length > 0 && <h3 className="alarms-list__head">{TODO_UI.sections.today}</h3>}
      {s.today.map(r => <TodoRowView key={r.todo.id} row={r} />)}
      {s.upcoming.length > 0 && <h3 className="alarms-list__head">{TODO_UI.sections.upcoming}</h3>}
      {upcoming.map(r => <TodoRowView key={r.todo.id} row={r} />)}
      {!search.on && s.upcoming.length > near.length && (
        <button type="button" className="alarm-link todo-more-btn" onClick={() => setShowAll(v => !v)}>
          {showAll ? TODO_UI.fewer : TODO_UI.laterCount(s.upcoming.length - near.length)}
        </button>
      )}
      {s.unscheduled.length > 0 && <h3 className="alarms-list__head">{TODO_UI.sections.unscheduled}</h3>}
      {s.unscheduled.length > 0 && <UnscheduledRows rows={s.unscheduled} fixed={search.on} />}
      {s.done.length > 0 && <h3 className="alarms-list__head">{TODO_UI.sections.done}{s.doneToday > 0 ? ` · ${TODO_COPY.doneToday(s.doneToday)}` : ''}</h3>}
      {s.done.map(r => <TodoRowView key={r.todo.id} row={r} />)}
    </div>
  )
}

/** The capture box (N, or the Todos tab's ＋): a name and Enter, over whatever is on screen; nothing else moves. */
export function TodoCapture() {
  const open = useUi(s => s.captureOpen)
  if (!open) return null
  const close = () => ui.setCapture(false)
  return (
    <div className="todo-capture-scrim" onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
      <div className="todo-capture glow-box" role="dialog" aria-label="Add a todo">
        <AddBox autoFocus onAdded={close} onCancel={close} />
      </div>
    </div>
  )
}
