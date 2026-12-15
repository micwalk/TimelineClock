import { beforeEach, describe, expect, it } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useSettings } from './settings.ts'
import { useQuick } from './quick.ts'
import { history } from './history.ts'
import * as act from './actions.ts'
import { MINUTE } from '../domain/time.ts'
import { DEFAULT_COLLECTION, sanitizeCollections } from '../domain/collections.ts'
import { LABELS } from '../config/labels.ts'

beforeEach(() => {
  history.clear()
  useEntities.setState({ instants: [], spans: [], groups: [], collections: sanitizeCollections([]), todos: [], tags: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [], chimes: [] })
})

describe('Start over', () => {
  it('deletes all data, keeps Default named as new, and Undo brings it all back', () => {
    act.startTimer(13 * MINUTE)
    const work = act.createCollection('Work')
    act.renameCollection(DEFAULT_COLLECTION, 'Home')
    const before = useEntities.getState()
    expect(before.instants.length).toBe(2)

    act.deleteAllData()
    const s = useEntities.getState()
    expect(s.instants).toEqual([])
    expect(s.spans).toEqual([])
    expect(s.collections).toEqual([{ id: DEFAULT_COLLECTION, label: LABELS.defaultGroup }])

    act.undo()
    const back = useEntities.getState()
    expect(back.instants.map(i => i.id).sort()).toEqual(before.instants.map(i => i.id).sort())
    expect(back.spans.length).toBe(before.spans.length)
    expect(back.collections.find(c => c.id === work)?.label).toBe('Work')
    expect(back.collections.find(c => c.id === DEFAULT_COLLECTION)?.label).toBe('Home')
  })

  it('deletes every alarm and keeps the instants; Undo puts them back', () => {
    act.startTimer(13 * MINUTE)
    const end = useEntities.getState().instants.find(i => i.alarms?.length)!
    expect(end).toBeTruthy()
    act.deleteAllAlarms()
    expect(useEntities.getState().instants.length).toBe(2)
    expect(useEntities.getState().instants.some(i => i.alarms?.length)).toBe(false)
    act.undo()
    expect(entities.getInstant(end.id)?.alarms?.length).toBe(1)
  })

  it('resets settings to a new install’s, leaving the data', () => {
    act.startTimer(13 * MINUTE)
    useSettings.setState({ glow: 1.7, tunables: { chipRowsMax: 2 }, dstShifts: false })
    useAlarms.setState({ autoDismissMs: 9 * MINUTE, unattended: 'snooze' })
    expect(useQuick.getState().recentTimers.length).toBeGreaterThan(0)
    act.resetSettings()
    expect(useSettings.getState()).toMatchObject({ glow: 1, tunables: {}, dstShifts: true })
    expect(useAlarms.getState()).toMatchObject({ autoDismissMs: 5 * MINUTE, unattended: 'dismiss' })
    expect(useQuick.getState().recentTimers).toEqual([])
    expect(useEntities.getState().instants.length).toBe(2)
  })
})
