// Behavior numbers the user can adjust (Settings > Advanced). Visual sizes are not
// here: they are CSS tokens in styles/theme.css, the style editor's territory.
// SPECS is the single source of truth: the keys, the Tunables type, the defaults
// and the Settings list all derive from it.

export type TunableGroup = 'Layout' | 'Gestures' | 'Glide' | 'Labels' | 'Todos' | 'Habits'

export interface TunableSpec {
  label: string
  default: number
  min: number
  max: number
  step: number
  group: TunableGroup
  /** A switch (0 off, 1 on), shown as a checkbox. */
  switch?: true
}

const SPECS = {
  chipRowsMax: { label: 'Chip rows (horizontal)', default: 3, min: 1, max: 8, step: 1, group: 'Layout' },
  chipColumnsMax: { label: 'Chip columns (vertical)', default: 4, min: 1, max: 8, step: 1, group: 'Layout' },
  chipGapPx: { label: 'Gap between chips (px)', default: 6, min: 0, max: 40, step: 1, group: 'Layout' },
  chipShiftMaxPx: { label: 'Chips may slide along time before becoming marks (px)', default: 40, min: 0, max: 300, step: 2, group: 'Layout' },
  chipLineInsetPx: { label: 'A sliding chip keeps its line this far inside it (px)', default: 12, min: 0, max: 60, step: 1, group: 'Layout' },
  snoozeJoinSec: { label: 'A snoozed warning joins its instant when it would ring this close before it (s)', default: 60, min: 0, max: 600, step: 5, group: 'Layout' },
  bellCollapsePx: { label: 'Alarm bells fold into their chip when closer than (px)', default: 36, min: 0, max: 200, step: 2, group: 'Layout' },
  autoHysteresis: { label: 'Auto orientation margin', default: 0.1, min: 0, max: 0.5, step: 0.01, group: 'Layout' },
  sideDockMinWidthPx: { label: 'Side-docked Agenda needs width (px)', default: 900, min: 300, max: 3000, step: 10, group: 'Layout' },
  bottomDockMinHeightPx: { label: 'Bottom-docked Agenda needs height (px)', default: 600, min: 200, max: 3000, step: 10, group: 'Layout' },
  dragThresholdMousePx: { label: 'Drag starts after, mouse (px)', default: 3, min: 0, max: 30, step: 1, group: 'Gestures' },
  dragThresholdTouchPx: { label: 'Drag starts after, touch (px)', default: 8, min: 0, max: 40, step: 1, group: 'Gestures' },
  doubleTapMs: { label: 'Double-tap: second tap within, touch (ms)', default: 400, min: 150, max: 1000, step: 10, group: 'Gestures' },
  doubleTapPx: { label: 'Double-tap: second tap within, touch (px)', default: 30, min: 4, max: 100, step: 1, group: 'Gestures' },
  landingMousePx: { label: 'Land on Now/instants within, mouse (px)', default: 8, min: 0, max: 60, step: 1, group: 'Gestures' },
  landingTouchPx: { label: 'Land on Now/instants within, touch (px)', default: 12, min: 0, max: 80, step: 1, group: 'Gestures' },
  tickSnapPx: { label: 'Snap to a tick within (px)', default: 8, min: 0, max: 40, step: 1, group: 'Gestures' },
  snapMaxReleaseSpeed: { label: 'Snap to a tick only when released slower than (px/ms)', default: 0.05, min: 0, max: 1, step: 0.01, group: 'Gestures' },
  tickSnapEaseMs: { label: 'Ease into a snapped tick (ms)', default: 150, min: 0, max: 1000, step: 10, group: 'Gestures' },
  glideWindowMs: { label: 'Velocity sampling window (ms)', default: 100, min: 20, max: 500, step: 10, group: 'Glide' },
  glideStillMs: { label: 'Pause that cancels a glide (ms)', default: 50, min: 0, max: 500, step: 10, group: 'Glide' },
  glideMinSpeed: { label: 'Speed to start gliding (px/ms)', default: 0.3, min: 0, max: 5, step: 0.01, group: 'Glide' },
  glideStopSpeed: { label: 'Speed where a glide stops (px/ms)', default: 0.02, min: 0.001, max: 1, step: 0.001, group: 'Glide' },
  glideMaxSpeed: { label: 'Maximum glide speed (px/ms)', default: 8, min: 1, max: 30, step: 0.5, group: 'Glide' },
  glideTauMs: { label: 'Glide friction time constant (ms)', default: 325, min: 50, max: 2000, step: 5, group: 'Glide' },
  nearNowAhead: { label: 'Close to Now keeps its Label: ahead, this much of a screen (0: off)', default: 0.25, min: 0, max: 2, step: 0.05, group: 'Labels' },
  nearNowBehind: { label: 'Close to Now keeps its Label: behind, this much of a screen (0: off)', default: 0.125, min: 0, max: 2, step: 0.025, group: 'Labels' },
  unnamedReachHours: { label: 'Unnamed instants keep their Label out to (hours on screen)', default: 24, min: 1, max: 8760, step: 1, group: 'Labels' },
  cursorUnitPx: { label: 'The cursor shows seconds, minutes, hours… once one spans (px)', default: 2, min: 0.5, max: 60, step: 0.5, group: 'Labels' },
  secondsBelowTickMs: { label: 'Show seconds when ticks are finer than (ms)', default: 60000, min: 1000, max: 3600000, step: 1000, group: 'Labels' },
  zoneWatchSec: { label: 'Check whether the phone changed time zone every (s; also on opening the app)', default: 60, min: 5, max: 3600, step: 5, group: 'Labels' },
  doneFoldPx: { label: 'A done ✓ folds into its todo’s chip when closer than (px)', default: 48, min: 0, max: 300, step: 2, group: 'Todos' },
  spanFoldPx: { label: 'A span shorter on screen than this says its length in its start’s chip instead (px)', default: 16, min: 0, max: 200, step: 2, group: 'Labels' },
  spanLineScreens: { label: 'A span longer than this many screens draws as a line, not a box', default: 20, min: 1, max: 1000, step: 1, group: 'Labels' },
  countdownScreens: { label: 'A favorite’s lane to Now shows by itself while its far end is within this many screens', default: 4, min: 0.5, max: 100, step: 0.5, group: 'Labels' },
  planFoldPx: { label: 'A todo’s plan folds its length into the todo’s chip when shorter than (px; horizontal, vertical always folds)', default: 56, min: 0, max: 400, step: 2, group: 'Todos' },
  doneChargeMs: { label: 'Done box charges before it pops (ms; 0: pops at once)', default: 600, min: 0, max: 2000, step: 50, group: 'Todos' },
  doneInflowCount: { label: 'Motes rushing into a Done box', default: 28, min: 0, max: 120, step: 1, group: 'Todos' },
  sparkCount: { label: 'Confetti on Done', default: 42, min: 0, max: 200, step: 1, group: 'Todos' },
  sparkSpreadPx: { label: 'How far the confetti flies (px)', default: 140, min: 20, max: 600, step: 10, group: 'Todos' },
  sparkMs: { label: 'How long the confetti lasts (ms)', default: 1500, min: 300, max: 5000, step: 50, group: 'Todos' },
  notTodoTool: { label: 'Not a todo among a selected todo chip’s tools (it is always in the todo’s panel)', default: 0, min: 0, max: 1, step: 1, group: 'Todos', switch: true },
  recentTagCount: { label: 'Recent tags on the quick strip', default: 5, min: 1, max: 10, step: 1, group: 'Habits' },
  sunMarkReach: { label: 'A sunrise or sunset zoomed out past its icon is a Mark this many times further (×)', default: 3, min: 1, max: 20, step: 0.5, group: 'Labels' },
  emojiStepPx: { label: 'A tagged instant zoomed out shows its emoji alone, this big (px)', default: 28, min: 12, max: 40, step: 1, group: 'Habits' },
  tagMatchBeforeH: { label: 'A tag offers Done for its todo due up to this long before (h)', default: 4, min: 0, max: 24, step: 0.5, group: 'Habits' },
  tagMatchAfterH: { label: '…or up to this long after (h)', default: 1, min: 0, max: 24, step: 0.5, group: 'Habits' },
  timeClusterGapH: { label: 'Times of day this far apart are separate usual times (h)', default: 3, min: 1, max: 12, step: 0.5, group: 'Habits' },
  habitBreakDays: { label: 'Averages start again after a break this long (days; and 5 times the usual gap)', default: 14, min: 2, max: 365, step: 1, group: 'Habits' },
  lateShiftMin: { label: 'Done this late offers "It was at" or to move the next one (min)', default: 15, min: 0, max: 600, step: 5, group: 'Habits' },
} as const satisfies Record<string, TunableSpec>

