// Todos end to end through the stores (docs/prd_todos.md Phase 1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useUi } from './ui.ts'
import { getTunables, useSettings } from './settings.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import { ringKey } from '../domain/alarms.ts'
import { instantsByTodo, todoSections, todoState } from '../domain/todos.ts'
import { backupText, parseBackup } from '../domain/backup.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { DAY, HOUR, MINUTE, SECOND } from '../domain/time.ts'
import { dateKey, virtualOccurrences } from '../domain/series.ts'
import { nextSeasonEvent, seasonVirtualId } from '../domain/seasons.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [] })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS })
})

const todos = () => useEntities.getState().todos
const instantsOf = (todoId: string) => useEntities.getState().instants.filter(i => i.todo?.id === todoId)
const atOf = (todoId: string) => instantsOf(todoId).find(i => i.todo?.role === 'at')
const stateOf = (todoId: string) => todoState(entities.getTodo(todoId)!, instantsByTodo(useEntities.getState().instants).get(todoId) ?? [], Date.now())

/** A todo whose `at` was `ago` ms back, its alarm ringing now. */
function ringingTodo(label = 'Feed cats', ago = 25 * MINUTE) {
  const id = act.addTodo(label)!
  act.scheduleTodo(id, Date.now() + HOUR)
  const at = atOf(id)!
  entities.setInstantTime(at.id, Date.now() - ago)
  const alarmId = entities.getInstant(at.id)!.alarms![0].id
  useAlarms.setState({ ringing: [{ instantId: at.id, alarmId, label, tsEpochMs: Date.now() - ago, triggeredAt: Date.now() }] })
  return { id, atId: at.id, key: ringKey(at.id, alarmId) }
}

/** Ten in the morning today: for tests that type "11:59pm", which is tomorrow's in the day's last minute (a build failed on it). */
function atTen() {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date().setHours(10, 0, 0, 0) })
}

describe('adding todos', () => {
  afterEach(() => { vi.useRealTimers() })

  it('a name alone is an unscheduled todo: nothing in time, nothing else changes', () => {
    const before = useView.getState()
    const id = act.addTodo('Book appointment')!
    expect(todos()).toMatchObject([{ id, ownName: 'Book appointment', status: 'open' }])
    expect(useEntities.getState().instants).toEqual([])
    expect(stateOf(id)).toBe('unscheduled')
    expect(useView.getState()).toEqual(before)
  })

  it('a time schedules it: an `at` instant named for it, with an alarm at its time', () => {
    const id = act.addTodo('laundry 11:59pm 20m')!
    expect(entities.getTodo(id)).toMatchObject({ ownName: 'laundry', durationMs: 20 * MINUTE })
    const at = atOf(id)!
    expect(at).toMatchObject({ ownName: 'laundry', alarms: [{ offsetMs: 0 }] })
    expect(new Date(at.tsEpochMs).getHours()).toBe(23)
    expect(stateOf(id)).toBe('scheduled')
  })

  it('a repeat makes a repeating todo: each occurrence a todo of its own', () => {
    act.addTodo('feed cats 7a daily 5m')
    const series = useEntities.getState().groups[0]
    expect(series).toMatchObject({ ownName: 'feed cats', time: '07:00', todo: { durationMs: 5 * MINUTE } })
    const occurrences = useEntities.getState().instants.filter(i => i.seriesId === series.id)
    expect(occurrences.length).toBeGreaterThan(10)
    expect(occurrences.every(i => i.todo?.role === 'at')).toBe(true)
    expect(new Set(occurrences.map(i => i.todo!.id)).size).toBe(occurrences.length)
    expect(todos().filter(t => t.seriesId === series.id)).toHaveLength(occurrences.length)
  })

  it('the Todos tab shows a repeating todo once: its next occurrence', () => {
    act.addTodo('feed cats 7a daily 5m')
    const s = todoSections(todos(), instantsByTodo(useEntities.getState().instants), Date.now())
    expect([...s.today, ...s.upcoming, ...s.now].filter(r => r.todo.ownName === 'feed cats')).toHaveLength(1)
  })

  it("a repeating todo's length: this one alone, or the later ones (and those still to be made) too", () => {
    act.addTodo('feed cats 7a daily 5m')
    const series = useEntities.getState().groups[0]
    const mine = () => todos().filter(t => t.seriesId === series.id).sort((a, b) => (a.occurrence! < b.occurrence! ? -1 : 1))
    const [first, second] = mine()
    act.setTodoLength(second.id, 20 * MINUTE)
    expect(mine().map(t => t.durationMs)).toEqual(mine().map(t => (t.id === second.id ? 20 * MINUTE : 5 * MINUTE)))
    act.setTodoLength(second.id, 10 * MINUTE, 'later')
    expect(entities.getTodo(first.id)!.durationMs).toBe(5 * MINUTE)
    expect(mine().slice(1).every(t => t.durationMs === 10 * MINUTE)).toBe(true)
    expect(entities.getGroup(series.id)!.todo).toEqual({ durationMs: 10 * MINUTE })
    act.setTodoLength(second.id, null, 'later')
    expect(entities.getGroup(series.id)!.todo).toEqual({})
    expect(mine().slice(1).every(t => t.durationMs === undefined)).toBe(true)
  })

  it("repeating a scheduled todo (its panel's Repeat) makes it a repeating todo", () => {
    const id = act.addTodo('Water plants 11:59pm 15m')!
    act.repeatInstant(atOf(id)!.id, { kind: 'interval', every: 1 })
    const series = useEntities.getState().groups[0]
    expect(series).toMatchObject({ todo: { durationMs: 15 * MINUTE } })
    expect(entities.getTodo(id)).toMatchObject({ seriesId: series.id })
    expect(todos().filter(t => t.seriesId === series.id).length).toBeGreaterThan(1)
  })

  it('a typed monthly or alternating-week repeat goes from its first date', () => {
    atTen()
    act.addTodo('pay rent 11:59pm monthly')
    const rent = useEntities.getState().groups[0]
    expect(rent.repeat).toEqual({ kind: 'monthly', day: new Date().getDate() })
    act.addTodo('clean fridge 11:59pm every other week')
    const fridge = useEntities.getState().groups[1]
    expect(fridge.repeat).toEqual({ kind: 'weekly', days: [new Date().getDay()], every: 2, anchor: dateKey(Date.now()) })
    // Within the two weeks made ahead: this week's only.
    expect(useEntities.getState().instants.filter(i => i.seriesId === fridge.id)).toHaveLength(1)
  })

  it('Schedule puts an unscheduled one in time', () => {
    const id = act.addTodo('Call the vet')!
    act.scheduleTodo(id, Date.now() + HOUR)
    expect(stateOf(id)).toBe('scheduled')
  })
})

