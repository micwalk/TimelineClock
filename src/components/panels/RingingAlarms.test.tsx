import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RingingAlarms } from './RingingAlarms.tsx'
import { useAlarms } from '../../store/alarms.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { useUi } from '../../store/ui.ts'
import { useSettings } from '../../store/settings.ts'
import { DEFAULT_RING_DEFAULTS } from '../../domain/alarmPicker.ts'
import { MINUTE } from '../../domain/time.ts'
import { engine } from '../../engine/viewportEngine.ts'
import * as act from '../../store/actions.ts'

const chime = { instantId: 'i1', alarmId: 'a1', label: 'Tea', tsEpochMs: Date.now(), triggeredAt: Date.now() }

describe('RingingAlarms', () => {
  afterEach(() => useAlarms.setState({ ringing: [], chimes: [] }))

  it('shows a chime that sounded as a card with OK, which takes it away', () => {
    useAlarms.setState({ ringing: [], chimes: [chime] })
    render(<RingingAlarms />)
    expect(screen.getByRole('status', { name: 'Chime' })).toBeTruthy()
    expect(screen.queryByText('Silence')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(useAlarms.getState().chimes).toHaveLength(0)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('what a ringing card calls its instant', () => {
  afterEach(() => { useAlarms.setState({ ringing: [], chimes: [] }); useEntities.setState({ tags: [] }) })

  it('an unnamed todo of a habit says the habit’s name, as its chip does, not its time', () => {
    const now = Date.now()
    useEntities.setState({
      spans: [], groups: [], tags: [{ id: '💊', name: 'Adderall', usedAt: 0, createdAt: 0 }],
      todos: [{ id: 't', ownName: '', tag: '💊', createdAt: 0, status: 'open', order: 0 }],
      instants: [{ id: 'i', tsEpochMs: now, ownName: '', todo: { id: 't', role: 'at' }, alarms: [{ id: 'a', offsetMs: 0 }] }],
    })
    useAlarms.setState({ ringing: [{ instantId: 'i', alarmId: 'a', label: '', tsEpochMs: now, triggeredAt: now }] })
    render(<RingingAlarms />)
    expect(screen.getByText('Adderall')).toBeTruthy()
  })
})

describe('the snooze box', () => {
  // 8:00 PM local, so typed times read the same in any time zone.
  const NOW = new Date(2026, 10, 26, 20, 0).getTime()
  const local = (h: number, m = 0) => new Date(2026, 10, 26, h, m).getTime()
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    engine.cancelTransition()
    useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
    useView.setState(initialViewState())
    useAlarms.setState({ ringing: [], chimes: [] })
    useSettings.setState({ alarmRings: DEFAULT_RING_DEFAULTS })
  })
  afterEach(() => { vi.useRealTimers(); useAlarms.setState({ ringing: [], chimes: [] }) })

  /** A todo at `ts`, the alarm `offsetMs` before it ringing now (a warning when > 0). */
  function ringingTodo(ts: number, offsetMs = 0) {
    const id = act.addTodo('Sprouts prep')!
    act.scheduleTodo(id, ts)
    const at = useEntities.getState().instants.find(i => i.todo?.id === id && i.todo.role === 'at')!
    const alarmId = offsetMs > 0 ? entities.addAlarm(at.id, { offsetMs }) : at.alarms![0].id
    useAlarms.setState({ ringing: [{ instantId: at.id, alarmId, label: 'Sprouts prep', tsEpochMs: ts, triggeredAt: NOW }] })
    return at.id
  }
  const type = (text: string) => {
    render(<RingingAlarms />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
    const go = document.querySelector<HTMLButtonElement>('.snooze-row__go')!
    const label = go.textContent
    fireEvent.click(go)
    return label
  }
  const snoozes = (id: string) => entities.getInstant(id)!.alarms!.filter(a => a.snoozeOf)

  it('on a todo’s card at its time, a typed time moves the todo there', () => {
    const id = ringingTodo(NOW)
    expect(type('9:15p')).toContain('9:15')
    expect(entities.getInstant(id)!.tsEpochMs).toBe(local(21, 15))
    expect(snoozes(id)).toEqual([])
  })

  it('on a todo’s warning, typed to its time or later, the todo moves (no reminder after its time)', () => {
    const id = ringingTodo(NOW + 10 * MINUTE, 15 * MINUTE)
    type('9:15p')
    expect(entities.getInstant(id)!.tsEpochMs).toBe(local(21, 15))
    expect(snoozes(id)).toEqual([])
  })

  it('on a todo’s warning, typed to land before its time, it is a reminder and the todo stays', () => {
    const id = ringingTodo(NOW + 10 * MINUTE, 15 * MINUTE)
    type('5')
    expect(entities.getInstant(id)!.tsEpochMs).toBe(NOW + 10 * MINUTE)
    expect(snoozes(id)).toHaveLength(1)
  })

  it('on a plain alarm’s card, a typed time snoozes it until then', () => {
    const id = entities.createInstant(NOW, 'Tea')
    const alarmId = entities.addAlarm(id)
    useAlarms.setState({ ringing: [{ instantId: id, alarmId, label: 'Tea', tsEpochMs: NOW, triggeredAt: NOW }] })
    expect(screen.queryByRole('textbox')).toBeNull()
    type('9:15p')
    const [snooze] = snoozes(id)
    expect(NOW - snooze.offsetMs).toBe(local(21, 15))
    expect(entities.getInstant(id)!.tsEpochMs).toBe(NOW)
  })

  /** The same, having chimed: answered as it sounded, its card up. */
  function chimedTodo(ts: number, offsetMs = 0) {
    const id = ringingTodo(ts, offsetMs)
    const alarmId = useAlarms.getState().ringing[0].alarmId
    useAlarms.setState({ ringing: [] })
    entities.answerAlarms(id, [alarmId], 'chimed')
    useAlarms.setState({ chimes: [{ instantId: id, alarmId, label: 'Sprouts prep', tsEpochMs: ts, triggeredAt: NOW }] })
    return id
  }
  const buttons = () => screen.getAllByRole('button').map(b => b.textContent!.trim()).filter(Boolean)

  it.each([['at its time', 0], ['a warning', 10 * MINUTE]])('a todo that chimed has a ringing one’s buttons, %s (owner 2026-12-27)', (_n, offset) => {
    ringingTodo(NOW + offset, offset)
    const ring = render(<RingingAlarms />)
    const want = buttons()
    ring.unmount()
    useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
    chimedTodo(NOW + offset, offset)
    render(<RingingAlarms />)
    expect(buttons()).toEqual(want)
    expect(want.some(b => b.startsWith('Snooze 5m'))).toBe(true)
  })

  it('Ignore on a chimed todo takes the card away and leaves it waiting', () => {
    const id = chimedTodo(NOW)
    render(<RingingAlarms />)
    fireEvent.click(screen.getByRole('button', { name: /Ignore/ }))
    expect(useAlarms.getState().chimes).toEqual([])
    expect(useEntities.getState().todos![0].status).toBe('open')
    expect(entities.getInstant(id)!.tsEpochMs).toBe(NOW)
  })

  it('Snooze on a chimed warning reminds again before its time', () => {
    const id = chimedTodo(NOW + 10 * MINUTE, 10 * MINUTE)
    render(<RingingAlarms />)
    fireEvent.click(screen.getByRole('button', { name: /^Snooze 5m/ }))
    expect(snoozes(id).map(a => [a.offsetMs, a.answered])).toEqual([[5 * MINUTE, undefined]])
    expect(useAlarms.getState().chimes).toEqual([])
    expect(entities.getInstant(id)!.tsEpochMs).toBe(NOW + 10 * MINUTE)
  })
})

describe('answered on its notification', () => {
  const T0 = new Date(2026, 11, 26, 20, 46).getTime()
  const open = () => useEntities.getState().instants.find(i => i.todo?.role === 'at')!
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 - 5 * MINUTE })
    engine.cancelTransition()
    useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
    useView.setState(initialViewState())
    useUi.setState({ celebrating: null })
    useAlarms.setState({ ringing: [], chimes: [], answered: [] })
  })
  afterEach(() => { vi.useRealTimers(); useAlarms.setState({ ringing: [], chimes: [], answered: [] }) })

  it('says what was done and lets it be changed: another choice, or not done', () => {
    const id = act.addTodo('Water')!
    act.scheduleTodo(id, T0)
    act.setDynamicRepeat(open().id, [{ choice: 'Short', ms: 2 * MINUTE }, { choice: 'Long', ms: 4 * MINUTE }], MINUTE)
    vi.setSystemTime(T0 + MINUTE)
    act.doneElsewhere(id, T0 + 8000, 'Long')
    // Its card says so; no confetti or ding (owner 2026-12-27).
    expect(useUi.getState().celebrating).toBeNull()
    render(<RingingAlarms />)
    expect(screen.getByRole('status', { name: 'Answered' })).toBeTruthy()
    expect(document.querySelector('.alarm-card__answer')!.textContent).toContain('Done 8:46p · next 8:50p')
    expect(screen.getByRole('button', { name: /Long/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Short/ }))
    expect(document.querySelector('.alarm-card__answer')!.textContent).toContain('next 8:48p')
    expect(screen.getByRole('button', { name: /Short/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Not done' }))
    expect(entities.getTodo(id)!.status).toBe('open')
    expect(screen.getAllByRole('button', { name: /Done/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('the next one on another day says which', () => {
    const id = act.addTodo('Water')!
    act.scheduleTodo(id, T0)
    act.setDynamicRepeat(open().id, [{ choice: 'Short', ms: 2 * MINUTE }, { choice: 'Long', ms: 1440 * MINUTE }], MINUTE)
    vi.setSystemTime(T0 + MINUTE)
    act.doneElsewhere(id, T0 + 8000, 'Long')
    render(<RingingAlarms />)
    expect(document.querySelector('.alarm-card__answer')!.textContent).toContain('next Dec 27 8:46p')
  })

  it('snoozed: says until when, with Done still to tap', () => {
    const id = act.addTodo('Water')!
    act.scheduleTodo(id, T0)
    const at = open()
    vi.setSystemTime(T0 + MINUTE)
    act.snoozeFromNotification(`${at.id}|${at.alarms![0].id}`, T0 + 6 * MINUTE)
    render(<RingingAlarms />)
    expect(screen.getByText('Snoozed until 8:52p')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Done/ })).toBeTruthy()
  })
})
