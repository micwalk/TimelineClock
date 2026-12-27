// User preferences. Appearance settings are applied as CSS custom properties so the
// theme tokens in styles/theme.css stay the single source of styling.
import { create } from 'zustand'
import { loadJson, saveJson } from './storage.ts'
import type { AgendaSetting, OrientationSetting } from '../domain/layoutMode.ts'
import { sanitizeAgendaSetting } from '../domain/layoutMode.ts'
import type { TunableKey, Tunables } from '../domain/tunables.ts'
import { clampTunable, resolveTunables, sanitizeTunableOverrides } from '../domain/tunables.ts'
import type { AlarmRingDefaults } from '../domain/alarmPicker.ts'
import type { SunEvent } from '../domain/sun.ts'
import type { Visibility } from '../domain/displayGroups.ts'
import { sanitizeGroupVisibility } from '../domain/displayGroups.ts'
import { SUN_EVENTS } from '../domain/sun.ts'
import { sanitizeRingDefaults } from '../domain/alarmPicker.ts'
import type { TodoTimes } from '../domain/todos.ts'
import { DEFAULT_TODO_TIMES, parseClockSetting } from '../domain/todos.ts'
import type { Place, SkyLocation, ZoneSettings } from '../domain/places.ts'
import { arrive, chooseTimelineZone, removePlace, sanitizePlaces, sanitizeSkyLocation, sanitizeZones, swapZones, timelineZone, viewZoneOf, withZoneLocation, zoneSkyLocation } from '../domain/places.ts'
import { phoneZone, setViewZone } from '../domain/zones.ts'
import type { HabitChart, NumbersAs } from '../domain/habits.ts'
import { sanitizeHabitCharts, sanitizeHabitNumbers, sanitizeTag } from '../domain/habits.ts'

export type VerticalDir = 'down' | 'up'

/** The timeline's sky shading: Auto follows the sun at the location (else a fixed 6a–6p day), Fixed always uses 6a–6p. */
export type SkyMode = 'auto' | 'fixed' | 'off'

/** The sky's colours: the sky's own, or Rainbow road (the rainbow through the day, stars, a rainbow axis). */
export type SkyStyle = 'sky' | 'rainbow'

export type { SkyLocation } from '../domain/places.ts'
export { sanitizeSkyLocation } from '../domain/places.ts'

const SETTINGS_KEY = 'timeline.settings.v1'

export interface SettingsState {
  /** Global glow intensity (CSS --glow): 0 = flat, 1 = default, 2 = extra neon. */
  glow: number
  /** The user's changes to behavior tunables; missing keys use the defaults. */
  tunables: Partial<Tunables>
  /** Which way the timeline runs; Auto follows the window's longer side. */
  orientation: OrientationSetting
  /** Vertical only: 'down' puts the future below Now. */
  verticalDir: VerticalDir
  /** Whether a drag or glide that comes to rest on empty time lands on the nearest tick. */
  tickSnap: boolean
  /** Stopwatch laps keep the start favorited (its span to Now shows the total) alongside the latest lap. */
  stopwatchKeepStart: boolean
  /** A selected chip's tools sit on a dark backing (both orientations), so lines and chips under them don't show through. */
  toolsBacked: boolean
  /** Where the Agenda lives: Auto docks when there is room, Docked prefers a dock, Drawer always uses the drawer. */
  agendaPlacement: AgendaSetting
  /** The Alarm picker's rings: what a new alarm starts with, and the warnings it offers. */
  alarmRings: AlarmRingDefaults
  /** Sky shading behind the timeline (#11). */
  sky: SkyMode
  skyStyle: SkyStyle
  /** Where the sky and sun times are computed for now: the primary zone's place (#9). */
  skyLocation: SkyLocation | null
  /** Saved places (#9): a name and a zone, with coordinates; one per zone. */
  places: Place[]
  /** The zone the timeline reads in (the phone's, when last seen) and the second labels. */
  zones: ZoneSettings
  /** The Now and Cursor tags add a line in the secondary zone. */
  tagsShowSecondary: boolean
  /** Zones the "where are you?" box has asked about (it asks once per zone). */
  placeAsked: string[]
  /** Which of sunrise and sunset show on the timeline (once a location is set); switched in the Agenda's Repeats tab. */
  sunEvents: SunEvent[]
  /** How each group shows by zoom (Label / Mark / Hidden: domain/displayGroups), by group key; missing keys use the defaults. */
  groupVisibility: Record<string, Visibility>
  /** Zoom strips' handles snap to the ladder's stops (else they slide freely). */
  stripSnap: boolean
  /** Clock changes (daylight saving) on the timeline. */
  dstShifts: boolean
  /** Solstices and equinoxes (domain/seasons) on the timeline. */
  seasons: boolean
  /** Todos' quick times (domain/todos quickChoices): Tonight and Tomorrow, "HH:MM". */
  todoTonight: string
  todoTomorrow: string
  /** The Done sound on ✓ (services/tones: a charge and a ding), and how loud (0–1); stored under their first names (a fanfare). */
  doneFanfare: boolean
  fanfareVolume: number
  /** The timeline shows only instants with these tags (docs/prd_habits.md §3.4; the Zoom dialog's Show); empty = everything. */
  timelineFilter: string[]
  /** Instants and todos whose emoji-in-name the review has seen (§2.3): not offered again. */
  tagReviewed: string[]
  /** Each habit page's chart, the tile last picked there (absent: Frequency). */
  habitCharts: Record<string, HabitChart>
  /** Whether each habit's numbers are added up or averaged, picked on its page (absent: by how they come, domain/habits NumberStats.as). */
  habitNumbers: Record<string, NumbersAs>
  /** Last layout version whose one-time migrations ran (see store/migrations.ts). */
  layoutVersion: number
}

