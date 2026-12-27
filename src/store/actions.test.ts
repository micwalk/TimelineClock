import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entities, useEntities } from './entities.ts'
import { initialViewState, useView } from './view.ts'
import { useAlarms } from './alarms.ts'
import { ringKey } from '../domain/alarms.ts'
import * as act from './actions.ts'
import { engine } from '../engine/viewportEngine.ts'
import { HOUR, MINUTE } from '../domain/time.ts'
import { EVERY_DAY, dateKey } from '../domain/series.ts'
import { nearestFinestTick } from '../domain/ticks.ts'
import { settings, useSettings } from './settings.ts'
import { backupText, parseBackup } from '../domain/backup.ts'
import { useUi } from './ui.ts'
import { useQuick } from './quick.ts'
import { IDLE_STOPWATCH } from '../domain/quickCreate.ts'
import { nextSunEvent } from '../domain/sun.ts'
import { isAtSun, sunVirtualId, virtualSunEvents } from '../domain/sunEvents.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [] })
})

const instant = (id: string) => entities.getInstant(id)!
const view = () => useView.getState()

describe('Timer and Stopwatch buttons', () => {
  beforeEach(() => {
    useQuick.setState({ stopwatch: IDLE_STOPWATCH, recentTimers: [] })
    useSettings.setState({ stopwatchKeepStart: true })
  })
  const spans = () => useEntities.getState().spans
  const sw = () => useQuick.getState().stopwatch

  it('a timer is an instant at Now, an alarmed instant later tracked to Now, and the span between', () => {
    const endId = act.startTimer(13 * MINUTE)
    const now = engine.sample().now
    const [start, end] = useEntities.getState().instants
    expect(end.id).toBe(endId)
    expect(start).toMatchObject({ ownName: '' })
    expect(Math.abs(start.tsEpochMs - now)).toBeLessThan(1000)
    expect(end).toMatchObject({ ownName: '13m timer', alarms: [{ offsetMs: 0 }], favorite: true, tsEpochMs: start.tsEpochMs + 13 * MINUTE })
    expect(entities.nowSpanOf(end.id)?.visible).toBe(true)
    expect(spans().find(sp => !sp.endIsNow)).toMatchObject({ startInstantId: start.id, endInstantId: end.id, label: '13m timer', visible: true })
    expect(useQuick.getState().recentTimers).toEqual([13 * MINUTE])
    // The view follows Now, zoomed so the end sits 80% of the way to the edge.
    expect(view().viewFocusMode).toBe('now')
    expect(view().timeWidth).toBeCloseTo((2 * 13 * MINUTE) / 0.8, -3)
  })

  it('a stopwatch focuses and selects its span to Now, starting at a 30 s view', () => {
    useView.setState({ timeWidth: 6 * HOUR })
    act.startStopwatch()
    const [s0] = sw().marks
    const tracked = entities.nowSpanOf(s0)!
    expect(view()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: tracked.id, selectedSpanId: tracked.id, timeWidth: 30_000 })
    // A lap keeps the whole run in view (the start's span to Now); Stop focuses the span it closed.
    act.lapStopwatch()
    const [, l1] = sw().marks
    expect(view().focusedSpanId).toBe(tracked.id)
    act.stopStopwatch()
    const [, , stop] = sw().marks
    // Stop saves the whole run, start to stop, as a "Stopwatch" span, and focuses and selects it.
    const run = spans().find(sp => sp.startInstantId === s0 && sp.endInstantId === stop)!
    expect(run).toMatchObject({ label: 'Stopwatch', visible: true })
    expect(view()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: run.id, selectedSpanId: run.id })
    // The last lap is still saved too.
    expect(spans().some(sp => sp.startInstantId === l1 && sp.endInstantId === stop)).toBe(true)
  })

  it('a stopwatch tracks its start, moves tracking to each lap, and keeps each lap as a span', () => {
    act.startStopwatch()
    const [s0] = sw().marks
    expect(instant(s0)).toMatchObject({ ownName: 'Stopwatch', favorite: true })
    expect(entities.nowSpanOf(s0)?.visible).toBe(true)

    act.lapStopwatch()
    const [, l1] = sw().marks
    expect(instant(l1)).toMatchObject({ ownName: 'Lap 1', favorite: true })
    // By default the start stays favorited through laps: its span to Now is the total.
    expect(instant(s0).favorite).toBe(true)
    expect(entities.nowSpanOf(s0)?.visible).toBe(true)
    expect(entities.nowSpanOf(l1)?.visible).toBe(true)
    expect(spans().find(sp => sp.startInstantId === s0 && sp.endInstantId === l1)).toMatchObject({ label: 'Lap 1', visible: true })

    act.stopStopwatch()
    const [, , stop] = sw().marks
    expect(sw().stopped).toBe(true)
    expect(instant(stop).ownName).toBe('Stop')
    expect(entities.nowSpanOf(l1)).toBeUndefined()
    // Stopping ends tracking: the start is unfavorited too.
    expect(instant(s0).favorite).toBe(false)
    expect(spans().find(sp => sp.startInstantId === l1 && sp.endInstantId === stop)).toMatchObject({ label: 'Lap 2', visible: true })

    // Lap and Stop do nothing once stopped; Reset stops tracking and keeps the history.
    act.lapStopwatch()
    expect(sw().marks).toHaveLength(3)
    act.resetStopwatch()
    expect(sw()).toEqual(IDLE_STOPWATCH)
    expect(useEntities.getState().instants).toHaveLength(3)
  })

  it('a second lap unfavorites the first lap but keeps the start', () => {
    act.startStopwatch()
    act.lapStopwatch()
    act.lapStopwatch()
    const [s0, l1, l2] = sw().marks
    expect([instant(s0).favorite, instant(l1).favorite, instant(l2).favorite]).toEqual([true, false, true])
  })

  it('with "laps keep the start favorited" off, a lap moves the favorite to the new lap', () => {
    useSettings.setState({ stopwatchKeepStart: false })
    act.startStopwatch()
    act.lapStopwatch()
    const [s0, l1] = sw().marks
    expect([instant(s0).favorite, instant(l1).favorite]).toEqual([false, true])
    useSettings.setState({ stopwatchKeepStart: true })
  })

  it('deleting the focused run after Stop keeps the view where it is (no jump to an old center)', () => {
    useView.setState({ timeCenter: Date.now() - 30 * 24 * HOUR, timeWidth: 400 * HOUR }) // long out of date
    act.startStopwatch()
    act.stopStopwatch()
    expect(view().viewFocusMode).toBe('span')
    engine.cancelTransition()
    const before = engine.sample()
    act.deleteSpan(view().focusedSpanId!)
    expect(view().viewFocusMode).toBe('cursor')
    expect(view().timeCenter).toBeCloseTo(before.center, -2)
    expect(view().timeWidth).toBeCloseTo(before.end - before.start, -2)
  })

  it('stopping without laps saves the whole run as "Stopwatch"', () => {
    act.startStopwatch()
    act.stopStopwatch()
    const [s0, stop] = sw().marks
    expect(spans().find(sp => sp.startInstantId === s0 && sp.endInstantId === stop)?.label).toBe('Stopwatch')
    // No duplicate run span, and it's the one in focus.
    const runs = spans().filter(sp => sp.startInstantId === s0 && sp.endInstantId === stop)
    expect(runs).toHaveLength(1)
    expect(view().focusedSpanId).toBe(runs[0].id)
  })

  it('a lap and the stop save the spans to Now they end (the same records, so their lanes flow across)', () => {
    act.startStopwatch()
    const total = entities.nowSpanOf(sw().marks[0])!.id
    act.lapStopwatch()
    act.lapStopwatch()
    const [s0, l1, l2] = sw().marks
    const lap2 = entities.nowSpanOf(l1) // already ended: lap 2 was l1's span to Now
    expect(lap2).toBeUndefined()
    const tracked = entities.nowSpanOf(l2)!.id
    act.stopStopwatch()
    const [, , , stop] = sw().marks
    expect(entities.getSpan(tracked)).toMatchObject({ startInstantId: l2, endInstantId: stop, endIsNow: false, label: 'Lap 3' })
    expect(entities.getSpan(total)).toMatchObject({ startInstantId: s0, endInstantId: stop, endIsNow: false, label: 'Stopwatch' })
    expect(spans().filter(sp => sp.startInstantId === s0 && sp.endInstantId === stop)).toHaveLength(1)
    expect(view().focusedSpanId).toBe(total)
  })

  it('the stop on a running stopwatch’s lane stops the stopwatch', () => {
    act.startStopwatch()
    act.lapStopwatch()
    act.stopNowSpan(sw().marks[1])
    expect(sw().stopped).toBe(true)
    expect(sw().marks).toHaveLength(3)
  })

  it('reset while running stops tracking the current span', () => {
    act.startStopwatch()
    const [s0] = sw().marks
    act.resetStopwatch()
    expect(entities.nowSpanOf(s0)).toBeUndefined()
    expect(sw()).toEqual(IDLE_STOPWATCH)
  })

  it('deleting the stopwatch\'s instants makes it idle', () => {
    act.startStopwatch()
    act.deleteInstant(sw().marks[0])
    expect(sw()).toEqual(IDLE_STOPWATCH)
  })
})

