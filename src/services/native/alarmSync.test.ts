import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstantRecord, SpanRecord } from '../../domain/entities.ts'
import type { NativeAlarm } from '../../domain/nativeNotifications.ts'
import type { TodoRecord } from '../../domain/todos.ts'
import { MINUTE } from '../../domain/time.ts'
import type { InstantOpts } from '../../test/fixtures.ts'
import { instantFields } from '../../test/fixtures.ts'

// A fake Alarms plugin: the last sync, waiting answers, and the permission.
const fake = vi.hoisted(() => ({
  permission: 'granted' as string,
  synced: null as null | { alarms: NativeAlarm[]; ringMs: number; unattended: string; snoozeMinutes: number },
  actions: [] as unknown[],
  requested: 0,
  inbox: {} as unknown,
}))

vi.mock('./todoWidgetPlugin.ts', () => ({
  TodoWidget: { setSnapshot: vi.fn(async () => {}), drain: vi.fn(async () => { const inbox = fake.inbox; fake.inbox = {}; return { inbox } }) },
}))

const status = { notifications: true, alarmChannel: true, exactAlarms: true }

vi.mock('./alarmsPlugin.ts', () => ({
  Alarms: {
    checkPermissions: vi.fn(async () => ({ notifications: fake.permission })),
    requestPermissions: vi.fn(async () => { fake.requested++; return { notifications: fake.permission } }),
    getStatus: vi.fn(async () => ({ ...status, notifications: fake.permission === 'granted' })),
    takeActions: vi.fn(async () => { const actions = fake.actions; fake.actions = []; return { actions } }),
    sync: vi.fn(async (opts: NonNullable<typeof fake.synced>) => { fake.synced = opts; return status }),
  },
}))

const now = Date.now()
const inst = (id: string, offsetMs: number, opts: InstantOpts = {}): InstantRecord =>
  ({ id, tsEpochMs: now + offsetMs, ownName: id, ...instantFields(id, opts) })
const span = (id: string, a: string, b: string, label = ''): SpanRecord =>
  ({ id, startInstantId: a, endInstantId: b, label, visible: true, endIsNow: false })

// Fresh module state for each test.
async function load(instants: InstantRecord[], spans: SpanRecord[] = [], todos: TodoRecord[] = []) {
  vi.resetModules()
  const { useEntities, entities } = await import('../../store/entities.ts')
  useEntities.setState({ instants, spans, todos })
  const { useAlarms } = await import('../../store/alarms.ts')
  useAlarms.setState({ ringing: [], autoDismissMs: 5 * MINUTE, unattended: 'dismiss' })
  const { useShell } = await import('../../store/shell.ts')
  const { syncAlarms } = await import('./alarmSync.ts')
  return { useEntities, entities, useShell, syncAlarms }
}

beforeEach(() => {
  fake.permission = 'granted'
  fake.synced = null
  fake.actions = []
  fake.requested = 0
  fake.inbox = {}
})

describe('the app opened again, an alarm of its answered meanwhile on its notification', () => {
  const win = window as Window & { Capacitor?: unknown }
  const setUp = async (action: Record<string, unknown>) => {
    const tea = inst('tea', -7 * MINUTE, { alarm: true })
    const m = await load([tea])
    const { useAlarms } = await import('../../store/alarms.ts')
    const { startAlarmScheduler } = await import('../AlarmScheduler.ts')
    const alarm = tea.alarms![0]
    // It was ringing in the app as that closed, longer ago than alarms ring for.
    useAlarms.setState({ ringing: [{ instantId: 'tea', alarmId: alarm.id, label: 'tea', tsEpochMs: tea.tsEpochMs, triggeredAt: tea.tsEpochMs }] })
    win.Capacitor = { isNativePlatform: () => true }
    startAlarmScheduler()
    fake.actions = [{ instantId: `tea|${alarm.id}`, t: now - 6 * MINUTE, ...action }]
    const ringingBefore = useAlarms.getState().ringing.length
    await m.syncAlarms()
    return { ...m, useAlarms, ringingBefore, alarms: () => m.entities.getInstant('tea')!.alarms! }
  }
  afterEach(() => { delete win.Capacitor })

  it('snoozed: the snooze holds, and still rings', async () => {
    const { alarms } = await setUp({ type: 'snooze', at: now + 20 * MINUTE })
    expect(alarms().map(a => a.answered)).toEqual(['snoozed', undefined])
    expect(fake.synced?.alarms.map(a => a.at)).toEqual([now + 20 * MINUTE])
  })
  it('nothing is given up on, or rings, until the answers are read; then what nobody answered is', async () => {
    const { useAlarms, ringingBefore, alarms } = await setUp({ type: 'nothing' })
    expect(ringingBefore).toBe(1)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(alarms().map(a => a.answered)).toEqual(['dismissed'])
  })
})

