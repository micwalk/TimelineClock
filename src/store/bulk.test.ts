// Move to cursor, and one change to several instants at once, through the stores.
import { beforeEach, describe, expect, it } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useUi } from './ui.ts'
import { useSettings } from './settings.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { HOUR, MINUTE } from '../domain/time.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [] })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS })
  useUi.setState({ toast: null, cursorHidden: false, seriesHint: null })
})

const get = (id: string) => entities.getInstant(id)
const tagRec = (tag: string) => useEntities.getState().tags.find(t => t.id === tag)

describe('Move to cursor', () => {
  const at = Date.now() - 5 * HOUR
  const scene = () => {
    const id = entities.createInstant(at, 'Oven on')
    act.selectInstant(id)
    act.focusCursorAt(at - 40 * MINUTE, false)
    return id
  }

  it('brings the selected instant to the cursor, focused, and says how far; one Undo puts it back', () => {
    const id = scene()
    expect(act.canMoveToCursor(id)).toBe(true)
    expect(act.moveToCursor(id)).toBe(true)
    expect(get(id)?.tsEpochMs).toBe(at - 40 * MINUTE)
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
    expect(useUi.getState().toast?.text).toBe('Oven on: 40m earlier')
    useUi.getState().toast!.action!.run()
    expect(get(id)?.tsEpochMs).toBe(at)
  })

  it('is not offered with the cursor hidden, on Now, or for a clock change', () => {
    const id = scene()
    useUi.setState({ cursorHidden: true })
    expect(act.canMoveToCursor(id)).toBe(false)
    useUi.setState({ cursorHidden: false })
    act.focusNow()
    expect(act.moveToCursor(id)).toBe(false)
    expect(get(id)?.tsEpochMs).toBe(at)
  })

  it('a repeat\'s occurrence moves alone, and Apply to all future is offered', () => {
    const id = entities.createInstant(Date.now() + 2 * HOUR, 'Pills')
    act.repeatInstant(id, { kind: 'interval', every: 1 })
    const before = useEntities.getState().instants.filter(i => i.id !== id).map(i => i.tsEpochMs)
    act.selectInstant(id)
    act.focusCursorAt(get(id)!.tsEpochMs + 30 * MINUTE, false)
    expect(act.moveToCursor(id)).toBe(true)
    expect(get(id)?.seriesEdited).toBe(true)
    expect(useUi.getState().seriesHint).toBe(id)
    expect(useEntities.getState().instants.filter(i => i.id !== id).map(i => i.tsEpochMs)).toEqual(before)
  })
})

describe('several at once', () => {
  const T = Date.now() - 10 * HOUR

  it('an emoji on all of them, naming its habit, is one step to undo', () => {
    const ids = [0, 1, 2].map(k => entities.createInstant(T + k * HOUR, 'gym'))
    expect(act.bulkTag(new Set(ids), '🏋️', { name: 'Gym' })).toBe(3)
    expect(ids.map(id => get(id)?.tag)).toEqual(['🏋️', '🏋️', '🏋️'])
    expect(tagRec('🏋️')?.name).toBe('Gym')
    expect(ids.map(id => get(id)?.ownName)).toEqual(['gym', 'gym', 'gym'])
    act.undo()
    expect(ids.map(id => get(id)?.tag)).toEqual([undefined, undefined, undefined])
    expect(tagRec('🏋️')).toBeUndefined()
  })

  it('never renames a habit that has a name, and offers no due todo', () => {
    entities.putTag({ id: '🏋️', name: 'Lifting', createdAt: 1, usedAt: 1 })
    const todoId = act.addTodo('Lift')!
    act.scheduleTodo(todoId, Date.now() + HOUR)
    act.setTodoTag(todoId, '🏋️')
    useUi.setState({ toast: null })
    const id = entities.createInstant(Date.now(), 'gym')
    act.bulkTag(new Set([id]), '🏋️', { name: 'Gym' })
    expect(tagRec('🏋️')?.name).toBe('Lifting')
    expect(useUi.getState().toast).toBeNull()
  })

  it('one occurrence tags its whole series', () => {
    const id = entities.createInstant(Date.now() + 2 * HOUR, 'Pills')
    act.repeatInstant(id, { kind: 'interval', every: 1 })
    act.bulkTag(new Set([id]), '💊')
    expect(useEntities.getState().instants.length).toBeGreaterThan(1)
    expect(useEntities.getState().instants.every(i => i.tag === '💊')).toBe(true)
  })

  it('moves them to a group, and deletes them with their spans, each one step', () => {
    const a = entities.createInstant(T, 'a')
    const b = entities.createInstant(T + HOUR, 'b')
    const keep = entities.createInstant(T + 2 * HOUR, 'keep')
    entities.createSpan(a, b)
    const g = act.createCollection('Gym')
    act.bulkMoveToGroup(new Set([a, b]), g)
    expect([a, b, keep].map(id => get(id)?.collectionId)).toEqual([g, g, undefined])
    act.selectInstant(a)
    act.bulkDelete(new Set([a, b]))
    expect(useEntities.getState().instants.map(i => i.id)).toEqual([keep])
    expect(useEntities.getState().spans).toEqual([])
    expect(useView.getState().currentSelectedInstantId).toBeNull()
    act.undo()
    expect(useEntities.getState().instants.length).toBe(3)
    expect(useEntities.getState().spans.length).toBe(1)
    act.undo()
    expect(get(a)?.collectionId).toBeUndefined()
  })

  it('adds a unit to names in one step; a repeat\'s choice still says what it did, so its next one stays', () => {
    const first = act.addTodo('💊 Med A')!
    act.scheduleTodo(first, Date.now() + MINUTE)
    act.repeatInstant(useEntities.getState().instants.find(i => i.todo?.id === first)!.id, { kind: 'minutes', every: 240 })
    const seriesId = (useEntities.getState().todos ?? [])[0].seriesId!
    act.setTodoRepeatAfter(seriesId, 'done')
    act.setSeriesGaps(seriesId, [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }])
    act.doneTodo((useEntities.getState().todos ?? []).find(t => t.status === 'open')!.id)
    const done = useEntities.getState().instants.find(i => i.todo?.role === 'done')!
    act.renameInstant(done.id, 'Med A 8')
    const other = entities.createInstant(T, 'Med A 4')
    const next = () => useEntities.getState().instants.filter(i => i.todo?.role === 'at').map(i => i.tsEpochMs)
    const was = next()
    expect(was.length).toBe(1)
    expect(Math.round((was[0] - get(done.id)!.tsEpochMs) / HOUR)).toBe(6)
    expect(act.bulkRename(new Set([done.id, other]), { how: 'end', text: 'mg', numbersOnly: true })).toBe(2)
    expect([done.id, other].map(id => get(id)?.ownName)).toEqual(['Med A 8 mg', 'Med A 4 mg'])
    expect(next()).toEqual(was)
    act.undo()
    expect([done.id, other].map(id => get(id)?.ownName)).toEqual(['Med A 8', 'Med A 4'])
  })

  it('an open todo\'s time deleted puts it back on the list', () => {
    const todoId = act.addTodo('Laundry')!
    act.scheduleTodo(todoId, Date.now() + HOUR)
    const at = useEntities.getState().instants.find(i => i.todo?.id === todoId)!
    act.bulkDelete(new Set([at.id]))
    expect(get(at.id)).toBeUndefined()
    expect(entities.getTodo(todoId)?.status).toBe('open')
  })
})
