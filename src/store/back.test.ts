import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { initialViewState, useView } from './view.ts'
import { useUi } from './ui.ts'
import { useLayout } from './layout.ts'
import * as act from './actions.ts'
import { addBackLayer, clearBackLayers, closeTopLayer } from '../services/backLayers.ts'
import { useBackHandler } from '../hooks/useBackHandler.ts'

beforeEach(() => {
  clearBackLayers()
  useView.setState(initialViewState())
  useUi.setState({ helpOpen: false, captureOpen: false, agendaOpen: false, listTab: 'instants', habitOpen: null, tagReviewOpen: false, rowOpen: null, timeInput: null, tagMenu: null, jumpOpen: false, timerMenuOpen: false, alarmMenuOpen: false, laneTools: null, tagPicker: null, selectedBell: null })
  useLayout.setState({ agendaPlacement: 'drawer' })
})

describe('back layers', () => {
  it('closes the newest first, each once', () => {
    const closed: string[] = []
    addBackLayer(() => closed.push('a'))
    const offB = addBackLayer(() => closed.push('b'))
    addBackLayer(() => closed.push('c'))
    offB()
    expect(closeTopLayer()).toBe(true)
    expect(closeTopLayer()).toBe(true)
    expect(closeTopLayer()).toBe(false)
    expect(closed).toEqual(['c', 'a'])
  })

  it('a hook registers only while active', () => {
    const onBack = vi.fn()
    const { rerender, unmount } = renderHook(({ on }) => useBackHandler(on, onBack), { initialProps: { on: false } })
    expect(closeTopLayer()).toBe(false)
    rerender({ on: true })
    expect(closeTopLayer()).toBe(true)
    expect(onBack).toHaveBeenCalledTimes(1)
    rerender({ on: false })
    rerender({ on: true })
    unmount()
    expect(closeTopLayer()).toBe(false)
  })
})

describe('act.back', () => {
  it('backs out of a habit page, then closes the drawer, then has nothing left', () => {
    useUi.setState({ agendaOpen: true, listTab: 'habits', habitOpen: 'tag1' })
    expect(act.back()).toBe(true)
    expect(useUi.getState().habitOpen).toBeNull()
    expect(useUi.getState().agendaOpen).toBe(true)
    expect(act.back()).toBe(true)
    expect(useUi.getState().agendaOpen).toBe(false)
    expect(act.back()).toBe(false)
  })

  it('a popover on top closes before the page under it', () => {
    const close = vi.fn()
    useUi.setState({ agendaOpen: true, listTab: 'habits', habitOpen: 'tag1' })
    addBackLayer(close)
    act.back()
    expect(close).toHaveBeenCalled()
    expect(useUi.getState().habitOpen).toBe('tag1')
  })

  it('Help closes first', () => {
    const close = vi.fn()
    addBackLayer(close)
    useUi.setState({ helpOpen: true })
    act.back()
    expect(useUi.getState().helpOpen).toBe(false)
    expect(close).not.toHaveBeenCalled()
  })

  it('a habit page in a closed drawer is left alone', () => {
    useUi.setState({ listTab: 'habits', habitOpen: 'tag1' })
    expect(act.back()).toBe(false)
    expect(useUi.getState().habitOpen).toBe('tag1')
  })

  it('a docked Agenda backs out of a habit page and an open row', () => {
    useLayout.setState({ agendaPlacement: 'bottom' })
    useUi.setState({ listTab: 'habits', habitOpen: 'tag1', rowOpen: 'i1' })
    act.back()
    expect(useUi.getState().habitOpen).toBeNull()
    act.back()
    expect(useUi.getState().rowOpen).toBeNull()
  })

  it('on the timeline, takes the selection off', () => {
    useView.setState({ currentSelectedInstantId: 'i1' })
    expect(act.back()).toBe(true)
    expect(useView.getState().currentSelectedInstantId).toBeNull()
    expect(act.back()).toBe(false)
  })
})
