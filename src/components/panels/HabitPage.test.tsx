import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { HabitsList } from './HabitsList.tsx'
import { useEntities } from '../../store/entities.ts'
import { ui } from '../../store/ui.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { HABIT_UI } from '../../config/labels.ts'
import { useSettings } from '../../store/settings.ts'

const DAY = 86_400_000

beforeEach(() => {
  // A fixed clock, midweek at noon (local): entries an hour or two back stay in today and this
  // week whenever the suite runs (at 1am on a Sunday they fell in last week's bar).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T12:00:00') })
  const now = Date.now()
  // One a day for 40 days: more than the 14 days a chart shows.
  const instants = Array.from({ length: 40 }, (_, k) => ({ id: `p${k}`, tsEpochMs: now - k * DAY - 3_600_000, ownName: '', tag: '💊' }))
  useEntities.setState({ instants, spans: [], groups: [], todos: [], tags: [{ id: '💊', name: 'Meds', usedAt: now, createdAt: now - 40 * DAY }] })
  useView.setState(initialViewState())
  useSettings.setState({ habitCharts: {}, habitNumbers: {} })
  ui.openHabit('💊')
})

afterEach(() => { vi.useRealTimers() })

describe('the habit page chart scrolls', () => {
  it('the arrow keys go to earlier periods and back; Latest returns', () => {
    render(<HabitsList />)
    const chart = screen.getByLabelText(HABIT_UI.chartScroll)
    expect(screen.queryByRole('button', { name: HABIT_UI.latest })).toBeNull()
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(screen.queryByRole('button', { name: HABIT_UI.latest })).toBeNull()
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    fireEvent.click(screen.getByRole('button', { name: HABIT_UI.latest }))
    expect(screen.queryByRole('button', { name: HABIT_UI.latest })).toBeNull()
  })

  it('a double tap on a period shows it on the timeline', () => {
    const { container } = render(<HabitsList />)
    const hits = container.querySelectorAll('.habit-chart__hit')
    expect(hits.length).toBeGreaterThan(14)
    fireEvent.doubleClick(hits[hits.length - 1])
    const v = useView.getState()
    expect(v.viewFocusMode).toBe('cursor')
    expect(v.timeWidth).toBeGreaterThan(DAY)
    expect(v.timeWidth).toBeLessThan(1.5 * DAY)
  })
})

describe('Delete habit', () => {
  it('asks first, says the instants stay, then takes the emoji off them', () => {
    render(<HabitsList />)
    fireEvent.click(screen.getByRole('button', { name: HABIT_UI.deleteIt.habit }))
    const box = screen.getByRole('alertdialog')
    expect(box.textContent).toContain('Your 40 instants stay on the timeline')
    expect(useEntities.getState().instants[0].tag).toBe('💊')
    fireEvent.click(box.querySelector('.is-merge')!)
    const s = useEntities.getState()
    expect(s.instants).toHaveLength(40)
    expect(s.instants.some(i => i.tag)).toBe(false)
    expect(s.tags).toHaveLength(0)
  })
})

