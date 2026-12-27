// Persisted domain records. Field names match the original localStorage format
// ('timeline.saved.v1' / 'timeline.spans.v1') so existing data keeps loading.
import type { LengthUnits } from './format.ts'
import type { SunAnchor } from './sunEvents.ts'
import { sanitizeSunAnchor } from './sunEvents.ts'
import type { Visibility } from './displayGroups.ts'
import { sanitizeVisibility } from './displayGroups.ts'
import type { AlarmSound } from './sounds.ts'
import { isSound } from './sounds.ts'
import { sanitizeNote } from './notes.ts'
import type { LaneZoom } from './laneZoom.ts'
import { sanitizeLaneZoom } from './laneZoom.ts'
import { sanitizeTag } from './habits.ts'

export interface InstantRecord {
  id: string
  tsEpochMs: number
  /**
   * The name typed for it, '' when none (stored as `label`: toStored). It isn't what the instant is
   * called: an unnamed one takes its habit's name, its span's or its time (domain/names).
   */
  ownName: string
  favorite?: boolean
  /** Its alarms: each rings `offsetMs` before the instant (0 = at it). */
  alarms?: AlarmRecord[]
  /** Set on snoozes: the alarm this snooze descends from. */
  snoozeOriginalId?: string
  /** Hidden from the timeline (no line or chip) by the user; its spans and Agenda row stay. */
  hidden?: boolean
  /** The group it is in (domain/collections); absent = Default. An occurrence is in its series' group instead. */
  collectionId?: string
  /** An occurrence of a repeating series (domain/series): the series, and its date ("YYYY-MM-DD"). */
  seriesId?: string
  occurrence?: string
  /** Changed on its own (name, time, alarms): the series' rule changes leave it alone. */
  seriesEdited?: boolean
  /**
   * An occurrence filled in after its time (domain/series backfillOccurrences): its series began at
   * an instant in the past. It has no alarms (they would have rung unheard); while untouched
   * (`untouchedFill`) a rule change makes it again.
   */
  filled?: true
  /** When it was made (domain/reach: how far ahead you made it sets how far out it stays visible). Absent on instants from before. */
  createdAt?: number
  /** Its own visibility by zoom (the eye: Label / Mark / Hidden); absent = Auto (its group's, or domain/reach). */
  visibility?: Visibility
  /** At a sunrise or sunset (domain/sunEvents): it follows the sun while it stays there (isAtSun). */
  sun?: SunAnchor
  /** Made by a todo (domain/todos): which one, and its part (`at`: when it is to be done; `done`: where it was). */
  todo?: TodoLink
  /** Free text (#36, domain/notes): what you did last time, links, details. Absent = none; never empty. */
  note?: string
  /**
   * Its emoji tag (domain/habits, docs/prd_habits.md): the habit it is a time of. An actual: it
   * counts. Never on a todo's `at`/`was`, which show their todo's tag as the plan.
   */
  tag?: string
  /**
   * A virtual instant: computed, never stored. A repeat's occurrence past the horizon (domain/series
   * virtualOccurrences) or a sunrise or sunset (domain/sunEvents). Selected or focused, it is held
   * in the instants list (store/entities holdInstant) but never saved or listed; any change to it
   * makes it real (saved, same id).
   */
  virtual?: true
}

/** A todo's instants, by their part (domain/todos): `start` and `pause` are Phase 3's (time tracking). */
export type TodoRole = 'at' | 'was' | 'done' | 'start' | 'pause'
const TODO_ROLES: readonly string[] = ['at', 'was', 'done', 'start', 'pause'] satisfies TodoRole[]

/**
 * On an instant a todo made: which todo, and its part. `own`: it was there before it was the
 * todo's (an entry of its habit that took the plan's place, docs/prd_reminders.md), so taking its
 * emoji off, or deleting it, gives the plan its place back.
 */
export interface TodoLink { id: string; role: TodoRole; own?: true }