export type TunableKey = keyof typeof SPECS
export type Tunables = Record<TunableKey, number>

export interface TunableDescriptor extends TunableSpec {
  key: TunableKey
}

const KEYS = Object.keys(SPECS) as TunableKey[]

/** Every tunable in display order, for the Settings list. */
export const TUNABLE_DESCRIPTORS: readonly TunableDescriptor[] = KEYS.map(key => ({ key, ...SPECS[key] }))

// Complete by construction: one entry per SPECS key.
export const DEFAULT_TUNABLES: Readonly<Tunables> = Object.freeze(
  Object.fromEntries(KEYS.map(key => [key, SPECS[key].default])) as Tunables,
)

const isKey = (k: string): k is TunableKey => Object.hasOwn(SPECS, k)

/** Clamps a value into the tunable's range. */
export function clampTunable(key: TunableKey, value: number): number {
  const { min, max } = SPECS[key]
  return Math.min(max, Math.max(min, value))
}

/**
 * Keeps only known keys with finite numbers, clamped into range. Use on anything
 * read from storage or typed by the user.
 */
export function sanitizeTunableOverrides(raw: unknown): Partial<Tunables> {
  const out: Partial<Tunables> = {}
  if (typeof raw !== 'object' || raw === null) return out
  for (const [k, v] of Object.entries(raw)) {
    if (isKey(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = clampTunable(k, v)
  }
  return out
}

/** Defaults with the (sanitized) overrides applied. */
export function resolveTunables(overrides: unknown = {}): Tunables {
  return { ...DEFAULT_TUNABLES, ...sanitizeTunableOverrides(overrides) }
}