/** The settings in untrusted JSON (storage or an imported file), with junk replaced by defaults. */
export function sanitizeSettings(raw: unknown): SettingsState {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    glow: typeof r.glow === 'number' && Number.isFinite(r.glow) ? Math.min(2, Math.max(0, r.glow)) : 1,
    tunables: sanitizeTunableOverrides(r.tunables),
    orientation: r.orientation === 'horizontal' || r.orientation === 'vertical' ? r.orientation : 'auto',
    verticalDir: r.verticalDir === 'up' ? 'up' : 'down',
    tickSnap: r.tickSnap !== false,
    stopwatchKeepStart: r.stopwatchKeepStart !== false,
    toolsBacked: r.toolsBacked !== false,
    agendaPlacement: sanitizeAgendaSetting(r.agendaPlacement),
    alarmRings: sanitizeRingDefaults(r.alarmRings),
    sky: r.sky === 'fixed' || r.sky === 'off' ? r.sky : 'auto',
    skyStyle: r.skyStyle === 'rainbow' ? 'rainbow' : 'sky',
    skyLocation: sanitizeSkyLocation(r.skyLocation),
    ...placesFrom(r),
    tagsShowSecondary: r.tagsShowSecondary !== false,
    placeAsked: Array.isArray(r.placeAsked) ? r.placeAsked.filter((z): z is string => typeof z === 'string').slice(-50) : [],
    dstShifts: r.dstShifts !== false,
    seasons: r.seasons !== false,
    // Was one on/off switch for both.
    sunEvents: r.sunEvents === false ? [] : Array.isArray(r.sunEvents) ? SUN_EVENTS.filter(e => (r.sunEvents as unknown[]).includes(e)) : [...SUN_EVENTS],
    groupVisibility: sanitizeGroupVisibility(r.groupVisibility ?? r.groupDisplay),
    stripSnap: r.stripSnap !== false,
    todoTonight: parseClockSetting(r.todoTonight) ? r.todoTonight as string : '19:00',
    todoTomorrow: parseClockSetting(r.todoTomorrow) ? r.todoTomorrow as string : '09:00',
    doneFanfare: r.doneFanfare !== false,
    fanfareVolume: typeof r.fanfareVolume === 'number' && Number.isFinite(r.fanfareVolume) ? Math.min(1, Math.max(0, r.fanfareVolume)) : 0.7,
    timelineFilter: Array.isArray(r.timelineFilter) ? [...new Set(r.timelineFilter.map(sanitizeTag).filter((t): t is string => !!t))].slice(0, 50) : [],
    tagReviewed: Array.isArray(r.tagReviewed) ? r.tagReviewed.filter((x): x is string => typeof x === 'string').slice(-5000) : [],
    habitCharts: sanitizeHabitCharts(r.habitCharts),
    habitNumbers: sanitizeHabitNumbers(r.habitNumbers),
    layoutVersion: typeof r.layoutVersion === 'number' && Number.isFinite(r.layoutVersion) ? r.layoutVersion : 0,
  }
}

/**
 * Places and zones from stored settings. Before places (#9) there was one sky location: it
 * becomes the place for the phone's zone now.
 */
function placesFrom(r: Record<string, unknown>): Pick<SettingsState, 'places' | 'zones'> {
  const phone = phoneZone()
  const zones = sanitizeZones(r.zones, phone)
  let places = sanitizePlaces(r.places)
  const loc = sanitizeSkyLocation(r.skyLocation)
  if (!Array.isArray(r.places) && loc) places = withZoneLocation([], zones.primary, loc)
  return { places, zones }
}

export const useSettings = create<SettingsState>(() => sanitizeSettings(loadJson<unknown>(SETTINGS_KEY, {})))