describe('typing the time while moving an instant', () => {
  it('puts the instant at an offset from Now and finishes the move', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Leave')
    act.enterMove(id)
    engine.cancelTransition()
    act.moveInstantFromNow(30 * MINUTE)
    expect(Math.abs(instant(id).tsEpochMs - (engine.sample().now + 30 * MINUTE))).toBeLessThan(1000)
    expect(view()).toMatchObject({ moveMode: null, viewFocusMode: 'instant', focusedInstantId: id })
  })

  it('puts the instant at a clock time on the same day', () => {
    const day = new Date(Date.now() + 2 * HOUR)
    const id = entities.createInstant(day.getTime(), 'Leave')
    act.enterMove(id)
    engine.cancelTransition()
    act.moveInstantToClock(9, 15, 0)
    const d = new Date(instant(id).tsEpochMs)
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([day.getDate(), 9, 15])
  })
})

describe('notification permission', () => {
  let requestPermission: ReturnType<typeof vi.fn>
  beforeEach(() => {
    requestPermission = vi.fn().mockResolvedValue('granted')
    vi.stubGlobal('Notification', { permission: 'default', requestPermission })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('is not asked for when dropping instants', () => {
    act.dropInstant()
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('is asked for when a bell is set or a timer started', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Wake')
    act.addAlarm(id)
    expect(requestPermission).toHaveBeenCalledTimes(1)
    act.startTimer(5 * MINUTE)
    expect(requestPermission).toHaveBeenCalledTimes(2) // still 'default' in this stub; the browser keeps the answer
  })
})

describe('hiding instants', () => {
  it('hides an instant, keeps its spans, and lets go of it if selected or focused', () => {
    const a = entities.createInstant(Date.now() - HOUR, 'A')
    const b = entities.createInstant(Date.now() - 30 * MINUTE, 'B')
    const sp = entities.createSpan(a, b, 'A→B', { visible: true })
    act.focusInstant(a, false)
    act.setInstantHidden(a, true)
    expect(instant(a).hidden).toBe(true)
    expect(entities.getSpan(sp)).toBeTruthy()
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', currentSelectedInstantId: null })
    act.setInstantHidden(a, false)
    expect(instant(a).hidden).toBe(false)
  })

  it('previous / next skip hidden instants', () => {
    // Navigation measures from the engine's clock, so build the instants from it too.
    const now = engine.sample().now
    const a = entities.createInstant(now - 2 * HOUR, 'A')
    const b = entities.createInstant(now - HOUR, 'B')
    act.setInstantHidden(b, true)
    act.focusNow(false)
    act.goToAdjacentInstant(-1)
    expect(view().focusedInstantId).toBe(a)
  })

  it('previous from Now reaches the instant even when the clock ticks mid-step', () => {
    const now = engine.sample().now
    const a = entities.createInstant(now - HOUR, 'A')
    act.focusNow(false)
    // Every clock read is 1 ms later than the last: Now must not drift past itself.
    let t = Date.now()
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => ++t)
    try {
      act.goToAdjacentInstant(-1)
    } finally {
      spy.mockRestore()
    }
    expect(view().focusedInstantId).toBe(a)
  })
})

describe('revealLive (a tap on an Android notification)', () => {
  beforeEach(() => useQuick.setState({ stopwatch: IDLE_STOPWATCH, recentTimers: [] }))

  it('a running timer focuses and selects its span; past its end, its overtime', () => {
    const end = act.startTimer(13 * MINUTE)
    const timer = useEntities.getState().spans.find(sp => !sp.endIsNow)!
    act.revealLive('countdown', end)
    expect(view()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: timer.id, selectedSpanId: timer.id })

    entities.setInstantTime(end, engine.sample().now - MINUTE)
    act.revealLive('alarm', end)
    const overtime = entities.nowSpanOf(end)!
    expect(view()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: overtime.id, selectedSpanId: overtime.id })
  })

  it('a few seconds of overtime still shows a couple of minutes around it', () => {
    const end = act.startTimer(MINUTE)
    entities.setInstantTime(end, engine.sample().now - 3000)
    act.revealLive('alarm', end)
    expect(view().timeWidth).toBeGreaterThanOrEqual(2 * MINUTE)
  })

  it('the stopwatch focuses its run so far', () => {
    act.startStopwatch()
    const start = useQuick.getState().stopwatch.marks[0]
    act.focusNow(false)
    act.revealLive('stopwatch', start)
    expect(view().focusedSpanId).toBe(entities.nowSpanOf(start)!.id)
  })
})

describe('revealInstant (alarm notification click)', () => {
  it('focuses and selects the instant and shows a tab that lists it', () => {
    const id = entities.createInstant(Date.now() - MINUTE, 'Rice')
    useUi.setState({ listTab: 'favorites' })
    act.revealInstant(id, false)
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id, currentSelectedInstantId: id, timeCenter: instant(id).tsEpochMs })
    expect(useUi.getState().listTab).toBe('instants')
  })

  it('keeps the Favorites tab when the instant is a favorite', () => {
    const id = entities.createInstant(Date.now() - MINUTE, 'Rice')
    entities.setFavorite(id, true)
    useUi.setState({ listTab: 'favorites' })
    act.revealInstant(id, false)
    expect(useUi.getState().listTab).toBe('favorites')
  })

  it('goes to Now when the instant is gone', () => {
    act.focusCursorAt(Date.now() - HOUR, false)
    act.revealInstant('missing', false)
    expect(view().viewFocusMode).toBe('now')
  })
})

