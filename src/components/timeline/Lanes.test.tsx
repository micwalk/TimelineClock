import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { BottomLanes } from './Lanes.tsx'
import type { BottomLane } from './useBottomLanes.ts'
import { engine } from '../../engine/viewportEngine.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { useHistory } from '../../store/history.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { useLayout } from '../../store/layout.ts'
import { resolveSpan } from '../../domain/spans.ts'
import { DAY, MINUTE, SECOND } from '../../domain/time.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [] })
  useView.setState(initialViewState())
  useLayout.setState({ orientation: 'horizontal', dir: 1 })
})

/** A saved span from 30 to 3m47s ago (26:13 long), as useBottomLanes would place it. */
function savedLane(label = ''): { lane: BottomLane; spanId: string } {
  const now = engine.getFrame().now
  const a = entities.createInstant(now - 30 * MINUTE, 'Rice')
  const b = entities.createInstant(now - 3 * MINUTE - 47 * SECOND, 'Done')
  const spanId = entities.createSpan(a, b, label, { visible: true })
  const byId = new Map(useEntities.getState().instants.map(i => [i.id, i]))
  const r = resolveSpan(entities.getSpan(spanId)!, byId)!
  return { spanId, lane: { key: spanId, kind: 'saved', span: { ...r, priority: 2, focused: false }, a: r.start.tsEpochMs, b: r.end!.tsEpochMs, top: 200, index: 0 } }
}

describe('span chips', () => {
  it('show only the length, as precise as the zoom allows', () => {
    const { lane } = savedLane()
    const { container } = render(<BottomLanes lanes={[lane]} />)
    expect(container.querySelector('.span-read__value')?.textContent).toMatch(/^26(m|:13)/)
    expect(screen.queryByText(/Rice/)).toBeNull()
  })

  it('show the name of a named span', () => {
    const { lane } = savedLane('Cooking')
    render(<BottomLanes lanes={[lane]} />)
    expect(screen.getByText('Cooking')).toBeInTheDocument()
  })

  it('read the same when selected: no endpoints spelled out, no second chip', () => {
    const { lane, spanId } = savedLane('beach')
    const { container } = render(<BottomLanes lanes={[lane]} />)
    act(() => useView.setState({ selectedSpanId: spanId }))
    expect(screen.getByText('beach')).toBeInTheDocument()
    expect(screen.queryByText(/Rice → Done/)).toBeNull()
    expect(container.querySelectorAll('.span-chip')).toHaveLength(1)
    expect(container.querySelector('.span-read__value')?.textContent).toMatch(/^26/)
  })

  it('are named by their visible text', () => {
    render(<BottomLanes lanes={[savedLane().lane]} />)
    expect(screen.getByRole('button', { name: /26/ })).toBeInTheDocument()
  })

  it('are named by the span name when named', () => {
    render(<BottomLanes lanes={[savedLane('Cooking').lane]} />)
    expect(screen.getByRole('button', { name: /Cooking/ })).toBeInTheDocument()
  })
})

describe('vertical lanes', () => {
  it('write y transforms and heights, and stack from the right edge', async () => {
    useLayout.setState({ orientation: 'vertical' })
    engine.setSize(390, 700) // a changed size makes the engine compute a vertical frame
    await new Promise(r => setTimeout(r, 50))
    expect(engine.getFrame().orientation).toBe('vertical')
    const { lane } = savedLane()
    const { container } = render(<BottomLanes lanes={[{ ...lane, index: 2 }]} />)
    const root = container.querySelector('.tl-lane') as HTMLElement
    const line = container.querySelector('.tl-lane__line') as HTMLElement
    expect(root.style.getPropertyValue('--i')).toBe('2')
    expect(root.style.top).toBe('')
    expect(line.style.transform).toMatch(/^translate3d\(0(px)?, ?-?[\d.]+px, ?0(px)?\)$/)
    expect(line.style.height).toMatch(/^[\d.]+px$/)
    expect(line.style.width).toBe('')
    expect(container.querySelector('.tl-lane__chev--left')).not.toBeNull()
    expect(container.querySelector('.span-chip')).toBeNull() // no controls: just the bar
  })

  it('draw the chip in vertical for a lane with controls', () => {
    useLayout.setState({ orientation: 'vertical' })
    const { lane } = savedLane()
    if (lane.kind !== 'saved') throw new Error('saved lane expected')
    const { container } = render(<BottomLanes lanes={[{ ...lane, span: { ...lane.span, focused: true } }]} />)
    expect(container.querySelector('.span-chip')).not.toBeNull()
  })
})