// The zone the timeline reads in (domain/zones displayZone): kept in step before anything renders.
// Reading relative to Now (#50), the clock zone is the one underneath (domain/places timelineZone).
setViewZone(viewZoneOf(useSettings.getState().zones))
useSettings.subscribe(s => setViewZone(viewZoneOf(s.zones)))

// The sky and sun times are for the timeline zone's place, else that zone's city (#9): derived
// from places and zones, kept in step here so every reader of `skyLocation` follows.
const syncSky = () => {
  const s = useSettings.getState()
  const want = zoneSkyLocation(s.places, timelineZone(s.zones))
  const have = s.skyLocation
  if (want?.lat !== have?.lat || want?.lon !== have?.lon || want?.name !== have?.name) useSettings.setState({ skyLocation: want })
}
syncSky()
useSettings.subscribe((s, prev) => { if (s.places !== prev.places || s.zones !== prev.zones) syncSky() })

useSettings.subscribe(s => saveJson(SETTINGS_KEY, { glow: s.glow, tunables: s.tunables, orientation: s.orientation, verticalDir: s.verticalDir, tickSnap: s.tickSnap, stopwatchKeepStart: s.stopwatchKeepStart, toolsBacked: s.toolsBacked, agendaPlacement: s.agendaPlacement, alarmRings: s.alarmRings, sky: s.sky, skyStyle: s.skyStyle, skyLocation: s.skyLocation, places: s.places, zones: s.zones, tagsShowSecondary: s.tagsShowSecondary, placeAsked: s.placeAsked, sunEvents: s.sunEvents, dstShifts: s.dstShifts, seasons: s.seasons, groupVisibility: s.groupVisibility, stripSnap: s.stripSnap, todoTonight: s.todoTonight, todoTomorrow: s.todoTomorrow, doneFanfare: s.doneFanfare, fanfareVolume: s.fanfareVolume, timelineFilter: s.timelineFilter, tagReviewed: s.tagReviewed, habitCharts: s.habitCharts, habitNumbers: s.habitNumbers, layoutVersion: s.layoutVersion }))

/** Mirrors appearance settings onto the document root. */
export function applySettingsToDocument() {
  const apply = (s: SettingsState) => {
    document.documentElement.style.setProperty('--glow', String(s.glow))
    // theme.css swaps the sky tokens (and the axis) for Rainbow road.
    if (s.skyStyle === 'rainbow') document.documentElement.dataset.sky = 'rainbow'
    else delete document.documentElement.dataset.sky
    // timeline.css backs the tool rows under chips while this is on.
    if (s.toolsBacked) document.documentElement.dataset.toolsBacked = ''
    else delete document.documentElement.dataset.toolsBacked
  }
  apply(useSettings.getState())
  useSettings.subscribe(apply)
}

/** Todos' Tonight and Tomorrow times (Settings › Alarms). */
export const getTodoTimes = (): TodoTimes => {
  const s = useSettings.getState()
  return { tonight: parseClockSetting(s.todoTonight) ?? DEFAULT_TODO_TIMES.tonight, tomorrow: parseClockSetting(s.todoTomorrow) ?? DEFAULT_TODO_TIMES.tomorrow }
}

/** Every tunable, with the user's changes applied. Read it when acting, not once at import. */
export const getTunables = (): Tunables => resolveTunables(useSettings.getState().tunables)