describe('favorites and alarms', () => {
  it('favoriting adds a visible span to Now; unfavoriting deletes it', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Start')
    act.toggleFavorite(id)
    const span = entities.nowSpanOf(id)!
    expect(instant(id).favorite).toBe(true)
    expect(span.visible).toBe(true)
    act.focusSpan(span.id)
    useView.setState({ selectedSpanId: span.id })
    act.toggleFavorite(id)
    expect(instant(id).favorite).toBe(false)
    expect(entities.nowSpanOf(id)).toBeUndefined()
    expect(view()).toMatchObject({ focusedSpanId: null, selectedSpanId: null })
  })

  it('hiding a span to Now keeps its instant a favorite: in the list only, off the timeline', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Start')
    act.setFavorite(id, true)
    act.toggleSpanVisible(entities.nowSpanOf(id)!.id)
    expect(instant(id).favorite).toBe(true)
    expect(entities.nowSpanOf(id)?.visible).toBe(false)
    act.setFavoriteLaneShown(id, true)
    expect(entities.nowSpanOf(id)?.visible).toBe(true)
  })

  it('a favorite’s lane zoom range is set, shows a hidden lane, and Any zoom drops it', () => {
    const id = entities.createInstant(Date.now() + 10 * 24 * HOUR, 'Christmas')
    act.setFavorite(id, true)
    act.setFavoriteLaneShown(id, false)
    act.setFavoriteLaneZoom(id, { from: 'week', to: 'always' })
    expect(entities.nowSpanOf(id)).toMatchObject({ visible: true, zoom: { from: 'week', to: 'always' } })
    act.setFavoriteLaneZoom(id, undefined)
    expect(entities.nowSpanOf(id)?.zoom).toBeUndefined()
  })

  it('a typed date and time moves an instant (not a sunrise), one undo step per instant', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Tea')
    const to = Date.now() - 2 * HOUR
    act.setInstantAt(id, to)
    expect(instant(id).tsEpochMs).toBe(to)
  })

  it('deleting a span to Now unfavorites its instant (no favorite is left without its span)', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Start')
    act.setFavorite(id, true)
    const span = entities.nowSpanOf(id)!
    useView.setState({ selectedSpanId: span.id })
    act.deleteSpan(span.id)
    expect(instant(id).favorite).toBe(false)
    expect(entities.nowSpanOf(id)).toBeUndefined()
    expect(view().selectedSpanId).toBeNull()
  })

  it('setting an alarm does not favorite the instant', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Wake')
    act.addAlarm(id)
    expect(instant(id)).toMatchObject({ alarms: [{ offsetMs: 0 }], favorite: false })
    expect(entities.nowSpanOf(id)).toBeUndefined()
  })

  it('snoozing adds another alarm on the same instant, and answers the original (kept as history)', () => {
    const id = entities.createInstant(Date.now() - 1000, 'Wake', { alarm: true })
    const alarmId = instant(id).alarms![0].id
    useAlarms.setState({ ringing: [{ instantId: id, alarmId, label: 'Wake', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    const next = act.snoozeAlarm(ringKey(id, alarmId), 5)!
    const [first, snoozed] = instant(id).alarms!
    expect(first).toEqual({ id: alarmId, offsetMs: 0, answered: 'snoozed' })
    expect(snoozed.snoozeOf).toBe(alarmId)
    expect(snoozed.offsetMs).toBeLessThan(-4 * MINUTE)
    expect(next).toBe(ringKey(id, snoozed.id))
    expect(useEntities.getState().instants).toHaveLength(1)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
  })

  it('a snooze zooms out (never in) until where it rings and Now both show', () => {
    const id = entities.createInstant(Date.now() - 1000, 'Wake', { alarm: true })
    const alarmId = instant(id).alarms![0].id
    useView.setState({ timeWidth: 2 * MINUTE })
    act.snoozeAlarmUntil(ringKey(id, alarmId), Date.now() + 30 * MINUTE, true)
    // Centered on the instant: the ring 30m on sits most of the way to the edge.
    expect(view().timeWidth).toBeGreaterThan(60 * MINUTE)
    // Shown already: no change.
    useView.setState({ timeWidth: 6 * HOUR })
    const again = instant(id).alarms!.find(a => !a.answered)!
    act.snoozeAlarmUntil(ringKey(id, again.id), Date.now() + 10 * MINUTE, true)
    expect(view().timeWidth).toBe(6 * HOUR)
  })

  it('a timer finishes when the last alarm of its snooze chain is dismissed, not when it is snoozed', () => {
    const end = act.startTimer(MINUTE)
    const alarmId = instant(end).alarms![0].id
    useAlarms.setState({ ringing: [{ instantId: end, alarmId, label: '1m timer', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    const next = act.snoozeAlarm(ringKey(end, alarmId), 5)!
    expect(instant(end).favorite).toBe(true)
    act.dismissAlarm(next)
    expect(instant(end).favorite).toBe(false)
  })
})

describe('offset alarms (TLC-1)', () => {
  it('an alarm can ring before its instant, and several can; each is its own', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Meeting')
    const a = act.addAlarm(id)!
    const b = act.addAlarm(id)!
    act.setAlarmOffset(id, a, 15 * MINUTE)
    act.setAlarmOffset(id, b, 5 * MINUTE)
    expect(instant(id).alarms).toEqual([{ id: a, offsetMs: 15 * MINUTE }, { id: b, offsetMs: 5 * MINUTE }])
    act.removeAlarm(id, a)
    expect(instant(id).alarms).toEqual([{ id: b, offsetMs: 5 * MINUTE }])
    act.removeAlarm(id, b)
    expect(instant(id).alarms).toBeUndefined()
  })

  it("an off-set bell's pin makes it an instant of its own where it rings, with the alarm", () => {
    const ts = Date.now() + HOUR
    const id = entities.createInstant(ts, 'Meeting')
    const keep = act.addAlarm(id)!
    const a = act.addAlarm(id)!
    act.setAlarmOffset(id, a, 15 * MINUTE)
    act.setAlarmSound(id, a, 'chime')
    const pinned = act.pinBell(id, a)!
    expect(instant(id).alarms).toEqual([{ id: keep, offsetMs: 0 }])
    expect(instant(pinned).tsEpochMs).toBe(ts - 15 * MINUTE)
    expect(instant(pinned).ownName).toBe('')
    expect(instant(pinned).alarms).toEqual([expect.objectContaining({ offsetMs: 0, sound: 'chime' })])
    expect(view().currentSelectedInstantId).toBe(pinned)
    expect(view().editingInstantId).toBe(pinned)
    // The bell at the instant has nothing to pin.
    expect(act.pinBell(id, keep)).toBeUndefined()
  })

  it('a past bell pins too, its alarm moving over as history', () => {
    const ts = Date.now() + 10 * MINUTE
    const id = entities.createInstant(ts, 'Call')
    const a = act.addAlarm(id)!
    act.setAlarmOffset(id, a, 5 * MINUTE)
    entities.setAlarmOffset(id, a, 20 * MINUTE) // rang 10 minutes ago
    entities.answerAlarms(id, [a], 'dismissed')
    const pinned = act.pinBell(id, a)!
    expect(instant(id).alarms).toBeUndefined()
    expect(instant(pinned).tsEpochMs).toBe(ts - 20 * MINUTE)
    expect(instant(pinned).alarms).toEqual([expect.objectContaining({ offsetMs: 0, answered: 'dismissed' })])
  })

  it('a new bell is selected, so its tools (offset, sound) are one tap away', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Tea')
    const a = act.addAlarm(id)!
    expect(useUi.getState().selectedBell).toBe(a)
    const b = act.addAlarm(id)!
    expect(useUi.getState().selectedBell).toBe(b)
    act.removeAlarm(id, b)
    expect(useUi.getState().selectedBell).toBeNull()
  })

  it('never rings in the past: an offset reaching back past Now stops at Now', () => {
    const id = entities.createInstant(Date.now() + 10 * MINUTE, 'Soon')
    const a = act.addAlarm(id)!
    act.setAlarmOffset(id, a, HOUR)
    expect(instant(id).alarms![0].offsetMs).toBeLessThanOrEqual(10 * MINUTE)
    // After its instant is fine (owner 2026-12-03): it rings a minute after.
    act.setAlarmOffset(id, a, -MINUTE)
    expect(instant(id).alarms![0].offsetMs).toBe(-MINUTE)
  })

  it('an instant with an alarm still to ring can\u2019t be hidden; adding one shows a hidden instant', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Wake')
    act.setInstantHidden(id, true)
    expect(instant(id).hidden).toBe(true)
    act.addAlarm(id)
    expect(instant(id).hidden).toBe(false)
    act.setInstantHidden(id, true)
    expect(instant(id).hidden).toBe(false)
  })

  it('removing a ringing alarm answers it first', () => {
    const id = entities.createInstant(Date.now() - 1000, 'Wake', { alarm: true })
    const alarmId = instant(id).alarms![0].id
    useAlarms.setState({ ringing: [{ instantId: id, alarmId, label: 'Wake', tsEpochMs: Date.now(), triggeredAt: Date.now() }] })
    act.removeAlarm(id, alarmId)
    expect(useAlarms.getState().ringing).toEqual([])
    expect(instant(id).alarms).toBeUndefined()
  })

  it('snoozing a warning keeps it before its instant', () => {
    const id = entities.createInstant(Date.now() + 15 * MINUTE - 1000, 'Wake')
    const alarmId = act.addAlarm(id)!
    entities.setAlarmOffset(id, alarmId, 15 * MINUTE)
    useAlarms.setState({ ringing: [{ instantId: id, alarmId, label: 'Wake in 15m', tsEpochMs: instant(id).tsEpochMs, triggeredAt: Date.now() }] })
    act.snoozeAlarm(ringKey(id, alarmId), 5)
    const [warning, snoozed] = instant(id).alarms!
    expect(warning).toEqual({ id: alarmId, offsetMs: 15 * MINUTE, answered: 'snoozed' })
    expect(snoozed.offsetMs).toBeGreaterThan(9 * MINUTE)
    expect(snoozed.offsetMs).toBeLessThan(10 * MINUTE)
  })

  it('a warning snoozed past its instant joins the alarm at the instant instead', () => {
    const id = entities.createInstant(Date.now() + 3 * MINUTE, 'Meeting', { alarm: true })
    const atId = instant(id).alarms![0].id
    const warnId = act.addAlarm(id)!
    entities.setAlarmOffset(id, warnId, 3 * MINUTE)
    useAlarms.setState({ ringing: [{ instantId: id, alarmId: warnId, label: 'Meeting in 3m', tsEpochMs: instant(id).tsEpochMs, triggeredAt: Date.now() }] })
    expect(act.snoozeAlarm(ringKey(id, warnId), 5)).toBe(ringKey(id, atId))
    expect(instant(id).alarms).toEqual([{ id: atId, offsetMs: 0 }, { id: warnId, offsetMs: 3 * MINUTE, answered: 'snoozed' }])
  })

  it('cancelling deletes every alarm still to ring; one that rang is dismissed, as history', () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Meeting', { alarm: true })
    const w = act.addAlarm(id)!
    entities.setAlarmOffset(id, w, 15 * MINUTE)
    const ringingW = act.addAlarm(id)!
    entities.setAlarmOffset(id, ringingW, HOUR + MINUTE) // due a minute ago: it rang
    useAlarms.setState({ ringing: [{ instantId: id, alarmId: ringingW, label: 'Meeting in 1h', tsEpochMs: instant(id).tsEpochMs, triggeredAt: Date.now() }] })
    act.cancelAlarms(id)
    expect(instant(id).alarms).toEqual([{ id: ringingW, offsetMs: HOUR + MINUTE, answered: 'dismissed' }])
    expect(useAlarms.getState().ringing).toEqual([])
  })
})

describe('double-taps', () => {
  it('an instant chip: the first focuses it, the next renames it', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Rice')
    act.activateInstant(id, false)
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id, editingInstantId: null })
    act.activateInstant(id, true)
    expect(view().editingInstantId).toBe(id)
  })

  it('the Now tag: the first goes to Now, the next drops an instant at Now and opens its name', () => {
    useView.setState({ viewFocusMode: 'cursor' })
    const before = useEntities.getState().instants.length
    act.activateNow()
    expect(view().viewFocusMode).toBe('now')
    expect(useEntities.getState().instants).toHaveLength(before)
    act.activateNow()
    const added = useEntities.getState().instants.at(-1)!
    expect(useEntities.getState().instants).toHaveLength(before + 1)
    expect(view()).toMatchObject({ editingInstantId: added.id, currentSelectedInstantId: added.id, viewFocusMode: 'now' })
  })
})

