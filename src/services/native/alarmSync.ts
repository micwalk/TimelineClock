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
import { answersRead, chimed, replayingAnswers } from '../AlarmScheduler.ts'
import { SNOOZE_MINUTES } from '../../domain/series.ts'
import { dismissElsewhere, isChimeOpen, nagElsewhere, nativeNextKey, snoozeFromNotification } from '../../store/actions.ts'
import { parseNativeNext, todoAlarm } from '../../domain/nativeRepeats.ts'
import { drainTodoWidget } from './todoWidgetSync.ts'
import { useSettings } from '../../store/settings.ts'
import { Alarms } from './alarmsPlugin.ts'
import { diag, timed } from './diagLog.ts'
import { handledKeys, takeIn } from './handled.ts'

let running = false
let again = false

async function syncOnce() {
  // Never prompt from here: the prompt belongs to the first start or a tap (requestNotificationPermission).
  if ((await timed('checkPermissions', Alarms.checkPermissions())).notifications !== 'granted') {
    useShell.setState({ status: await timed('getStatus', Alarms.getStatus()) })
    return
  }

  // Done on a notification first: its repeat's next one is made before the app's own is let go.
  await drainTodoWidget().catch(() => { /* an older app */ })
  const { actions } = await timed('takeActions', Alarms.takeActions({ have: handledKeys() }))
  const answers = sanitizeAlarmActions(actions).filter(a => takeIn(a.key))
  if (answers.length > 0) diag(`replaying ${answers.map(a => a.type).join(', ')}`)
  replayingAnswers(() => replayAlarmActions(answers, {
    isOn: key => {
      const { instantId, alarmId } = parseRingKey(key)
      const alarm = findAlarm(entities.getInstant(instantId), alarmId)
      return !!alarm && !alarm.answered
    },
    chimeOpen: isChimeOpen,
    dismiss: dismissElsewhere,
    chimed,
    // A todo's alarm at its time moves the todo, as the card's Snooze does.
    snooze: (key, at) => snoozeFromNotification(key, at),
    nag: (key, at) => nagElsewhere(key, at),
    // One the app set by itself (Done there with the page not running): the page's own for it.
    find: key => { const next = parseNativeNext(key); return next ? nativeNextKey(next.seriesId, next.at, next.offsetMs) : undefined },
  }))
  answersRead()

  const { spans, groups, todos } = useEntities.getState()
  const instants = storedInstants(useEntities.getState().instants)
  const { autoDismissMs, unattended } = useAlarms.getState()
  const d = { instants, todos: new Map((todos ?? []).map(t => [t.id, t])), series: new Map((groups ?? []).map(g => [g.id, g])) }
  const status = await timed('sync', Alarms.sync({
    alarms: desiredNativeAlarms(instants, spans, namesIn(), Date.now(), autoDismissMs, useSettings.getState().alarmRings.sound, localSeriesTimes(groups ?? []), subdailySeriesIds(groups ?? []), (inst, alarm) => todoAlarm(inst, alarm, d)),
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
      answersRead()
    } while (again)
  } finally {
    running = false
  }
}