describe('syncAlarms', () => {
  it('hands the native side the alarms and the ring settings, and records what Android allows', async () => {
    const { syncAlarms, useShell } = await load([inst('tea', 5 * MINUTE, { alarm: true }), inst('plain', 5 * MINUTE)])
    await syncAlarms()
    expect(fake.synced).toMatchObject({ ringMs: 5 * MINUTE, unattended: 'dismiss', snoozeMinutes: 5 })
    expect(fake.synced?.alarms.map(a => a.instantId)).toEqual(['tea'])
    expect(useShell.getState().status).toEqual(status)
  })

  it('never asks for permission, and syncs nothing without it', async () => {
    fake.permission = 'prompt'
    const { syncAlarms, useShell } = await load([inst('tea', 5 * MINUTE, { alarm: true })])
    await syncAlarms()
    expect(fake.requested).toBe(0)
    expect(fake.synced).toBeNull()
    expect(useShell.getState().status?.notifications).toBe(false)
  })

  it('replays a Dismiss from the notification before syncing, and a timer’s end stops being a favorite', async () => {
    fake.actions = [{ type: 'dismiss', instantId: 'end', t: now }]
    const { syncAlarms, entities } = await load(
      [inst('start', -2 * MINUTE), inst('end', -MINUTE, { alarm: true, favorite: true })],
      [span('timer', 'start', 'end', '1m timer'), { id: 'endNow', startInstantId: 'end', endInstantId: '__NOW__', label: '', visible: true, endIsNow: true }],
    )
    await syncAlarms()
    // Answered: kept as history, never rings again.
    expect(entities.getInstant('end')).toMatchObject({ alarms: [{ offsetMs: 0, answered: 'dismissed' }], favorite: false })
    expect(entities.getSpan('endNow')).toBeUndefined()
    expect(fake.synced?.alarms).toEqual([])
  })

  it('replays a Snooze at the time the notification chose', async () => {
    const at = now + 4 * MINUTE
    fake.actions = [{ type: 'snooze', instantId: 'wake', at }]
    const { syncAlarms, useEntities } = await load([inst('wake', -MINUTE, { alarm: true, ownName: 'Wake up' })])
    await syncAlarms()
    // The snooze is another alarm on the same instant, after it (no new instant).
    const { instants } = useEntities.getState()
    expect(instants).toHaveLength(1)
    const [first, snoozed] = instants[0].alarms!
    expect(first.answered).toBe('snoozed')
    expect(snoozed).toMatchObject({ offsetMs: instants[0].tsEpochMs - at, snoozeOf: first.id })
    expect(snoozed.answered).toBeUndefined()
    expect(fake.synced?.alarms.map(a => a.instantId)).toEqual([`wake|${snoozed.id}`])
  })

  it('a Snooze on a todo’s alarm at its time moves the todo, as the card’s Snooze does', async () => {
    const at = now + 4 * MINUTE + 300
    const todo: TodoRecord = { id: 't1', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }
    fake.actions = [{ type: 'snooze', instantId: 'laundry', at }, { type: 'dismiss', instantId: 'laundry' }]
    const { syncAlarms, useEntities } = await load([inst('laundry', -MINUTE, { alarm: true, ownName: 'Laundry', todo: { id: 't1', role: 'at' } })], [], [todo])
    await syncAlarms()
    // No bell added: the todo's `at` moved (to the whole second), its alarm rings there.
    const { instants } = useEntities.getState()
    expect(instants).toHaveLength(1)
    expect(instants[0].tsEpochMs).toBe(Math.round(at / 1000) * 1000)
    expect(instants[0].alarms).toHaveLength(1)
    expect(instants[0].alarms![0].snoozeOf).toBeUndefined()
    // The later Dismiss (named by the first key) answers the alarm that rings next.
    expect(instants[0].alarms![0].answered).toBe('dismissed')
  })

  it('a Snooze on a todo’s warning stays a reminder', async () => {
    const todo: TodoRecord = { id: 't1', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }
    fake.actions = [{ type: 'snooze', instantId: 'laundry|w', at: now + 4 * MINUTE }]
    const { syncAlarms, useEntities } = await load([inst('laundry', 9 * MINUTE, { ownName: 'Laundry', todo: { id: 't1', role: 'at' }, alarms: [{ id: 'w', offsetMs: 10 * MINUTE }] })], [], [todo])
    await syncAlarms()
    const [laundry] = useEntities.getState().instants
    expect(laundry.tsEpochMs).toBe(now + 9 * MINUTE)
    expect(laundry.alarms!.map(a => a.answered ?? a.snoozeOf)).toEqual(['snoozed', 'w'])
  })

  describe('a todo’s chime, answered from its notification after it counted as answered', () => {
    const todo: TodoRecord = { id: 't1', ownName: 'Water', createdAt: 0, status: 'open', order: 0 }
    const water = (alarms: InstantRecord['alarms']) => [inst('water', -MINUTE, { ownName: 'Water', todo: { id: 't1', role: 'at' }, alarms })]
    const chimedOne = { id: 'c', offsetMs: 0, sound: 'chime' as const, answered: 'chimed' as const }

    it('Snooze moves the todo, whether the page heard the chime before or with it', async () => {
      const at = Math.round((now + 4 * MINUTE) / 1000) * 1000
      for (const heard of [true, false]) {
        fake.actions = [...(heard ? [] : [{ type: 'chime', instantId: 'water|c' }]), { type: 'snooze', instantId: 'water|c', at }]
        const { syncAlarms, entities } = await load(water([heard ? chimedOne : { id: 'c', offsetMs: 0, sound: 'chime' }]), [], [todo])
        await syncAlarms()
        expect(entities.getInstant('water')).toMatchObject({ tsEpochMs: at, alarms: [{ id: 'c', offsetMs: 0 }] })
        expect(fake.synced?.alarms.map(a => [a.instantId, a.at])).toEqual([['water|c', at]])
      }
    })

    it('Dismiss lets go of the one that would chime again by itself, and only that one', async () => {
      const again = { id: 'c2', offsetMs: -14 * MINUTE, sound: 'chime' as const, snoozeOf: 'c' }
      const later = { id: 'l', offsetMs: -30 * MINUTE }
      const first = await load(water([chimedOne, again, later]), [], [todo])
      await first.syncAlarms()
      // The app knows which one it rings again for, so it can let it go with the page asleep.
      expect(fake.synced?.alarms.map(a => [a.instantId, a.againOf])).toEqual([['water|c2', 'water|c'], ['water|l', undefined]])
      fake.actions = [{ type: 'dismiss', instantId: 'water|c' }]
      await first.syncAlarms()
      expect(first.entities.getInstant('water')!.alarms!.map(a => a.id)).toEqual(['c', 'l'])
      expect(first.useEntities.getState().todos![0].status).toBe('open')
    })

    it('a plain chime, or a todo done since, has nothing left to answer', async () => {
      fake.actions = [{ type: 'snooze', instantId: 'water|c', at: now + 4 * MINUTE }]
      const { syncAlarms, entities } = await load(water([chimedOne]), [], [{ ...todo, status: 'done' }])
      await syncAlarms()
      expect(entities.getInstant('water')!.tsEpochMs).toBe(now - MINUTE)
      expect(fake.synced?.alarms).toEqual([])
    })
  })

  describe('a repeat counted from done', () => {
    const HOUR = 60 * MINUTE
    const key = (ts: number) => new Date(ts - new Date(ts).getTimezoneOffset() * MINUTE).toISOString().slice(0, 16)
    const at0 = Math.floor((now - 5 * HOUR) / MINUTE) * MINUTE
    const series = { id: 's1', kind: 'series', ownName: 'Med A', time: key(at0).slice(11), from: key(at0).slice(0, 10), alarms: [0], createdAt: 0, repeat: { kind: 'minutes', every: 180 },
      todo: { after: 'done', snoozeMin: 15, autoSnooze: true, gaps: [{ choice: '4', ms: 2 * HOUR }, { choice: '8', ms: 6 * HOUR }] } } as never
    const todo: TodoRecord = { id: 't1', ownName: 'Med A', createdAt: 0, status: 'open', order: 0, seriesId: 's1', occurrence: key(at0) }
    const first = () => inst('med', at0 - now, { alarm: true, ownName: 'Med A', todo: { id: 't1', role: 'at' }, seriesId: 's1', occurrence: key(at0) } as InstantOpts)
    const start = async () => {
      const m = await load([first()], [], [todo])
      m.useEntities.setState({ groups: [series] })
      return m
    }

    it('done on its notifications with the page asleep, then answered on the one the app set', async () => {
      const done1 = at0 + 10 * MINUTE
      const next = done1 + 2 * HOUR
      const done2 = next + MINUTE
      const last = done2 + 6 * HOUR
      // Done 4, then, on the app's own next one, not answered, then Done 8.
      fake.inbox = { dones: [{ id: 't1', at: done1, choice: '4' }, { id: `next:s1:${next}`, at: done2, choice: '8' }] }
      fake.actions = [{ type: 'dismiss', instantId: 'med' }]
      const { syncAlarms, useEntities } = await start()
      await syncAlarms()
      const { instants, todos } = useEntities.getState()
      expect(instants.filter(i => i.todo?.role === 'done').map(i => [i.ownName, i.tsEpochMs]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([['Med A 4', done1], ['Med A 8', done2]])
      const open = todos.filter(t => t.status === 'open')
      expect(open).toHaveLength(1)
      expect(fake.synced?.alarms.map(a => [a.at, a.todoId, a.choices, a.nagMs])).toEqual([[last, open[0].id, '4\n8', 15 * MINUTE]])
    })

    it('the app’s own next one ringing again is the page’s', async () => {
      const done1 = now - 2 * HOUR - 10 * MINUTE
      const next = Math.round((done1 + 2 * HOUR) / MINUTE) * MINUTE
      const again = Math.round((now + 10 * MINUTE) / 1000) * 1000
      fake.inbox = { dones: [{ id: 't1', at: done1, choice: '4' }] }
      fake.actions = [{ type: 'nag', instantId: `next:s1:${next}`, at: again }]
      const { syncAlarms, useEntities } = await start()
      await syncAlarms()
      const due = useEntities.getState().instants.find(i => i.todo?.role === 'at')!
      expect(due.tsEpochMs).toBe(next)
      expect(fake.synced?.alarms.map(a => [a.at, a.ringText.startsWith('Due')])).toEqual([[again, true]])
    })
  })

  it('runs overlapping calls one after another, the last one seeing the latest state', async () => {
    const { syncAlarms, useEntities } = await load([inst('a', 5 * MINUTE, { alarm: true })])
    const first = syncAlarms()
    useEntities.setState(s => ({ instants: [...s.instants, inst('b', 6 * MINUTE, { alarm: true })] }))
    const second = syncAlarms()
    await Promise.all([first, second])
    expect(fake.synced?.alarms.map(a => a.instantId)).toEqual(['a', 'b'])
  })
})