describe('setSpanLength', () => {
  it('moves the span’s end to that far from its start (a timer’s alarm moves with it)', () => {
    const end = act.startTimer(13 * MINUTE)
    const timer = useEntities.getState().spans.find(sp => !sp.endIsNow && sp.endInstantId === end)!
    const start = instant(timer.startInstantId).tsEpochMs
    act.setSpanLength(timer.id, 5 * MINUTE)
    expect(instant(end)).toMatchObject({ tsEpochMs: start + 5 * MINUTE, alarms: [{ offsetMs: 0 }] })
  })

  it('leaves spans to Now alone', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Rice')
    entities.setFavorite(id, true)
    act.setFavorite(id, true)
    const toNow = entities.nowSpanOf(id)!
    act.setSpanLength(toNow.id, MINUTE)
    expect(instant(id).tsEpochMs).toBeLessThan(Date.now() - 50 * MINUTE)
  })
})

describe('stopNowSpan (the stop on a favorite’s live lane)', () => {
  it('ends the span to Now at a new unnamed instant at Now: the same span, saved, and no longer a favorite', () => {
    const now = engine.sample().now
    const id = entities.createInstant(now - 26 * MINUTE, 'Rice')
    act.setFavorite(id, true)
    const spanId = entities.nowSpanOf(id)!.id
    act.stopNowSpan(id)
    const end = useEntities.getState().instants.find(i => i.id !== id)!
    expect(end.ownName).toBe('')
    expect(Math.abs(end.tsEpochMs - now)).toBeLessThan(1000)
    expect(entities.getSpan(spanId)).toMatchObject({ startInstantId: id, endInstantId: end.id, endIsNow: false, visible: true })
    expect(instant(id).favorite).toBe(false)
    expect(entities.nowSpanOf(id)).toBeUndefined()
    expect(useUi.getState().droppedId).toBe(end.id)
  })

  it('does nothing for a countdown to a favorite ahead, or an instant that is not a favorite', () => {
    const now = engine.sample().now
    const ahead = entities.createInstant(now + 10 * MINUTE, 'Tea')
    act.setFavorite(ahead, true)
    const plain = entities.createInstant(now - 10 * MINUTE, 'Rice')
    act.stopNowSpan(ahead)
    act.stopNowSpan(plain)
    expect(useEntities.getState().instants).toHaveLength(2)
    expect(entities.nowSpanOf(ahead)).toBeDefined()
  })
})

describe('lapNowSpan (the pin on a favorite’s live lane, #28)', () => {
  it('ends the span to Now at a new instant at Now, which is favorited: the next lap runs from it', () => {
    const now = engine.sample().now
    const id = entities.createInstant(now - 26 * MINUTE, 'Rice')
    act.setFavorite(id, true)
    const spanId = entities.nowSpanOf(id)!.id
    act.lapNowSpan(id)
    const end = useEntities.getState().instants.find(i => i.id !== id)!
    expect(entities.getSpan(spanId)).toMatchObject({ startInstantId: id, endInstantId: end.id, endIsNow: false })
    expect(instant(id).favorite).toBe(false)
    expect(end.favorite).toBe(true)
    expect(entities.nowSpanOf(end.id)).toBeDefined()
  })

  it('laps a running stopwatch on its lane', () => {
    act.startStopwatch()
    act.lapNowSpan(useQuick.getState().stopwatch.marks[0])
    expect(useQuick.getState().stopwatch.marks).toHaveLength(2)
    expect(useQuick.getState().stopwatch.stopped).toBe(false)
  })
})

describe('dropInstant', () => {
  it('drops an unnamed instant at Now without touching focus, selection or editing', () => {
    const before = { ...view() }
    const id = act.dropInstant()
    const inst = instant(id)
    expect(inst.ownName).toBe('')
    expect(Math.abs(inst.tsEpochMs - Date.now())).toBeLessThan(2000)
    expect(view()).toMatchObject({
      viewFocusMode: 'now', focusedInstantId: before.focusedInstantId, currentSelectedInstantId: null, editingInstantId: null, timeCenter: before.timeCenter,
    })
  })

  it('drops at the cursor in cursor mode and stays in cursor mode', () => {
    const center = engine.getFrame().center - 10 * MINUTE
    useView.setState({ viewFocusMode: 'cursor', timeCenter: center })
    const id = act.dropInstant()
    expect(Math.abs(instant(id).tsEpochMs - center)).toBeLessThan(2000)
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', currentSelectedInstantId: null, editingInstantId: null })
  })

  it('can drop a favorite', () => {
    const id = act.dropInstant({ favorite: true })
    expect(instant(id).favorite).toBe(true)
    expect(instant(id).ownName).toBe('')
  })
})

describe('selection and focus', () => {
  it('focusing an instant selects it and shifts the previous selection to secondary', () => {
    const a = entities.createInstant(Date.now() - HOUR, 'A')
    const b = entities.createInstant(Date.now() + HOUR, 'B')
    act.focusInstant(a)
    act.focusInstant(b)
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: b, currentSelectedInstantId: b, secondarySelectedInstantId: a })
    expect(view().focusHistory).toEqual([a, b])
  })

  it('Escape clears secondary, then primary selection', () => {
    const a = entities.createInstant(1, 'A')
    const b = entities.createInstant(2, 'B')
    act.selectInstant(a)
    act.selectInstant(b)
    act.escape()
    expect(view()).toMatchObject({ currentSelectedInstantId: b, secondarySelectedInstantId: null })
    act.escape()
    expect(view().currentSelectedInstantId).toBeNull()
  })

  it('focus history steps back without re-recording', () => {
    const a = entities.createInstant(1, 'A')
    const b = entities.createInstant(2, 'B')
    act.focusInstant(a)
    act.focusInstant(b)
    act.navigateFocusHistory(-1)
    expect(view()).toMatchObject({ focusedInstantId: a, focusHistoryIndex: 0, focusHistory: [a, b] })
  })

  it('focusing a span clears instant selection', () => {
    const a = entities.createInstant(1, 'A')
    const b = entities.createInstant(2, 'B')
    const s = entities.createSpan(a, b)
    act.selectInstant(a)
    act.focusSpan(s)
    expect(view()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: s, currentSelectedInstantId: null })
  })
})

