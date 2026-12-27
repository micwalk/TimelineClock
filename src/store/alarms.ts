// Ringing alarms. Persisted so a reload (or HMR) keeps an active alarm on screen.
import { create } from 'zustand'
import type { RingingAlarm } from '../domain/alarms.ts'
import { parseRingKey } from '../domain/alarms.ts'
import { MINUTE } from '../domain/time.ts'
import { loadJson, saveJson } from './storage.ts'

const ALARMS_KEY = 'timeline.alarms.v1'

/** How a todo's alarm was answered on its notification: Done, Snooze, or neither (dismissed, or it ran out). */
export interface AnsweredElsewhere { todoId: string; how: 'done' | 'snooze' | 'stopped' }

export interface AlarmsState {
  ringing: RingingAlarm[]
  /** Chimes that just sounded (they need no answer): a card each until OK'd or old (not saved). */
  chimes: RingingAlarm[]
  /** Todos' alarms answered on their Android notification: a card each says how, to change it (not saved). */
  answered: AnsweredElsewhere[]
  /** How long an unanswered alarm rings before `unattended` kicks in. */
  autoDismissMs: number
  /** What happens to an alarm nobody answered. */
  unattended: 'dismiss' | 'snooze'
  /** Muted (the panel's 🔇): quiet until another alarm comes due; the cards stay (not saved). */
  muted: boolean
}

/** The alarm preferences in untrusted JSON (storage or an imported file), with junk replaced by defaults. */
export function sanitizeAlarmPrefs(raw: unknown): Pick<AlarmsState, 'autoDismissMs' | 'unattended'> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    autoDismissMs: typeof r.autoDismissMs === 'number' && Number.isFinite(r.autoDismissMs) && r.autoDismissMs > 0 ? r.autoDismissMs : 5 * MINUTE,
    unattended: r.unattended === 'snooze' ? 'snooze' : 'dismiss',
  }
}

/**
 * Ringing alarms from storage. Entries saved before offset alarms name only their instant:
 * they get the instant's one old alarm.
 */
export function sanitizeRinging(raw: unknown): RingingAlarm[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((x): RingingAlarm[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    if (typeof r.instantId !== 'string' || typeof r.tsEpochMs !== 'number' || typeof r.triggeredAt !== 'number') return []
    const alarmId = typeof r.alarmId === 'string' ? r.alarmId : parseRingKey(r.instantId).alarmId
    return [{ instantId: r.instantId, alarmId, label: typeof r.label === 'string' ? r.label : '', tsEpochMs: r.tsEpochMs, triggeredAt: r.triggeredAt }]
  })
}

const loaded = loadJson<Partial<AlarmsState>>(ALARMS_KEY, {})

export const useAlarms = create<AlarmsState>(() => ({
  ringing: sanitizeRinging(loaded.ringing),
  chimes: [],
  answered: [],
  muted: false,
  ...sanitizeAlarmPrefs(loaded),
}))

useAlarms.subscribe(s => saveJson(ALARMS_KEY, { ringing: s.ringing, autoDismissMs: s.autoDismissMs, unattended: s.unattended }))
