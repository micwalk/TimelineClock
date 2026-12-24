import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ on: false, plays: true }))
const playNative = vi.hoisted(() => vi.fn())
const playPreset = vi.hoisted(() => vi.fn())

vi.mock('./nativeShell.ts', () => ({
  isNativeShell: () => native.on,
  playNativeInterfaceSound: (...args: unknown[]) => { playNative(...args); return Promise.resolve(native.plays) },
  nativeTodoDone: vi.fn(), requestNativeNotifications: vi.fn(), silenceNativeAlarms: vi.fn(),
}))
vi.mock('./pcm.ts', () => ({ PCM_RATE: 24000, renderPcm: (p: { name: string }) => Promise.resolve(p.name) }))
vi.mock('./AlarmAudioManager.ts', () => ({
  AlarmAudioManager: class { playPreset = playPreset; playOnce(...args: [string, (() => void)?]) { return args.length > 0 } },
}))

const { playDoneSound } = await import('./AlarmScheduler.ts')

describe('playDoneSound', () => {
  beforeEach(() => { native.on = false; native.plays = true; playNative.mockClear(); playPreset.mockClear() })

  it('plays on the page in a browser', () => {
    playDoneSound('ding', 0.5)
    expect(playPreset).toHaveBeenCalledTimes(1)
    expect(playNative).not.toHaveBeenCalled()
  })

  it('leaves it to Android in the app, never the page (media) too', async () => {
    native.on = true
    playDoneSound('charge', 0.5, 0.6)
    playDoneSound('ding', 0.5)
    await Promise.resolve()
    expect(await Promise.all(playNative.mock.calls.map(c => c[0]))).toEqual(['Charge', 'Ding'])
    expect(playPreset).not.toHaveBeenCalled()
  })

  it('still sounds in an app from before it could', async () => {
    native.on = true
    native.plays = false
    playDoneSound('ding', 0.5)
    await vi.waitFor(() => expect(playPreset).toHaveBeenCalledTimes(1))
  })

  it('is silent at no volume or no length', () => {
    playDoneSound('ding', 0)
    playDoneSound('charge', 1, 0)
    expect(playPreset).not.toHaveBeenCalled()
  })
})