describe('layering', () => {
  it('draws the bar and chevrons in a lines layer separate from the chip and tools', () => {
    const { lane } = savedLane()
    const { container } = render(<BottomLanes lanes={[lane]} />)
    const lines = container.querySelector('.tl-lane--lines') as HTMLElement
    const labels = container.querySelector('.tl-lane--labels') as HTMLElement
    expect(lines).not.toBeNull()
    expect(labels).not.toBeNull()
    expect(lines.contains(labels)).toBe(false)
    expect(labels.contains(lines)).toBe(false)
    expect(lines.querySelector('.tl-lane__line')).not.toBeNull()
    expect(lines.querySelector('.tl-lane__chev--left')).not.toBeNull()
    expect(lines.querySelector('.span-chip')).toBeNull()
    expect(labels.querySelector('.span-chip')).not.toBeNull()
    expect(labels.querySelector('.tl-lane__line')).toBeNull()
  })
})

describe('span boxes (docs/prd_spans.md)', () => {
  it('a box lane draws its box under the bar, and half stars at its ends', () => {
    const { lane } = savedLane('Cooking')
    const { container } = render(<BottomLanes lanes={[{ ...lane, kind: 'saved', box: true, depth: 1 } as BottomLane]} />)
    expect(container.querySelector('.tl-lane--box .tl-lane__box')).not.toBeNull()
    expect(container.querySelectorAll('.tl-lane__cap')).toHaveLength(2)
    expect((container.querySelector('.tl-lane--box.tl-lane--lines') as HTMLElement).style.getPropertyValue('--depth')).toBe('1')
  })

  it('a line lane draws no box', () => {
    const { lane } = savedLane('Cooking')
    const { container } = render(<BottomLanes lanes={[lane]} />)
    expect(container.querySelector('.tl-lane__box')).toBeNull()
  })

  it('a span whose start borrowed its name shows only its length', () => {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - 30 * MINUTE, '')
    const b = entities.createInstant(now - 4 * MINUTE, '')
    const spanId = entities.createSpan(a, b, 'Turkey reheat', { visible: true })
    const byId = new Map(useEntities.getState().instants.map(i => [i.id, i]))
    const r = resolveSpan(entities.getSpan(spanId)!, byId)!
    render(<BottomLanes lanes={[{ key: spanId, kind: 'saved', box: true, span: { ...r, priority: 2, focused: false }, a: r.start.tsEpochMs, b: r.end!.tsEpochMs, top: 200, index: 0 }]} />)
    expect(screen.queryByText('Turkey reheat')).toBeNull()
  })

  it('its eye picks the time gone by, and weeks for a span of a week or more', () => {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - 87 * DAY, 'LMP')
    const b = entities.createInstant(now + 193 * DAY, 'Due')
    const spanId = entities.createSpan(a, b, 'Pregnancy', { visible: true })
    act(() => useView.setState({ selectedSpanId: spanId }))
    const lane = (): BottomLane => {
      const r = resolveSpan(entities.getSpan(spanId)!, new Map(useEntities.getState().instants.map(i => [i.id, i])))!
      return { key: spanId, kind: 'saved', span: { ...r, priority: 2, focused: false }, a: r.start.tsEpochMs, b: r.end!.tsEpochMs, top: 200, index: 0, box: true } as BottomLane
    }
    const { container, rerender } = render(<BottomLanes lanes={[lane()]} />)
    act(() => screen.getByRole('button', { name: 'How it shows' }).click())
    act(() => screen.getByRole('radio', { name: /Elapsed/ }).click())
    act(() => screen.getByRole('radio', { name: 'Weeks' }).click())
    expect(entities.getSpan(spanId)).toMatchObject({ reading: 'elapsed', units: 'weeks' })
    rerender(<BottomLanes lanes={[lane()]} />)
    expect(container.querySelector('.span-read__value')?.textContent).toMatch(/^12w 3d/)
    expect(container.querySelector('.span-read__total')?.textContent).toMatch(/^\/40w/)
    expect(container.querySelector('.span-read__lamp')).toBeNull()
    act(() => screen.getByRole('radio', { name: 'Percent' }).click())
    expect(entities.getSpan(spanId)?.reading).toBe('percentElapsed')
    rerender(<BottomLanes lanes={[lane()]} />)
    expect(container.querySelector('.span-read__value')?.textContent).toMatch(/^31(\.\d+)?%$/)
    // A tap on the time flips it; a double tap's two flips cancel out and leave nothing to undo.
    const time = () => container.querySelector('.span-read__time')!
    const undoBefore = useHistory.getState().undo
    fireEvent.click(time(), { detail: 1 })
    expect(entities.getSpan(spanId)?.reading).toBe('percent')
    rerender(<BottomLanes lanes={[lane()]} />)
    expect(container.querySelector('.span-read__lamp')?.textContent).toBe('Remain')
    expect(useHistory.getState().undo).toBe('Time mode')
    fireEvent.click(time(), { detail: 2 })
    expect(entities.getSpan(spanId)?.reading).toBe('percentElapsed')
    expect(useHistory.getState().undo).toBe(undoBefore)
    act(() => screen.getByRole('radio', { name: 'Auto' }).click())
    act(() => screen.getByRole('radio', { name: 'Time' }).click())
    rerender(<BottomLanes lanes={[lane()]} />)
    act(() => screen.getByRole('radio', { name: 'Remain' }).click())
    expect(entities.getSpan(spanId)?.units).toBeUndefined()
    expect(entities.getSpan(spanId)?.reading).toBeUndefined()
  })

  it('a short span isn’t offered weeks', () => {
    const { lane, spanId } = savedLane('Cooking')
    act(() => useView.setState({ selectedSpanId: spanId }))
    render(<BottomLanes lanes={[{ ...lane, kind: 'saved', box: true } as BottomLane]} />)
    act(() => screen.getByRole('button', { name: 'How it shows' }).click())
    expect(screen.queryByRole('radio', { name: 'Weeks' })).toBeNull()
  })

  it('its eye switches it between a box and a line, and hides it', () => {
    const { lane, spanId } = savedLane('Cooking')
    act(() => useView.setState({ selectedSpanId: spanId }))
    render(<BottomLanes lanes={[{ ...lane, kind: 'saved', box: true } as BottomLane]} />)
    // Its eye opens how it shows: Box | Line, and Hide.
    act(() => screen.getByRole('button', { name: 'How it shows' }).click())
    expect(screen.getByRole('radio', { name: /Box/ })).toHaveAttribute('aria-checked', 'true')
    act(() => screen.getByRole('radio', { name: /Line/ }).click())
    expect(entities.getSpan(spanId)?.look).toBe('line')
    act(() => screen.getByRole('button', { name: 'Hide span' }).click())
    expect(entities.getSpan(spanId)?.visible).toBe(false)
  })
})