/** A todo link from untrusted JSON, or undefined. */
export function sanitizeTodoLink(raw: unknown): TodoLink | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  return typeof r.id === 'string' && r.id && typeof r.role === 'string' && TODO_ROLES.includes(r.role) ? { id: r.id, role: r.role as TodoRole, ...(r.own === true ? { own: true as const } : {}) } : undefined
}

/** The instants that are stored: without virtual ones held while selected or focused (the same list when there are none). */
export const storedInstants = (list: readonly InstantRecord[]): InstantRecord[] =>
  (list.some(i => i.virtual) ? list.filter(i => !i.virtual) : (list as InstantRecord[]))

/**
 * How an alarm that rang was answered: kept as history, it never rings again. (Cancelling one
 * before it rings deletes it.) A chime answers itself as it sounds: 'chimed'.
 */
export type AlarmAnswer = 'dismissed' | 'snoozed' | 'chimed'

/**
 * One alarm on an instant. It rings `offsetMs` before the instant: when the instant's span to
 * Now shrinks below the offset. Answered alarms stay as history and never ring again.
 */
export interface AlarmRecord {
  id: string
  /**
   * How long before its instant it rings, ms: > 0 a warning before it, 0 at it, < 0 after it
   * (a snooze, or an alarm dragged or typed after it).
   */
  offsetMs: number
  /** A snooze: the alarm it snoozed (which is answered 'snoozed'). */
  snoozeOf?: string
  /** Answered after it rang: dismissed, or snoozed (another alarm rings later), or it chimed. */
  answered?: AlarmAnswer
  /** What it sounds like (domain/sounds); absent: the default tone (Settings › Alarms). */
  sound?: AlarmSound
}

const ANSWERS: readonly string[] = ['dismissed', 'snoozed', 'chimed'] satisfies AlarmAnswer[]

export const NOW_SENTINEL = '__NOW__'

/** What a saved span's reading says while it contains Now: the time or the percent, remaining or elapsed (domain/spanReading). */
export type SpanReadingKind = 'length' | 'elapsed' | 'percent' | 'percentElapsed'

/** The readings stored (absent: 'length'). */
const SPAN_READINGS: readonly SpanReadingKind[] = ['elapsed', 'percent', 'percentElapsed']

export interface SpanRecord {
  id: string
  startInstantId: string
  /** NOW_SENTINEL when endIsNow. */
  endInstantId: string
  label: string
  visible?: boolean
  endIsNow?: boolean
  /** How it is drawn (docs/prd_spans.md): absent = a box (the default); 'line' = a thin bar. Spans to Now are always lines. */
  look?: 'box' | 'line'
  /**
   * What its reading says (#27): absent = its length (the time remaining while it contains Now);
   * 'elapsed' = the time gone by while it contains Now, else its length; 'percent' = how much
   * remains; 'percentElapsed' = how much has gone by. Spans to Now ignore it.
   */
  reading?: SpanReadingKind
  /** How its lengths of a week or more read: absent = the usual (days, months, years); 'weeks' = weeks and days ("12w 3d"). Spans to Now too: a favorite's distance to Now. */
  units?: LengthUnits
  /**
   * A favorite's span to Now: the zoom range its lane shows in (domain/laneZoom); absent = Auto (domain/laneZoom autoLaneShown: while its start is within a few screens of Now, or it runs); ANY_ZOOM = any zoom.
   * `visible: false` keeps it off the timeline altogether (in the Favorites list only).
   */
  zoom?: LaneZoom
}

const randomId = () => Math.random().toString(36).slice(2, 11)
export const newInstantId = () => `i_${randomId()}`
export const newSpanId = () => `s_${randomId()}`
export const newAlarmId = () => `a_${randomId()}`
/** The id an alarm from before offset alarms gets: stable, so every load names it alike. */
export const legacyAlarmId = (instantId: string) => `a_${instantId}`

