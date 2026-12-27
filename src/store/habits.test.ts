// Habits end to end through the stores (docs/prd_habits.md Sprint 1): tags typed or picked, a
// todo's tag on its ✓, a dropped instant made a todo's Done, Done at, the review, the filter.
import { beforeEach, describe, expect, it } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { useUi } from './ui.ts'
import { useSettings } from './settings.ts'
import { DEFAULT_RING_DEFAULTS } from '../domain/alarmPicker.ts'
import { emojiInNames } from '../domain/habits.ts'
import { backupText, parseBackup } from '../domain/backup.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { HOUR, MINUTE } from '../domain/time.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [] })
  useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS, timelineFilter: [], tagReviewed: [] })
  useUi.setState({ toast: null })
})

const instants = () => useEntities.getState().instants
const tagRec = (tag: string) => useEntities.getState().tags.find(t => t.id === tag)

/** An open todo tagged `tag`, its `at` `ago` ms back. */
function dueTodo(text: string, ago: number) {
  const id = act.addTodo(text)!
  act.scheduleTodo(id, Date.now() + HOUR)
  const at = instants().find(i => i.todo?.id === id && i.todo.role === 'at')!
  entities.setInstantTime(at.id, Date.now() - ago)
  return { id, atId: at.id }
}

describe('a stopwatch tagged as a habit', () => {
  it('drops its default name from the start and the run, so both read as the habit; a name typed stays', () => {
    act.startStopwatch()
    act.stopStopwatch()
    const start = instants().find(i => i.ownName === 'Stopwatch')!
    act.setTag(start.id, '🏋️')
    expect(entities.getInstant(start.id)).toMatchObject({ tag: '🏋️', ownName: '' })
    expect(useEntities.getState().spans.filter(sp => sp.startInstantId === start.id).map(sp => sp.label)).toEqual([''])
    act.resetStopwatch()
    const named = entities.createInstant(Date.now(), 'Leg day')
    act.setTag(named, '🏋️')
    expect(entities.getInstant(named)?.ownName).toBe('Leg day')
  })
  it('tagged while running, the run it saves has no "Stopwatch" name', () => {
    act.startStopwatch()
    const start = instants().find(i => i.ownName === 'Stopwatch')!
    act.setTag(start.id, '🏋️')
    act.lapStopwatch()
    act.stopStopwatch()
    const run = useEntities.getState().spans.find(sp => sp.startInstantId === start.id && !sp.endIsNow && sp.label !== 'Lap 1')
    expect(run?.label).toBe('')
    act.resetStopwatch()
  })
})

describe('tags typed and picked', () => {
  it('a leading emoji typed in a name is its tag, the rest its name', () => {
    const id = entities.createInstant(Date.now(), '')
    act.renameInstant(id, '⚖️ 182.4')
    expect(entities.getInstant(id)).toMatchObject({ tag: '⚖️', ownName: '182.4' })
    expect(tagRec('⚖️')).toBeTruthy()
  })

  it('setTag tags an instant, and undo takes it off', () => {
    const id = entities.createInstant(Date.now(), 'Gym')
    act.setTag(id, '🏋️')
    expect(entities.getInstant(id)?.tag).toBe('🏋️')
    act.undo()
    expect(entities.getInstant(id)?.tag).toBeUndefined()
  })

  it('a todo typed with an emoji is tagged; its ✓ takes the tag', () => {
    const id = act.addTodo('💊 Take meds')!
    expect(entities.getTodo(id)).toMatchObject({ tag: '💊', ownName: 'Take meds' })
    act.doneTodo(id)
    const done = instants().find(i => i.todo?.id === id && i.todo.role === 'done')
    expect(done?.tag).toBe('💊')
  })
})

describe('a dropped instant and a due todo (§2.6)', () => {
  it('logging a habit near its due todo offers to make it the Done', () => {
    const { id } = dueTodo('💊 Take meds', 20 * MINUTE)
    const logged = act.logHabit('💊')
    const toast = useUi.getState().toast
    expect(toast?.action?.label).toBeTruthy()
    toast!.action!.run()
    expect(entities.getTodo(id)?.status).toBe('done')
    expect(entities.getInstant(logged)?.todo).toEqual({ id, role: 'done', own: true })
  })

  it('with no due todo it goes straight to naming it at Now', () => {
    const id = act.logHabit('🏋️')
    expect(useUi.getState().toast).toBeNull()
    expect(instants().filter(i => i.tag === '🏋️')).toHaveLength(1)
    expect(useView.getState().editingInstantId).toBe(id)
    expect(useView.getState().currentSelectedInstantId).toBe(id)
    expect(useView.getState().viewFocusMode).toBe('now')
  })
})