describe('Section grouping: Habits or Tags', () => {
  it('picked Tags, it moves there, out of the habits, and back', () => {
    useEntities.setState(s => ({ instants: [...s.instants, { id: 'x', tsEpochMs: Date.now() - DAY, ownName: 'Tree up', tag: '🎄' }], tags: [...s.tags, { id: '🎄', name: 'Christmas', usedAt: 1, createdAt: 1, order: 3 }] }))
    ui.openHabit('🎄')
    const { container } = render(<HabitsList />)
    fireEvent.click(screen.getByRole('radio', { name: HABIT_UI.lists.tag }))
    expect(useEntities.getState().tags[1]).toEqual({ id: '🎄', name: 'Christmas', usedAt: 1, createdAt: 1, kind: 'tag' })
    act(() => ui.openHabit(null))
    const row = () => [...container.querySelectorAll('.habit-row__emoji')].map(e => e.textContent)
    expect(row()).toEqual(['💊'])
    // Tags are folded away until asked for; All activity has them, after the habits.
    expect(screen.queryByRole('button', { name: /Christmas/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(HABIT_UI.timeAll) }))
    const keys = screen.getAllByRole('row').map(r => r.textContent ?? '')
    expect(keys.findIndex(t => t.includes('💊'))).toBeLessThan(keys.indexOf(HABIT_UI.lists.tag))
    expect(keys.findIndex(t => t.includes('Christmas'))).toBe(keys.indexOf(HABIT_UI.lists.tag) + 1)
    act(() => ui.openHabit(null))
    // Its page is a tap away, as a habit's.
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${HABIT_UI.lists.tag}`) }))
    fireEvent.click(screen.getByRole('button', { name: /Christmas/ }))
    fireEvent.click(screen.getByRole('radio', { name: HABIT_UI.lists.habit }))
    act(() => ui.openHabit(null))
    expect(row()).toEqual(['💊', '🎄'])
    expect(screen.queryByRole('heading', { name: /Tags/ })).toBeNull()
  })
})

describe('the Habits tab', () => {
  it('＋ New habit: an emoji, then straight to its name', () => {
    ui.openHabit(null)
    render(<HabitsList />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(HABIT_UI.newHabit) }))
    fireEvent.click(screen.getByRole('button', { name: '🎸' }))
    const box = screen.getByLabelText(HABIT_UI.nameTag('🎸'))
    fireEvent.change(box, { target: { value: 'Guitar' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(useEntities.getState().tags.find(t => t.id === '🎸')?.name).toBe('Guitar')
  })

  it('the Time overview shows once a habit has time, its key reading out a period', () => {
    const now = Date.now()
    useEntities.setState({
      instants: [{ id: 'a', tsEpochMs: now - 7_200_000, ownName: '', createdAt: now, tag: '🏋️' }, { id: 'b', tsEpochMs: now - 3_600_000, ownName: '', createdAt: now }],
      spans: [{ id: 's', startInstantId: 'a', endInstantId: 'b', label: '' }],
      tags: [{ id: '🏋️', name: 'Gym', usedAt: now, createdAt: now }],
    })
    ui.openHabit(null)
    render(<HabitsList />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(HABIT_UI.timeAll) }))
    expect(screen.getByRole('row', { name: /Gym/ }).textContent).toContain('1h')
    expect(screen.queryByRole('row', { name: /Meds/ })).toBeNull()
  })

  it('its Count view stacks every habit, timed or not', () => {
    const now = Date.now()
    useEntities.setState({
      instants: [
        { id: 'a', tsEpochMs: now - 60_000, ownName: '', createdAt: now, tag: '💊' },
        { id: 'b', tsEpochMs: now - 120_000, ownName: '', createdAt: now, tag: '💊' },
        { id: 'c', tsEpochMs: now - 180_000, ownName: '', createdAt: now, tag: '🚶' },
      ],
      spans: [],
      tags: [{ id: '💊', name: 'Meds', usedAt: now, createdAt: now }, { id: '🚶', name: 'Walk', usedAt: now, createdAt: now }],
    })
    ui.openHabit(null)
    render(<HabitsList />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(HABIT_UI.timeAll) }))
    // No timed spans: it opens on Count.
    expect(screen.getByRole('radio', { name: HABIT_UI.measures.count }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('row', { name: /Meds/ }).textContent).toContain('2')
    expect(screen.getByRole('row', { name: /Meds/ }).textContent).toContain('67%')
    fireEvent.click(screen.getByRole('radio', { name: HABIT_UI.measures.time }))
    expect(screen.getByText(HABIT_UI.timeNone)).toBeTruthy()
  })
})

describe('the habit page remembers its chart', () => {
  it('the tile last picked is shown again on that habit, and only that habit', () => {
    const now = Date.now()
    useEntities.setState(s => ({ instants: [...s.instants, { id: 'w', tsEpochMs: now - 3_600_000, ownName: '', tag: '🚶' }], tags: [...s.tags, { id: '🚶', name: 'Walk', usedAt: now, createdAt: now }] }))
    const timeTile = () => screen.getByRole('radio', { name: new RegExp(HABIT_UI.timeOfDay) })
    const { unmount } = render(<HabitsList />)
    expect(timeTile().getAttribute('aria-checked')).toBe('false')
    fireEvent.click(timeTile())
    expect(timeTile().getAttribute('aria-checked')).toBe('true')
    unmount()
    // Another habit opens on Frequency; back on the first, Time of day again.
    ui.openHabit('🚶')
    const other = render(<HabitsList />)
    expect(timeTile().getAttribute('aria-checked')).toBe('false')
    other.unmount()
    ui.openHabit('💊')
    render(<HabitsList />)
    expect(timeTile().getAttribute('aria-checked')).toBe('true')
    expect(useSettings.getState().habitCharts).toEqual({ '💊': 'time' })
  })
})

describe('numbers added up or averaged', () => {
  it('averages a one-a-day number, adds it up once Total is picked, and remembers it', () => {
    const now = Date.now()
    useEntities.setState(s => ({ instants: s.instants.map((i, k) => ({ ...i, tsEpochMs: now - k * DAY - 3_600_000, ownName: '4 mg' })) }))
    useSettings.setState({ habitCharts: { '💊': 'numbers' } })
    render(<HabitsList />)
    const seg = screen.getByRole('radiogroup', { name: HABIT_UI.numbersAsLabel })
    const tile = () => screen.getByRole('radio', { name: /Numbers/ }).textContent
    expect(tile()).toContain('Average4')
    fireEvent.click(seg.querySelector('button')!)
    expect(useSettings.getState().habitNumbers).toEqual({ '💊': 'sum' })
    expect(tile()).toContain('In all160')
    fireEvent.click(screen.getByRole('radio', { name: 'Week' }))
    expect(tile()).toContain('Avg a week24')
  })

  it('shows numbers noted only lately, their average a day from when they began', () => {
    useEntities.setState(s => ({ instants: s.instants.map((i, k) => ({ ...i, ownName: k < 6 ? 'Med A 4' : 'Med A' })) }))
    useSettings.setState({ habitNumbers: { '💊': 'sum' } })
    render(<HabitsList />)
    const tile = screen.getByRole('radio', { name: /Numbers/ }).textContent
    expect(tile).toContain('In all24')
    expect(tile).toContain('Avg a day4')
  })
})
