// The app's native alarms (android/app/src/main/java/com/micwalk/timelineclock/AlarmsPlugin.java).
import { registerPlugin } from '@capacitor/core'
import type { PermissionState, PluginListenerHandle } from '@capacitor/core'
import type { NativeAlarm, ShellStatus } from '../../domain/nativeNotifications.ts'
import type { AlarmSound } from '../../domain/sounds.ts'

export interface AlarmsPermissions {
  notifications: PermissionState
}

/** One alarm sound's channel (NotificationChannels.java), as Android has it now. */
export interface NativeSound {
  sound: AlarmSound
  /** Still the app's own tone. */
  own: boolean
  /** What Android calls the sound picked instead ("" for none, or when `own`). */
  title: string
  /** The channel isn't turned off. */
  on: boolean
}

export interface AlarmsPlugin {
  /** What should ring; the native side schedules, rings and stops to match. Returns what Android allows. */
  sync(options: { alarms: NativeAlarm[]; ringMs: number; unattended: 'dismiss' | 'snooze'; snoozeMinutes: number }): Promise<ShellStatus>
  /** Answers given from notifications since last asked, and any the page was given but lost (`have`: handled.ts; untrusted shape: sanitizeAlarmActions). */
  takeActions(options: { have: string[] }): Promise<{ actions: unknown }>
  getStatus(): Promise<ShellStatus>
  /** Stops the sound of every ringing alarm; they stay on the lock screen until answered. */
  silence(): Promise<void>
  /** A todo is done: its alarms stop ringing and its notifications (chimes too) go (Alarms.todoDone). */
  todoDone(options: { todoId: string }): Promise<void>
  /** A todo's chime was answered in the app: its notification goes. */
  clearChimes(options: { todoId: string }): Promise<void>
  /** The alarm sounds' channels as they are now. */
  getSounds(): Promise<{ sounds: NativeSound[] }>
  /**
   * Where any sound (the user's own too) can be picked for one: a tone, Android's settings for its
   * channel; a chime, Android's sound picker on the notification sounds (resolves once picked; an
   * app from before 0.15 opens the channel's settings for chimes too).
   */
  openSoundSettings(options: { sound: AlarmSound }): Promise<void>
  /** Plays a channel's sound once (stops by itself). */
  previewSound(options: { sound: AlarmSound }): Promise<void>
  stopPreview(): Promise<void>
  /**
   * Plays one of the page's own sounds (`pcm`: base64, 16-bit mono at `rate`; services/pcm) as an
   * interface sound: never as an alarm or media, quiet on silent, vibrate and Do Not Disturb
   * (InterfaceSound.java). Rejects in an app from before 0.15.
   */
  playInterfaceSound(options: { pcm: string; rate: number; volume: number }): Promise<void>
  /** The native diagnostics log (Diag.java), oldest first. */
  getLog(): Promise<{ lines: string[] }>
  clearLog(): Promise<void>
  checkPermissions(): Promise<AlarmsPermissions>
  requestPermissions(): Promise<AlarmsPermissions>
  /** An answer was given from a notification while the page runs. */
  addListener(eventName: 'actions', listener: () => void): Promise<PluginListenerHandle>
}

export const Alarms = registerPlugin<AlarmsPlugin>('Alarms')
