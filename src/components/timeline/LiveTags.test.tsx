import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CursorTag, NowTag } from './LiveTags.tsx'
import * as actions from '../../store/actions.ts'
import { engine } from '../../engine/viewportEngine.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { useUi } from '../../store/ui.ts'
import { formatClockCompact } from '../../domain/format.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [] })
  useView.setState(initialViewState())
  useUi.setState({ timeInput: null, tagMenu: null, cursorHidden: false, plusMorph: null })
})

/** The free cursor, 25 minutes before Now (or at `ts`). */
const cursorMode = (ts = engine.getFrame().now - 25 * 60_000) => {
  useView.setState({ viewFocusMode: 'cursor', timeCenter: ts })
  engine.cancelTransition()
  // No animation frames in jsdom: the tag reads the frame as the engine would draw it now,
  // with no zoom smoothing left over from an earlier test.
  const e = engine as unknown as { frame: unknown; displayedWidth: number | null }
  e.displayedWidth = null
  e.frame = engine.sample()
}

describe('NowTag', () => {
  it('shows NOW and the clock with seconds', () => {
    render(<NowTag />)
    expect(screen.getByText('NOW')).toBeInTheDocument()
    expect(screen.getByText(formatClockCompact(engine.getFrame().now, true))).toBeInTheDocument()
  })

  it('is named by its caption and readout', () => {
    render(<NowTag />)
    const now = engine.getFrame().now
    expect(screen.getByRole('button', { name: `NOW ${formatClockCompact(now, true)}` })).toBeInTheDocument()
  })

  it('on double-click goes to Now; there, drops an instant at Now and opens its name editor', () => {
    useView.setState({ viewFocusMode: 'cursor' })
    render(<NowTag />)
    fireEvent.doubleClick(screen.getByRole('button', { name: /^now/i }))
    expect(useView.getState().viewFocusMode).toBe('now')
    expect(useEntities.getState().instants).toHaveLength(0)
    fireEvent.doubleClick(screen.getByRole('button', { name: /^now/i }))
    const [inst] = useEntities.getState().instants
    expect(inst).toBeDefined()
    expect(inst.label).toBe('')
    expect(useView.getState()).toMatchObject({ editingInstantId: inst.id, currentSelectedInstantId: inst.id, viewFocusMode: 'now' })
  })

  it('has a ＋ while following Now that drops at Now, selected with its name box open; none off Now', () => {
    useView.setState({ viewFocusMode: 'cursor' })
    const { rerender } = render(<NowTag />)
    expect(screen.queryByRole('button', { name: 'Drop an instant at Now and name it' })).toBeNull()
    act(() => useView.setState({ viewFocusMode: 'now' }))
    rerender(<NowTag />)
    fireEvent.click(screen.getByRole('button', { name: 'Drop an instant at Now and name it' }))
    const [inst] = useEntities.getState().instants
    expect(Math.abs(inst.tsEpochMs - engine.sample().now)).toBeLessThan(2000)
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'now', editingInstantId: inst.id, currentSelectedInstantId: inst.id })
  })

  it('types a time: its clock badge at once, a tap once it is not a double-tap; no menu', () => {
    vi.useFakeTimers()
    try {
      render(<NowTag />)
      fireEvent.click(screen.getByRole('button', { name: 'Type a time to go to' }))
      expect(screen.getByRole('dialog', { name: 'Set cursor time' })).toBeInTheDocument()
      act(() => useUi.setState({ timeInput: null }))
      fireEvent.click(screen.getByRole('button', { name: /^now/i }))
      expect(screen.queryByRole('dialog')).toBeNull()
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.getByRole('dialog', { name: 'Set cursor time' })).toBeInTheDocument()
      expect(screen.queryByRole('menu')).toBeNull()
      // A double-tap goes to Now and never opens the box.
      act(() => useUi.setState({ timeInput: null }))
      useView.setState({ viewFocusMode: 'cursor' })
      fireEvent.click(screen.getByRole('button', { name: /^now/i }))
      fireEvent.click(screen.getByRole('button', { name: /^now/i }))
      fireEvent.doubleClick(screen.getByRole('button', { name: /^now/i }))
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(useView.getState().viewFocusMode).toBe('now')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('CursorTag', () => {
  it('is hidden while following Now', () => {
    render(<CursorTag />)
    expect(screen.queryByRole('button', { name: /^Cursor/ })).toBeNull()
  })

  it('shows its time and its offset from Now', () => {
    cursorMode()
    render(<CursorTag />)
    expect(screen.getByText(/^Now [+-]/)).toBeInTheDocument()
  })

  it('adds the offset from the selected instant', () => {
    const id = entities.createInstant(engine.getFrame().now - 60_000, 'Rice')
    useView.setState({ currentSelectedInstantId: id })
    cursorMode()
    render(<CursorTag />)
    expect(screen.getByText(/^Rice [+-]/)).toBeInTheDocument()
  })

  it('hides the selected-offset line while the selected instant sits under the cursor', () => {
    const ts = engine.getFrame().now - 25 * 60_000
    const id = entities.createInstant(ts, 'Rice')
    useView.setState({ currentSelectedInstantId: id })
    cursorMode(ts)
    render(<CursorTag />)
    expect(screen.queryByText(/^Rice [+-]/)).toBeNull()
    expect(screen.getByText(/^Now [+-]/)).toBeInTheDocument()
  })

  it('says no more than the zoom can tell: no seconds zoomed out, calendar days further out', () => {
    const now = engine.getFrame().now
    useView.setState({ timeWidth: 12 * 3_600_000 })
    cursorMode(now - 3 * 3_600_000 - 7_000)
    const { unmount } = render(<CursorTag />)
    expect(screen.getByText(/^Now -3h( \d+m)?$/)).toBeInTheDocument()
    expect(screen.queryByText(/\d:\d\d:\d\d/)).toBeNull()
    unmount()
    // 60 days across 500 px: a day spans 8 px, an hour doesn't (domain/cursorPrecision).
    engine.setSize(500, 800)
    useView.setState({ timeWidth: 60 * 86_400_000 })
    cursorMode(now - 20 * 86_400_000)
    render(<CursorTag />)
    // Zoomed out to days, counted from today.
    expect(screen.getByText(/^Today -(20|21)d$/)).toBeInTheDocument()
  })

  it('ignores a selection that no longer exists', () => {
    useView.setState({ currentSelectedInstantId: 'deleted' })
    cursorMode()
    render(<CursorTag />)
    expect(screen.getAllByText(/[+-]\d/)).toHaveLength(1)
  })

  it('saves spans and locks from its tools', () => {
    cursorMode()
    render(<CursorTag />)
    fireEvent.click(screen.getByRole('button', { name: /^Cursor/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Lock offset to Now' }))
    expect(useView.getState()).toMatchObject({ cursorLocked: true, viewFocusMode: 'cursor' })
    fireEvent.click(screen.getByRole('button', { name: /^Cursor/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save span to Now' }))
    expect(useEntities.getState().spans).toHaveLength(1)
  })

  it('drops a nameless instant at the cursor on double-click, without an editor or a selection', () => {
    cursorMode()
    render(<CursorTag />)
    fireEvent.doubleClick(screen.getByRole('button', { name: /^Cursor/ }))
    expect(useEntities.getState().instants).toHaveLength(1)
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'cursor', editingInstantId: null, currentSelectedInstantId: null })
    expect(screen.getByRole('button', { name: /^Cursor/ })).toBeInTheDocument()
  })

  it('has a round + button that drops an instant at the cursor, selected (not focused) with its name box open', () => {
    cursorMode()
    const before = entities.createInstant(engine.getFrame().now - 3_600_000, 'Rice')
    useView.setState({ currentSelectedInstantId: before })
    render(<CursorTag />)
    const center = useView.getState().timeCenter
    fireEvent.click(screen.getByRole('button', { name: 'Drop an instant at the cursor and name it' }))
    const inst = useEntities.getState().instants[1]
    expect(inst.label).toBe('')
    expect(Math.abs(inst.tsEpochMs - center)).toBeLessThan(2000)
    // Selected like any chip: the previous selection's lane to it shows.
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'cursor', editingInstantId: inst.id, currentSelectedInstantId: inst.id, secondarySelectedInstantId: before })
  })

  it('ends naming when the cursor moves away, keeping the instant unnamed', () => {
    cursorMode()
    render(<CursorTag />)
    fireEvent.click(screen.getByRole('button', { name: 'Drop an instant at the cursor and name it' }))
    act(() => actions.moveCursorBy(60_000))
    expect(useView.getState().editingInstantId).toBeNull()
    expect(useEntities.getState().instants[0].label).toBe('')
  })

  it('folds into its arrowhead from its hide button (line too), and the arrowhead brings it back', () => {
    cursorMode()
    const { container } = render(<CursorTag />)
    fireEvent.click(screen.getByRole('button', { name: 'Hide the cursor' }))
    expect(useUi.getState().cursorHidden).toBe(true)
    expect(container.querySelector('.tl-col--line.is-cursor.is-collapsed')).not.toBeNull()
    expect(container.querySelector('.tl-tag.is-collapsed')).not.toBeNull()
    // Nothing else changed: still a free cursor where it was.
    expect(useView.getState().viewFocusMode).toBe('cursor')
    fireEvent.click(screen.getByRole('button', { name: 'Show the cursor' }))
    expect(useUi.getState().cursorHidden).toBe(false)
    expect(container.querySelector('.is-collapsed')).toBeNull()
  })

  it('has no + button while following Now', () => {
    render(<CursorTag />)
    expect(screen.queryByRole('button', { name: 'Drop an instant at the cursor and name it' })).toBeNull()
  })

  it('Save as favorite from the cursor menu keeps the cursor and drops a nameless favorite', () => {
    cursorMode()
    render(<CursorTag />)
    fireEvent.click(screen.getByRole('button', { name: /^Cursor/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save as favorite' }))
    const [inst] = useEntities.getState().instants
    expect(inst.favorite).toBe(true)
    expect(inst.label).toBe('')
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'cursor', editingInstantId: null, currentSelectedInstantId: null })
    expect(screen.getByRole('button', { name: /^Cursor/ })).toBeInTheDocument()
  })
})

describe('CursorTag on a focused instant', () => {
  const focusOn = (label = 'Rice', agoMs = 26 * 60_000) => {
    const ts = engine.getFrame().now - agoMs
    const id = entities.createInstant(ts, label)
    useView.setState({ viewFocusMode: 'instant', focusedInstantId: id, currentSelectedInstantId: id, timeCenter: ts })
    return ts
  }

  it('stays, showing the instant time with seconds and how long ago', () => {
    const ts = focusOn()
    render(<CursorTag />)
    const tag = screen.getByRole('button', { name: /^Cursor/ })
    expect(tag).toHaveTextContent(formatClockCompact(ts, true))
    expect(tag).toHaveTextContent('26m ago')
    expect(tag).not.toHaveTextContent('Now')
    expect(screen.getAllByRole('group', { name: 'Cursor' })[0].className).toContain('is-on-instant')
  })

  it('has no + button and ignores double-click', () => {
    focusOn()
    render(<CursorTag />)
    expect(screen.queryByRole('button', { name: 'Drop an instant at the cursor and name it' })).toBeNull()
    fireEvent.doubleClick(screen.getByRole('button', { name: /^Cursor/ }))
    expect(useEntities.getState().instants).toHaveLength(1)
  })

  it('offers span to Now, a typed time and an offset from Now', () => {
    focusOn()
    render(<CursorTag />)
    fireEvent.click(screen.getByRole('button', { name: /^Cursor/ }))
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Save span to Now', 'Type a time…', 'Offset from Now…'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save span to Now' }))
    expect(useEntities.getState().spans).toHaveLength(1)
  })

  it('is hidden in move mode and keeps the free-cursor look otherwise', () => {
    focusOn()
    useView.setState({ moveMode: { instantId: useEntities.getState().instants[0].id, originalCenter: 0 } })
    const { unmount } = render(<CursorTag />)
    expect(screen.queryByRole('button', { name: /^Cursor/ })).toBeNull()
    unmount()
    useView.setState({ moveMode: null })
    cursorMode()
    render(<CursorTag />)
    expect(screen.getAllByRole('group', { name: 'Cursor' })[0].className).not.toContain('is-on-instant')
  })
})

describe('marker layering', () => {
  it('keeps the Now line in its own element, apart from the tag that holds the time text', () => {
    const { container } = render(<NowTag />)
    const line = container.querySelector('.tl-col--line') as HTMLElement
    const label = container.querySelector('.tl-col--label') as HTMLElement
    expect(line.querySelector('.tl-col__line')).not.toBeNull()
    expect(line.contains(label)).toBe(false)
    expect(label.contains(line)).toBe(false)
    expect(label.querySelector('.tl-tag__box')).not.toBeNull()
    expect(line.querySelector('.tl-tag__box')).toBeNull()
    expect(line.className).toContain('is-now')
    expect(label.className).toContain('is-now')
  })
})