describe('todo plans (docs/prd_spans.md §3)', () => {
  it('draw as a box, inset by their depth', () => {
    const now = engine.getFrame().now
    const block = { key: 'plan:t', start: now - 10 * MINUTE, end: now + 10 * MINUTE, label: 'Laundry', look: 'planned' as const }
    const { container } = render(<BottomLanes lanes={[{ key: block.key, kind: 'block', block, a: block.start, b: block.end, top: 200, index: 0, depth: 1 }]} />)
    expect(container.querySelector('.tl-lane--planned.tl-lane--box .tl-lane__box')).not.toBeNull()
  })
})

describe('a span label whose start is off screen', () => {
  const lane = (startLabel: string, spanLabel: string): BottomLane => {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - 7 * 24 * 60 * MINUTE, startLabel)
    const b = entities.createInstant(now - 4 * MINUTE, '')
    const spanId = entities.createSpan(a, b, spanLabel, { visible: true })
    const byId = new Map(useEntities.getState().instants.map(i => [i.id, i]))
    const r = resolveSpan(entities.getSpan(spanId)!, byId)!
    return { key: spanId, kind: 'saved', box: true, span: { ...r, priority: 2, focused: false }, a: r.start.tsEpochMs, b: r.end!.tsEpochMs, top: 200, index: 0 }
  }

  it('an unnamed span says its start’s name, in italics', () => {
    const { container } = render(<BottomLanes lanes={[lane('Oven on', '')]} />)
    expect(screen.getByText('Oven on')).toBeInTheDocument()
    expect(container.querySelector('.span-read__name.is-implied')).not.toBeNull()
  })

  it('a named span whose start borrowed its name says it again', () => {
    render(<BottomLanes lanes={[lane('', 'Turkey reheat')]} />)
    expect(screen.getByText('Turkey reheat')).toBeInTheDocument()
  })

  it('with no names at all, says where it started ("from 8:15p"), in italics', () => {
    const { container } = render(<BottomLanes lanes={[lane('', '')]} />)
    expect(container.querySelector('.span-read__name.is-implied')?.textContent).toMatch(/^from \d{1,2}:\d{2}[ap]$/)
  })
})