describe('deleting', () => {
  it('removes spans that reference the instant and clears focus/selection', () => {
    const a = entities.createInstant(Date.now(), 'A')
    const b = entities.createInstant(Date.now() + HOUR, 'B')
    entities.createSpan(a, b)
    entities.upsertNowSpan(a, true)
    act.focusInstant(a)
    act.deleteInstant(a)
    expect(useEntities.getState().spans).toEqual([])
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', currentSelectedInstantId: null, focusedInstantId: null })
    expect(view().focusHistory).not.toContain(a)
  })
})

describe('saving spans', () => {
  it('reuses an instant at the same time and creates the other endpoint', () => {
    const t = Date.now() - HOUR
    const a = entities.createInstant(t, 'A')
    act.saveSpanBetween(t, t + 30 * MINUTE)
    const { instants, spans } = useEntities.getState()
    expect(instants).toHaveLength(2)
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ startInstantId: a, visible: true })
    expect(view()).toMatchObject({ viewFocusMode: 'span', focusedSpanId: spans[0].id, editingSpanId: spans[0].id })
  })

  it('runs from the earlier instant, whichever was picked first (the later one selected before)', () => {
    const t = Date.now() - HOUR
    const start = entities.createInstant(t, 'Shower')
    const end = entities.createInstant(t + 26 * MINUTE, '')
    act.saveSpanBetween(t + 26 * MINUTE, t)
    expect(useEntities.getState().spans).toMatchObject([{ startInstantId: start, endInstantId: end }])
  })

  it('an end moved past the other end swaps them (a span runs forward); undo swaps them back', () => {
    const t = Date.now() - 3 * HOUR
    const start = entities.createInstant(t, 'Shower')
    const end = entities.createInstant(t + 26 * MINUTE, '')
    const span = entities.createSpan(start, end, '', { visible: true })
    act.setInstantAt(end, t - 10 * MINUTE)
    expect(entities.getSpan(span)).toMatchObject({ startInstantId: end, endInstantId: start })
    act.undo()
    expect(entities.getSpan(span)).toMatchObject({ startInstantId: start, endInstantId: end })
    expect(instant(end).tsEpochMs).toBe(t + 26 * MINUTE)
  })
})

describe('move mode', () => {
  it('moving a span moves both ends and everything chained to them, every length kept', () => {
    const t = Date.now() - 3 * HOUR
    const st = entities.createInstant(t, '')
    const l1 = entities.createInstant(t + 6 * MINUTE, '')
    const sp = entities.createInstant(t + 20 * MINUTE, '')
    const other = entities.createInstant(t + 2 * HOUR, 'Not chained')
    entities.createSpan(st, sp, 'Stopwatch', { visible: true })
    const lap1 = entities.createSpan(st, l1, 'Lap 1', { visible: true })
    entities.createSpan(l1, sp, 'Lap 2', { visible: true })
    act.enterSpanMove(lap1)
    engine.cancelTransition()
    expect(view().moveMode).toMatchObject({ instantId: st, spanId: lap1, riders: { [st]: 0, [l1]: 6 * MINUTE, [sp]: 20 * MINUTE } })
    act.moveInstantBy(30 * MINUTE)
    // Typed, the cursor goes there and the move goes on; nothing moves until it lands.
    expect(view()).toMatchObject({ timeCenter: t + 30 * MINUTE, moveMode: { spanId: lap1 } })
    expect(instant(st).tsEpochMs).toBe(t)
    act.confirmMove()
    expect(instant(st).tsEpochMs).toBe(t + 30 * MINUTE)
    expect(instant(l1).tsEpochMs).toBe(t + 36 * MINUTE)
    expect(instant(sp).tsEpochMs).toBe(t + 50 * MINUTE)
    expect(instant(other).tsEpochMs).toBe(t + 2 * HOUR)
    expect(view()).toMatchObject({ moveMode: null, viewFocusMode: 'span', focusedSpanId: lap1 })
  })

  it('typing the length of a span being moved moves its end and keeps the move going', () => {
    const t = Date.now() - 3 * HOUR
    const st = entities.createInstant(t, '')
    const l1 = entities.createInstant(t + 6 * MINUTE, '')
    const sp = entities.createInstant(t + 20 * MINUTE, '')
    const lap1 = entities.createSpan(st, l1, 'Lap 1', { visible: true })
    entities.createSpan(l1, sp, 'Lap 2', { visible: true })
    act.enterSpanMove(lap1)
    engine.cancelTransition()
    act.setMovingSpanLength(10 * MINUTE)
    expect(instant(l1).tsEpochMs).toBe(t + 10 * MINUTE)
    expect(view().moveMode).toMatchObject({ spanId: lap1, riders: { [st]: 0, [l1]: 10 * MINUTE, [sp]: 20 * MINUTE } })
    act.moveInstantBy(30 * MINUTE)
    act.confirmMove()
    expect([instant(st).tsEpochMs, instant(l1).tsEpochMs, instant(sp).tsEpochMs]).toEqual([t + 30 * MINUTE, t + 40 * MINUTE, t + 50 * MINUTE])
  })

  it('typing when a moving span starts moves it there; when it ends sets its length', () => {
    const t = new Date(2026, 5, 10, 9, 0).getTime()
    const a = entities.createInstant(t, 'Meeting')
    const b = entities.createInstant(t + HOUR, '')
    const sp = entities.createSpan(a, b, 'Meeting', { visible: true })
    act.enterSpanMove(sp)
    engine.cancelTransition()
    act.setMovingSpanEnd('start', 14, 0, 0, t)
    engine.cancelTransition()
    expect(view().timeCenter).toBe(new Date(2026, 5, 10, 14, 0).getTime())
    act.setMovingSpanEnd('end', 14, 45, 0, t)
    expect(view().moveMode?.riders?.[b]).toBe(45 * MINUTE)
    act.confirmMove()
    expect([instant(a).tsEpochMs, instant(b).tsEpochMs]).toEqual([new Date(2026, 5, 10, 14, 0).getTime(), new Date(2026, 5, 10, 14, 45).getTime()])
  })

  it('a span chained to a fixed time (a sunset) can’t be moved', () => {
    const sunset = nextSunEvent(Date.now(), { lat: 37.77, lon: -122.42 }, 'sunset')!
    const a = entities.createInstant(sunset - 20 * MINUTE, 'Walk')
    const b = entities.createInstant(sunset, 'Sunset')
    useEntities.setState(st => ({ instants: st.instants.map(i => (i.id === b ? { ...i, sun: { event: 'sunset', lat: 37.77, lon: -122.42 } } : i)) }))
    const s1 = entities.createSpan(a, b, '', { visible: true })
    expect(act.canMoveSpan(s1)).toBe(false)
    act.enterSpanMove(s1)
    engine.cancelTransition()
    expect(view().moveMode).toBeNull()
  })

  it('moves the instant to where the cursor ends up', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Move me')
    act.enterMove(id)
    // The view glides to the instant first; move mode starts as it arrives (here: the glide skipped).
    expect(view().moveMode).toBeNull()
    engine.cancelTransition()
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', moveMode: { instantId: id } })
    act.moveCursorBy(10 * MINUTE)
    act.confirmMove()
    expect(instant(id).tsEpochMs).toBeCloseTo(t + 10 * MINUTE, -2)
    expect(view()).toMatchObject({ moveMode: null, viewFocusMode: 'instant', focusedInstantId: id })
  })

  it('NOW pressed while moving (following Now), saving lands it at Now, not where the move began', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Move me')
    act.enterMove(id)
    engine.cancelTransition()
    act.focusNow(false)
    expect(view()).toMatchObject({ viewFocusMode: 'now', moveMode: { instantId: id } })
    act.confirmMove()
    expect(instant(id).tsEpochMs).toBeCloseTo(Date.now(), -3)
    expect(view().moveMode).toBeNull()
  })

  it('moved so a dismissed alarm is ahead again, it rings again (its snoozes go)', () => {
    const id = entities.createInstant(Date.now() - MINUTE, 'Rang', { alarm: true })
    const atId = instant(id).alarms![0].id
    entities.answerAlarms(id, [atId], 'snoozed')
    entities.addAlarm(id, { offsetMs: -4 * MINUTE, snoozeOf: atId })
    act.enterMove(id)
    engine.cancelTransition()
    act.moveInstantTo(Date.now() + HOUR)
    expect(instant(id).alarms).toEqual([{ id: atId, offsetMs: 0 }])
  })

  it('cancel leaves the instant where it was', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Stay')
    act.enterMove(id)
    engine.cancelTransition()
    act.moveCursorBy(10 * MINUTE)
    act.cancelMove()
    expect(instant(id).tsEpochMs).toBe(t)
    expect(view().moveMode).toBeNull()
  })
})

