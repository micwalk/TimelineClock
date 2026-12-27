// Alarms as native alarms, so a timer rings with the app closed or the phone asleep,
// with Dismiss and Snooze on the notification (android/.../Alarms.java). Each sync first replays
// the answers given from notifications while the page wasn't running, then hands the native
// side the full list; it works out what to schedule, ring or stop. Decisions:
// domain/nativeNotifications.
import { storedInstants } from '../../domain/entities.ts'
import { findAlarm, parseRingKey } from '../../domain/alarms.ts'
import { desiredNativeAlarms, localSeriesTimes, replayAlarmActions, sanitizeAlarmActions, subdailySeriesIds } from '../../domain/nativeNotifications.ts'
import { useAlarms } from '../../store/alarms.ts'
import { entities, namesIn, useEntities } from '../../store/entities.ts'
import { useShell } from '../../store/shell.ts'
import { SNOOZE_MINUTES, chimed, dismiss } from '../AlarmScheduler.ts'
import { snoozeElsewhere } from '../../store/actions.ts'
import { useSettings } from '../../store/settings.ts'
import { Alarms } from './alarmsPlugin.ts'
import { diag, timed } from './diagLog.ts'

let running = false
let again = false

async function syncOnce() {
  // Never prompt from here: the prompt belongs to the first start or a tap (requestNotificationPermission).
  if ((await timed('checkPermissions', Alarms.checkPermissions())).notifications !== 'granted') {
    useShell.setState({ status: await timed('getStatus', Alarms.getStatus()) })
    return
  }

  const { actions } = await timed('takeActions', Alarms.takeActions())
  const answers = sanitizeAlarmActions(actions)
  if (answers.length > 0) diag(`replaying ${answers.map(a => a.type).join(', ')}`)
  replayAlarmActions(answers, {
    isOn: key => {
      const { instantId, alarmId } = parseRingKey(key)
      const alarm = findAlarm(entities.getInstant(instantId), alarmId)
      return !!alarm && !alarm.answered
    },
    dismiss,
    chimed,
    // A todo's alarm at its time moves the todo, as the card's Snooze does.
    snooze: (key, at) => snoozeElsewhere(key, at),
  })

  const { spans } = useEntities.getState()
  const instants = storedInstants(useEntities.getState().instants)
  const { autoDismissMs, unattended } = useAlarms.getState()
  const status = await timed('sync', Alarms.sync({
    alarms: desiredNativeAlarms(instants, spans, namesIn(), Date.now(), autoDismissMs, useSettings.getState().alarmRings.sound, localSeriesTimes(useEntities.getState().groups ?? []), subdailySeriesIds(useEntities.getState().groups ?? [])),
    ringMs: autoDismissMs,
    unattended,
    snoozeMinutes: SNOOZE_MINUTES,
  }))
  useShell.setState({ status })
}

/** Brings the native alarms in line with the alarmed instants. Calls never overlap; a call made meanwhile runs once more after. */
export async function syncAlarms() {
  if (running) { again = true; return }
  running = true
  try {
    do {
      again = false
      try {
        await syncOnce()
      } catch (err) {
        console.error('[Native] Alarm sync failed', err)
      }
    } while (again)
  } finally {
    running = false
  }
}
