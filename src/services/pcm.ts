// A sound rendered to raw samples, for the Android app to play itself (InterfaceSound.java): a page
// can't choose which of Android's streams its Web Audio plays on (it is always media).
import type { TonePreset } from './tones.ts'

/** Plenty for the Done sounds, and small to hand over. */
export const PCM_RATE = 24000
/** As loud as services/AlarmAudioManager plays them. */
const LEVEL = 0.8

/** Samples (−1…1) as base64 16-bit little-endian. */
export function toPcm16(samples: Float32Array): string {
  const view = new DataView(new ArrayBuffer(samples.length * 2))
  samples.forEach((x, k) => view.setInt16(k * 2, Math.round(Math.max(-1, Math.min(1, x)) * 0x7fff), true))
  const bytes = new Uint8Array(view.buffer)
  let bin = ''
  for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000))
  return btoa(bin)
}

/** One pass of `preset`, `seconds` long, as base64 16-bit mono at PCM_RATE. */
export async function renderPcm(preset: TonePreset, seconds: number): Promise<string> {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * PCM_RATE), PCM_RATE)
  const gain = ctx.createGain()
  gain.gain.value = LEVEL
  gain.connect(ctx.destination)
  preset.play(ctx, gain, 0)
  return toPcm16((await ctx.startRendering()).getChannelData(0))
}