describe('refocusing the most recent instant', () => {
  it('works after moving the cursor away (the reported snapping bug)', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Rice')
    act.focusInstant(id, false)
    act.moveCursorBy(30 * MINUTE)
    expect(view().viewFocusMode).toBe('cursor')
    act.moveCursorBy(-30 * MINUTE) // lands exactly back on Rice
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
  })

  it('works when focused directly again (e.g. from the Agenda)', () => {
    const id = entities.createInstant(Date.now() - HOUR, 'Rice')
    act.focusInstant(id, false)
    act.focusNow(false)
    act.focusInstant(id, false)
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
  })
})

describe('cursor landing on instants', () => {
  it('stepping exactly onto an instant focuses it (the cursor becomes the instant)', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Rice')
    act.focusCursorAt(t - 30 * MINUTE, false)
    act.moveCursorBy(30 * MINUTE)
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
  })

  it('stepping near, but not onto, an instant leaves the cursor where it was sent', () => {
    const t = Date.now() - HOUR
    entities.createInstant(t, 'Rice')
    act.focusCursorAt(t - 40 * MINUTE, false)
    act.moveCursorBy(30 * MINUTE)
    expect(view().viewFocusMode).toBe('cursor')
  })

  it('tapping the instant under the cursor focuses it', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Rice')
    act.focusCursorAt(t + MINUTE, false) // a few px away at the default zoom
    act.selectInstant(id)
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
  })

  it('a hidden cursor lands on nothing: stepping onto an instant or Now, or tapping one under it', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Rice')
    act.focusCursorAt(t - 30 * MINUTE, false)
    act.setCursorHidden(true)
    act.moveCursorBy(30 * MINUTE)
    expect(view().viewFocusMode).toBe('cursor')
    act.selectInstant(id)
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', currentSelectedInstantId: id })
    act.focusCursorAt(Date.now() - 10 * MINUTE, false)
    act.moveCursorBy(10 * MINUTE)
    expect(view().viewFocusMode).toBe('cursor')
    act.setCursorHidden(false)
  })

  it('tapping an instant away from the cursor only selects it', () => {
    const t = Date.now() - HOUR
    const id = entities.createInstant(t, 'Rice')
    act.focusCursorAt(t + HOUR, false)
    act.selectInstant(id)
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', currentSelectedInstantId: id })
  })
})