describe('moving an instant', () => {
  it('a lane from where it was to the cursor; a double-tap on its chip types how far, the cursor goes there and ✓ lands it', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const act$ = await import('../../store/actions.ts')
    const now = engine.getFrame().now
    const id = entities.createInstant(now - 60 * MINUTE, 'Rice')
    act(() => { act$.enterMove(id); engine.cancelTransition() })
    const inst = entities.getInstant(id)!
    render(<BottomLanes lanes={[{ key: 'implied-move', kind: 'moving', selected: inst, a: inst.tsEpochMs, b: 'center', top: 10, index: 0 }]} />)
    // One tap shows no tool: only a double-tap (or Enter) types it.
    const chip = screen.getByRole('button', { name: /How far Rice moved/ })
    fireEvent.click(chip)
    expect(screen.getAllByRole('button')).toEqual([chip])
    fireEvent.doubleClick(chip)
    expect(screen.getByLabelText(/Offset from where it was/)).toBeInTheDocument()
    // Typed, the cursor goes there and the move goes on; ✓ lands it.
    act(() => act$.moveInstantBy(20 * MINUTE))
    expect(useView.getState().timeCenter).toBe(now - 40 * MINUTE)
    expect(useView.getState().moveMode).not.toBeNull()
    act(() => act$.confirmMove())
    expect(entities.getInstant(id)?.tsEpochMs).toBe(now - 40 * MINUTE)
    expect(useView.getState().moveMode).toBeNull()
  })
})

