// Undo and redo through the real actions (store/history, domain/history).
import { beforeEach, describe, expect, it } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useUi } from './ui.ts'
import { useQuick } from './quick.ts'
import { useSettings } from './settings.ts'
import { HISTORY_LIMIT, history, useHistory } from './history.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { ringKey } from '../domain/alarms.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import { IDLE_STOPWATCH } from '../domain/quickCreate.ts'
import { EVERY_DAY } from '../domain/series.ts'
import { HOUR, MINUTE } from '../domain/time.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [], chimes: [] })
  useQuick.setState({ stopwatch: IDLE_STOPWATCH, recentTimers: [] })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS, stopwatchKeepStart: true })
  history.clear()
})

const instants = () => useEntities.getState().instants
const spans = () => useEntities.getState().spans
const todos = () => useEntities.getState().todos

describe('undo and redo', () => {
  it('a note (#36) is one step; empty clears it, and undo brings it back', () => {
    const id = act.dropInstant()
    act.setInstantNote(id, '  oven 425\nhttps://example.com  ')
    expect(entities.getInstant(id)?.note).toBe('oven 425\nhttps://example.com')
    expect(useHistory.getState().undo).toBe('Note')
    act.setInstantNote(id, '   ')
    expect(entities.getInstant(id)?.note).toBeUndefined()
    act.undo()
    expect(entities.getInstant(id)?.note).toBe('oven 425\nhttps://example.com')
    act.undo()
    expect(entities.getInstant(id)?.note).toBeUndefined()
  })

  it('takes back a dropped instant and brings the same one back', () => {
    const id = act.dropInstant()
    expect(useHistory.getState()).toEqual({ undo: 'New instant', redo: null })
    act.undo()
    expect(instants()).toEqual([])
    expect(useHistory.getState()).toEqual({ undo: null, redo: 'New instant' })
    expect(useUi.getState().toast?.text).toBe('Undone: New instant')
    act.redo()
    expect(instants().map(i => i.id)).toEqual([id])
    expect(useUi.getState().toast?.text).toBe('Redone: New instant')
  })

  it('an operation is one command, whatever it calls: a timer’s two instants and spans go in one undo', () => {
    act.startTimer(13 * MINUTE)
    expect(instants()).toHaveLength(2)
    expect(spans()).toHaveLength(2)
    expect(history.depth().undo).toBe(1)
    act.undo()
    expect(instants()).toEqual([])
    expect(spans()).toEqual([])
  })

  it('keeps at least 50 operations (HISTORY_LIMIT), the oldest dropped beyond it', () => {
    expect(HISTORY_LIMIT).toBeGreaterThanOrEqual(50)
    for (let k = 0; k < HISTORY_LIMIT + 5; k++) act.dropInstant()
    expect(history.depth().undo).toBe(HISTORY_LIMIT)
    for (let k = 0; k < HISTORY_LIMIT; k++) act.undo()
    expect(instants()).toHaveLength(5)
    act.undo()
    expect(instants()).toHaveLength(5)
  })

  it('a new operation forgets what could be redone', () => {
    act.dropInstant()
    act.undo()
    act.dropInstant()
    expect(useHistory.getState().redo).toBeNull()
  })

  it('renames, deletes (with its spans) and favorites come back', () => {
    const a = entities.createInstant(Date.now() - HOUR, 'Rice')
    const b = entities.createInstant(Date.now(), 'Done')
    const sp = entities.createSpan(a, b, 'Simmer', { visible: true })
    act.renameInstant(a, 'Pasta')
    act.toggleFavorite(a)
    act.deleteInstant(a)
    expect(entities.getInstant(a)).toBeUndefined()
    expect(entities.getSpan(sp)).toBeUndefined()
    act.undo()
    expect(entities.getInstant(a)).toMatchObject({ ownName: 'Pasta', favorite: true })
    expect(entities.getSpan(sp)).toMatchObject({ label: 'Simmer' })
    expect(entities.nowSpanOf(a)).toBeDefined()
    act.undo()
    expect(entities.getInstant(a)?.favorite).toBe(false)
    expect(entities.nowSpanOf(a)).toBeUndefined()
    act.undo()
    expect(entities.getInstant(a)?.ownName).toBe('Rice')
  })

  it('lets go of a selection on what an undo takes away', () => {
    const id = act.dropAndName(Date.now())
    expect(useView.getState()).toMatchObject({ currentSelectedInstantId: id, editingInstantId: id })
    act.undo()
    expect(useView.getState()).toMatchObject({ currentSelectedInstantId: null, editingInstantId: null })
  })

  it('setting alarms is undoable: added, moved, sound, cancelled', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Dentist')
    const alarmId = act.addAlarm(id)!
    act.setAlarmOffset(id, alarmId, 10 * MINUTE)
    act.setAlarmSound(id, alarmId, 'chime')
    act.cancelAlarms(id)
    expect(entities.getInstant(id)?.alarms).toBeUndefined()
    act.undo()
    expect(entities.getInstant(id)?.alarms).toEqual([{ id: alarmId, offsetMs: 10 * MINUTE, sound: 'chime' }])
    act.undo()
    act.undo()
    expect(entities.getInstant(id)?.alarms).toEqual([{ id: alarmId, offsetMs: 0 }])
    act.undo()
    expect(entities.getInstant(id)?.alarms).toBeUndefined()
  })

  it('dismissing and snoozing are not undoable, and undo never makes an alarm that rang ring again', () => {
    const id = entities.createInstant(Date.now() - MINUTE, 'Tea')
    const alarmId = entities.addAlarm(id)
    useAlarms.setState({ ringing: [{ instantId: id, alarmId, label: 'Tea', tsEpochMs: Date.now() - MINUTE, triggeredAt: Date.now() }] })
    act.snoozeAlarm(ringKey(id, alarmId))
    expect(history.depth().undo).toBe(0)
    // Deleting it dismisses what rings; brought back, what rang stays answered.
    act.deleteInstant(id)
    act.undo()
    const back = entities.getInstant(id)!
    expect(back.alarms?.find(a => a.id === alarmId)?.answered).toBe('snoozed')
    act.dismissAlarm(ringKey(id, back.alarms![1].id))
    expect(history.depth().undo).toBe(0)
  })

  it('undoing a delete of a ringing alarm brings it back answered, and nothing rings', () => {
    const id = entities.createInstant(Date.now() - MINUTE, 'Tea')
    const alarmId = entities.addAlarm(id)
    useAlarms.setState({ ringing: [{ instantId: id, alarmId, label: 'Tea', tsEpochMs: Date.now() - MINUTE, triggeredAt: Date.now() }] })
    act.deleteInstant(id)
    expect(useAlarms.getState().ringing).toEqual([])
    act.undo()
    expect(entities.getInstant(id)?.alarms).toEqual([{ id: alarmId, offsetMs: 0, answered: 'dismissed' }])
  })

  it('a strip’s handle dragged through many values is one undo', () => {
    const id = entities.createInstant(Date.now(), 'Rice')
    act.setInstantVisibility(id, { label: 'day', mark: 'week' })
    act.setInstantVisibility(id, { label: '3d', mark: 'week' })
    act.setInstantVisibility(id, { label: 'week', mark: 'month' })
    expect(history.depth().undo).toBe(1)
    act.undo()
    expect(entities.getInstant(id)?.visibility).toBeUndefined()
  })

  it('the stopwatch comes back with its marks', () => {
    act.startStopwatch()
    const running = useQuick.getState().stopwatch
    act.lapStopwatch()
    act.undo()
    expect(useQuick.getState().stopwatch).toEqual(running)
    act.undo()
    expect(useQuick.getState().stopwatch).toEqual(IDLE_STOPWATCH)
    expect(instants()).toEqual([])
    act.redo()
    expect(useQuick.getState().stopwatch).toEqual(running)
  })

  it('a repeating alarm goes with its occurrences', () => {
    act.setAlarm({ time: '07:30', at: Date.now() + HOUR, repeat: { kind: 'weekly', days: EVERY_DAY }, warnings: [], label: 'Wake up' })
    expect(useEntities.getState().groups).toHaveLength(1)
    expect(instants().length).toBeGreaterThan(5)
    act.undo()
    expect(useEntities.getState().groups).toEqual([])
    expect(instants()).toEqual([])
  })

  it('a repeat’s Time in zone comes back, its occurrences with it', () => {
    act.setAlarm({ time: '07:30', at: Date.now() + HOUR, repeat: { kind: 'weekly', days: EVERY_DAY }, warnings: [], label: 'Wake up', zone: 'America/Los_Angeles' })
    const id = useEntities.getState().groups[0].id
    const times = () => instants().map(i => i.tsEpochMs).sort()
    const before = times()
    act.setSeriesZone(id, 'Asia/Tokyo')
    expect(useHistory.getState().undo).toBe('Repeat time zone')
    expect(times()).not.toEqual(before)
    act.undo()
    expect(useEntities.getState().groups[0]).toMatchObject({ zone: 'America/Los_Angeles' })
    expect(times()).toEqual(before)
  })
})