/** Text, or something to say when it is empty. Not for what an instant, todo or repeat is called: that is domain/names. */
export const displayName = (label: string | undefined | null, fallback = '?') =>
  label && label.length > 0 ? label : fallback

/**
 * A record as it is stored and in backup files: its own name under `label`, as it always was there
 * (older data and files, and the import skill, say `label`). readOwnName reads it back.
 */
export type Stored<T extends { ownName: string }> = Omit<T, 'ownName'> & { label: string }
export function toStored<T extends { ownName: string }>(rec: T): Stored<T> {
  const { ownName, ...rest } = rec
  return { ...rest, label: ownName }
}

/** A stored record's own name (`label`), or one still as the app holds it (`ownName`); '' when it has none. */
export function readOwnName(raw: object): string {
  const r = raw as { label?: unknown; ownName?: unknown }
  return typeof r.label === 'string' ? r.label : typeof r.ownName === 'string' ? r.ownName : ''
}

/** The well-formed alarms in untrusted JSON, with distinct ids. */
function sanitizeAlarms(data: unknown): AlarmRecord[] {
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  return data.flatMap((x): AlarmRecord[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    if (typeof r.id !== 'string' || seen.has(r.id) || typeof r.offsetMs !== 'number' || !Number.isFinite(r.offsetMs)) return []
    // 'skipped' (a test build): cancelled before it rang, which now deletes it.
    if (r.answered === 'skipped') return []
    seen.add(r.id)
    // `done: true` was 0.3's answered alarm.
    const answered = typeof r.answered === 'string' && ANSWERS.includes(r.answered) ? r.answered as AlarmAnswer : r.done === true ? 'dismissed' : undefined
    const snoozeOf = typeof r.snoozeOf === 'string' ? r.snoozeOf : undefined
    // Any alarm may ring after its instant (owner 2026-12-03), a snooze or not.
    const offsetMs = r.offsetMs
    return [{ id: r.id, offsetMs, ...(snoozeOf ? { snoozeOf } : {}), ...(answered ? { answered } : {}), ...(isSound(r.sound) ? { sound: r.sound } : {}) }]
  })
}

/**
 * Keeps the well-formed instant records from untrusted JSON (storage or an imported file).
 * Records from before offset alarms had `alarm: true` for one alarm at the instant.
 */
export function sanitizeInstants(data: unknown): InstantRecord[] {
  if (!Array.isArray(data)) return []
  return data
    .filter((x): x is InstantRecord => !!x && typeof x.id === 'string' && typeof x.tsEpochMs === 'number' && Number.isFinite(x.tsEpochMs))
    .map(x => {
      const { alarm, alarms, sun, createdAt, visibility, collectionId, todo, note, tag, label: _label, ownName: _ownName, ...rest } = x as InstantRecord & { alarm?: unknown; label?: unknown }
      void [_label, _ownName]
      const list = alarms !== undefined ? sanitizeAlarms(alarms) : alarm === true ? [{ id: legacyAlarmId(x.id), offsetMs: 0 }] : []
      const anchor = sanitizeSunAnchor(sun)
      const link = sanitizeTodoLink(todo)
      const text = sanitizeNote(note)
      const emoji = sanitizeTag(tag)
      return { ...rest, ownName: readOwnName(x), ...(list.length > 0 ? { alarms: list } : {}), ...(anchor ? { sun: anchor } : {}),
        ...(link ? { todo: link } : {}),
        ...(text ? { note: text } : {}),
        ...(emoji ? { tag: emoji } : {}),
        ...(typeof createdAt === 'number' && Number.isFinite(createdAt) ? { createdAt } : {}),
        ...(typeof collectionId === 'string' && collectionId && collectionId !== 'default' ? { collectionId } : {}),
        ...(sanitizeVisibility(visibility) ? { visibility: sanitizeVisibility(visibility)! } : {}) }
    })
}