describe('tick snap', () => {
  const offTick = () => {
    const pxPerMs = engine.sample().pxPerMs
    const tick = nearestFinestTick(Date.now() - 3 * HOUR, pxPerMs)
    return { pxPerMs, tick, t: tick + 0.3 / pxPerMs } // a few px off the tick
  }

  it('endPan lands on the nearest finest tick when tickSnap is on', () => {
    useSettings.setState({ tickSnap: true })
    const { tick, t } = offTick()
    act.focusCursorAt(t, false)
    act.endPan()
    expect(view().viewFocusMode).toBe('cursor')
    expect(view().timeCenter).toBe(tick)
  })

  it('endPan snaps only to a tick within tickSnapPx', () => {
    useSettings.setState({ tickSnap: true })
    const { t, pxPerMs } = offTick()
    settings.setTunable('tickSnapPx', 0.1) // the cursor is 0.3px off the tick
    act.focusCursorAt(t, false)
    act.endPan()
    expect(view().timeCenter).toBe(t)
    settings.setTunable('tickSnapPx', 0.5)
    act.endPan()
    expect(view().timeCenter).not.toBe(t)
    expect(Math.abs(view().timeCenter - t) * pxPerMs).toBeLessThan(0.5)
    settings.resetTunable('tickSnapPx')
  })

  it('endPan snaps a moving instant to a tick too, never onto another instant; OK takes the snapped time', () => {
    useSettings.setState({ tickSnap: true })
    const { tick, t } = offTick()
    const id = entities.createInstant(t - 2 * HOUR, 'Rice')
    entities.createInstant(t + 1000, 'Tea')
    act.enterMove(id)
    engine.cancelTransition()
    useView.setState({ timeCenter: t })
    act.endPan({ land: null })
    expect(view().timeCenter).toBe(tick)
    expect(view().moveMode?.instantId).toBe(id)
    act.confirmMove()
    expect(entities.getInstant(id)?.tsEpochMs).toBe(tick)
  })

  it('endPan with snap: false leaves the cursor and does not land on Now or an instant', () => {
    useSettings.setState({ tickSnap: true })
    const { t } = offTick()
    entities.createInstant(t + 1000, 'Rice')
    act.focusCursorAt(t, false)
    act.endPan({ snap: false })
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', timeCenter: t })
  })

  it('endPan leaves the cursor put when tickSnap is off', () => {
    useSettings.setState({ tickSnap: false })
    const { t } = offTick()
    act.focusCursorAt(t, false)
    act.endPan()
    expect(view().timeCenter).toBe(t)
    useSettings.setState({ tickSnap: true })
  })

  it('lands on what the cursor showed it was on (an instant, or Now) rather than a tick', () => {
    useSettings.setState({ tickSnap: true })
    const { t } = offTick()
    const id = entities.createInstant(t + 1000, 'Rice')
    act.focusCursorAt(t, false)
    act.endPan({ land: { id, kind: 'instant' } })
    expect(view()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
    act.focusCursorAt(t, false)
    act.endPan({ land: { id: '__now__', kind: 'now' } })
    expect(view().viewFocusMode).toBe('now')
  })

  it('without a capture, never lands on an instant near the cursor', () => {
    useSettings.setState({ tickSnap: false })
    const { t } = offTick()
    entities.createInstant(t + 1000, 'Rice')
    act.focusCursorAt(t, false)
    act.endPan()
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', timeCenter: t })
    useSettings.setState({ tickSnap: true })
  })

  it('moveCursorBy never snaps to ticks', () => {
    useSettings.setState({ tickSnap: true })
    const { t } = offTick()
    act.focusCursorAt(t - 7000, false)
    act.moveCursorBy(7000)
    expect(view().timeCenter).toBe(t)
  })
})

describe('time entry', () => {
  it('moves the cursor relative to Now', () => {
    const before = Date.now()
    expect(act.applyDurationInput('-01:30:00', 'now')).toBe(true)
    expect(view().viewFocusMode).toBe('cursor')
    expect(view().timeCenter).toBeGreaterThanOrEqual(before - 90 * MINUTE)
    expect(view().timeCenter).toBeLessThanOrEqual(Date.now() - 90 * MINUTE)
  })
  it('rejects malformed input without changing the view', () => {
    expect(act.applyDurationInput('nope', 'now')).toBe(false)
    expect(view().viewFocusMode).toBe('now')
  })
})

describe('zoomToTimes', () => {
  it('centers a free cursor on the middle and fits the span into 60% of the axis', () => {
    const a = Date.now() - 20 * MINUTE
    const b = a + 10 * MINUTE
    act.zoomToTimes([b, a])
    expect(view()).toMatchObject({ viewFocusMode: 'cursor', timeCenter: (a + b) / 2 })
    expect(view().timeWidth).toBeCloseTo((10 * MINUTE) / 0.6, 0)
  })

  it('never zooms in past 2 minutes of width', () => {
    const a = Date.now() - HOUR
    act.zoomToTimes([a, a + 1000])
    expect(view().timeWidth).toBe(2 * MINUTE)
  })

  it('does nothing for an empty list', () => {
    const before = view().timeWidth
    act.zoomToTimes([])
    expect(view().timeWidth).toBe(before)
  })
})

describe('backup export and import', () => {
  const roundTrip = () => {
    const r = parseBackup(backupText(act.exportBackup()))
    if (!r.ok) throw new Error(r.error)
    return r.backup
  }

  it('exports settings and data, and a settings import restores them (not the migration marker)', () => {
    settings.setGlow(1.7)
    settings.setTunable('chipRowsMax', 2)
    useAlarms.setState({ unattended: 'snooze', autoDismissMs: 2 * MINUTE })
    useView.setState({ timeIncrement: '1h', showImpliedSelectedNow: true })
    settings.setLayoutVersion(3)
    const backup = roundTrip()
    expect(backup.settings!.preferences).not.toHaveProperty('layoutVersion')

    settings.setGlow(0.2)
    settings.resetTunable('chipRowsMax')
    useAlarms.setState({ unattended: 'dismiss', autoDismissMs: MINUTE })
    useView.setState({ timeIncrement: '30m', showImpliedSelectedNow: false })
    act.importBackup(backup, { settings: true, data: false, mode: 'combine' })

    expect(useSettings.getState()).toMatchObject({ glow: 1.7, tunables: { chipRowsMax: 2 }, layoutVersion: 3 })
    expect(useAlarms.getState()).toMatchObject({ unattended: 'snooze', autoDismissMs: 2 * MINUTE })
    expect(view()).toMatchObject({ timeIncrement: '1h', showImpliedSelectedNow: true })
  })

  it('replace swaps the data and clears selection and focus on instants that are gone', () => {
    const keep = entities.createInstant(Date.now() - HOUR, 'Keep')
    const backup = roundTrip()
    const gone = entities.createInstant(Date.now() - 2 * HOUR, 'Gone')
    act.focusInstant(gone, false)
    act.importBackup(backup, { settings: false, data: true, mode: 'replace' })
    expect(useEntities.getState().instants.map(i => i.id)).toEqual([keep])
    expect(view()).toMatchObject({ currentSelectedInstantId: null, focusedInstantId: null, viewFocusMode: 'cursor' })
  })

  it('combine adds the imported data to what is here', () => {
    const a = entities.createInstant(Date.now() - HOUR, 'A')
    const backup = roundTrip()
    useEntities.setState({ instants: [], spans: [] })
    const b = entities.createInstant(Date.now(), 'B')
    act.importBackup(backup, { settings: false, data: true, mode: 'combine' })
    expect(useEntities.getState().instants.map(i => i.id).sort()).toEqual([a, b].sort())
  })

  it('a data import leaves settings alone', () => {
    settings.setGlow(1.3)
    const backup = roundTrip()
    settings.setGlow(0.5)
    act.importBackup(backup, { settings: false, data: true, mode: 'combine' })
    expect(useSettings.getState().glow).toBe(0.5)
  })
})

describe('repeating series (TLC-2)', () => {
  const occurrences = (seriesId: string) => useEntities.getState().instants.filter(i => i.seriesId === seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)
  const daily = { kind: 'weekly' as const, days: EVERY_DAY }
  const start = () => {
    const id = entities.createInstant(Date.now() + HOUR, 'Wake up', { alarm: true })
    act.repeatInstant(id, daily)
    return { id, seriesId: instant(id).seriesId! }
  }

  it('repeating an instant makes it the first occurrence and makes the next two weeks', () => {
    const { id, seriesId } = start()
    const list = occurrences(seriesId)
    expect(list[0].id).toBe(id)
    expect(list.length).toBeGreaterThanOrEqual(14)
    expect(list[1].tsEpochMs - list[0].tsEpochMs).toBeGreaterThan(22 * HOUR) // a day apart (DST-proof)
    expect(list[1]).toMatchObject({ ownName: 'Wake up', alarms: [{ offsetMs: 0 }] })
  })

  it('editing one occurrence changes that one only, and offers to apply it to all future ones', () => {
    const { seriesId } = start()
    const second = occurrences(seriesId)[1]
    act.renameInstant(second.id, 'Sleep in')
    expect(instant(second.id)).toMatchObject({ ownName: 'Sleep in', seriesEdited: true })
    expect(occurrences(seriesId)[2].ownName).toBe('Wake up')
    expect(useUi.getState().seriesHint).toBe(second.id)
    act.applyToFutureOccurrences(second.id)
    // The first is still ahead: it keeps the old rule, and the series splits at the second.
    const old = entities.getGroup(seriesId)!
    expect(old).toMatchObject({ ownName: 'Wake up', until: dateKey(Date.now() + HOUR) })
    expect(occurrences(seriesId).map(i => i.ownName)).toEqual(['Wake up'])
    const next = instant(second.id).seriesId!
    expect(next).not.toBe(seriesId)
    expect(entities.getGroup(next)).toMatchObject({ ownName: 'Sleep in', from: second.occurrence })
    expect(instant(second.id).seriesEdited).toBe(false)
    expect(occurrences(next).length).toBeGreaterThan(5)
    expect(occurrences(next).every(i => i.ownName === 'Sleep in')).toBe(true)
    // One instant per series and date: the split made no second copies.
    const keys = useEntities.getState().instants.filter(i => i.occurrence).map(i => `${i.seriesId}@${i.occurrence}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it("cancelling an occurrence's alarms offers to apply that too: later ones then have none", () => {
    const { id, seriesId } = start()
    act.cancelAlarms(id)
    expect(useUi.getState().seriesHint).toBe(id)
    act.applyToFutureOccurrences(id)
    expect(entities.getGroup(seriesId)?.alarms).toEqual([])
    expect(occurrences(seriesId).slice(1).every(i => !i.alarms?.length)).toBe(true)
  })

  it('deleting one occurrence skips its date; deleting it and all later ones ends the series there', () => {
    const { seriesId } = start()
    const [, second, third] = occurrences(seriesId)
    act.deleteOccurrences(second.id, 'this')
    expect(entities.getGroup(seriesId)?.skips).toEqual([second.occurrence])
    act.syncSeries()
    expect(occurrences(seriesId).some(i => i.occurrence === second.occurrence)).toBe(false)
    act.deleteOccurrences(third.id, 'later')
    expect(occurrences(seriesId).map(i => i.occurrence)).toEqual([dateKey(instant(occurrences(seriesId)[0].id).tsEpochMs)])
    expect((entities.getGroup(seriesId)?.until ?? '') < (third.occurrence ?? '')).toBe(true)
    act.syncSeries()
    expect(occurrences(seriesId)).toHaveLength(1)
  })

  it('only 14 days are stored; a rule change updates them in place (same ids)', () => {
    const { id, seriesId } = start()
    const list = occurrences(seriesId)
    expect(list[list.length - 1].tsEpochMs - Date.now()).toBeLessThanOrEqual(14 * 24 * HOUR)
    const ids = list.map(i => i.id)
    act.renameInstant(id, 'Rise')
    act.applyToFutureOccurrences(id)
    expect(occurrences(seriesId).map(i => i.id)).toEqual(ids)
    expect(occurrences(seriesId).every(i => i.ownName === 'Rise')).toBe(true)
  })

  it('editing a series from the Alarms tab moves its untouched occurrences, not those changed on their own', () => {
    const { seriesId } = start()
    const [, second, third] = occurrences(seriesId)
    act.renameInstant(second.id, 'Lie in')
    act.updateSeries(seriesId, { ownName: 'Up', time: '06:45', alarms: [10 * MINUTE, 0] })
    const t = instant(third.id)
    expect(t.ownName).toBe('Up')
    expect(new Date(t.tsEpochMs).getHours() * 60 + new Date(t.tsEpochMs).getMinutes()).toBe(6 * 60 + 45)
    expect(t.alarms?.map(a => a.offsetMs)).toEqual([10 * MINUTE, 0])
    expect(instant(second.id).ownName).toBe('Lie in')
  })

  it('a computed occurrence (past the horizon) is stored when tapped', () => {
    const { seriesId } = start()
    const date = dateKey(Date.now() + 30 * 24 * HOUR)
    const stored = act.materializeOccurrence(`v:${seriesId}@${date}`)!
    expect(instant(stored)).toMatchObject({ seriesId, occurrence: date, ownName: 'Wake up' })
    expect(act.materializeOccurrence(`v:${seriesId}@${date}`)).toBe(stored)
  })

  it('Once on the first occurrence makes it a plain instant again; on a later one, the series stops after it', () => {
    const { id, seriesId } = start()
    act.stopRepeating(id)
    expect(instant(id).seriesId).toBeUndefined()
    expect(entities.getGroup(seriesId)).toBeUndefined()
    expect(occurrences(seriesId)).toHaveLength(0)
    const again = start()
    const third = occurrences(again.seriesId)[2]
    act.stopRepeating(third.id)
    expect(occurrences(again.seriesId).map(i => i.id)).toEqual(occurrences(again.seriesId).slice(0, 3).map(i => i.id))
    expect(occurrences(again.seriesId)).toHaveLength(3)
    expect(entities.getGroup(again.seriesId)?.until).toBe(third.occurrence)
  })

  it('pausing removes the untouched occurrences ahead; running it again makes them again', () => {
    const { seriesId } = start()
    const n = occurrences(seriesId).length
    act.setSeriesPaused(seriesId, true)
    expect(occurrences(seriesId)).toHaveLength(0)
    act.setSeriesPaused(seriesId, false)
    expect(occurrences(seriesId).length).toBe(n)
  })
})

describe('sunrise and sunset (#11)', () => {
  const SF = { lat: 37.77, lon: -122.42, name: 'San Francisco' }
  beforeEach(() => settings.setSkyLocation(SF))
  afterEach(() => settings.setSkyLocation(null))

  it('a tapped sunset is stored as an instant named for it that follows the sun; repeating it repeats at each sunset', () => {
    const ts = nextSunEvent(Date.now(), SF, 'sunset')!
    const id = act.materializeOccurrence(sunVirtualId('sunset', ts))!
    expect(instant(id)).toMatchObject({ ownName: 'Sunset', tsEpochMs: ts, sun: { event: 'sunset', lat: 37.77, lon: -122.42 } })
    expect(act.materializeOccurrence(sunVirtualId('sunset', ts))).toBe(id)
    act.repeatInstant(id, { kind: 'weekly', days: EVERY_DAY })
    const series = entities.getGroup(instant(id).seriesId)!
    expect(series.sun?.event).toBe('sunset')
    const next = useEntities.getState().instants.filter(i => i.seriesId === series.id).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[1]
    expect(isAtSun(next)).toBe(true)
  })

  it('the Alarm picker sets an alarm 30 minutes before sunset, once or every day', () => {
    const at = nextSunEvent(Date.now(), SF, 'sunset')!
    const once = act.setAlarm({ time: '18:30', at, repeat: null, warnings: [30 * MINUTE], label: '', onTime: false, sun: 'sunset' })!
    expect(instant(once)).toMatchObject({ ownName: 'Sunset', tsEpochMs: at, sun: { event: 'sunset' } })
    expect(instant(once).alarms?.map(a => a.offsetMs)).toEqual([30 * MINUTE])
    const first = act.setAlarm({ time: '18:30', at, repeat: { kind: 'weekly', days: EVERY_DAY }, warnings: [30 * MINUTE], label: 'Beach', onTime: false, sun: 'sunset' })!
    const series = entities.getGroup(instant(first).seriesId)!
    expect(series).toMatchObject({ ownName: 'Beach', alarms: [30 * MINUTE], sun: { event: 'sunset' } })
    expect(useEntities.getState().instants.filter(i => i.seriesId === series.id).every(i => isAtSun(i))).toBe(true)
  })
})

describe('virtual instants (#11): held while selected, real once changed', () => {
  const SF = { lat: 37.77, lon: -122.42, name: 'San Francisco' }
  beforeEach(() => settings.setSkyLocation(SF))
  afterEach(() => settings.setSkyLocation(null))
  const sunset = () => {
    const ts = nextSunEvent(Date.now(), SF, 'sunset')!
    return { id: sunVirtualId('sunset', ts), tsEpochMs: ts, ownName: 'Sunset', sun: { event: 'sunset' as const, lat: SF.lat, lon: SF.lon }, virtual: true as const }
  }
  const saved = () => JSON.parse(localStorage.getItem('timeline.saved.v1') ?? '[]') as { id: string }[]

  it('selecting or focusing one stores nothing, and it is let go once nothing selects it', () => {
    const v = sunset()
    act.holdVirtual(v)
    act.selectInstant(v.id)
    act.focusInstant(v.id)
    expect(view().focusedInstantId).toBe(v.id)
    expect(instant(v.id).virtual).toBe(true)
    expect(saved().map(i => i.id)).not.toContain(v.id)
    act.focusNow()
    act.clearSelection()
    expect(entities.getInstant(v.id)).toBeUndefined()
  })

  it('a change makes it real under the same id (selection carries over), saved from then on', () => {
    const v = sunset()
    act.holdVirtual(v)
    act.selectInstant(v.id)
    act.renameInstant(v.id, 'Beach')
    expect(instant(v.id)).toMatchObject({ ownName: 'Beach', sun: { event: 'sunset' } })
    expect(instant(v.id).virtual).toBeUndefined()
    expect(view().currentSelectedInstantId).toBe(v.id)
    expect(saved().map(i => i.id)).toContain(v.id)
    act.clearSelection()
    expect(entities.getInstant(v.id)).toBeDefined()
  })

  it('a sunset never moves: no move mode, and a span ending there keeps its length', () => {
    const v = sunset()
    const id = act.materializeOccurrence(v.id)!
    act.enterMove(id)
    engine.cancelTransition()
    expect(view().moveMode).toBeNull()
    const start = entities.createInstant(v.tsEpochMs - HOUR, 'Walk')
    const span = entities.createSpan(start, id)
    act.setSpanLength(span, 30 * MINUTE)
    expect(instant(id).tsEpochMs).toBe(v.tsEpochMs)
  })

  it('back to computed: a saved sunset goes, alarms, name and all; the computed one takes its place, still selected', () => {
    const v = sunset()
    act.holdVirtual(v)
    act.selectInstant(v.id)
    act.renameInstant(v.id, 'Beach')
    act.setInstantHidden(v.id, true)
    // Hiding lets go of the selection; selected again (it shows while selected), its ↶ is there.
    act.selectInstant(v.id)
    expect(act.isSavedSun(instant(v.id))).toBe(true)
    act.revertToComputed(v.id)
    expect(instant(v.id)).toMatchObject({ ownName: 'Sunset', virtual: true })
    expect(instant(v.id).hidden).toBeUndefined()
    expect(view().currentSelectedInstantId).toBe(v.id)
    expect(saved().map(i => i.id)).not.toContain(v.id)
    act.clearSelection()
    expect(entities.getInstant(v.id)).toBeUndefined()
    // Not saved (only held): nothing to go back from.
    act.holdVirtual(v)
    expect(act.isSavedSun(instant(v.id))).toBe(false)
  })

  it('back to computed: another place’s saved sunset just goes; an Alarm picker sunset gives way to the computed one', () => {
    const LA = { lat: 34.05, lon: -118.24, name: 'Los Angeles' }
    const ts = nextSunEvent(Date.now(), LA, 'sunset')!
    entities.addInstants([{ id: sunVirtualId('sunset', ts), tsEpochMs: ts, ownName: 'Sunset', favorite: false, sun: { event: 'sunset', lat: LA.lat, lon: LA.lon, place: LA.name } }])
    act.focusInstant(sunVirtualId('sunset', ts))
    act.revertToComputed(sunVirtualId('sunset', ts))
    expect(entities.getInstant(sunVirtualId('sunset', ts))).toBeUndefined()
    expect(view().viewFocusMode).toBe('cursor')
    const at = nextSunEvent(Date.now(), SF, 'sunset')!
    const id = act.setAlarm({ time: '18:30', at, repeat: null, warnings: [30 * MINUTE], label: '', onTime: false, sun: 'sunset' })!
    act.selectInstant(id)
    act.revertToComputed(id)
    expect(entities.getInstant(id)).toBeUndefined()
    expect(view().currentSelectedInstantId).toBe(sunVirtualId('sunset', at))
    expect(instant(sunVirtualId('sunset', at)).virtual).toBe(true)
  })

  it('hiding a sunset keeps it, hidden, so its chip stays off the timeline', () => {
    const v = sunset()
    act.holdVirtual(v)
    act.selectInstant(v.id)
    act.setInstantHidden(v.id, true)
    act.clearSelection()
    expect(instant(v.id)).toMatchObject({ hidden: true })
    expect(virtualSunEvents(SF, useEntities.getState().instants, v.tsEpochMs - HOUR, v.tsEpochMs + HOUR)).toEqual([])
  })
})

describe('one selection’s tools at a time', () => {
  it('tapping an instant (its start too) takes the selection off a selected span', () => {
    const t = Date.now() - HOUR
    const a = entities.createInstant(t, 'Turkey out')
    const b = entities.createInstant(t + 40 * MINUTE, 'Carve')
    const sp = entities.createSpan(a, b, 'Turkey rests', { visible: true })
    act.selectSpan(sp)
    act.selectInstant(a)
    expect(view()).toMatchObject({ selectedSpanId: null, currentSelectedInstantId: a })
  })
})