describe('undo and todos', () => {
  it('a todo made, done and made a plain instant again: each step comes back', () => {
    const id = act.addTodo('Laundry 3h')!
    expect(todos()).toHaveLength(1)
    act.doneTodo(id)
    expect(entities.getTodo(id)?.status).toBe('done')
    const done = instants().find(i => i.todo?.role === 'done')
    expect(done).toBeDefined()
    act.undo()
    expect(entities.getTodo(id)?.status).toBe('open')
    expect(instants().some(i => i.todo?.role === 'done')).toBe(false)
    act.redo()
    expect(entities.getTodo(id)?.status).toBe('done')
    act.undo()
    act.undo()
    expect(todos()).toEqual([])
  })

  it('promoting an instant to a todo and demoting it again', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Call mum')
    const todoId = act.makeInstantTodo(id)!
    expect(entities.getInstant(id)?.todo).toEqual({ id: todoId, role: 'at' })
    act.untodo(id)
    expect(entities.getTodo(todoId)).toBeUndefined()
    act.undo()
    expect(entities.getTodo(todoId)).toBeDefined()
    expect(entities.getInstant(id)?.todo).toEqual({ id: todoId, role: 'at' })
    act.undo()
    expect(entities.getTodo(todoId)).toBeUndefined()
    expect(entities.getInstant(id)?.todo).toBeUndefined()
    expect(entities.getInstant(id)?.alarms).toBeUndefined()
  })

  it('a todo snoozed from its card is an answer, not an undoable move', () => {
    const id = act.addTodo('Feed cats')!
    act.scheduleTodo(id, Date.now() + HOUR)
    history.clear()
    const at = instants().find(i => i.todo?.role === 'at')!
    entities.setInstantTime(at.id, Date.now() - MINUTE)
    const alarmId = entities.getInstant(at.id)!.alarms![0].id
    useAlarms.setState({ ringing: [{ instantId: at.id, alarmId, label: 'Feed cats', tsEpochMs: Date.now() - MINUTE, triggeredAt: Date.now() }] })
    act.snoozeTodo(ringKey(at.id, alarmId))
    expect(history.depth().undo).toBe(0)
  })
})