describe('when its alarm rings', () => {
  it('▶ Start on its card counts from its time: its at is favorited', () => {
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    expect(entities.getInstant(atId)!.favorite).toBe(true)
    expect(entities.nowSpanOf(atId)).toBeDefined()
    expect(stateOf(id)).toBe('counting')
    expect(useAlarms.getState().ringing).toEqual([])
  })

  it('Silence (its alarm answered any other way) starts nothing: it waits', () => {
    const { id, atId, key } = ringingTodo()
    act.dismissAlarm(key)
    expect(entities.getInstant(atId)!.favorite).toBeFalsy()
    expect(stateOf(id)).toBe('waiting')
    expect(useAlarms.getState().ringing).toEqual([])
  })

  it('▶ Start later counts from Now: a ▶ instant, the plan left where it was', () => {
    const { id, atId, key } = ringingTodo('Laundry', 40 * MINUTE)
    act.dismissAlarm(key)
    const planned = entities.getInstant(atId)!.tsEpochMs
    act.startTodo(id)
    const start = instantsOf(id).find(i => i.todo?.role === 'start')!
    expect(start).toMatchObject({ ownName: '▶ Laundry', favorite: true })
    expect(Math.abs(start.tsEpochMs - Date.now())).toBeLessThan(1000)
    expect(entities.getInstant(atId)!.tsEpochMs).toBe(planned)
    expect(stateOf(id)).toBe('counting')
    act.doneTodo(id)
    const done = instantsOf(id).find(i => i.todo?.role === 'done')!
    expect(useEntities.getState().spans).toMatchObject([{ startInstantId: start.id, endInstantId: done.id, endIsNow: false }])
  })

  it('Snooze on its card moves the todo itself 5 minutes on, not a bell added', () => {
    const { id, atId, key } = ringingTodo('Laundry')
    const before = entities.getInstant(atId)!.alarms!.length
    act.snoozeTodo(key)
    const at = entities.getInstant(atId)!
    expect(Math.abs(at.tsEpochMs - (Date.now() + 5 * MINUTE))).toBeLessThan(1000)
    expect(at.alarms!.some(a => a.snoozeOf)).toBe(false)
    expect(at.alarms!.filter(a => !a.answered && a.offsetMs === 0)).toHaveLength(1)
    expect(at.alarms!.length).toBe(before)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(stateOf(id)).toBe('scheduled')
  })

  it('a warning snoozed once its time passed joins the alarm at its time: never a second card', () => {
    const { atId } = ringingTodo('Cook sausage', 20 * SECOND)
    const warnId = entities.addAlarm(atId, { offsetMs: MINUTE })
    act.snoozeAlarmUntil(ringKey(atId, warnId), entities.getInstant(atId)!.tsEpochMs)
    const alarms = entities.getInstant(atId)!.alarms!
    expect(alarms.filter(a => !a.answered)).toHaveLength(1)
    expect(alarms.find(a => a.id === warnId)?.answered).toBe('snoozed')
  })

  it('a Snooze from the Android notification replayed after its time leaves one alarm, also once snoozed again', () => {
    // Snoozed on the notification at 1:18 to 1:23; the app opens at 1:23:05 and replays it before
    // the page rang the alarm (not in its ringing list).
    const { id, atId, key } = ringingTodo('Cook sausage', 5 * MINUTE)
    useAlarms.setState({ ringing: [] })
    act.snoozeElsewhere(key, Date.now() - 5 * SECOND)
    const live = () => entities.getInstant(atId)!.alarms!.filter(a => a.offsetMs === 0 && !a.answered)
    expect(live()).toHaveLength(1)
    // It rings (one card); the card's box moves it 20 minutes on: still one.
    const alarmId = live()[0].id
    useAlarms.setState({ ringing: [{ instantId: atId, alarmId, label: 'Cook sausage', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    act.snoozeTodoTyped(ringKey(atId, alarmId), Date.now() + 20 * MINUTE)
    expect(live()).toHaveLength(1)
    expect(stateOf(id)).toBe('scheduled')
  })

  it('re-arming after a move never brings back a second alarm at its time', () => {
    // Rang and went unanswered; it was moved into the past, so another was added there, which rang too.
    const { atId, key } = ringingTodo('Cook sausage', 5 * MINUTE)
    act.dismissAlarm(key)
    const added = entities.addAlarm(atId)
    useAlarms.setState({ ringing: [{ instantId: atId, alarmId: added, label: 'Cook sausage', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    act.snoozeTodo(ringKey(atId, added))
    expect(entities.getInstant(atId)!.alarms!.filter(a => a.offsetMs === 0 && !a.answered)).toHaveLength(1)
  })

  it('done answers whatever rings or chimed for it: its alarm, a snooze, a chime card', () => {
    const { id, atId, key } = ringingTodo()
    const snoozeId = entities.addAlarm(atId, { offsetMs: -MINUTE })
    const chimeId = entities.addAlarm(atId, { offsetMs: -2 * MINUTE })
    const ringing = useAlarms.getState().ringing
    useAlarms.setState({
      ringing: [...ringing, { ...ringing[0], alarmId: snoozeId }],
      chimes: [{ instantId: atId, alarmId: chimeId, label: 'Feed cats', tsEpochMs: Date.now(), triggeredAt: Date.now() }],
    })
    act.doneTodo(id)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(useAlarms.getState().chimes).toEqual([])
    const alarms = entities.getInstant(atId)!.alarms!
    expect(alarms.find(a => ringKey(atId, a.id) === key)?.answered).toBe('dismissed')
    expect(alarms.find(a => a.id === snoozeId)?.answered).toBe('dismissed')
    expect(stateOf(id)).toBe('done')
  })

  it.each([
    ["Won't do", (id: string) => act.wontDoTodo(id)],
    ['Delete', (id: string) => act.deleteTodo(id)],
  ])('%s answers whatever rings or chimed for it too', (_name, close) => {
    const { id, atId } = ringingTodo()
    const chimeId = entities.addAlarm(atId, { offsetMs: -2 * MINUTE })
    useAlarms.setState({ chimes: [{ instantId: atId, alarmId: chimeId, label: 'Feed cats', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    close(id)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(useAlarms.getState().chimes).toEqual([])
  })

  it("a chime's card goes with Start, Later and the rest", () => {
    const { id, atId, key } = ringingTodo()
    const alarmId = key.split('|')[1]
    useAlarms.setState({ ringing: [], chimes: [{ instantId: atId, alarmId, label: 'Feed cats', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    act.startTodo(id, { fromAlarm: true })
    expect(useAlarms.getState().chimes).toEqual([])
    expect(stateOf(id)).toBe('counting')
  })

  it('a warning before its time only answers the warning', () => {
    const id = act.addTodo('Meeting')!
    act.scheduleTodo(id, Date.now() + 10 * MINUTE)
    const at = atOf(id)!
    const warn = entities.addAlarm(at.id, { offsetMs: 15 * MINUTE })
    useAlarms.setState({ ringing: [{ instantId: at.id, alarmId: warn, label: 'Meeting in 15m', tsEpochMs: at.tsEpochMs, triggeredAt: Date.now() }] })
    act.dismissAlarm(ringKey(at.id, warn))
    expect(entities.getInstant(at.id)!.favorite).toBeFalsy()
    expect(stateOf(id)).toBe('scheduled')
  })

  it('Start now on a warning moves the plan to Now and counts; its alarms still to ring go', () => {
    const id = act.addTodo('Laundry')!
    act.scheduleTodo(id, Date.now() + 10 * MINUTE)
    const at = atOf(id)!
    const warn = entities.addAlarm(at.id, { offsetMs: 15 * MINUTE })
    useAlarms.setState({ ringing: [{ instantId: at.id, alarmId: warn, label: 'Laundry in 15m', tsEpochMs: at.tsEpochMs, triggeredAt: Date.now() }] })
    act.startTodo(id)
    const moved = entities.getInstant(at.id)!
    expect(Math.abs(moved.tsEpochMs - Date.now())).toBeLessThan(1000)
    expect(moved.favorite).toBe(true)
    expect(moved.alarms!.every(a => a.answered)).toBe(true)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(stateOf(id)).toBe('counting')
  })

  it('✓ Done on the lane (the favorite\'s stop) saves the stretch to a ✓ instant and celebrates', () => {
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    const spanId = entities.nowSpanOf(atId)!.id
    act.stopNowSpan(atId)
    const done = instantsOf(id).find(i => i.todo?.role === 'done')!
    expect(done.ownName).toBe('✅ Feed cats')
    expect(entities.getSpan(spanId)).toMatchObject({ startInstantId: atId, endInstantId: done.id, endIsNow: false, label: 'Feed cats' })
    expect(entities.getInstant(atId)!.favorite).toBe(false)
    expect(entities.getTodo(id)).toMatchObject({ status: 'done' })
    expect(useUi.getState().celebrating).toMatchObject({ instantId: done.id, todoId: id })
  })

  it('a tap on a Done box charges it first: done at the pop, dated at the tap; a second tap does nothing', () => {
    vi.useFakeTimers()
    try {
      const { id, atId } = ringingTodo()
      act.startTodo(id, { fromAlarm: true })
      const origin = { x: 10, y: 10, size: 15, radius: 3, color: '#fff', box: true }
      const tapped = Date.now()
      act.completeTodo(id, origin)
      act.completeTodo(id, origin)
      expect(useUi.getState().charging).toMatchObject({ todoId: id, origin })
      expect(entities.getTodo(id)!.status).toBe('open')
      vi.advanceTimersByTime(getTunables().doneChargeMs)
      const dones = instantsOf(id).filter(i => i.todo?.role === 'done')
      expect(dones).toHaveLength(1)
      expect(dones[0].tsEpochMs).toBe(tapped)
      expect(entities.getTodo(id)!.status).toBe('done')
      expect(entities.getInstant(atId)!.favorite).toBe(false)
      expect(useUi.getState().charging).toBeNull()
      expect(useUi.getState().celebrating).toMatchObject({ todoId: id, origin })
    } finally {
      vi.useRealTimers()
    }
  })

  it('a Done without a box (the ringing card) is done at once, its ✓ popping where it was tapped', () => {
    const { id } = ringingTodo()
    const origin = { x: 10, y: 10, size: 30, radius: 0, color: '#fff', box: false }
    act.completeTodo(id, origin)
    expect(entities.getTodo(id)!.status).toBe('done')
    expect(useUi.getState().celebrating).toMatchObject({ todoId: id, origin })
  })

  it('Done from the ringing card: a ✓ at Now, no span, and no count starts', () => {
    const { id, atId } = ringingTodo('Take pills')
    act.doneTodo(id)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(entities.getInstant(atId)!.favorite).toBeFalsy()
    expect(useEntities.getState().spans).toEqual([])
    expect(entities.getTodo(id)!.status).toBe('done')
  })

  it('with no length, its ✓ takes its plan’s place: one instant, at Now, what rang still where it rang (owner 2026-12-14)', () => {
    const { id, atId } = ringingTodo('Take pills')
    const planned = entities.getInstant(atId)!.tsEpochMs
    act.doneTodo(id)
    expect(instantsOf(id).map(i => [i.id, i.todo!.role])).toEqual([[atId, 'done']])
    const done = entities.getInstant(atId)!
    expect(done.tsEpochMs).toBeGreaterThan(planned + 20 * MINUTE)
    expect(done.ownName).toBe('Take pills')
    expect(done.alarms!.map(a => done.tsEpochMs - a.offsetMs)).toEqual([planned])
    expect(entities.getTodo(id)!.plannedTs).toBe(planned)
    // Recorded late: the toast puts it where it was planned.
    expect(useUi.getState().toast?.action?.label).toMatch(/^It was at /)
    useUi.getState().toast!.action!.run()
    expect(entities.getInstant(atId)!.tsEpochMs).toBe(planned)
    expect(entities.getInstant(atId)!.alarms!.map(a => planned - a.offsetMs)).toEqual([planned])
    // Opened again, it is the plan again, where it was planned.
    act.reopenTodo(id)
    expect(entities.getInstant(atId)).toMatchObject({ tsEpochMs: planned, ownName: 'Take pills', todo: { id, role: 'at' } })
    expect(entities.getTodo(id)!.plannedTs).toBeUndefined()
  })

  it('done before its time and opened again, it still rings when it was planned', () => {
    const id = act.addTodo('Take pills')!
    const planned = Math.ceil(Date.now() / MINUTE) * MINUTE + 30 * MINUTE
    act.scheduleTodo(id, planned)
    act.doneTodo(id)
    act.reopenTodo(id)
    const at = instantsOf(id).find(i => i.todo?.role === 'at')!
    expect(at.tsEpochMs).toBe(planned)
    expect((at.alarms ?? []).filter(x => !x.answered).map(x => planned - x.offsetMs)).toEqual([planned])
  })

  it('done straight off the list is one instant with its own name: its chip is the checked box (owner 2026-12-14)', () => {
    const id = act.addTodo('Call mom')!
    act.doneTodo(id)
    const [done] = instantsOf(id)
    expect(done).toMatchObject({ ownName: 'Call mom', todo: { id, role: 'done' } })
    expect(useEntities.getState().spans).toEqual([])
  })

  it('with a length, its plan stays beside the ✓', () => {
    const { id } = ringingTodo('Laundry')
    act.setTodoLength(id, 20 * MINUTE)
    act.doneTodo(id)
    expect(instantsOf(id).map(i => i.todo!.role).sort()).toEqual(['at', 'done'])
    expect(entities.getTodo(id)!.plannedTs).toBeUndefined()
  })

  it('Later moves its at and re-arms its alarm; nothing counts', () => {
    const { id, atId } = ringingTodo('Laundry')
    const later = Date.now() + 3 * HOUR
    act.rescheduleTodo(id, later)
    const at = entities.getInstant(atId)!
    expect(at.tsEpochMs).toBe(later)
    expect(at.favorite).toBeFalsy()
    expect(at.alarms!.filter(a => !a.answered && a.offsetMs === 0)).toHaveLength(1)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(stateOf(id)).toBe('scheduled')
  })

  it('a lap does nothing on a todo (Phase 3 makes it Pause)', () => {
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.lapNowSpan(atId)
    expect(entities.getInstant(atId)!.favorite).toBe(true)
  })
})

describe('not now', () => {
  it('Back to the list deletes an at that never rang', () => {
    const id = act.addTodo('Book appointment')!
    act.scheduleTodo(id, Date.now() + HOUR)
    act.backToList(id)
    expect(instantsOf(id)).toEqual([])
    expect(stateOf(id)).toBe('unscheduled')
  })

  it('Back to the list keeps an at that rang, as was', () => {
    const { id, atId } = ringingTodo()
    act.backToList(id)
    expect(entities.getInstant(atId)!.todo).toEqual({ id, role: 'was' })
    expect(stateOf(id)).toBe('unscheduled')
  })

  it('Unschedule is the bell-slash on a scheduled todo: the same as Back to the list', () => {
    const id = act.addTodo('Dentist')!
    act.scheduleTodo(id, Date.now() + HOUR)
    act.backToList(id)
    expect(atOf(id)).toBeUndefined()
  })

  it("Won't do drops it: counting stops with nothing saved", () => {
    const { id, atId, key } = ringingTodo()
    act.dismissAlarm(key)
    act.wontDoTodo(id)
    expect(entities.getTodo(id)!.status).toBe('dropped')
    expect(entities.getInstant(atId)!.favorite).toBe(false)
    expect(useEntities.getState().spans).toEqual([])
  })

  it('done early, a plan that never rang is let go', () => {
    const id = act.addTodo('Book appointment')!
    act.scheduleTodo(id, Date.now() + HOUR)
    act.doneTodo(id)
    expect(instantsOf(id).map(i => i.todo!.role)).toEqual(['done'])
  })

  it('deleting a todo keeps what happened, its links cleared', () => {
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.stopNowSpan(atId)
    const doneId = instantsOf(id).find(i => i.todo?.role === 'done')!.id
    act.deleteTodo(id)
    expect(entities.getTodo(id)).toBeUndefined()
    expect(entities.getInstant(atId)!.todo).toBeUndefined()
    expect(entities.getInstant(doneId)!.todo).toBeUndefined()
    expect(useEntities.getState().spans).toHaveLength(1)
  })

  it('renaming its at renames the todo', () => {
    const id = act.addTodo('Laundry 11:59pm')!
    act.renameInstant(atOf(id)!.id, 'Fold laundry')
    expect(entities.getTodo(id)!.ownName).toBe('Fold laundry')
  })
})

describe('repeating todos pass', () => {
  it('an open occurrence is passed when the next one arrives, and stops counting', () => {
    const now = Date.now()
    const series = { id: 'g1', kind: 'series' as const, ownName: 'Feed cats', time: '07:00', repeat: { kind: 'interval' as const, every: 1 }, alarms: [0], from: dateKey(now - 2 * DAY), todo: {} }
    useEntities.setState({
      groups: [series],
      instants: [
        { id: 'o1', tsEpochMs: now - 2 * HOUR, ownName: 'Feed cats', seriesId: 'g1', occurrence: dateKey(now - DAY), todo: { id: 't1', role: 'at' }, favorite: true },
        { id: 'o2', tsEpochMs: now - HOUR, ownName: 'Feed cats', seriesId: 'g1', occurrence: dateKey(now), todo: { id: 't2', role: 'at' } },
      ],
      spans: [{ id: 's1', startInstantId: 'o1', endInstantId: '__NOW__', label: '', visible: true, endIsNow: true }],
      todos: [
        { id: 't1', ownName: 'Feed cats', createdAt: 0, status: 'open', order: 0, seriesId: 'g1', occurrence: dateKey(now - DAY) },
        { id: 't2', ownName: 'Feed cats', createdAt: 0, status: 'open', order: 0, seriesId: 'g1', occurrence: dateKey(now) },
      ],
    })
    act.passTodos()
    expect(entities.getTodo('t1')!.status).toBe('passed')
    expect(entities.getTodo('t2')!.status).toBe('open')
    expect(entities.getInstant('o1')!.favorite).toBe(false)
    expect(useEntities.getState().spans).toEqual([])
  })
})

describe('backups', () => {
  it('todos travel in data.todos and come back', () => {
    const id = act.addTodo('laundry 11:59pm 20m')!
    const file = backupText(act.exportBackup())
    const parsed = parseBackup(file)
    expect(parsed.ok && parsed.backup.data?.todos).toMatchObject([{ id, ownName: 'laundry', durationMs: 20 * MINUTE }])
    useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
    if (parsed.ok) act.importBackup(parsed.backup, { settings: false, data: true, mode: 'replace' })
    expect(entities.getTodo(id)).toBeDefined()
    expect(atOf(id)).toBeDefined()
  })
})

describe('making an instant a todo', () => {
  it('an instant ahead becomes its `at`, named for it, with an alarm at its time', () => {
    const iid = entities.createInstant(Date.now() + HOUR, 'Water plants')
    const id = act.makeInstantTodo(iid)!
    expect(entities.getTodo(id)).toMatchObject({ ownName: 'Water plants', status: 'open' })
    expect(entities.getInstant(iid)).toMatchObject({ todo: { id, role: 'at' }, alarms: [{ offsetMs: 0 }] })
    expect(stateOf(id)).toBe('scheduled')
    expect(act.makeInstantTodo(iid)).toBeUndefined()
  })

  it('a past one is waiting, or counting if it is a favorite; no alarm is added', () => {
    const plain = entities.createInstant(Date.now() - HOUR, 'Rice on')
    const fav = entities.createInstant(Date.now() - HOUR, 'Laundry on')
    act.toggleFavorite(fav)
    expect(stateOf(act.makeInstantTodo(plain)!)).toBe('waiting')
    expect(stateOf(act.makeInstantTodo(fav)!)).toBe('counting')
    expect(entities.getInstant(plain)!.alarms).toBeUndefined()
  })

  it('a ringing alarm made a todo: its card\'s ▶ Start then counts it', () => {
    const iid = entities.createInstant(Date.now() - MINUTE, 'Take out trash')
    const alarmId = entities.addAlarm(iid)
    useAlarms.setState({ ringing: [{ instantId: iid, alarmId, label: 'Take out trash', tsEpochMs: Date.now() - MINUTE, triggeredAt: Date.now() }] })
    const id = act.makeInstantTodo(iid)!
    act.startTodo(id, { fromAlarm: true })
    expect(stateOf(id)).toBe('counting')
    expect(useAlarms.getState().ringing).toEqual([])
  })

  it('an unnamed one opens its name box (from the chip); its name becomes the todo name', () => {
    const iid = entities.createInstant(Date.now() + HOUR, '')
    const id = act.makeInstantTodo(iid, { name: true })!
    expect(useView.getState().editingInstantId).toBe(iid)
    act.renameInstant(iid, 'Stretch')
    expect(entities.getTodo(id)!.ownName).toBe('Stretch')
  })

  it("an occurrence makes its series a repeating todo: each occurrence ahead a todo of its own", () => {
    const at = act.setAlarm({ time: '7:00', at: Date.now() + HOUR, repeat: { kind: 'interval', every: 1 }, warnings: [], label: 'Meds' })!
    const first = entities.getInstant(at)!
    act.makeInstantTodo(first.id)
    const series = entities.getGroup(first.seriesId)!
    expect(series.todo).toEqual({})
    const ahead = useEntities.getState().instants.filter(i => i.seriesId === series.id)
    expect(ahead.length).toBeGreaterThan(1)
    expect(ahead.every(i => i.todo?.role === 'at')).toBe(true)
  })

  it('a fixed time (a sunrise, a clock change, a season) never becomes one', () => {
    const season = nextSeasonEvent(Date.now())
    const id = seasonVirtualId(season.kind, season.ts)
    useEntities.setState({ instants: [{ id, tsEpochMs: season.ts, ownName: 'Solstice', favorite: false }] })
    expect(act.makeInstantTodo(id)).toBeUndefined()
  })
})

describe("a scheduled todo's trash", () => {
  it('deletes the schedule, not the todo, and a toast offers to delete the todo too', () => {
    const id = act.addTodo('Laundry')!
    act.scheduleTodo(id, Date.now() + HOUR)
    act.deleteTodoSchedule(id)
    expect(atOf(id)).toBeUndefined()
    expect(stateOf(id)).toBe('unscheduled')
    const toast = useUi.getState().toast!
    expect(toast.text).toBe('Laundry is back on the list')
    toast.action!.run()
    expect(entities.getTodo(id)).toBeUndefined()
  })

  it('one that rang stays as history (`was`)', () => {
    const { id, atId } = ringingTodo()
    act.deleteTodoSchedule(id)
    expect(entities.getInstant(atId)!.todo).toEqual({ id, role: 'was' })
    expect(stateOf(id)).toBe('unscheduled')
  })
})

describe('not a todo (un-todo)', () => {
  it('the instant stays as it was, alarms and all; the record goes', () => {
    const iid = entities.createInstant(Date.now() + HOUR, 'Water plants')
    const id = act.makeInstantTodo(iid)!
    act.untodo(iid)
    expect(entities.getTodo(id)).toBeUndefined()
    const inst = entities.getInstant(iid)!
    expect(inst.todo).toBeUndefined()
    expect(inst).toMatchObject({ ownName: 'Water plants', alarms: [{ offsetMs: 0 }] })
  })

  it('on an occurrence, its series stops being a repeating todo, and its occurrences ahead become plain', () => {
    act.addTodo('feed cats 7a daily')
    const series = useEntities.getState().groups[0]
    const first = useEntities.getState().instants.filter(i => i.seriesId === series.id).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
    act.untodo(first.id)
    expect(entities.getGroup(series.id)!.todo).toBeUndefined()
    expect(useEntities.getState().instants.filter(i => i.seriesId === series.id).some(i => i.todo)).toBe(false)
    expect(todos()).toEqual([])
  })
})

describe('stretches: pause, a hidden lane, opening one again', () => {
  const stretchSpans = (todoId: string) => {
    const mine = new Set(instantsOf(todoId).map(i => i.id))
    return useEntities.getState().spans.filter(sp => mine.has(sp.startInstantId) && mine.has(sp.endInstantId) && !sp.endIsNow)
  }

  it('unfavorited while it counts (its lane hidden), it still counts, and ✓ saves the stretch', () => {
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.setFavorite(atId, false)
    expect(entities.nowSpanOf(atId)).toBeUndefined()
    expect(stateOf(id)).toBe('counting')
    act.doneTodo(id)
    const done = instantsOf(id).find(i => i.todo?.role === 'done')!
    expect(stretchSpans(id)).toMatchObject([{ startInstantId: atId, endInstantId: done.id, label: 'Feed cats' }])
    expect(entities.getTodo(id)!.startedId).toBeUndefined()
  })

  it('⏸ saves the stretch to a ⏸ instant and puts the todo back at the top of the list, paused; ▶ counts a new stretch', () => {
    const other = act.addTodo('Book appointment')!
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.pauseTodo(id)
    const pause = instantsOf(id).find(i => i.todo?.role === 'pause')!
    expect(pause.ownName).toBe('⏸ Feed cats')
    expect(stretchSpans(id)).toMatchObject([{ startInstantId: atId, endInstantId: pause.id }])
    expect(entities.getInstant(atId)!.favorite).toBe(false)
    expect(entities.getTodo(id)).toMatchObject({ status: 'open' })
    expect(stateOf(id)).toBe('paused')
    // Back on the list: its `at` is history, and it comes before the other unscheduled ones.
    expect(entities.getInstant(atId)!.todo).toEqual({ id, role: 'was' })
    expect(entities.getTodo(id)!.order).toBeLessThan(entities.getTodo(other)!.order)
    expect(todoSections(todos() ?? [], instantsByTodo(useEntities.getState().instants), Date.now()).unscheduled.map(r => r.todo.id)).toEqual([id, other])
    expect(useUi.getState().celebrating?.todoId).not.toBe(id)
    act.startTodo(id)
    const start = instantsOf(id).find(i => i.todo?.role === 'start')!
    expect(entities.getTodo(id)!.startedId).toBe(start.id)
    expect(stateOf(id)).toBe('counting')
    act.doneTodo(id)
    expect(stretchSpans(id)).toHaveLength(2)
  })

  it('a tap on its row goes to its latest stretch', () => {
    const { id } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.pauseTodo(id)
    const last = stretchSpans(id)[0]
    act.showTodo(id)
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: last.id })
  })

  it('a tap on its widget row goes to the timeline when it is scheduled, else to its Todos row', () => {
    const later = act.addTodo('Dentist')!
    act.scheduleTodo(later, Date.now() + HOUR)
    act.openTodoFromWidget(later)
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: atOf(later)!.id })
    expect(useUi.getState().foundTodo).toBeNull()
    const loose = act.addTodo('Book appointment')!
    act.openTodoFromWidget(loose)
    expect(useUi.getState()).toMatchObject({ listTab: 'todos', foundTodo: { id: loose } })
  })

  it('Not a todo does nothing once it was worked on (a stretch saved, or counting)', () => {
    const { id, atId } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.untodo(atId)
    expect(entities.getTodo(id)).toBeTruthy()
    act.pauseTodo(id)
    act.untodo(atId)
    expect(entities.getTodo(id)).toBeTruthy()
    expect(entities.getInstant(atId)!.todo?.id).toBe(id)
  })

  it('opened again after ✓, its instant is its todo again (not back on the list)', () => {
    const { id, atId } = ringingTodo()
    act.doneTodo(id)
    act.reopenTodo(id)
    expect(entities.getInstant(atId)!.todo).toEqual({ id, role: 'at' })
    expect(entities.getTodo(id)).toMatchObject({ status: 'open' })
    // Its time has come: it waits under Now (its ✓ stays as history), and ▶ Start goes on.
    expect(stateOf(id)).toBe('waiting')
  })
})

describe('time worked off the timeline (extra time)', () => {
  const spansOf = (todoId: string) => {
    const ids = new Set(instantsOf(todoId).map(i => i.id))
    return useEntities.getState().spans.filter(s => ids.has(s.startInstantId) && ids.has(s.endInstantId))
  }

  it('a done todo takes extra time; it counts in what it took and adds up', () => {
    const { id } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.doneTodo(id)
    act.addTodoExtra(id, 15 * MINUTE)
    act.addTodoExtra(id, 10 * MINUTE)
    expect(entities.getTodo(id)).toMatchObject({ status: 'done', extraMs: 25 * MINUTE })
    act.clearTodoExtra(id)
    expect(entities.getTodo(id)!.extraMs).toBeUndefined()
  })

  it('put on the timeline ending at the cursor: a ▶ and a ⏸ instant and the span between them; the extra time is spent', () => {
    const id = act.addTodo('Taxes')!
    act.doneTodo(id)
    act.addTodoExtra(id, 30 * MINUTE)
    const end = Date.now() - HOUR
    const spanId = act.placeTodoExtra(id, { end })!
    const span = useEntities.getState().spans.find(s => s.id === spanId)!
    const a = entities.getInstant(span.startInstantId)!
    const b = entities.getInstant(span.endInstantId)!
    expect(a).toMatchObject({ tsEpochMs: end - 30 * MINUTE, ownName: '▶ Taxes', todo: { id, role: 'start' } })
    expect(b).toMatchObject({ tsEpochMs: end, ownName: '⏸ Taxes', todo: { id, role: 'pause' } })
    expect(entities.getTodo(id)!.extraMs).toBeUndefined()
    expect(entities.getTodo(id)!.status).toBe('done')
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: spanId })
  })

  it('a todo with stretches gets another one from a typed start; nothing without extra time', () => {
    const { id } = ringingTodo()
    act.startTodo(id, { fromAlarm: true })
    act.doneTodo(id)
    expect(act.placeTodoExtra(id, { start: Date.now() - 3 * HOUR })).toBeNull()
    act.addTodoExtra(id, 20 * MINUTE)
    act.placeTodoExtra(id, { start: Date.now() - 3 * HOUR })
    expect(spansOf(id)).toHaveLength(2)
  })
})

describe('a repeating todo’s next one: on schedule or after done (owner 2026-12-12)', () => {
  beforeEach(atTen)
  afterEach(() => { vi.useRealTimers() })
  /** "Air filter" every 3 days at 11:59pm today, as a repeating todo. */
  function filter() {
    const id = act.addTodo('Air filter 11:59pm')!
    act.repeatInstant(atOf(id)!.id, { kind: 'interval', every: 3 })
    return { id, series: useEntities.getState().groups[0] }
  }
  const openOnes = (seriesId: string) => todos().filter(t => t.seriesId === seriesId && t.status === 'open')

  it('on schedule (the default) plans ahead, done or not', () => {
    const { series } = filter()
    expect(openOnes(series.id).length).toBeGreaterThan(1)
  })

  it('after done keeps one at a time; done, the next comes a repeat after it', () => {
    const { id, series } = filter()
    act.setTodoRepeatAfter(series.id, 'done')
    expect(openOnes(series.id).map(t => t.id)).toEqual([id])
    act.doneTodo(id)
    const [next] = openOnes(series.id)
    expect(next).toBeDefined()
    const nextAt = atOf(next.id)!
    expect(nextAt.occurrence).toBe(dateKey(Date.now() + 3 * DAY))
    expect(nextAt.tsEpochMs).toBe(new Date(nextAt.tsEpochMs).setHours(23, 59, 0, 0))
    expect(openOnes(series.id)).toHaveLength(1)
  })

  it('its ✓ moved (done at 9, recorded later), the next one counts from where it is now', () => {
    const { id, series } = filter()
    act.setTodoRepeatAfter(series.id, 'done')
    const done = act.doneTodo(id)!
    const nextOf = () => atOf(openOnes(series.id)[0].id)!
    expect(nextOf().occurrence).toBe(dateKey(Date.now() + 3 * DAY))
    act.setInstantAt(done, Date.now() - 2 * DAY)
    expect(openOnes(series.id)).toHaveLength(1)
    expect(nextOf().occurrence).toBe(dateKey(Date.now() + DAY))
    expect(entities.getInstant(done)!.seriesEdited).toBeFalsy()
  })

  /** Due tomorrow at noon, every day, counted from done. */
  function dueTomorrow() {
    const id = act.addTodo('Pill')!
    const noon = new Date(Date.now() + DAY).setHours(12, 0, 0, 0)
    act.scheduleTodo(id, noon)
    act.repeatInstant(atOf(id)!.id, { kind: 'interval', every: 1 })
    const series = useEntities.getState().groups[0]
    act.setTodoRepeatAfter(series.id, 'done')
    return { id, series, noon }
  }

  // Won't do skips tomorrow's.
  it.each([['done', 0], ['won’t do', 1]] as const)('due tomorrow, %s today: the next one is made, %i days after it, and stays', (how, days) => {
    const { id, series, noon } = dueTomorrow()
    if (how === 'done') act.doneTodo(id)
    else act.wontDoTodo(id)
    act.syncSeries()
    const open = openOnes(series.id)
    expect(open).toHaveLength(1)
    expect(open[0].id).not.toBe(id)
    expect(atOf(open[0].id)!.tsEpochMs).toBe(new Date(noon).setDate(new Date(noon).getDate() + days))
    // Opened again, only it is open.
    act.reopenTodo(id)
    expect(openOnes(series.id).map(t => t.id)).toEqual([id])
  })

  it('done early twice, its ✓ moved recounts only from the last one', () => {
    const { id, series, noon } = dueTomorrow()
    const first = act.doneTodo(id)!
    vi.setSystemTime(Date.now() + HOUR)
    const second = act.doneTodo(openOnes(series.id)[0].id)!
    const nextAt = () => openOnes(series.id).map(t => atOf(t.id)!.tsEpochMs)
    expect(nextAt()).toEqual([noon])
    act.setInstantAt(first, Date.now() - 2 * DAY)
    expect(nextAt()).toEqual([noon])
    act.setInstantAt(second, Date.now() - DAY)
    expect(nextAt()).toEqual([noon - DAY])
  })

  it('a forecast (past the next one) has no tools, only a way to the next one due', () => {
    const { id, series } = filter()
    act.setTodoRepeatAfter(series.id, 'done')
    const head = atOf(id)!
    const g = useEntities.getState().groups.find(x => x.id === series.id)!
    const [fc] = virtualOccurrences([g], useEntities.getState().instants, Date.now(), head.tsEpochMs + 1, head.tsEpochMs + 10 * DAY)
    expect(fc).toBeDefined()
    expect(act.isProjection(fc)).toBe(true)
    expect(act.forecastHead(fc)?.id).toBe(head.id)
    expect(act.forecastHead(head)).toBeNull()
    act.holdVirtual(fc)
    act.goToForecastHead(fc.id)
    expect(useView.getState().focusedInstantId).toBe(head.id)
  })

  it('won’t do starts the next one too; opened again, the next one goes', () => {
    const { id, series } = filter()
    act.setTodoRepeatAfter(series.id, 'done')
    act.wontDoTodo(id)
    expect(openOnes(series.id)).toHaveLength(1)
    act.reopenTodo(id)
    expect(openOnes(series.id).map(t => t.id)).toEqual([id])
  })

  it('back to on schedule, it plans ahead again', () => {
    const { series } = filter()
    act.setTodoRepeatAfter(series.id, 'done')
    act.setTodoRepeatAfter(series.id, 'schedule')
    act.syncSeries()
    expect(entities.getGroup(series.id)!.todo?.after).toBeUndefined()
    expect(openOnes(series.id).length).toBeGreaterThan(1)
  })
})
