import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act as rtlAct, fireEvent, render, screen } from '@testing-library/react'
import { AlarmButton } from './AlarmButton.tsx'
import { useEntities } from '../../store/entities.ts'
import { ui } from '../../store/ui.ts'
import { useSettings } from '../../store/settings.ts'

beforeEach(() => {
  useEntities.setState({ instants: [], spans: [], groups: [] })
  useSettings.setState({ alarmRings: { onTime: true, warnings: [], choices: [], sound: 'tone1', frequentSound: 'chime' } })
})
afterEach(() => rtlAct(() => ui.setAlarmMenu(false)))

describe('Alarm picker: a date for a one-off alarm', () => {
  it('rings at that time on the picked day, months away; Next goes back to today or tomorrow', () => {
    render(<AlarmButton />)
    rtlAct(() => ui.openAlarmEditor(null))
    fireEvent.change(screen.getByRole('textbox', { name: /^Time/ }), { target: { value: '7:30a' } })
    const date = screen.getByLabelText('Date (empty: today or tomorrow)')
    fireEvent.change(date, { target: { value: '2030-03-09' } })
    expect(screen.getByRole('button', { name: 'Set alarm · Sat, Mar 9, 2030 7:30a' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect((date as HTMLInputElement).value).toBe('')
    fireEvent.change(date, { target: { value: '2030-03-09' } })
    fireEvent.click(screen.getByRole('button', { name: /^Set alarm/ }))
    const [inst] = useEntities.getState().instants
    expect(inst.tsEpochMs).toBe(new Date(2030, 2, 9, 7, 30).getTime())
    expect(inst.alarms).toHaveLength(1)
  })

  it('says so when the picked day\'s time has passed, and has no date for a repeat', () => {
    render(<AlarmButton />)
    rtlAct(() => ui.openAlarmEditor(null))
    fireEvent.change(screen.getByRole('textbox', { name: /^Time/ }), { target: { value: '7:30a' } })
    fireEvent.change(screen.getByLabelText('Date (empty: today or tomorrow)'), { target: { value: '2020-01-01' } })
    expect(screen.getByText('That has passed: pick a later date or time')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }))
    expect(screen.queryByLabelText('Date (empty: today or tomorrow)')).toBeNull()
  })
})

describe('Alarm picker: editing a repeating todo', () => {
  const todo = { after: 'done' as const, tag: '💊', snoozeMin: 10, autoSnooze: true as const, gaps: [{ choice: '4', ms: 3 * 3_600_000 }] }
  const open = () => {
    useEntities.setState({ groups: [{ id: 's', kind: 'series', ownName: 'Med A', time: '09:00', repeat: { kind: 'minutes', every: 60 }, alarms: [0], from: '2026-10-12', todo }] })
    render(<AlarmButton />)
    rtlAct(() => ui.openAlarmEditor('s'))
  }
  const saved = () => useEntities.getState().groups[0]

  it('saved, it keeps its emoji, what its next one counts from, and its gaps', () => {
    open()
    expect(screen.getByRole('button', { name: 'Dynamic' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Dynamic: 4 → 3h/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }))
    expect(saved().todo).toMatchObject(todo)
  })

  it('made a plain interval, only its gaps go', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Interval' }))
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }))
    expect(saved().todo).toMatchObject({ after: 'done', tag: '💊', snoozeMin: 10, autoSnooze: true })
    expect(saved().todo!.gaps).toBeUndefined()
  })
})