describe('moving a span', () => {
  it('its lane is in the cursor colour and its tools give way to the move’s', async () => {
    const act$ = await import('../../store/actions.ts')
    const { lane, spanId } = savedLane('Thing')
    act(() => useView.setState({ selectedSpanId: spanId }))
    act(() => { act$.enterSpanMove(spanId); engine.cancelTransition() })
    const { container } = render(<BottomLanes lanes={[{ ...lane, kind: 'saved', box: true } as BottomLane]} />)
    expect(container.querySelector('.tl-lane--cursor.tl-lane--box')).not.toBeNull()
    // Its chip says which span; the bar is only the move's tools.
    expect(screen.getByRole('toolbar', { name: 'Moving span' })).toBeInTheDocument()
    expect(screen.queryByText('Moving span')).toBeNull()
    expect(screen.getByRole('button', { name: 'Confirm move' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rename span' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Move span' })).toBeNull()
  })

  it('its clock types its length and the move goes on', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const act$ = await import('../../store/actions.ts')
    const { lane, spanId } = savedLane('Thing')
    act(() => { act$.enterSpanMove(spanId); engine.cancelTransition() })
    render(<BottomLanes lanes={[{ ...lane, kind: 'saved', box: true } as BottomLane]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Type the length' }))
    expect(screen.getByRole('dialog', { name: 'Length of Thing' })).toBeInTheDocument()
  })
})

describe('a span ending at the selected instant', () => {
  it('takes the selection colour but shows no tools (only the selected or focused span has them)', () => {
    const { lane } = savedLane('Thing')
    const saved = lane as Extract<BottomLane, { kind: 'saved' }>
    const { container } = render(<BottomLanes lanes={[{ ...saved, box: true, span: { ...saved.span, priority: 1 } } as BottomLane]} />)
    expect(container.querySelector('.tl-lane--selected.tl-lane--box')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete span' })).toBeNull()
  })
})

describe('a selected span', () => {
  it('takes the selection colour; focused, it keeps the span colour', () => {
    const { lane, spanId } = savedLane('Thing')
    act(() => useView.setState({ selectedSpanId: spanId }))
    const { container, rerender } = render(<BottomLanes lanes={[{ ...lane, kind: 'saved', box: true } as BottomLane]} />)
    expect(container.querySelector('.tl-lane--selected.tl-lane--box')).not.toBeNull()
    const saved = lane as Extract<BottomLane, { kind: 'saved' }>
    const focused = { ...saved, box: true, span: { ...saved.span, focused: true } } as BottomLane
    rerender(<BottomLanes lanes={[focused]} />)
    expect(container.querySelector('.tl-lane--span.is-emphasis.tl-lane--box')).not.toBeNull()
  })
})

describe('the Selected→Cursor lane', () => {
  it('shows its pin without a tap, and a double-tap on its chip types where the cursor goes', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const now = engine.getFrame().now
    const inst = entities.getInstant(entities.createInstant(now - 20 * MINUTE, 'Rice'))!
    render(<BottomLanes lanes={[{ key: 'implied-cursor', kind: 'selected-cursor', selected: inst, a: inst.tsEpochMs, b: 'center', top: 10, index: 0 }]} />)
    expect(screen.getByRole('button', { name: 'Save this span' })).toBeInTheDocument()
    fireEvent.doubleClick(screen.getByRole('button', { name: /Rice to the cursor/ }))
    expect(screen.getByLabelText(/Offset from Rice/)).toBeInTheDocument()
  })
})

describe('a todo’s plan', () => {
  it('a double-tap on its length types how long it takes', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const now = engine.getFrame().now
    const at = entities.createInstant(now + 10 * MINUTE, 'Laundry')
    render(<BottomLanes lanes={[{ key: 'plan:t1', kind: 'block', block: { key: 'plan:t1', start: now + 10 * MINUTE, end: now + 30 * MINUTE, label: 'Laundry', look: 'planned', instantId: at }, a: now + 10 * MINUTE, b: now + 30 * MINUTE, top: 200, index: 0 }]} />)
    fireEvent.doubleClick(screen.getByRole('button', { name: /Planned: Laundry, 20m/ }))
    expect(screen.getByRole('dialog', { name: 'How long Laundry takes' })).toBeInTheDocument()
  })
})
