import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { StartOver } from './StartOver.tsx'
import { useEntities } from '../../store/entities.ts'
import { useUi } from '../../store/ui.ts'
import { history } from '../../store/history.ts'
import * as act from '../../store/actions.ts'
import { sanitizeCollections } from '../../domain/collections.ts'
import { MINUTE } from '../../domain/time.ts'
import { RESET_UI } from '../../config/labels.ts'

beforeEach(() => {
  history.clear()
  useEntities.setState({ instants: [], spans: [], groups: [], collections: sanitizeCollections([]), todos: [], tags: [] })
  useUi.setState({ toast: null })
})

describe('StartOver', () => {
  it('deletes all data only once reset is typed, then offers Undo', () => {
    act.startTimer(13 * MINUTE)
    render(<StartOver />)
    fireEvent.click(screen.getByRole('button', { name: RESET_UI.data.button }))
    expect(screen.getByText(/2 instants, 2 spans/)).toBeTruthy()
    const go = screen.getByRole('button', { name: RESET_UI.data.go }) as HTMLButtonElement
    const box = screen.getByLabelText(RESET_UI.typeIt)
    fireEvent.change(box, { target: { value: 'rese' } })
    expect(go.disabled).toBe(true)
    fireEvent.click(go)
    expect(useEntities.getState().instants.length).toBe(2)
    fireEvent.change(box, { target: { value: 'Reset' } })
    expect(go.disabled).toBe(false)
    fireEvent.click(go)
    expect(useEntities.getState().instants).toEqual([])
    expect(screen.queryByLabelText(RESET_UI.typeIt)).toBeNull()
    expect(useUi.getState().toast).toMatchObject({ text: RESET_UI.data.done, action: { label: 'Undo' } })
  })

  it('Cancel leaves everything as it was', () => {
    act.startTimer(13 * MINUTE)
    render(<StartOver />)
    fireEvent.click(screen.getByRole('button', { name: RESET_UI.alarms.button }))
    expect(screen.getByText(/The one alarm/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(RESET_UI.typeIt), { target: { value: 'reset' } })
    fireEvent.click(screen.getByRole('button', { name: RESET_UI.cancel }))
    expect(useEntities.getState().instants.some(i => i.alarms?.length)).toBe(true)
  })
})
