import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { HabitsList } from './HabitsList.tsx'
import { useEntities } from '../../store/entities.ts'
import { ui } from '../../store/ui.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { HABIT_UI } from '../../config/labels.ts'

const DAY = 86_400_000

beforeEach(() => {
  const now = Date.now()
  // One a day for 40 days: more than the 14 days a chart shows.
  const instants = Array.from({ length: 40 }, (_, k) => ({ id: `p${k}`, tsEpochMs: now - k * DAY - 3_600_000, label: '', tag: '💊' }))
  useEntities.setState({ instants, spans: [], groups: [], todos: [], tags: [{ id: '💊', name: 'Meds', usedAt: now, createdAt: now - 40 * DAY }] })
  useView.setState(initialViewState())
  ui.openHabit('💊')
})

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
      instants: [{ id: 'a', tsEpochMs: now - 7_200_000, label: '', createdAt: now, tag: '🏋️' }, { id: 'b', tsEpochMs: now - 3_600_000, label: '', createdAt: now }],
      spans: [{ id: 's', startInstantId: 'a', endInstantId: 'b', label: '' }],
      tags: [{ id: '🏋️', name: 'Gym', usedAt: now, createdAt: now }],
    })
    ui.openHabit(null)
    render(<HabitsList />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(HABIT_UI.timeAll) }))
    expect(screen.getByRole('row', { name: /Gym/ }).textContent).toContain('1h')
  })
})
