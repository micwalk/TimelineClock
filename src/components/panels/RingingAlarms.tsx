// Ringing alarm panel (top right). Subscribes to the alarm store; no polling.
// Each ringing alarm is a card:
//   Meeting                                 10:24p
//   in 2:41                                          <- time to its instant, live
//   [ Dismiss ]
//   [ [Snooze 5m] or 20m, 4p… [→ 10:41] ]            <- components/panels/SnoozeRow: one box
//        10:26
//   Until start · 10:24   ·   Dismiss all 3
// Snooze 5m shows for a warning only while it still lands before the instant; Until start only
// for a warning (it then takes the quick snooze's place if 5m doesn't fit); Dismiss all only when
// the instant has other alarms to answer. The box beside Snooze takes a length ("10", "1h30") or a
// time ("4p", "15:30"), showing where it lands as its submit.
// A chime that just sounded (it needs no answer) is a quieter card of its own with an OK, gone by
// itself after the alarms' "Ring for" time.
//
// A todo's alarm (docs/prd_todos.md §7.1) asks ▶ Start (green, first: it counts from its time
// until its ✓) or ✓ Done (finished already), then the same Snooze row, where Snooze moves the
// todo itself and the box takes a length, a time or "tomorrow" (what Move did: owner,
// 2026-11-22, snooze and delay are one thing), then Ignore (it stops and waits in the Todos tab's
// Now, not started), Unschedule and Won't do, quieter boxes. A todo's chime shows the same card
// (owner 2026-12-27), gone by itself after the Ring for time. A warning before it ("in 10m · get
// ready") asks ▶ Start now (the plan moves to Now and counts) or OK (it rings again at its time)
// instead; Done is a quiet link there. Its Snooze is a reminder before its time, and so is its box
// while what's typed lands before it; typed to its time or later, the todo moves there. Making an alarm a todo is in its bell's tools, before it
// rings (owner, 2026-11-22: on the card it comes too late).
import { useEffect } from 'react'
import type { InstantRecord } from '../../domain/entities.ts'
import { SNOOZE_MINUTES, snoozeMinOf } from '../../domain/series.ts'
import type { GapChoice } from '../../domain/choices.ts'
import type { AnsweredElsewhere } from '../../store/alarms.ts'
import { startLeads } from '../../domain/reminders.ts'
import { SpeakerXMarkIcon } from '@heroicons/react/24/solid'
import { ChimeBellIcon, ToneBellIcon } from '../common/BellIcons.tsx'
import { EyeSlashIcon, PlayIcon } from '@heroicons/react/20/solid'
import { LiveText } from '../../engine/LiveText.tsx'
import { formatClockCompact, formatClockOnDay, formatDurationShort, formatRelativeShort } from '../../domain/format.ts'
import type { RingingAlarm } from '../../domain/alarms.ts'
import { ringKey } from '../../domain/alarms.ts'
import { MINUTE } from '../../domain/time.ts'
import { useAlarms } from '../../store/alarms.ts'
import { choiceIn } from '../../domain/choices.ts'
import { useEntities, useKnownName } from '../../store/entities.ts'
import { getTodoTimes } from '../../store/settings.ts'
import * as act from '../../store/actions.ts'
import { readWhen } from '../../domain/todos.ts'
import { ALARM_UI, CHOICE_UI, MARKS, TODO_COPY, TODO_UI } from '../../config/labels.ts'
import type { SnoozeQuick, SnoozeTyped } from './SnoozeRow.tsx'
import { SnoozeRow } from './SnoozeRow.tsx'
import { TodoBoxIcon } from '../common/TodoIcons.tsx'
import { doneOrigin } from '../common/doneOrigin.ts'

const clock = (ts: number) => formatClockCompact(ts, false)
const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)

/** The open todo whose `at` an instant is, if any (its alarms get the todo card). */
const useOpenTodoAt = (instantId: string) => useEntities(s => {
  const link = s.instants.find(i => i.id === instantId)?.todo
  return link?.role === 'at' && s.todos?.find(t => t.id === link.id)?.status === 'open' ? link.id : null
})

function AlarmCard({ alarm }: { alarm: RingingAlarm }) {
  // A todo's `at` (still open): its own card.
  const todoId = useOpenTodoAt(alarm.instantId)
  if (todoId) return <TodoCard alarm={alarm} todoId={todoId} />
  return <PlainAlarmCard alarm={alarm} />
}

/** What the snooze box reads: a length ("10" is minutes, "1h30"), a time ("4p", "15:30") or "tomorrow". */
const typedWhen = (now: number) => (text: string): SnoozeTyped | null => {
  const w = readWhen(text, now, getTodoTimes())
  return w ? { ts: w.ts, kind: w.length ? 'for' : 'until' } : null
}

