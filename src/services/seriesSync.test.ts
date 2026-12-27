// The planner running as it does in the app (every series change plans again), under the real actions.
import { beforeEach, describe, expect, it } from 'vitest'
import { useEntities } from '../store/entities.ts'
import { initialViewState, useView } from '../store/view.ts'
import { useQuick } from '../store/quick.ts'
import { useSettings } from '../store/settings.ts'
import { history } from '../store/history.ts'
import * as act from '../store/actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import { IDLE_STOPWATCH } from '../domain/quickCreate.ts'
import type { Repeat } from '../domain/series.ts'
import { clockKey, dateKey } from '../domain/series.ts'
import { HOUR, MINUTE } from '../domain/time.ts'
import { startSeriesSync } from './seriesSync.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  useQuick.setState({ stopwatch: IDLE_STOPWATCH, recentTimers: [], recentAlarms: [] })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS })
  history.clear()
  startSeriesSync()
})

const first = () => Math.ceil((Date.now() + HOUR) / MINUTE) * MINUTE
function repeatingTodo(repeat: Repeat) {
  const at = first()
  act.setAlarm({ time: clockKey(at), at, repeat, from: dateKey(at), warnings: [], label: 'Take meds', todo: {} })
  return useEntities.getState().groups![0].id
}

describe('an emoji on a repeating todo, with the planner running', () => {
  for (const after of ['schedule', 'done'] as const) {
    it(`goes on its series and every one of its todos, and comes off again (next from ${after})`, () => {
      const id = repeatingTodo({ kind: 'interval', every: 1 })
      act.setTodoRepeatAfter(id, after)
      act.setTodoTag(useEntities.getState().todos![0].id, '💊')
      expect(useEntities.getState().groups![0].todo?.tag).toBe('💊')
      expect(useEntities.getState().todos!.every(t => t.tag === '💊')).toBe(true)
      act.setTodoTag(useEntities.getState().todos![0].id, '🧴')
      expect(useEntities.getState().groups![0].todo?.tag).toBe('🧴')
      expect(useEntities.getState().todos!.every(t => t.tag === '🧴')).toBe(true)
      act.setTodoTag(useEntities.getState().todos![0].id, undefined)
      expect(useEntities.getState().groups![0].todo?.tag).toBeUndefined()
      expect(useEntities.getState().todos!.some(t => t.tag)).toBe(false)
    })
  }
})
