// Which way the timeline runs and where the Agenda goes, from the window size,
// the user's settings and session overrides (rotate button, Agenda toggle).
// Overrides last until the screen's shape class changes (phone turned, window
// resized past the threshold); then the settings apply again.

export type Orientation = 'horizontal' | 'vertical'
export type OrientationSetting = 'auto' | Orientation
export type ShapeClass = 'portrait' | 'landscape'

export type AgendaPlacement = 'bottom' | 'side' | 'drawer'
/** Where a pinned Agenda sits: a side panel on the left, or under the timeline (horizontal only). */
export type AgendaDock = 'side' | 'bottom'
export type AgendaChoice = AgendaDock | 'drawer'
export type AgendaSetting = 'auto' | AgendaChoice

export interface DockLimits { sideDockMinWidthPx: number; bottomDockMinHeightPx: number }

/** A stored Agenda setting; "docked" (before 0.14.2) docked where Auto does. */
export function sanitizeAgendaSetting(v: unknown): AgendaSetting {
  return v === 'side' || v === 'bottom' || v === 'drawer' ? v : 'auto'
}

export interface OrientationOverride {
  orientation: Orientation
  /** Shape class when the override was made. */
  shape: ShapeClass
}

export interface AgendaOverride {
  placement: AgendaChoice
  shape: ShapeClass
}

/**
 * Portrait when the window is taller than wide. With a previous class, switching
 * needs one side to be (1 + hysteresis)× the other, so a near-square window
 * doesn't flip back and forth while it is resized.
 */
export function shapeClass(w: number, h: number, previous: ShapeClass | null, hysteresis: number): ShapeClass {
  if (previous === null) return h > w ? 'portrait' : 'landscape'
  const k = 1 + hysteresis
  if (previous === 'portrait') return w >= h * k ? 'landscape' : 'portrait'
  return h >= w * k ? 'portrait' : 'landscape'
}

/** The rotate button's override wins while the shape is unchanged; otherwise the setting (Auto: time runs along the longer side). */
export function resolveOrientation(setting: OrientationSetting, override: OrientationOverride | null, shape: ShapeClass): Orientation {
  if (override && override.shape === shape) return override.orientation
  if (setting !== 'auto') return setting
  return shape === 'portrait' ? 'vertical' : 'horizontal'
}

/**
 * The docks this screen has room for, the layout's own first: horizontal puts the
 * Agenda under the timeline when tall enough, and beside it when wide enough;
 * vertical only beside it.
 */
export function agendaDocks(orientation: Orientation, w: number, h: number, limits: DockLimits): AgendaDock[] {
  const docks: AgendaDock[] = []
  if (orientation === 'horizontal' && h >= limits.bottomDockMinHeightPx) docks.push('bottom')
  if (w >= limits.sideDockMinWidthPx) docks.push('side')
  return docks
}

/**
 * Auto docks where the layout does (horizontal at the bottom when tall enough,
 * vertical at the side when wide enough), else the drawer. A dock picked (side or
 * bottom) is used when it fits, else the other dock that fits (so pinned stays
 * pinned), else the drawer.
 */
export function resolveAgendaPlacement(
  orientation: Orientation,
  setting: AgendaSetting,
  override: AgendaOverride | null,
  shape: ShapeClass,
  w: number,
  h: number,
  limits: DockLimits,
): AgendaPlacement {
  const want = override && override.shape === shape ? override.placement : setting
  if (want === 'drawer') return 'drawer'
  const docks = agendaDocks(orientation, w, h, limits)
  if (want === 'auto') {
    const natural: AgendaDock = orientation === 'horizontal' ? 'bottom' : 'side'
    return docks.includes(natural) ? natural : 'drawer'
  }
  return docks.includes(want) ? want : docks[0] ?? 'drawer'
}