/**
 * What was done sets the next one (docs/prd_reminders.md §2.2): a Done for each, saying when that
 * would be; the one it was planned to be leads.
 */
function DoneEach({ todoId, inst, gaps }: { todoId: string; inst: InstantRecord | undefined; gaps: readonly GapChoice[] }) {
  // eslint-disable-next-line no-restricted-syntax -- which choice it says, read from what was typed
  const planned = choiceIn(inst?.ownName, gaps)?.choice
  return (
    <div className="alarm-card__actions alarm-card__choices">
      {gaps.map(g => {
        const next = act.nextIfDone(todoId, g.choice)
        return (
          <button key={g.choice} type="button" className={`alarm-btn alarm-btn--todo-done alarm-btn--choice glow-box${planned && planned !== g.choice ? ' is-other' : ''}`}
            onClick={e => act.completeTodo(todoId, doneOrigin(e.currentTarget, { box: false }), g.choice)}>
            <span>{MARKS.todoDone} {CHOICE_UI.done(g.choice)}</span>
            {next !== null && <small className="mono">{CHOICE_UI.next(formatClockOnDay(next, act.nowTime()))}</small>}
          </button>
        )
      })}
    </div>
  )
}

/**
 * A todo's ringing alarm: Start or Done, the Snooze row (the todo itself moves), then Ignore,
 * Unschedule or Won't do. `chime`: its chime sounded (answered already, but the todo isn't): the same card.
 */
function TodoCard({ alarm, todoId, chime = false }: { alarm: RingingAlarm; todoId: string; chime?: boolean }) {
  const key = ringKey(alarm.instantId, alarm.alarmId)
  const inst = useEntities(s => s.instants.find(i => i.id === alarm.instantId))
  const choices = act.ringingChoicesFor(key)
  const ts = inst?.tsEpochMs ?? alarm.tsEpochMs
  const name = useKnownName(inst) ?? clock(ts)
  const now = act.nowTime()
  const minutes = act.snoozeMinutesFor(key)
  // A warning: it isn't time yet ("in 10m · get ready").
  const warning = (inst?.alarms?.find(a => a.id === alarm.alarmId)?.offsetMs ?? 0) > 0
  // At its time, Snooze moves the todo itself; a warning's Snooze is a reminder before it. The box
  // (a length, a time or "tomorrow") moves the todo, unless a warning's lands before its time
  // (act.snoozeTodoTyped).
  const snooze: SnoozeQuick | null = !warning
    ? { text: ALARM_UI.snooze(minutes), at: now + minutes * MINUTE, run: () => act.snoozeTodo(key) }
    : choices?.snooze
    ? { text: ALARM_UI.snooze(minutes), at: choices.snooze.ringTs, run: () => act.snoozeAlarm(key, minutes) }
    : choices?.untilStart
      ? { text: ALARM_UI.untilStart, at: choices.untilStart.ringTs, run: () => act.snoozeAlarmUntil(key, choices.untilStart!.ringTs) }
      : null
  const parse = typedWhen(now)
  const onTyped = (at: number) => act.snoozeTodoTyped(key, at)
  // Ignore, and OK on a warning (it rings again at its time).
  const ignore = () => (chime ? act.ignoreChime(key) : act.dismissAlarm(key))
  // Start leads on what you time (the gym), Done on what you just do (domain/reminders; owner 2026-12-26).
  const timed = useEntities(s => { const t = s.todos?.find(x => x.id === todoId); return !!t && startLeads(t, { todos: s.todos ?? [], instants: s.instants, spans: s.spans }, now) })
  const start = (
    <button key="start" type="button" className={`alarm-btn alarm-btn--start glow-box${timed ? '' : ' is-second'}`} title={warning ? TODO_UI.startNowTitle : TODO_UI.startCardTitle}
      onClick={() => act.startTodo(todoId, warning ? {} : { fromAlarm: true })}><PlayIcon aria-hidden /> {warning ? TODO_UI.startNow : TODO_UI.start}</button>
  )
  const gaps = useEntities(() => (inst ? act.gapsOf(inst) : undefined))
  const doneEach = gaps ? <DoneEach todoId={todoId} inst={inst} gaps={gaps} /> : null
  const done = (
    <button key="done" type="button" className={`alarm-btn alarm-btn--todo-done glow-box${timed ? ' is-second' : ''}`} title={TODO_UI.doneAlready}
      onClick={e => act.completeTodo(todoId, doneOrigin(e.currentTarget, { box: false }))}>{MARKS.todoDone} {TODO_UI.done}</button>
  )

  return (
    <div className="alarm-card alarm-card--todo">
      <div className="alarm-card__head">
        <span className="alarm-card__label"><TodoBoxIcon className="alarm-card__todo" aria-hidden />{name}</span>
        <span className="alarm-card__time mono">{clock(ts)}</span>
      </div>
      <LiveText className="alarm-card__rel" watch={bySecond} compute={f => `${formatRelativeShort(ts - f.now)}${warning && ts > f.now ? ` · ${TODO_COPY.getReady}` : ''}`} />
      {doneEach}
      <div className="alarm-card__actions" hidden={!!doneEach && !timed && !warning}>
        {warning
          ? (<>
            {timed ? start : doneEach ? null : done}
            <button type="button" className="alarm-btn alarm-btn--dismiss glow-box" onClick={ignore} title={TODO_UI.okTitle}>{TODO_UI.ok}</button>
          </>)
          : doneEach ? (timed ? start : null) : timed ? <>{start}{done}</> : <>{done}{start}</>}
      </div>
      <SnoozeRow quick={snooze} parse={parse} onTyped={onTyped} />
      <div className="alarm-card__links">
        {!warning && doneEach && !timed && <button type="button" className="alarm-link glow-box" onClick={() => act.startTodo(todoId, { fromAlarm: true })} title={TODO_UI.startCardTitle}><PlayIcon aria-hidden /> {TODO_UI.start}</button>}
        {warning && (timed
          ? <button type="button" className="alarm-link alarm-link--quiet" onClick={() => act.doneTodo(todoId)}>{MARKS.todoDone} {TODO_UI.doneAlready}</button>
          : <button type="button" className="alarm-link alarm-link--quiet" onClick={() => act.startTodo(todoId)} title={TODO_UI.startNowTitle}><PlayIcon aria-hidden /> {TODO_UI.startNow}</button>)}
        {!warning && (
          <button type="button" className="alarm-link alarm-link--wont glow-box" onClick={ignore} title={TODO_UI.ignoreTitle}>
            <EyeSlashIcon aria-hidden /> {TODO_UI.ignore}
          </button>
        )}
        {!warning && <button type="button" className="alarm-link glow-box" onClick={() => act.backToList(todoId)}>{TODO_UI.unschedule}</button>}
        <button type="button" className="alarm-link alarm-link--wont glow-box" onClick={() => act.wontDoTodo(todoId)}>{TODO_UI.wontDo}</button>
      </div>
    </div>
  )
}

