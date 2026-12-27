// The Agenda's Alarms tab (TLC-3): every alarm, like a clock app's list (domain/alarmList).
//   Repeating: a series per row: time, name, how it repeats, its warnings, the next ring, and a
//              switch that pauses it.
//   Upcoming:  one-off alarms, soonest first, each with a button that cancels them.
//   Recent:    what rang in the last day and how it was answered.
// A row goes to its instant on the timeline. The Groups tab (RepeatsList) has three sections:
// System (sunrise and sunset, #11, daylight saving time and the solstices and equinoxes; their
// switches show or hide them on the timeline), your groups (CollectionRows), then Repeating: every series, alarms or not, with the
// same rows. Sun and series rows have an adjust button that opens their zoom strip (#10: Label,
// Mark or Hidden by zoom).
import { NothingFound } from './AgendaSearch.tsx'
import type { AgendaSearch } from '../../hooks/useAgendaSearch.ts'
import { useAgendaSearch } from '../../hooks/useAgendaSearch.ts'
import { CollectionRows } from './CollectionRows.tsx'
import { LABELS, MARKS } from '../../config/labels.ts'
import { useMemo } from 'react'
import { AdjustmentsHorizontalIcon, BellSlashIcon, ClockIcon, GlobeAmericasIcon, PencilIcon, PlusIcon, SunIcon } from '@heroicons/react/20/solid'
import { GroupZoomStrip } from './ZoomStrip.tsx'
import { SUN_GROUP } from '../../domain/displayGroups.ts'
import { useUi } from '../../store/ui.ts'
import { useFrameValue } from '../../engine/hooks.ts'
import { LiveText } from '../../engine/LiveText.tsx'
import type { RepeatRow } from '../../domain/alarmList.ts'
import { alarmList, repeatList } from '../../domain/alarmList.ts'
import type { SeriesRecord } from '../../domain/series.ts'
import type { AlarmAnswer, InstantRecord } from '../../domain/entities.ts'
import { LOCAL_ZONE, describeSeries, endsText, occurrenceTs, seriesTag, seriesZone } from '../../domain/series.ts'
import type { Place } from '../../domain/places.ts'
import { zoneShort } from '../../domain/places.ts'
import { displayZone } from '../../domain/zones.ts'
import type { SunEvent } from '../../domain/sun.ts'
import { SUN_EVENTS, sunEventName, sunRowTimes } from '../../domain/sun.ts'
import { settings, useSettings } from '../../store/settings.ts'
import { formatClockCompact, formatDuration, formatMonthDay, formatRelativeShort } from '../../domain/format.ts'
import { describeShift, dstShifts } from '../../domain/dst.ts'
import { nextSeasonEvent, seasonName } from '../../domain/seasons.ts'
import { storedInstants } from '../../domain/entities.ts'
import { useEntities, useNames } from '../../store/entities.ts'
import type { Names } from '../../domain/names.ts'
import { useLayout } from '../../store/layout.ts'
import { ui } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { IconButton } from '../common/IconButton.tsx'

/** How a recent alarm was answered. */
const ANSWER_TEXT: Record<AlarmAnswer, string> = { dismissed: 'Dismissed', snoozed: 'Snoozed', chimed: 'Chimed' }

/** A row that goes somewhere: in the drawer, close it so the result is not hidden behind it. */
function go(instantId: string | null | undefined) {
  if (!instantId) return
  act.revealInstant(instantId)
  if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
}

const bySecond = (f: { now: number }) => Math.floor(f.now / 1000)
const byMinute = (f: { now: number }) => Math.floor(f.now / 60_000)
const warningsText = (offsets: readonly number[]) => {
  const w = offsets.filter(o => o > 0).sort((a, b) => a - b)
  const after = offsets.filter(o => o < 0).sort((a, b) => b - a)
  return [
    w.length > 0 ? `${offsets.includes(0) ? 'warns' : 'only warns'} ${w.map(o => formatDuration(o, { exact: true })).join(', ')} before` : '',
    after.length > 0 ? `rings ${after.map(o => formatDuration(-o, { exact: true })).join(', ')} after` : '',
  ].filter(Boolean).join(', ')
}

