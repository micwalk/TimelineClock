// Is the page running inside the Android app (a Capacitor shell, docs/android.md)? The shell
// defines window.Capacitor before the page's own scripts run. Everything native loads on
// demand from services/native, so browsers never download it.

import type { AlarmSound } from '../domain/sounds.ts'
import type { NativeSound } from './native/alarmsPlugin.ts'

interface CapacitorGlobal {
  isNativePlatform?: () => boolean
}

export function isNativeShell(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor
  try {
    return typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform()
  } catch {
    return false
  }
}

const loadNative = () => import('./native/nativeApp.ts')

/** Starts the native side (alarm and live notifications, version, taps). No-op in a browser. */
export function startNativeShell() {
  if (!isNativeShell()) return
  loadNative()
    .then(m => m.startNativeApp())
    .catch(err => console.error('[Native] Could not start', err))
}

/** Asks Android for notification permission (the APK's half of primeNotifications). */
export async function requestNativeNotifications() {
  if (!isNativeShell()) return
  try {
    await (await loadNative()).requestNotificationPermission()
  } catch (err) {
    console.warn('[Native] Notification permission request failed', err)
  }
}

/**
 * A todo done in the app: the Android app takes down its notifications now (a chime's stays
 * otherwise), rather than at the next sync. An app from before it has no such call: nothing happens.
 */
export async function nativeTodoDone(todoId: string) {
  if (!isNativeShell()) return
  try {
    await (await import('./native/alarmsPlugin.ts')).Alarms.todoDone({ todoId })
  } catch (err) {
    console.warn('[Native] Could not clear the todo\'s notifications', err)
  }
}

/** A todo's chime answered in the app: its notification, which waits for an answer too, goes. */
export async function clearNativeChimes(todoId: string) {
  if (!isNativeShell()) return
  try {
    await (await import('./native/alarmsPlugin.ts')).Alarms.clearChimes({ todoId })
  } catch (err) {
    console.warn('[Native] Could not clear the todo\'s chimes', err)
  }
}

/** Silence in the app: the Android app's ringing alarm notifications go quiet too. */
export async function silenceNativeAlarms() {
  if (!isNativeShell()) return
  try {
    await (await loadNative()).silenceAlarms()
  } catch (err) {
    console.warn('[Native] Could not silence the alarms', err)
  }
}

/**
 * TC Preview: opens its "Which preview?" dialog. False when the app is from before it could
 * (then only the launcher shortcut can: long-press the icon).
 */
export async function changePreview(): Promise<boolean> {
  if (!isNativeShell()) return false
  try {
    await (await import('./native/previewPlugin.ts')).Preview.choose()
    return true
  } catch (err) {
    console.warn('[Native] Could not open the preview chooser', err)
    return false
  }
}

/** Settings › Diagnostics (Android app only): the native and page logs as text, to copy. */
export async function nativeDiagnostics(): Promise<string> {
  if (!isNativeShell()) return ''
  return (await loadNative()).diagnosticsText()
}

export async function clearNativeDiagnostics() {
  if (!isNativeShell()) return
  await (await loadNative()).clearDiagnostics()
}

/**
 * Settings › Alarms (Android app only): each alarm sound's channel as Android has it now. Null in
 * a browser, or from an app from before sounds were channels (it needs installing again).
 */
export async function nativeSounds(): Promise<NativeSound[] | null> {
  if (!isNativeShell()) return null
  try {
    return (await (await import('./native/alarmsPlugin.ts')).Alarms.getSounds()).sounds
  } catch (err) {
    console.warn('[Native] Could not read the alarm sounds', err)
    return null
  }
}

/**
 * Where Android lets any sound be picked for this one: its channel's settings, or for a chime its
 * sound picker on the notification sounds (then this resolves once picked).
 */
export async function openNativeSoundSettings(sound: AlarmSound) {
  if (!isNativeShell()) return
  try {
    await (await import('./native/alarmsPlugin.ts')).Alarms.openSoundSettings({ sound })
  } catch (err) {
    console.warn('[Native] Could not open the sound settings', err)
  }
}

/** Stops a sound's preview (Ringer.stopPreview). */
export async function stopNativePreview() {
  if (!isNativeShell()) return
  try {
    await (await import('./native/alarmsPlugin.ts')).Alarms.stopPreview()
  } catch (err) {
    console.warn('[Native] Could not stop the preview', err)
  }
}

/** Plays a sound's channel sound once, as Android has it (stops by itself). */
export async function previewNativeSound(sound: AlarmSound) {
  if (!isNativeShell()) return
  try {
    await (await import('./native/alarmsPlugin.ts')).Alarms.previewSound({ sound })
  } catch (err) {
    console.warn('[Native] Could not preview the sound', err)
  }
}

/**
 * Plays one of the page's own sounds as an Android interface sound: quiet on silent, vibrate and
 * Do Not Disturb, as a page's own audio (media) is not. False when it can't: a browser, or an app
 * from before it could.
 */
export async function playNativeInterfaceSound(pcm: Promise<string>, rate: number, volume: number): Promise<boolean> {
  if (!isNativeShell()) return false
  try {
    const [{ Alarms }, data] = await Promise.all([import('./native/alarmsPlugin.ts'), pcm])
    await Alarms.playInterfaceSound({ pcm: data, rate, volume })
    return true
  } catch (err) {
    console.warn('[Native] Could not play the sound', err)
    return false
  }
}