describe('Done then: recorded late, done when it was due', () => {
  it('puts the ✓ at its time, with nothing left to ask', () => {
    const { id } = dueTodo('💊 Take meds', HOUR)
    const due = instants().find(i => i.todo?.id === id && i.todo.role === 'at')!.tsEpochMs
    act.doneThen(id)
    const done = instants().filter(i => i.todo?.id === id)
    expect(entities.getTodo(id)?.status).toBe('done')
    expect(done.map(i => [i.todo?.role, i.tsEpochMs])).toEqual([['done', due]])
    expect(useUi.getState().toast?.action).toBeUndefined()
  })

  it('one that passed since too; never one still ahead', () => {
    const { id } = dueTodo('Stretch', HOUR)
    entities.patchTodo(id, { status: 'passed', closedAt: Date.now() })
    act.doneThen(id)
    expect(entities.getTodo(id)?.status).toBe('done')
    const later = act.addTodo('Later')!
    act.scheduleTodo(later, Date.now() + HOUR)
    act.doneThen(later)
    expect(entities.getTodo(later)?.status).toBe('open')
  })
})

describe('the review (§2.3)', () => {
  it('ticked names get their emoji as the tag; everything shown is marked reviewed; one undo step', () => {
    const a = entities.createInstant(Date.now() - HOUR, '🍕 lunch')
    const b = entities.createInstant(Date.now() - 2 * HOUR, 'Lunch 🍕')
    const rows = emojiInNames(instants(), [], new Set())
    expect(rows.map(r => r.id).sort()).toEqual([a, b].sort())
    const n = act.applyTagReview(rows.map(r => ({ row: r, option: 0, ticked: r.ticked })))
    expect(n).toBe(1)
    expect(entities.getInstant(a)).toMatchObject({ tag: '🍕', ownName: 'lunch' })
    expect(entities.getInstant(b)?.tag).toBeUndefined()
    expect(useSettings.getState().tagReviewed).toEqual(expect.arrayContaining([a, b]))
    expect(emojiInNames(instants(), [], new Set(useSettings.getState().tagReviewed))).toHaveLength(0)
    act.undo()
    expect(entities.getInstant(a)).toMatchObject({ ownName: '🍕 lunch' })
    expect(entities.getInstant(a)?.tag).toBeUndefined()
  })
})

describe('taking a tag off everything', () => {
  it('clears it from instants, todos and the filter', () => {
    const i = entities.createInstant(Date.now(), '')
    act.setTag(i, '☕')
    const t = act.addTodo('☕ Coffee')!
    act.setTimelineFilter(['☕'])
    act.removeTagEverywhere('☕')
    expect(entities.getInstant(i)?.tag).toBeUndefined()
    expect(entities.getTodo(t)?.tag).toBeUndefined()
    expect(tagRec('☕')).toBeUndefined()
    expect(useSettings.getState().timelineFilter).toEqual([])
  })
})

describe('backup', () => {
  it('exports tags and reads them back', () => {
    const i = entities.createInstant(Date.now(), '')
    act.setTag(i, '🧘')
    act.renameTag('🧘', 'Yoga')
    const text = backupText(act.exportBackup())
    const parsed = parseBackup(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.backup.data?.tags).toEqual([expect.objectContaining({ id: '🧘', name: 'Yoga' })])
    expect(parsed.backup.data?.instants.find(x => x.id === i)?.tag).toBe('🧘')
  })
})