export const settings = {
  setGlow: (glow: number) => useSettings.setState({ glow }),
  setOrientation: (orientation: OrientationSetting) => useSettings.setState({ orientation }),
  setVerticalDir: (verticalDir: VerticalDir) => useSettings.setState({ verticalDir }),
  setTickSnap: (tickSnap: boolean) => useSettings.setState({ tickSnap }),
  setStopwatchKeepStart: (stopwatchKeepStart: boolean) => useSettings.setState({ stopwatchKeepStart }),
  setToolsBacked: (toolsBacked: boolean) => useSettings.setState({ toolsBacked }),
  setAgendaPlacement: (agendaPlacement: AgendaSetting) => useSettings.setState({ agendaPlacement }),
  setSky: (sky: SkyMode) => useSettings.setState({ sky }),
  setSkyStyle: (skyStyle: SkyStyle) => useSettings.setState({ skyStyle }),
  setDstShifts: (dstShifts: boolean) => useSettings.setState({ dstShifts }),
  setSeasons: (seasons: boolean) => useSettings.setState({ seasons }),
  /** Shows or hides sunrises (or sunsets) on the timeline. */
  setSunEventShown: (event: SunEvent, shown: boolean) =>
    useSettings.setState(s => ({ sunEvents: SUN_EVENTS.filter(e => (e === event ? shown : s.sunEvents.includes(e))) })),
  setStripSnap: (stripSnap: boolean) => useSettings.setState({ stripSnap }),
  setTodoTime: (which: 'todoTonight' | 'todoTomorrow', hhmm: string) => { if (parseClockSetting(hhmm)) useSettings.setState({ [which]: hhmm }) },
  setDoneFanfare: (doneFanfare: boolean) => useSettings.setState({ doneFanfare }),
  setFanfareVolume: (v: number) => { if (Number.isFinite(v)) useSettings.setState({ fanfareVolume: Math.min(1, Math.max(0, v)) }) },
  setGroupVisibility: (key: string, v: Visibility) => useSettings.setState(s => ({ groupVisibility: { ...s.groupVisibility, [key]: v } })),
  /** Back to the group's default visibility. */
  resetGroupVisibility: (key: string) => useSettings.setState(s => {
    const next = { ...s.groupVisibility }
    delete next[key]
    return { groupVisibility: next }
  }),
  /** Sets where the sky and sun times are for: the location of the timeline zone's place (made if missing). */
  setSkyLocation: (loc: SkyLocation | null) => useSettings.setState(s => ({
    places: withZoneLocation(s.places, timelineZone(s.zones), loc && sanitizeSkyLocation(loc)),
  })),
  /** The saved places (the sky follows the timeline zone's: see `skyLocation` below). */
  setPlaces: (places: Place[]) => useSettings.setState({ places: sanitizePlaces(places) }),
  /** The zone the timeline reads in (the phone's: follow the phone again). */
  /** Deletes a place; the last of a zone in use takes that zone with it (domain/places removePlace). */
  removePlace: (placeId: string) => useSettings.setState(s => {
    const r = removePlace(s.places, s.zones, placeId)
    return { places: sanitizePlaces(r.places), zones: r.zones }
  }),
  setTimelineZone: (zone: string) => useSettings.setState(s => ({ zones: chooseTimelineZone(s.zones, zone) })),
  /** The zone pill's tap: the timeline's zone and the second labels' trade places. */
  swapZones: () => useSettings.setState(s => ({ zones: swapZones(s.zones) })),
  /** The second labels: a zone, 'relative' (distance to Now), or none. */
  setSecondaryZone: (secondary: string | null) => useSettings.setState(s => ({ zones: { ...s.zones, secondary } })),
  setTagsShowSecondary: (tagsShowSecondary: boolean) => useSettings.setState({ tagsShowSecondary }),
  markPlaceAsked: (zone: string) => useSettings.setState(s => (s.placeAsked.includes(zone) ? s : { placeAsked: [...s.placeAsked, zone].slice(-50) })),
  /**
   * The phone is in `phone` now (services/zoneWatch): it becomes the primary zone and the one it
   * left the secondary (the sky follows the timeline's zone). Returns the zone it left, or null
   * when nothing changed.
   */
  arrive: (phone: string): string | null => {
    const s = useSettings.getState()
    if (s.zones.primary === phone) return null
    const left = s.zones.primary
    useSettings.setState({ zones: arrive(s.zones, phone) })
    return left
  },
  setLayoutVersion: (layoutVersion: number) => useSettings.setState({ layoutVersion }),
  /** The timeline's tag filter (the Zoom dialog's Show): these tags only; empty shows everything. */
  setTimelineFilter: (tags: readonly string[]) => useSettings.setState({ timelineFilter: [...new Set(tags)] }),
  /** The chart a habit's page shows (its tile picked), kept for next time; null forgets it. */
  setHabitChart: (tag: string, chart: HabitChart | null) => useSettings.setState(s => {
    const { [tag]: _old, ...rest } = s.habitCharts
    void _old
    return { habitCharts: chart ? { ...rest, [tag]: chart } : rest }
  }),
  setHabitNumbers: (tag: string, as: NumbersAs) => useSettings.setState(s => ({ habitNumbers: { ...s.habitNumbers, [tag]: as } })),
  /** Names the emoji review has seen (they aren't offered again). */
  markTagReviewed: (ids: readonly string[]) => useSettings.setState(s => ({ tagReviewed: [...new Set([...s.tagReviewed, ...ids])].slice(-5000) })),
  setAlarmRings: (alarmRings: AlarmRingDefaults) => useSettings.setState({ alarmRings: sanitizeRingDefaults(alarmRings) }),
  setTunable: (key: TunableKey, value: number) => {
    if (!Number.isFinite(value)) return
    useSettings.setState(s => ({ tunables: { ...s.tunables, [key]: clampTunable(key, value) } }))
  },
  resetTunable: (key: TunableKey) =>
    useSettings.setState(s => {
      const next = { ...s.tunables }
      delete next[key]
      return { tunables: next }
    }),
}
