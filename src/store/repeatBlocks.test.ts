import { beforeEach, describe, expect, it } from 'vitest'
import * as act from './actions.ts'
import { entities, useEntities } from './entities.ts'
import { DAY, HOUR } from '../domain/time.ts'
import { blocksBetween } from '../domain/repeatBlocks.ts'
import { dateKey } from '../domain/series.ts'
import { WORK_COLOR } from '../domain/workSky.ts'

const series = () => useEntities.getState().groups
const now = Date.now()
const blocks = () => blocksBetween(series(), now, now + 14 * DAY)

beforeEach(() => useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] }))

describe('repeating blocks', () => {
  it('Add work: Mon–Fri 9–5 on 💼, which colours the sky, as one undo step, and no instants', () => {
    act.addWorkWeek()
    expect(series()[0]).toMatchObject({ label: 'Work', time: '09:00', durationMs: 8 * HOUR, tag: '💼', repeat: { kind: 'weekly', days: [1, 2, 3, 4, 5] } })
    expect(useEntities.getState().tags[0]).toMatchObject({ id: '💼', kind: 'tag', sky: WORK_COLOR })
    act.syncSeries()
    expect(useEntities.getState().instants).toEqual([])
    act.undo()
    expect(series()).toEqual([])
    expect(useEntities.getState().tags).toEqual([])
  })

  it('takes a day off, puts it back, and undoes either', () => {
    const id = act.addWorkWeek()
    const { date } = blocks()[2]
    act.setBlockOff(id, date, true)
    expect(blocks().find(b => b.date === date)?.off).toBe(true)
    act.undo()
    expect(blocks().find(b => b.date === date)?.off).toBeUndefined()
    act.redo()
    act.setBlockOff(id, date, false)
    expect(blocks().some(b => b.off)).toBe(false)
    expect('skips' in series()[0]).toBe(false)
  })

  it('this and later ends it the day before; from its first day it goes', () => {
    const id = act.addWorkWeek()
    const days = blocks()
    act.endBlocksFrom(id, days[3].date)
    expect(blocks().map(b => b.date)).toEqual(days.slice(0, 3).map(b => b.date))
    act.endBlocksFrom(id, series()[0].from)
    expect(series()).toEqual([])
  })

  it('from today on, days before keep their hours', () => {
    const id = act.addWorkWeek()
    const next = act.updateBlocks(id, { time: '08:00' }, true)
    expect(next).not.toBe(id)
    expect(series().find(s => s.id === id)?.time).toBe('09:00')
    expect(series().find(s => s.id === next)).toMatchObject({ time: '08:00', durationMs: 8 * HOUR, from: dateKey(now), tag: '💼' })
    // Again, on the same day: the new part changes in place.
    expect(act.updateBlocks(next, { time: '07:00' }, true)).toBe(next)
    expect(series()).toHaveLength(2)
  })

  it('⟳ on a span: it becomes the block, its plain ends gone; one with an alarm stays', () => {
    const start = new Date(2026, 2, 2, 9).getTime()
    const a = entities.createInstant(start, 'Work')
    const b = entities.createInstant(start + 8 * HOUR, '')
    entities.setInstantTag(a, '💼')
    entities.addAlarm(b)
    const span = entities.createSpan(a, b, '', { visible: true })
    expect(act.canRepeatSpan(span)).toBe(true)
    act.repeatSpan(span, { kind: 'weekly', days: [1, 2, 3, 4, 5] })
    expect(series()[0]).toMatchObject({ label: 'Work', time: '09:00', durationMs: 8 * HOUR, tag: '💼', from: '2026-03-02', alarms: [] })
    expect(useEntities.getState().spans).toEqual([])
    expect(useEntities.getState().tags.find(t => t.id === '💼')?.sky).toBe(WORK_COLOR)
    expect(useEntities.getState().instants.map(i => i.id)).toEqual([b])
    act.undo()
    expect(series()).toEqual([])
    expect(useEntities.getState().spans).toHaveLength(1)
    expect(useEntities.getState().instants).toHaveLength(2)
  })

  it('the colour is the emoji’s, and comes off again', () => {
    act.addWorkWeek()
    act.setTagSky('💼', '#7d55b0')
    expect(useEntities.getState().tags[0].sky).toBe('#7d55b0')
    act.setTagSky('💼', null)
    expect('sky' in useEntities.getState().tags[0]).toBe(false)
  })
})