function PlainAlarmCard({ alarm }: { alarm: RingingAlarm }) {
  const key = ringKey(alarm.instantId, alarm.alarmId)
  const inst = useEntities(s => s.instants.find(i => i.id === alarm.instantId))
  const choices = act.ringingChoicesFor(key)
  const ts = inst?.tsEpochMs ?? alarm.tsEpochMs
  const name = useKnownName(inst) ?? clock(ts)
  const now = act.nowTime()
  const minutes = act.snoozeMinutesFor(key)
  // What's typed is taken as said: no landing on the instant (where it lands is the box's submit).
  const parse = (text: string): SnoozeTyped | null => {
    const typed = typedWhen(now)(text)
    const landing = typed ? act.snoozeLandingFor(key, typed.ts, true) : null
    return typed && landing ? { ts: landing.ringTs, kind: typed.kind } : null
  }
  const quick: SnoozeQuick | null = choices?.snooze
    ? { text: ALARM_UI.snooze(minutes), at: choices.snooze.ringTs, run: () => act.snoozeAlarm(key, minutes) }
    : choices?.untilStart
      ? { text: ALARM_UI.untilStart, at: choices.untilStart.ringTs, run: () => act.snoozeAlarmUntil(key, choices.untilStart!.ringTs) }
      : null
  const untilStartLink = choices?.snooze && choices.untilStart ? choices.untilStart : null
  const links = !!untilStartLink || (!!choices && choices.others > 0)

  return (
    <div className="alarm-card">
      <div className="alarm-card__head">
        <span className="alarm-card__label">{name}</span>
        <span className="alarm-card__time mono">{clock(ts)}</span>
      </div>
      <LiveText className="alarm-card__rel" watch={bySecond} compute={f => formatRelativeShort(ts - f.now)} />
      <div className="alarm-card__actions">
        <button type="button" className="alarm-btn alarm-btn--dismiss glow-box" onClick={() => act.dismissAlarm(key)}>{ALARM_UI.dismiss}</button>
      </div>
      <SnoozeRow quick={quick} parse={parse} onTyped={at => act.snoozeAlarmUntil(key, at, true)} />
      {links && (
        <div className="alarm-card__links">
          {untilStartLink && (
            <button type="button" className="alarm-link glow-box" onClick={() => act.snoozeAlarmUntil(key, untilStartLink.ringTs)}>
              {ALARM_UI.untilStart} <span className="alarm-link__at">{clock(untilStartLink.ringTs)}</span>
            </button>
          )}
          {choices && choices.others > 0 && (
            <button type="button" className="alarm-link alarm-link--all glow-box" onClick={() => act.dismissAllAlarms(alarm.instantId)} title={ALARM_UI.dismissAllTitle}>
              {ALARM_UI.dismissAll(choices.others + 1)}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** A chime that sounded: its name and time, how long ago, and OK. */
function ChimeCard({ chime }: { chime: RingingAlarm }) {
  // A todo's chime: its full card (Start, Done, Snooze, Ignore, Unschedule, Won't do).
  const todoId = useOpenTodoAt(chime.instantId)
  if (todoId) return <TodoCard alarm={chime} todoId={todoId} chime />
  return <PlainChimeCard chime={chime} />
}

function PlainChimeCard({ chime }: { chime: RingingAlarm }) {
  const key = ringKey(chime.instantId, chime.alarmId)
  const inst = useEntities(s => s.instants.find(i => i.id === chime.instantId))
  const ts = inst?.tsEpochMs ?? chime.tsEpochMs
  const name = useKnownName(inst) ?? clock(ts)
  return (
    <div className="alarm-card alarm-card--chime">
      <div className="alarm-card__head">
        <span className="alarm-card__label">{name}</span>
        <span className="alarm-card__time mono">{clock(ts)}</span>
      </div>
      <div className="alarm-card__chime-row">
        <LiveText className="alarm-card__rel" watch={bySecond} compute={f => formatRelativeShort(ts - f.now)} />
        <button type="button" className="alarm-link alarm-link--ok glow-box" onClick={() => act.clearChime(key)}>OK</button>
      </div>
    </div>
  )
}

/**
 * How a todo's alarm was answered on its notification (owner 2026-12-27), and the way to change it:
 * done, which choice it was, when the next one is, or Not done; else its Done and Snooze. It says what
 * is so now, whatever was tapped since, and goes with OK or once it was on screen for the Ring for time.
 */
function AnsweredCard({ answer }: { answer: AnsweredElsewhere }) {
  const { todoId } = answer
  const todo = useEntities(s => s.todos?.find(t => t.id === todoId))
  const inst = useEntities(s => s.instants.find(i => i.todo?.id === todoId && i.todo.role === (todo?.status === 'done' ? 'done' : 'at')))
  const next = useEntities(s => (todo?.seriesId ? s.instants.reduce((min, i) => (i.seriesId === todo.seriesId && i.todo?.role === 'at' && i.todo.id !== todoId && i.tsEpochMs > (inst?.tsEpochMs ?? Infinity) ? Math.min(min, i.tsEpochMs) : min), Infinity) : Infinity))
  const gaps = useEntities(() => (inst ? act.gapsOf(inst) : undefined))
  const series = useEntities(s => (todo?.seriesId ? s.groups?.find(g => g.id === todo.seriesId) : undefined))
  const known = useKnownName(inst)
  const stay = useAlarms(s => s.autoDismissMs)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const seen = () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') timer = setTimeout(() => act.clearAnswered(todoId), stay)
    }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', seen) }
  }, [todoId, stay])
  if (!todo || !inst) return null
  const ts = inst.tsEpochMs
  const now = act.nowTime()
  const ok = <button type="button" className="alarm-link alarm-link--ok glow-box" onClick={() => act.clearAnswered(todoId)}>{TODO_UI.ok}</button>
  const head = (
    <div className="alarm-card__head">
      <span className="alarm-card__label"><TodoBoxIcon className="alarm-card__todo" state={todo.status === 'done' ? 'done' : 'open'} aria-hidden />{known ?? clock(ts)}</span>
      <span className="alarm-card__time mono">{clock(todo.plannedTs ?? ts)}</span>
    </div>
  )
  if (todo.status === 'done') {
    // eslint-disable-next-line no-restricted-syntax -- which choice it says, read from what was typed
    const choice = choiceIn(inst.ownName, gaps)?.choice
    return (
      <div className="alarm-card alarm-card--todo">
        {head}
        <p className="alarm-card__answer"><b>{MARKS.todoDone} {TODO_UI.answeredDone(clock(ts))}</b>{Number.isFinite(next) && <> · {TODO_UI.answeredNext(formatClockOnDay(next, now))}</>}</p>
        {gaps && (
          <div className="alarm-card__which" role="group" aria-label={CHOICE_UI.row}>
            {gaps.map(g => (
              <button key={g.choice} type="button" className={`choice-row__btn${g.choice === choice ? ' is-on' : ''}`} aria-pressed={g.choice === choice}
                title={CHOICE_UI.pick(g.choice, formatDurationShort(g.ms))} onClick={() => act.setChoice(inst.id, g.choice)}>
                {g.choice}<span className="choice-row__gap" aria-hidden>{formatDurationShort(g.ms)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="alarm-card__chime-row">
          <button type="button" className="alarm-link alarm-link--wont glow-box" title={TODO_UI.notDoneTitle} onClick={() => act.reopenTodo(todoId)}>{TODO_UI.notDone}</button>
          {ok}
        </div>
      </div>
    )
  }
  const minutes = series ? snoozeMinOf(series) : SNOOZE_MINUTES
  return (
    <div className="alarm-card alarm-card--todo">
      {head}
      <p className="alarm-card__answer"><b>{ts > now ? TODO_UI.answeredSnooze(clock(ts)) : TODO_UI.answeredStopped}</b></p>
      {gaps ? <DoneEach todoId={todoId} inst={inst} gaps={gaps} /> : (
        <div className="alarm-card__actions">
          <button type="button" className="alarm-btn alarm-btn--todo-done glow-box" onClick={e => act.completeTodo(todoId, doneOrigin(e.currentTarget, { box: false }))}>{MARKS.todoDone} {TODO_UI.done}</button>
        </div>
      )}
      <SnoozeRow quick={{ text: ALARM_UI.snooze(minutes), at: now + minutes * MINUTE, run: () => act.snoozeTodoUntil(todoId, act.nowTime() + minutes * MINUTE) }} parse={typedWhen(now)} onTyped={at => act.snoozeTodoUntil(todoId, at)} />
      <div className="alarm-card__chime-row"><span />{ok}</div>
    </div>
  )
}

/** The answers to show: of todos still there, open or done, and not ringing (or chiming) again by now. */
function useAnswered(): AnsweredElsewhere[] {
  const answered = useAlarms(s => s.answered)
  const ringing = useAlarms(s => s.ringing)
  const chimes = useAlarms(s => s.chimes)
  const todos = useEntities(s => s.todos)
  const instants = useEntities(s => s.instants)
  if (answered.length === 0) return answered
  const up = new Set([...ringing, ...chimes].map(a => instants.find(i => i.id === a.instantId)?.todo?.id))
  return answered.filter(a => { const st = todos?.find(t => t.id === a.todoId)?.status; return (st === 'open' || st === 'done') && !up.has(a.todoId) })
}

export function RingingAlarms() {
  const answered = useAnswered()
  const ringing = useAlarms(s => s.ringing)
  const chimes = useAlarms(s => s.chimes)
  const muted = useAlarms(s => s.muted)
  if (ringing.length === 0 && chimes.length === 0 && answered.length === 0) return null
  const ringingNow = ringing.length > 0
  const title = ringingNow ? 'Alarm' : chimes.length > 0 ? 'Chime' : TODO_UI.answered
  return (
    <aside className={`alarm-panel glow-box${ringingNow ? '' : ' is-chime'}${muted ? ' is-muted' : ''}`} role={ringingNow ? 'alertdialog' : 'status'} aria-label={ringingNow ? 'Alarm ringing' : title}>
      <header className="alarm-panel__header glow-text">
        {ringingNow ? <ToneBellIcon className="alarm-panel__bell" /> : <ChimeBellIcon className="alarm-panel__bell" />}
        <span>{title}</span>
        {/* Mute every ringing alarm (in the Android app, its sound and vibration): the cards stay, to answer. */}
        {ringingNow && (
          <button type="button" className={`alarm-panel__mute glow-box${muted ? ' is-on' : ''}`} aria-pressed={muted}
            aria-label={muted ? 'Muted (until another alarm rings)' : ALARM_UI.mute} title={muted ? 'Muted until another alarm rings; answer them below' : 'Mute: the alarms stay here to answer'}
            onClick={act.silenceAlarms} disabled={muted}>
            <SpeakerXMarkIcon aria-hidden />
          </button>
        )}
      </header>
      {ringing.map(alarm => <AlarmCard key={ringKey(alarm.instantId, alarm.alarmId)} alarm={alarm} />)}
      {chimes.map(c => <ChimeCard key={ringKey(c.instantId, c.alarmId)} chime={c} />)}
      {answered.map(a => <AnsweredCard key={a.todoId} answer={a} />)}
    </aside>
  )
}