describe('a series has one emoji (owner 2026-12-14)', () => {
  it('tagging one occurrence tags the series and every occurrence, past and ahead, with no question', () => {
    const id = entities.createInstant(Date.now() - 3 * 24 * HOUR, 'Walk')
    act.repeatInstant(id, { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    const seriesId = entities.getInstant(id)!.seriesId!
    const occ = () => instants().filter(i => i.seriesId === seriesId)
    expect(occ().some(i => i.tsEpochMs < Date.now())).toBe(true)
    expect(occ().some(i => i.tsEpochMs > Date.now())).toBe(true)
    const ahead = occ().find(i => i.tsEpochMs > Date.now())!
    act.setTag(ahead.id, '🚶')
    expect(occ().every(i => i.tag === '🚶')).toBe(true)
    expect(entities.getGroup(seriesId)?.tag).toBe('🚶')
    expect(useUi.getState().toast).toBeNull()
    act.setTag(id, undefined)
    expect(occ().every(i => i.tag === undefined)).toBe(true)
    expect(entities.getGroup(seriesId)?.tag).toBeUndefined()
    act.undo()
    expect(occ().every(i => i.tag === '🚶')).toBe(true)
  })

  it('a repeating todo: every one of its todos and their ✓s, and the template', () => {
    act.addTodo('stretch 7a daily')
    const first = useEntities.getState().todos.find(t => t.seriesId)!
    act.doneTodo(first.id)
    const seriesId = first.seriesId!
    const others = useEntities.getState().todos.filter(t => t.seriesId === seriesId)
    act.setTodoTag(others[others.length - 1].id, '🧘')
    expect(useEntities.getState().todos.filter(t => t.seriesId === seriesId).every(t => t.tag === '🧘')).toBe(true)
    expect(entities.getGroup(seriesId)?.todo?.tag).toBe('🧘')
    const done = instants().find(i => i.todo?.id === first.id && i.todo.role === 'done')
    expect(done?.tag).toBe('🧘')
    // Its plans show it from their todos; they hold none of their own.
    expect(instants().filter(i => i.todo?.role === 'at' && i.tag)).toHaveLength(0)
  })
})

describe('a tagged instant made a todo', () => {
  it('its emoji goes to its todo (the plan only shows it), and back when it is not a todo', () => {
    const iid = entities.createInstant(Date.now() + HOUR, 'Meds')
    act.setTag(iid, '💊')
    const id = act.makeInstantTodo(iid)!
    expect(entities.getInstant(iid)?.tag).toBeUndefined()
    expect(entities.getTodo(id)?.tag).toBe('💊')
    act.untodo(iid)
    expect(entities.getInstant(iid)?.tag).toBe('💊')
    const again = act.makeInstantTodo(iid)!
    expect(entities.getInstant(act.doneTodo(again)!)?.tag).toBe('💊')
  })
  it('one tagged after counts for the habit the same way', () => {
    const iid = entities.createInstant(Date.now() + HOUR, 'Meds')
    const id = act.makeInstantTodo(iid)!
    act.setTag(iid, '💊')
    expect(entities.getInstant(iid)?.tag).toBeUndefined()
    expect(entities.getTodo(id)?.tag).toBe('💊')
  })
})

describe('a repeat tagged while plain, made a todo after', () => {
  it('its emoji moves to its todos: the ✓ takes it, the plans only show it', () => {
    const first = entities.createInstant(Date.now() + HOUR, 'Meds')
    act.repeatInstant(first, { kind: 'interval', every: 1 })
    act.setTag(first, '💊')
    const id = act.makeInstantTodo(first)!
    const series = useEntities.getState().groups[0]
    expect(series.kind === 'series' && series.todo?.tag).toBe('💊')
    expect(series.kind === 'series' && series.tag).toBeFalsy()
    expect(entities.getTodo(id)?.tag).toBe('💊')
    expect(entities.getInstant(first)?.tag).toBeUndefined()
    const done = act.doneTodo(id)!
    expect(entities.getInstant(done)?.tag).toBe('💊')
  })
})

describe('a tagged todo made to repeat (its schedule’s ⟳)', () => {
  function pills() {
    const id = act.addTodo('💊 Pills')!
    act.scheduleTodo(id, Date.now() + HOUR)
    const at = instants().find(i => i.todo?.id === id && i.todo.role === 'at')!
    act.repeatInstant(at.id, { kind: 'interval', every: 1 })
    const series = useEntities.getState().groups[0]
    return { id, at: at.id, series }
  }
  const plans = (seriesId: string) => instants().filter(i => i.seriesId === seriesId && i.todo?.role === 'at').sort((a, b) => a.tsEpochMs - b.tsEpochMs)

  it('every todo it makes has its emoji', () => {
    const { series } = pills()
    expect(series.kind === 'series' && series.todo?.tag).toBe('💊')
    expect(plans(series.id).length).toBeGreaterThan(3)
    expect(plans(series.id).every(i => entities.getTodo(i.todo!.id)?.tag === '💊')).toBe(true)
  })

  it('‹ › walk its plans, and past the stored ones into the computed ones', () => {
    const { at, series } = pills()
    const list = plans(series.id)
    expect(act.familyNeighbor(entities.getInstant(at)!, 1)?.id).toBe(list[1].id)
    const beyond = act.familyNeighbor(list[list.length - 1], 1)
    expect(beyond?.virtual).toBe(true)
    expect(beyond?.seriesId).toBe(series.id)
    act.stepFamily(list[list.length - 1].id, 1)
    const held = entities.getInstant(beyond!.id)!
    expect(act.familyNeighbor(held, -1)?.id).toBe(list[list.length - 1].id)
    expect(act.familyNeighbor(held, 1)?.virtual).toBe(true)
  })

  it('one made before its emoji was passed on is repaired', () => {
    const { series } = pills()
    if (series.kind !== 'series') throw new Error('not a series')
    useEntities.setState(st => ({
      groups: st.groups.map(g => (g.id === series.id && g.kind === 'series' ? { ...g, todo: {} } : g)),
      todos: st.todos.map((t, k) => (k === 0 ? t : (({ tag: _t, ...r }) => { void _t; return r })(t))),
    }))
    act.syncSeries()
    const fixed = entities.getGroup(series.id)
    expect(fixed?.kind === 'series' && fixed.todo?.tag).toBe('💊')
    expect(plans(series.id).every(i => entities.getTodo(i.todo!.id)?.tag === '💊')).toBe(true)
  })
})

describe('naming a habit', () => {
  it('a new emoji on a repeat takes the repeat’s name; a named habit keeps its own', () => {
    const id = entities.createInstant(Date.now() - 2 * 24 * HOUR, 'Take meds')
    act.repeatInstant(id, { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    act.setTag(id, '💊')
    expect(tagRec('💊')?.name).toBe('Take meds')
    const other = entities.createInstant(Date.now() - 2 * 24 * HOUR, 'Vitamins')
    act.repeatInstant(other, { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    act.setTag(other, '💊')
    expect(tagRec('💊')?.name).toBe('Take meds')
  })

  it('empty leaves it unnamed; spaces leave it blank on purpose, which a repeat doesn’t fill', () => {
    act.renameTag('🧘', 'Yoga')
    act.renameTag('🧘', '')
    expect(tagRec('🧘')?.name).toBeUndefined()
    act.renameTag('🧘', ' ')
    expect(tagRec('🧘')?.name).toBe('')
    const id = entities.createInstant(Date.now() - 2 * 24 * HOUR, 'Stretch')
    act.repeatInstant(id, { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    act.setTag(id, '🧘')
    expect(tagRec('🧘')?.name).toBe('')
  })

  it('a long-press opens its page in the Habits tab', () => {
    act.openHabitPage('🧘')
    expect(useUi.getState()).toMatchObject({ listTab: 'habits', habitOpen: '🧘', tagReviewOpen: false })
  })
})

describe('the Habits tab: new habits, their emoji and their order', () => {
  it('a new habit is a record with nothing tagged, named if a name came with it', () => {
    act.addHabit('🧘', 'Yoga')
    expect(tagRec('🧘')).toMatchObject({ id: '🧘', name: 'Yoga' })
    act.addHabit('🎸')
    expect(tagRec('🎸')?.name).toBeUndefined()
  })

  it('changing the emoji moves its instants, todos, zoom setting and filter along', () => {
    const id = act.addTodo('🏃 Run')!
    act.logHabit('🏃')
    act.renameTag('🏃', 'Run')
    useSettings.setState({ timelineFilter: ['🏃'], groupVisibility: { 'tag:🏃': { label: 1, mark: 2 } } })
    useUi.setState({ habitOpen: '🏃' })
    act.changeHabitEmoji('🏃', '🚴')
    expect(instants().filter(i => i.tag === '🚴')).toHaveLength(1)
    expect(entities.getTodo(id)?.tag).toBe('🚴')
    expect(tagRec('🚴')?.name).toBe('Run')
    expect(tagRec('🏃')).toBeUndefined()
    expect(useSettings.getState().timelineFilter).toEqual(['🚴'])
    expect(useSettings.getState().groupVisibility['tag:🚴']).toEqual({ label: 1, mark: 2 })
    expect(useUi.getState().habitOpen).toBe('🚴')
    act.undo()
    expect(entities.getTodo(id)?.tag).toBe('🏃')
    expect(tagRec('🏃')?.name).toBe('Run')
  })

  it('a dragged habit gives every habit a place; Sort by last used takes them away', () => {
    act.addHabit('💊'); act.addHabit('🏋️'); act.addHabit('⚖️')
    act.moveHabit(['💊', '🏋️', '⚖️'], '⚖️', 0)
    expect(['⚖️', '💊', '🏋️'].map(t => tagRec(t)?.order)).toEqual([0, 1, 2])
    act.clearHabitOrder()
    expect(useEntities.getState().tags.some(t => t.order !== undefined)).toBe(false)
  })
})