const seriesName = (names: Names, series: SeriesRecord) => names.series(series) ?? (series.alarms.length > 0 ? 'Alarm' : 'Repeat')
/** A series' row found by its name, its habit or how it repeats ("daily", "Tue"). */
const seriesFound = (search: AgendaSearch, names: Names, series: SeriesRecord) =>
  !search.on || search.has(seriesName(names, series), search.habit(seriesTag(series)), describeSeries(series), series.sun ? sunEventName(series.sun.event) : '')

export function AlarmsList() {
  const search = useAgendaSearch()
  const names = useNames()
  const instants = storedInstants(useEntities(s => s.instants))
  const groups = useEntities(s => s.groups ?? [])
  const todos = useEntities(s => s.todos)
  // The lists change as alarms come due; a minute is fine-grained enough (times are live below).
  const minute = useFrameValue(byMinute)
  const all = useMemo(() => alarmList(instants, groups, minute * 60_000, todos), [instants, groups, minute, todos])
  const empty = all.repeating.length === 0 && all.upcoming.length === 0 && all.recent.length === 0
  const instFound = (i: InstantRecord) => search.has(names.of(i), search.habit(i.tag), i.note)
  const list = !search.on ? all : {
    repeating: all.repeating.filter(r => seriesFound(search, names, r.series)),
    upcoming: all.upcoming.filter(r => instFound(r.inst)),
    recent: all.recent.filter(r => instFound(r.inst)),
  }

  const newAlarm = (
    <button type="button" className="alarms-new glow-box" onClick={() => ui.openAlarmEditor(null)}>
      <PlusIcon aria-hidden /> New alarm
    </button>
  )
  if (empty) {
    return (
      <div className="alarms-list">
        {newAlarm}
        <p className="alarms-empty">No alarms yet. Set one here, with the <b>Alarm</b> button (L), or with the bell on any instant.</p>
      </div>
    )
  }
  return (
    <div className="alarms-list">
      {newAlarm}
      {list.repeating.length + list.upcoming.length + list.recent.length === 0 && <NothingFound />}
      {list.repeating.length > 0 && <h3 className="alarms-list__head">Repeating</h3>}
      {list.repeating.map(({ series, next, nextRing }) => <SeriesRow key={series.id} series={series} next={next} when={nextRing} />)}

      {list.upcoming.length > 0 && <h3 className="alarms-list__head">Upcoming</h3>}
      {list.upcoming.map(({ inst, nextRing, count }) => (
        <div key={inst.id} className="alarm-row glow-box" role="button" tabIndex={0}
          onClick={() => go(inst.id)} onKeyDown={e => { if (e.key === 'Enter') go(inst.id) }}>
          <span className="alarm-row__time mono">{formatClockCompact(inst.tsEpochMs, false)}</span>
          <span className="alarm-row__main">
            <span className="alarm-row__name">{names.of(inst)}</span>
            <span className="alarm-row__sub">{[count > 1 ? `${count} alarms` : '', warningsText((inst.alarms ?? []).filter(a => !a.answered).map(a => a.offsetMs))].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="alarm-row__when"><LiveText watch={bySecond} compute={f => formatRelativeShort(nextRing - f.now)} /></span>
          <IconButton icon={BellSlashIcon} label={`Cancel ${count > 1 ? `${count} alarms` : 'alarm'} for ${names.of(inst)}`} color="var(--c-alarm)" bare
            onClick={() => act.cancelAlarms(inst.id)} />
        </div>
      ))}

      {list.recent.length > 0 && <h3 className="alarms-list__head">Recent</h3>}
      {list.recent.map(({ inst, alarm, ringTs, answered }) => (
        <div key={`${inst.id}|${alarm.id}`} className="alarm-row alarm-row--past glow-box" role="button" tabIndex={0}
          onClick={() => go(inst.id)} onKeyDown={e => { if (e.key === 'Enter') go(inst.id) }}>
          <span className="alarm-row__time mono">{formatClockCompact(ringTs, false)}</span>
          <span className="alarm-row__main">
            <span className="alarm-row__name">{names.of(inst)}</span>
            <span className="alarm-row__sub">{ANSWER_TEXT[answered]}</span>
          </span>
          <span className="alarm-row__when"><LiveText watch={bySecond} compute={f => formatRelativeShort(ringTs - f.now)} /></span>
          <span />
        </div>
      ))}
    </div>
  )
}

/** The Groups tab's adjust button: opens (or closes) the row's zoom strip, shown under the row. */
function AdjustButton({ rowKey, name }: { rowKey: string; name: string }) {
  const open = useUi(s => s.groupOpen === rowKey)
  return (
    <IconButton icon={AdjustmentsHorizontalIcon} label={`Visibility of ${name}`} color="var(--ink-dim)" bare pressed={open}
      onClick={() => ui.setGroupOpen(open ? null : rowKey)} />
  )
}

/** The row's zoom strip, when its adjust button opened it. */
function StripIfOpen({ rowKey, groupKey }: { rowKey: string; groupKey: string }) {
  const open = useUi(s => s.groupOpen === rowKey)
  return open ? <GroupZoomStrip groupKey={groupKey} /> : null
}

/** A series: its time, name, how it repeats, its warnings, when next (`when`), edit, and a pause switch (and in the Groups tab, its zoom strip). */
/** A repeat on another zone's clock than the phone's says so (#9): "7:00a LA"; "local time" for one that follows the phone. */
function zoneNote(series: SeriesRecord, places: readonly Place[]): string {
  if (series.sun) return ''
  if (series.zone === LOCAL_ZONE) return 'local time'
  const zone = seriesZone(series)
  return zone && zone !== displayZone() ? `${formatClockCompact(occurrenceTs(series, series.from), false, zone)} ${zoneShort(places, zone)}` : ''
}

function SeriesRow({ series, next, when, groups = false }: { series: SeriesRecord; next: InstantRecord | null; when: number | null; groups?: boolean }) {
  const places = useSettings(s => s.places)
  const name = seriesName(useNames(), series)
  return (
    <div className={`alarm-row alarm-row--series glow-box${series.paused ? ' is-paused' : ''}`} role="button" tabIndex={0}
      onClick={() => go(next?.id)} onKeyDown={e => { if (e.key === 'Enter') go(next?.id) }}>
      {/* Every N minutes or hours: its next one (its start says little). */}
      <span className="alarm-row__time mono">{series.sun ? sunEventName(series.sun.event) : formatClockCompact(series.repeat.kind === 'minutes' && next ? next.tsEpochMs : occurrenceTs(series, series.from), false)}</span>
      <span className="alarm-row__main">
        <span className="alarm-row__name">{name}</span>
        <span className="alarm-row__sub">{[[describeSeries(series), endsText(series, Date.now())].filter(Boolean).join(', '), zoneNote(series, places), series.alarms.length > 0 ? warningsText(series.alarms) : 'no alarm'].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="alarm-row__when">
        {series.paused ? 'Paused' : when !== null ? <LiveText watch={bySecond} compute={f => formatRelativeShort(when - f.now)} /> : '—'}
      </span>
      <span className="alarm-row__tools" onClick={e => e.stopPropagation()}>
        {groups && <AdjustButton rowKey={series.id} name={name} />}
        <IconButton icon={PencilIcon} label={`Edit ${name}`} color="var(--c-alarm)" bare
          onClick={() => ui.openAlarmEditor(series.id)} />
      </span>
      <button type="button" role="switch" aria-checked={!series.paused} aria-label={series.paused ? `Turn ${name} on` : `Pause ${name}`}
        className={`alarm-switch${series.paused ? '' : ' is-on'}`}
        onClick={e => { e.stopPropagation(); act.setSeriesPaused(series.id, !series.paused) }}>
        <span className="alarm-switch__knob" />
      </button>
    </div>
  )
}

/** The Agenda's Groups tab: the system's computed instants, your groups, then every repeating series, alarms or not. */
export function RepeatsList() {
  const instants = storedInstants(useEntities(s => s.instants))
  const groups = useEntities(s => s.groups ?? [])
  const todos = useEntities(s => s.todos)
  const minute = useFrameValue(byMinute)
  const rows = useMemo(() => repeatList(instants, groups, minute * 60_000, todos), [instants, groups, minute, todos])
  const search = useAgendaSearch()
  const names = useNames()
  const collections = useEntities(s => s.collections)
  const lat = useSettings(s => s.skyLocation?.lat)
  if (search.on) {
    const sun = SUN_EVENTS.filter(e => search.has(sunEventName(e)))
    const dst = search.has(DST_NAME, 'clock changes saving')
    const seasons = search.has(SEASONS_NAME, seasonName(nextSeasonEvent(minute * 60_000).kind, lat))
    const mine = collections.filter(c => search.has(c.label || LABELS.defaultGroup))
    const repeats = rows.filter(r => seriesFound(search, names, r.series))
    if (sun.length + mine.length + repeats.length === 0 && !dst && !seasons) return <div className="alarms-list"><NothingFound /></div>
    return (
      <div className="alarms-list">
        {(sun.length > 0 || dst || seasons) && <h3 className="alarms-list__head">System</h3>}
        {sun.length > 0 && <SunRows minute={minute} events={sun} />}
        {dst && <DstRow minute={minute} />}
        {seasons && <SeasonsRow minute={minute} />}
        {mine.length > 0 && <h3 className="alarms-list__head">Your groups</h3>}
        {mine.length > 0 && <CollectionRows only={mine} />}
        {repeats.length > 0 && <h3 className="alarms-list__head">Repeating</h3>}
        {repeats.map(repeatRow)}
      </div>
    )
  }
  return (
    <div className="alarms-list">
      <h3 className="alarms-list__head">System</h3>
      <SunRows minute={minute} />
      <DstRow minute={minute} />
      <SeasonsRow minute={minute} />
      <h3 className="alarms-list__head">Your groups</h3>
      <CollectionRows />
      <h3 className="alarms-list__head">Repeating</h3>
      {rows.length === 0
        ? <p className="alarms-empty">Nothing repeats yet. Select any instant and use its <b>{MARKS.repeat}</b> tool, or set a repeating alarm with the <b>Alarm</b> button (L).</p>
        : rows.map(repeatRow)}
    </div>
  )
}

const repeatRow = ({ series, next }: RepeatRow) => (
  <div key={series.id} className="group-row">
    <SeriesRow series={series} next={next} when={next?.tsEpochMs ?? null} groups />
    <StripIfOpen rowKey={series.id} groupKey={series.id} />
  </div>
)

/**
 * Sunrise and sunset (#11): they repeat every day by themselves. The rows follow the part of the day
 * you are in (domain/sun sunRowTimes): by day, since sunrise and until sunset; by night, since
 * sunset and until sunrise. Each row's switch shows or hides its chips on the timeline; a tap goes
 * to its time. Without a location, one row says where to set it.
 */
function SunRows({ minute, events = SUN_EVENTS }: { minute: number; events?: readonly SunEvent[] }) {
  const loc = useSettings(s => s.skyLocation)
  const shown = useSettings(s => s.sunEvents)
  if (!loc) {
    return (
      <div className="alarm-row alarm-row--sun glow-box">
        <SunIcon className="alarm-row__time alarm-row__sun" aria-hidden />
        <span className="alarm-row__main">
          <span className="alarm-row__name">Sunrise and sunset</span>
          <span className="alarm-row__sub">Set where you are in Settings › Places and zones to see them</span>
        </span>
      </div>
    )
  }
  const times = sunRowTimes(minute * 60_000, loc)
  return <>{events.map(e => (
    <div key={e} className="group-row">
      <SunRow event={e} on={shown.includes(e)} at={times[e]} place={loc.name.split(',')[0]} />
      {/* Sunrise and sunset share one group (they gather together). */}
      <StripIfOpen rowKey={`sun:${e}`} groupKey={SUN_GROUP} />
    </div>
  ))}</>
}

const DST_NAME = 'Daylight Savings Time'
const SEASONS_NAME = 'Solstices and equinoxes'

/** How far ahead the clock-change row looks for the next change (they come twice a year). */
const DST_LOOKAHEAD_MS = 400 * 24 * 3_600_000

/**
 * Daylight saving time's clock changes: the next one, and a switch that shows or hides them on the
 * timeline (Settings › Timeline has the same switch). A tap goes to it. Where the clocks never
 * change, the row says so.
 */
function DstRow({ minute }: { minute: number }) {
  const on = useSettings(s => s.dstShifts)
  // A change is found by scanning a day at a time: once a day is plenty.
  const day = Math.floor(minute / 1440)
  const shifts = useMemo(() => dstShifts(day * 86_400_000, day * 86_400_000 + DST_LOOKAHEAD_MS), [day])
  const next = shifts.find(sh => sh.ts > minute * 60_000) ?? null
  const name = DST_NAME
  const goNext = () => {
    if (!next) return
    act.focusCursorAt(next.ts)
    if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
  }
  return (
    <div className={`alarm-row alarm-row--dst glow-box${on ? '' : ' is-paused'}`} role="button" tabIndex={0}
      onClick={goNext} onKeyDown={e => { if (e.key === 'Enter') goNext() }}>
      <span className="alarm-row__time mono">{next ? formatMonthDay(next.ts, minute * 60_000) : '—'}</span>
      <span className="alarm-row__main">
        <span className="alarm-row__name"><ClockIcon className="alarm-row__dst" aria-hidden /> {name}</span>
        <span className="alarm-row__sub">{next ? describeShift(next) : 'The clocks don’t change here'}</span>
      </span>
      <span className="alarm-row__when">
        {!on ? 'Hidden' : next ? <LiveText watch={bySecond} compute={f => formatRelativeShort(next.ts - f.now)} /> : ''}
      </span>
      <span />
      <button type="button" role="switch" aria-checked={on} aria-label={on ? 'Hide daylight saving time changes on the timeline' : 'Show daylight saving time changes on the timeline'}
        className={`alarm-switch${on ? ' is-on' : ''}`}
        onClick={e => { e.stopPropagation(); settings.setDstShifts(!on) }}>
        <span className="alarm-switch__knob" />
      </button>
    </div>
  )
}

/**
 * Solstices and equinoxes (domain/seasons): the next one and how long until it, and a switch that
 * shows or hides them on the timeline. A tap goes to it.
 */
function SeasonsRow({ minute }: { minute: number }) {
  const on = useSettings(s => s.seasons)
  const lat = useSettings(s => s.skyLocation?.lat)
  const next = nextSeasonEvent(minute * 60_000)
  const goNext = () => {
    act.focusCursorAt(next.ts)
    if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
  }
  return (
    <div className={`alarm-row alarm-row--dst glow-box${on ? '' : ' is-paused'}`} role="button" tabIndex={0}
      onClick={goNext} onKeyDown={e => { if (e.key === 'Enter') goNext() }}>
      <span className="alarm-row__time mono">{formatMonthDay(next.ts, minute * 60_000)}</span>
      <span className="alarm-row__main">
        <span className="alarm-row__name"><GlobeAmericasIcon className="alarm-row__dst" aria-hidden /> {SEASONS_NAME}</span>
        <span className="alarm-row__sub">{seasonName(next.kind, lat)} · {formatClockCompact(next.ts, false)}</span>
      </span>
      <span className="alarm-row__when">
        {on ? <LiveText watch={bySecond} compute={f => formatRelativeShort(next.ts - f.now)} /> : 'Hidden'}
      </span>
      <span />
      <button type="button" role="switch" aria-checked={on} aria-label={on ? 'Hide solstices and equinoxes on the timeline' : 'Show solstices and equinoxes on the timeline'}
        className={`alarm-switch${on ? ' is-on' : ''}`}
        onClick={e => { e.stopPropagation(); settings.setSeasons(!on) }}>
        <span className="alarm-switch__knob" />
      </button>
    </div>
  )
}

function SunRow({ event, on, at, place }: { event: SunEvent; on: boolean; at: number | null; place: string }) {
  const name = sunEventName(event)
  const goNext = () => {
    if (at === null) return
    act.focusCursorAt(at)
    if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
  }
  return (
    <div className={`alarm-row alarm-row--sun glow-box${on ? '' : ' is-paused'}`} role="button" tabIndex={0}
      onClick={goNext} onKeyDown={e => { if (e.key === 'Enter') goNext() }}>
      <span className="alarm-row__time mono">{at !== null ? formatClockCompact(at, false) : '—'}</span>
      <span className="alarm-row__main">
        <span className="alarm-row__name"><SunIcon className="alarm-row__sun" aria-hidden /> {name}</span>
        <span className="alarm-row__sub">{['Daily', place].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="alarm-row__when">
        {!on ? 'Hidden' : at !== null ? <LiveText watch={bySecond} compute={f => formatRelativeShort(at - f.now)} /> : '—'}
      </span>
      <span className="alarm-row__tools" onClick={ev => ev.stopPropagation()}><AdjustButton rowKey={`sun:${event}`} name="sunrise and sunset" /></span>
      <button type="button" role="switch" aria-checked={on} aria-label={on ? `Hide ${name.toLowerCase()} on the timeline` : `Show ${name.toLowerCase()} on the timeline`}
        className={`alarm-switch${on ? ' is-on' : ''}`}
        onClick={e => { e.stopPropagation(); settings.setSunEventShown(event, !on) }}>
        <span className="alarm-switch__knob" />
      </button>
    </div>
  )
}