/** Keeps the well-formed span records from untrusted JSON (storage or an imported file). */
export function sanitizeSpans(data: unknown): SpanRecord[] {
  if (!Array.isArray(data)) return []
  return data
    .filter((x): x is SpanRecord => !!x && typeof x.id === 'string' && typeof x.startInstantId === 'string' && typeof x.endInstantId === 'string')
    .map(x => {
      const out: SpanRecord = { ...x, label: typeof x.label === 'string' ? x.label : '' }
      // Only the styles there are; anything else reads as the default (a box).
      if (out.look !== undefined && out.look !== 'box' && out.look !== 'line') delete out.look
      // Anything else (or 'length') reads as the default, its length.
      if (out.reading !== undefined && !SPAN_READINGS.includes(out.reading)) delete out.reading
      if (out.units !== 'weeks') delete out.units
      const zoom = sanitizeLaneZoom(out.zoom)
      if (zoom) out.zoom = zoom
      else delete out.zoom
      return out
    })
}

/**
 * A saved span runs forward: its start is its earlier end. One whose ends crossed (an end moved
 * past the other, data saved before spans were ordered) has them swapped, so every reader of "the
 * span it starts" (habits, borrowed names, folds, typed lengths) needs no other rule. Spans to Now
 * are left alone (their start is the instant, ahead or not). `only` limits it to the spans touching
 * those instants. Returns the input itself when nothing is out of order.
 */
export function orderSpans(instants: readonly InstantRecord[], spans: SpanRecord[], only?: ReadonlySet<string>): SpanRecord[] {
  let tsOf: Map<string, number> | null = null
  let out: SpanRecord[] | null = null
  spans.forEach((sp, k) => {
    if (sp.endIsNow || (only && !only.has(sp.startInstantId) && !only.has(sp.endInstantId))) return
    tsOf ??= new Map(instants.map(i => [i.id, i.tsEpochMs]))
    const a = tsOf.get(sp.startInstantId)
    const b = tsOf.get(sp.endInstantId)
    if (a === undefined || b === undefined || a <= b) return
    out ??= [...spans]
    out[k] = { ...sp, startInstantId: sp.endInstantId, endInstantId: sp.startInstantId }
  })
  return out ?? spans
}

/**
 * A favorite is an instant whose span to Now is tracked: every favorite has one span to Now, and
 * nothing else has one. Whether its lane shows (and at which zooms) is the span's own (`visible`,
 * `zoom`): a favorite can be in the Favorites list only. Repairs data saved before that rule (an
 * alarm used to make its instant a favorite, sometimes without a span: those stop being
 * favorites). Returns the inputs unchanged when they already follow it.
 */
export function syncFavorites(instants: InstantRecord[], spans: SpanRecord[]): { instants: InstantRecord[]; spans: SpanRecord[] } {
  const withSpan = new Set(spans.filter(sp => sp.endIsNow).map(sp => sp.startInstantId))
  // Favorited by an alarm alone (setting a favorite always made its span).
  const alarmOnly = (i: InstantRecord) => !!i.favorite && !!i.alarms?.length && !withSpan.has(i.id)
  const nextInstants = instants.some(alarmOnly) ? instants.map(i => (alarmOnly(i) ? { ...i, favorite: false } : i)) : instants
  const favorites = new Set(nextInstants.filter(i => i.favorite).map(i => i.id))
  const seen = new Set<string>()
  let changed = false
  const nextSpans: SpanRecord[] = []
  for (const sp of spans) {
    if (!sp.endIsNow) nextSpans.push(sp)
    else if (!favorites.has(sp.startInstantId) || seen.has(sp.startInstantId)) changed = true
    else {
      seen.add(sp.startInstantId)
      nextSpans.push(sp)
    }
  }
  for (const id of favorites) {
    if (seen.has(id)) continue
    nextSpans.push({ id: newSpanId(), startInstantId: id, endInstantId: NOW_SENTINEL, label: '', visible: true, endIsNow: true })
    changed = true
  }
  return { instants: nextInstants, spans: changed ? nextSpans : spans }
}
