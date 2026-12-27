import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({ snaps: [] as string[], inbox: {} as unknown }))
vi.mock('./todoWidgetPlugin.ts', () => ({
  TodoWidget: {
    setSnapshot: vi.fn(async ({ json }: { json: string }) => { fake.snaps.push(json) }),
    drain: vi.fn(async () => { const inbox = fake.inbox; fake.inbox = {}; return { inbox } }),
  },
}))

import { drainTodoWidget, syncTodoWidget } from './todoWidgetSync.ts'
import { handledKeys, reloadHandled } from './handled.ts'
import { useEntities } from '../../store/entities.ts'
import { useUi } from '../../store/ui.ts'

beforeEach(() => {
  fake.snaps = []
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
  useUi.setState({ todoDraft: null, listTab: 'all' as never })
})

describe('todo widgets', () => {
  it('writes the snapshot when the todos change, not again when they did not', async () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }] })
    await syncTodoWidget()
    await syncTodoWidget()
    expect(fake.snaps).toHaveLength(1)
    expect(JSON.parse(fake.snaps[0]).todos).toMatchObject([{ id: 't1', label: 'Laundry', status: 'open' }])
  })

  it('a todo ticked on the widget is done when it was ticked; quick add text goes to the Add box on the Todos tab', async () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }] })
    const tapped = Date.now() - 60_000
    fake.inbox = { dones: [{ id: 't1', at: tapped }], adds: [{ text: 'buy milk then call mom' }, { text: 'feed cats' }] }
    await drainTodoWidget()
    expect(useEntities.getState().todos[0]).toMatchObject({ status: 'done' })
    expect(useEntities.getState().instants.find(i => i.todo?.role === 'done')?.tsEpochMs).toBe(tapped)
    expect(useUi.getState().todoDraft).toBe('buy milk\ncall mom\nfeed cats')
    expect(useUi.getState().listTab).toBe('todos')
  })

  it('an answer given again counts once; killed before it was saved, it counts then', async () => {
    const todos = [{ id: 't1', ownName: 'Laundry', createdAt: 0, status: 'open' as const, order: 0 }]
    useEntities.setState({ todos })
    const done = { id: 't1', at: Date.now() - 60_000, key: `t1@${Date.now()}` }
    const status = () => useEntities.getState().todos![0].status
    fake.inbox = { dones: [done] }
    await drainTodoWidget()
    expect(status()).toBe('done')
    expect(handledKeys()).toContain(done.key)
    // Opened again in the app, the same answer handed over once more changes nothing.
    useEntities.setState({ todos })
    fake.inbox = { dones: [done] }
    await drainTodoWidget()
    expect(status()).toBe('open')
    // The page's storage as it was before: neither the todo done nor the key.
    localStorage.removeItem('timeline.outside.v1')
    reloadHandled()
    fake.inbox = { dones: [done] }
    await drainTodoWidget()
    expect(status()).toBe('done')
  })

  it('one of a repeat the page lost with its last changes is done as its one to do', async () => {
    const act = await import('../../store/actions.ts')
    act.addTodo('Water every 5 min')
    const series = useEntities.getState().groups![0].id
    act.setTodoRepeatAfter(series, 'done')
    const first = useEntities.getState().instants.find(i => i.todo?.role === 'at')!
    fake.inbox = { dones: [{ id: 't_gone', at: Date.now(), series }, { id: 't_other', at: Date.now(), series: 'g_gone' }, { id: 't_plain', at: Date.now() }] }
    await drainTodoWidget()
    expect(useEntities.getState().todos!.find(t => t.id === first.todo!.id)?.status).toBe('done')
    expect(useEntities.getState().todos!.filter(t => t.status === 'open')).toHaveLength(1)
  })

  it('a tap on the next one the app set by itself opens the real one', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9, 0, 30).getTime() })
    try {
      const act = await import('../../store/actions.ts')
      const { useView } = await import('../../store/view.ts')
      act.addTodo('Water every 5 min')
      const series = useEntities.getState().groups![0].id
      act.setTodoRepeatAfter(series, 'done')
      const first = useEntities.getState().instants.find(i => i.todo?.role === 'at')!
      vi.setSystemTime(first.tsEpochMs + 20_000)
      const at = first.tsEpochMs + 5 * 60_000
      fake.inbox = { dones: [{ id: first.todo!.id, at: Date.now() }], open: `next:${series}:${at}` }
      await drainTodoWidget()
      const next = useEntities.getState().instants.find(i => i.todo?.role === 'at')!
      expect(next.tsEpochMs).toBe(at)
      expect(useView.getState().focusedInstantId).toBe(next.id)
    } finally { vi.useRealTimers() }
  })

  it.each(['due', 'done'] as const)('Done on a repeat’s notification counts though its next one had come before the page woke (counted from %s)', async after => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9, 0, 30).getTime() })
    try {
      const act = await import('../../store/actions.ts')
      act.addTodo('Water every 5 min')
      const series = useEntities.getState().groups![0].id
      if (after === 'done') act.setTodoRepeatAfter(series, 'done')
      act.syncSeries()
      const plans = () => useEntities.getState().instants.filter(i => i.todo?.role === 'at').sort((a, b) => a.tsEpochMs - b.tsEpochMs)
      const first = plans()[0]
      // Rang, Done tapped a minute later; the page only wakes after the next one's time.
      const tapped = first.tsEpochMs + 60_000
      vi.setSystemTime(tapped + 5 * 60_000 + 10_000)
      act.passTodos()
      expect(useEntities.getState().todos!.find(t => t.id === first.todo!.id)!.status).toBe(after === 'due' ? 'passed' : 'open')
      fake.inbox = { dones: [{ id: first.todo!.id, at: tapped }] }
      await drainTodoWidget()
      expect(useEntities.getState().todos!.find(t => t.id === first.todo!.id)).toMatchObject({ status: 'done', closedAt: tapped })
      expect(useEntities.getState().instants.filter(i => i.todo?.id === first.todo!.id).map(i => [i.todo!.role, i.tsEpochMs])).toEqual([['done', tapped]])
      // The next one is still its own: five minutes on from when it was due, or from Done.
      expect(plans()[0].tsEpochMs).toBe((after === 'due' ? first.tsEpochMs : tapped) + 5 * 60_000)
    } finally { vi.useRealTimers() }
  })
})
