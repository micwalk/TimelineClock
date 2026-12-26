import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstantRecord, SpanRecord } from '../../domain/entities.ts'
import type { LiveNotification } from '../../domain/nativeNotifications.ts'
import { MINUTE } from '../../domain/time.ts'
import type { InstantOpts } from '../../test/fixtures.ts'
import { instantFields } from '../../test/fixtures.ts'

const fake = vi.hoisted(() => ({ calls: [] as LiveNotification[][] }))

vi.mock('./liveNotificationsPlugin.ts', () => ({
  LiveNotifications: {
    sync: vi.fn(async ({ items }: { items: LiveNotification[] }) => {
      fake.calls.push(items)
      return { posted: items.length }
    }),
  },
}))

const now = Date.now()
const inst = (id: string, offsetMs: number, opts: InstantOpts = {}): InstantRecord =>
  ({ id, tsEpochMs: now + offsetMs, ownName: '', ...instantFields(id, opts) })
const span = (a: string, b: string, label: string): SpanRecord =>
  ({ id: `s_${a}_${b}`, startInstantId: a, endInstantId: b, label, visible: true, endIsNow: false })

async function load(instants: InstantRecord[], spans: SpanRecord[]) {
  vi.resetModules()
  const { useEntities } = await import('../../store/entities.ts')
  useEntities.setState({ instants, spans })
  const { useQuick } = await import('../../store/quick.ts')
  const { syncLive } = await import('./liveSync.ts')
  return { useEntities, useQuick, syncLive }
}

beforeEach(() => { fake.calls = [] })

describe('syncLive', () => {
  it('shows a running timer', async () => {
    const { syncLive } = await load(
      [inst('start', -MINUTE), inst('end', 12 * MINUTE, { alarm: true, ownName: '13m timer' })],
      [span('start', 'end', '13m timer')],
    )
    await syncLive()
    expect(fake.calls).toHaveLength(1)
    expect(fake.calls[0]).toMatchObject([{ kind: 'countdown', title: '13m timer', whenMs: now + 12 * MINUTE, instantId: 'end' }])
  })

  it('posts again only when the list changes, or when forced', async () => {
    const { syncLive, useQuick } = await load([inst('sw', -MINUTE)], [])
    await syncLive()
    await syncLive()
    expect(fake.calls).toEqual([[]])
    useQuick.setState({ stopwatch: { marks: ['sw'], stopped: false } })
    await syncLive()
    expect(fake.calls[1]).toMatchObject([{ kind: 'stopwatch', whenMs: now - MINUTE }])
    await syncLive(true)
    expect(fake.calls).toHaveLength(3)
    useQuick.setState({ stopwatch: { marks: [], stopped: false } })
    await syncLive()
    expect(fake.calls[3]).toEqual([])
  })
})
