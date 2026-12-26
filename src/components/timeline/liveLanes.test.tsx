import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { BottomLanes } from './Lanes.tsx'
import { CursorTag } from './LiveTags.tsx'
import { isLiveLane, liveLaneVariant, partitionLanes, placeLanes, useVisibleLanes } from './useBottomLanes.ts'
import type { BottomLane } from './useBottomLanes.ts'
import { GEOMETRY, LIVE_LANES, geometryStyleFor, lanesTop, liveBandHeight, liveBandPush, verticalLiveLaneX } from './geometry.ts'
import { engine } from '../../engine/viewportEngine.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { useLayout } from '../../store/layout.ts'
import { ui, useUi } from '../../store/ui.ts'
import { MINUTE } from '../../domain/time.ts'

beforeEach(() => {
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [] })
  useView.setState(initialViewState())
  useLayout.setState({ orientation: 'horizontal', dir: 1 })
  ui.closeLaneTools()
})

/** Salad is selected (10m ago) with Rice→Done saved, a span from Salad to Now, the cursor away from Now and the implied lanes on. */
function scene() {
  const now = engine.getFrame().now
  const a = entities.createInstant(now - 30 * MINUTE, 'Rice')
  const b = entities.createInstant(now - 20 * MINUTE, 'Done')
  const c = entities.createInstant(now - 10 * MINUTE, 'Salad')
  const between = entities.createSpan(a, b, 'Cooking', { visible: true })
  const toNow = entities.upsertNowSpan(c, true)
  useView.setState({
    currentSelectedInstantId: c, secondarySelectedInstantId: b, viewFocusMode: 'cursor', timeCenter: now - 5 * MINUTE,
    showImpliedSelectedNow: true, showImpliedSelectedPrev: true,
  })
  return { between, toNow }
}

describe('live and saved lanes', () => {
  it('partitions lanes: an endpoint at Now or the cursor is live; saved-to-saved is not', () => {
    const { between } = scene()
    const { result } = renderHook(() => useVisibleLanes())
    const { live, saved } = partitionLanes(result.current)
    // Selected→Now is replaced by the saved span to Now (same start), so the live side has that and Selected→Cursor.
    expect(live.map(l => l.kind).sort()).toEqual(['saved', 'selected-cursor'])
    expect(saved.map(l => l.kind).sort()).toEqual(['saved', 'secondary'])
    expect(saved.some(l => l.kind === 'saved' && l.span.span.id === between)).toBe(true)
    expect(live.every(isLiveLane)).toBe(true)
    expect(saved.some(isLiveLane)).toBe(false)
  })

  it('puts the implied Selected→Now lane on the live side when no saved span covers it', () => {
    const now = engine.getFrame().now
    const id = entities.createInstant(now - 10 * MINUTE, 'Rice')
    useView.setState({ currentSelectedInstantId: id, showImpliedSelectedNow: true })
    const { result } = renderHook(() => useVisibleLanes())
    expect(partitionLanes(result.current).live.map(l => l.kind)).toEqual(['selected-now'])
  })

  it('a todo being moved takes its plan with it', () => {
    const now = engine.getFrame().now
    const at = entities.createInstant(now + 10 * MINUTE, 'Laundry')
    useEntities.setState(st => ({
      instants: st.instants.map(i => (i.id === at ? { ...i, todo: { id: 't1', role: 'at' } } : i)),
      todos: [{ id: 't1', ownName: 'Laundry', createdAt: now, status: 'open', order: 0, durationMs: 20 * MINUTE }],
    }))
    useView.setState({ moveMode: { instantId: at, originalCenter: now } })
    const { result } = renderHook(() => useVisibleLanes())
    const plan = result.current.find(l => l.kind === 'block')!
    expect(plan).toMatchObject({ a: { center: 0 }, b: { center: 20 * MINUTE } })
  })

  it('keeps a span whose endpoint is the moving instant on the saved side', () => {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - 30 * MINUTE, 'A')
    const b = entities.createInstant(now - 20 * MINUTE, 'B')
    entities.createSpan(a, b, '', { visible: true })
    useView.setState({ moveMode: { instantId: b, originalCenter: now } })
    const { result } = renderHook(() => useVisibleLanes())
    const saved = result.current.filter(l => l.kind === 'saved')
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ b: 'center' })
    expect(isLiveLane(saved[0])).toBe(false)
    // And move mode's own lane, from where it was to the cursor, is live.
    const move = result.current.find(l => l.kind === 'moving')!
    expect(move).toMatchObject({ a: now - 20 * MINUTE, b: 'center' })
    expect(isLiveLane(move)).toBe(true)
  })

  it('colours live lanes: Now red for spans to Now, the cursor accent for Selected→Cursor', () => {
    scene()
    const { result } = renderHook(() => useVisibleLanes())
    const { live } = partitionLanes(result.current)
    expect(Object.fromEntries(live.map(l => [l.kind, liveLaneVariant(l)]))).toEqual({ saved: 'now', 'selected-cursor': 'cursor' })
    const { container } = render(<BottomLanes lanes={live.map((l, i) => ({ ...l, top: 10 + i * 24, index: i }))} />)
    expect(container.querySelectorAll('.tl-lane--now.tl-lane--live')).not.toHaveLength(0)
    expect(container.querySelectorAll('.tl-lane--cursor.tl-lane--live')).not.toHaveLength(0)
  })

  it('shows short chips: compact length, a named span truncated', () => {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - 65 * MINUTE, 'Long walk')
    const spanId = entities.upsertNowSpan(a, true)
    useEntities.setState(s => ({ spans: s.spans.map(sp => (sp.id === spanId ? { ...sp, label: 'Making dinner' } : sp)) }))
    useView.setState({ currentSelectedInstantId: a })
    const { result } = renderHook(() => useVisibleLanes())
    const { live } = partitionLanes(result.current)
    render(<BottomLanes lanes={live.map((l, i) => ({ ...l, top: 10 + i * 24, index: i }))} />)
    expect(screen.getByText('1h 5m')).toBeInTheDocument()
    expect(screen.getByText('Making dinn…')).toBeInTheDocument()
  })

  it('names an unnamed span to Now after the instant it runs from', () => {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - 65 * MINUTE, 'Long walk')
    entities.upsertNowSpan(a, true)
    useView.setState({ currentSelectedInstantId: a })
    const { result } = renderHook(() => useVisibleLanes())
    const { live } = partitionLanes(result.current)
    render(<BottomLanes lanes={live.map((l, i) => ({ ...l, top: 10 + i * 24, index: i }))} />)
    expect(screen.getAllByText('Long walk').length).toBeGreaterThan(0)
  })

  /** Tea (`agoMin` ago, or ahead when negative), a favorite, its live lane rendered. */
  function favoriteLane(agoMin: number) {
    const now = engine.getFrame().now
    const a = entities.createInstant(now - agoMin * MINUTE, 'Tea')
    entities.setFavorite(a, true)
    useView.setState({ currentSelectedInstantId: a })
    const { result } = renderHook(() => useVisibleLanes())
    const lanes = partitionLanes(result.current).live
    render(<BottomLanes lanes={lanes.map((l, i) => ({ ...l, top: 10 + i * 24, index: i }))} />)
    return a
  }

  it('a favorite’s span to Now ends in a stop: the span is saved (the same record) and the lane’s tools stay shut', () => {
    const a = favoriteLane(5)
    const spanId = entities.nowSpanOf(a)?.id
    // The star is a badge now, not a button.
    expect(screen.queryByRole('button', { name: 'Unfavorite Tea' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop Tea here: save its span' }))
    expect(entities.getInstant(a)?.favorite).toBe(false)
    expect(entities.nowSpanOf(a)).toBeUndefined()
    expect(entities.getSpan(spanId!)).toMatchObject({ startInstantId: a, endIsNow: false, visible: true })
    expect(useUi.getState().laneTools).toBeNull()
  })

  it('a favorite’s span to Now has a lap (pin): its span is saved and tracking goes on from a new instant at Now', () => {
    const a = favoriteLane(5)
    const spanId = entities.nowSpanOf(a)?.id
    fireEvent.click(screen.getByRole('button', { name: "Lap: save Tea's span here and go on from Now" }))
    expect(entities.getInstant(a)?.favorite).toBe(false)
    const lap = entities.getSpan(spanId!)
    expect(lap).toMatchObject({ startInstantId: a, endIsNow: false })
    expect(entities.getInstant(lap!.endInstantId!)?.favorite).toBe(true)
    expect(entities.nowSpanOf(lap!.endInstantId!)).toBeDefined()
  })

  it('unfavoriting moves into the lane’s tools (the star tool, as on the instant’s chip)', () => {
    const a = favoriteLane(5)
    fireEvent.click(screen.getByText('Tea'))
    fireEvent.click(screen.getByRole('button', { name: 'Unfavorite Tea' }))
    expect(entities.getInstant(a)?.favorite).toBe(false)
    expect(entities.nowSpanOf(a)).toBeUndefined()
  })

  it('a countdown to a favorite ahead has no stop', () => {
    favoriteLane(-5)
    expect(screen.queryByRole('button', { name: /^Stop Tea/ })).toBeNull()
  })
})

describe('live lane placement', () => {
  const inst = { id: 'i', tsEpochMs: 0, ownName: '' }
  const cursorLane = (i: number): BottomLane => ({ key: `c${i}`, kind: 'selected-cursor', selected: inst, a: 1, b: 'center', top: 0, index: 0 })
  const secondaryLane: BottomLane = { key: 's', kind: 'secondary', selected: inst, secondary: inst, a: 1, b: 2, top: 0, index: 0 }

  it('horizontal: live lanes sit at y = 16 + i * 32 and saved lanes start below the band', () => {
    const { lanes, liveCount } = placeLanes([cursorLane(0), secondaryLane, cursorLane(1)], 1, 'horizontal')
    expect(liveCount).toBe(2)
    expect(lanes.filter(isLiveLane).map(l => l.top)).toEqual([16, 48])
    const saved = lanes.find(l => !isLiveLane(l))!
    expect(saved.top).toBeGreaterThan(lanesTop(1, 2))
  })

  it('vertical: live lanes stack from the left edge (x = 8 + i * 12) and there is no band', () => {
    expect([0, 1, 2].map(verticalLiveLaneX)).toEqual([8, 20, 32])
    const { lanes, liveCount } = placeLanes([cursorLane(0), cursorLane(1)], 1, 'vertical')
    expect(liveCount).toBe(0)
    expect(lanes.map(l => l.index)).toEqual([0, 1])
  })

  it('lanes already placed keep their slots when a more important lane arrives', () => {
    const savedLane = (k: string): BottomLane => ({ ...secondaryLane, key: k })
    const first = placeLanes([savedLane('a'), savedLane('b')], 1, 'vertical')
    const second = placeLanes([savedLane('x'), savedLane('a'), savedLane('b')], 1, 'vertical', first.slots)
    expect(Object.fromEntries(second.lanes.map(l => [l.key, l.index]))).toEqual({ x: 2, a: 0, b: 1 })
  })

  it('a span that contains others moves outward past them, even when it arrives last', () => {
    const lane = (k: string, a: number, b: number): BottomLane => ({ ...secondaryLane, key: k, a, b })
    const first = placeLanes([lane('l1', 0, 10), lane('l2', 10, 20)], 1, 'vertical')
    const second = placeLanes([lane('l1', 0, 10), lane('l2', 10, 20), lane('run', 0, 20)], 1, 'vertical', first.slots)
    const idx = Object.fromEntries(second.lanes.map(l => [l.key, l.index]))
    expect(idx.run).toBe(0)
    expect(idx.run).toBeLessThan(idx.l1)
    expect(idx.run).toBeLessThan(idx.l2)
  })

  it('horizontal: a span that contains others sits further from the axis (a higher slot), so its box holds theirs', () => {
    const lane = (k: string, a: number, b: number): BottomLane => ({ ...secondaryLane, key: k, a, b })
    const { lanes } = placeLanes([lane('run', 0, 20), lane('l1', 0, 10), lane('l2', 10, 20)], 1, 'horizontal')
    const idx = Object.fromEntries(lanes.map(l => [l.key, l.index]))
    expect(idx.l1).toBe(0)
    expect(idx.l2).toBe(0)
    expect(idx.run).toBe(1)
  })

  it('boxes nested in a box are inset one step; touching boxes alike', () => {
    const run = { ...secondaryLane, kind: 'saved', box: true } as unknown as BottomLane
    const box = (k: string, a: number, b: number): BottomLane => ({ ...run, key: k, a, b })
    const { lanes } = placeLanes([box('run', 0, 20), box('l1', 0, 10), box('l2', 10, 20), box('far', 50, 60)], 1, 'vertical')
    expect(Object.fromEntries(lanes.map(l => [l.key, l.depth]))).toEqual({ run: 0, l1: 1, l2: 1, far: 0 })
  })

  it('a todo plan is a box: a stretch worked inside it is inset', () => {
    const plan = { ...secondaryLane, kind: 'block', key: 'plan', a: 0, b: 40 } as unknown as BottomLane
    const stretch = { ...secondaryLane, kind: 'saved', box: true, key: 'stretch', a: 0, b: 18 } as unknown as BottomLane
    const { lanes } = placeLanes([plan, stretch], 1, 'vertical')
    expect(Object.fromEntries(lanes.map(l => [l.key, l.depth]))).toEqual({ plan: 0, stretch: 1 })
  })

  it('slots from the other orientation are not kept (nesting runs the other way)', () => {
    const lane = (k: string, a: number, b: number): BottomLane => ({ ...secondaryLane, key: k, a, b })
    const all = [lane('run', 0, 20), lane('l1', 0, 10), lane('l2', 10, 20)]
    const vertical = placeLanes(all, 1, 'vertical')
    const horizontal = placeLanes(all, 1, 'horizontal', vertical.slots)
    expect(Object.fromEntries(horizontal.lanes.map(l => [l.key, l.index]))).toEqual({ run: 1, l1: 0, l2: 0 })
  })

  it('horizontal geometry: one live lane fits above the tags; more push the axis down', () => {
    expect(liveBandHeight(0)).toBe(0)
    expect(liveBandHeight(2)).toBeGreaterThan(liveBandHeight(1))
    expect(liveBandHeight(1)).toBe(LIVE_LANES.gap + LIVE_LANES.pitch)
    expect(liveBandPush(1)).toBe(0)
    expect(liveBandPush(2)).toBe(liveBandHeight(2) - LIVE_LANES.free)
    expect(liveBandPush(3) - liveBandPush(2)).toBe(LIVE_LANES.pitch)
    expect(geometryStyleFor('horizontal', 0)).toMatchObject({ '--tl-axis': `${GEOMETRY.axis}px`, '--tl-chip-top': `${GEOMETRY.chipTop}px` })
    expect(geometryStyleFor('horizontal', 1)).toMatchObject({ '--tl-axis': `${GEOMETRY.axis}px` })
    expect(geometryStyleFor('horizontal', 2)).toMatchObject({
      '--tl-axis': `${GEOMETRY.axis + liveBandPush(2)}px`,
      '--tl-chip-top': `${GEOMETRY.chipTop + liveBandPush(2)}px`,
    })
    expect(lanesTop(1, 0)).toBe(GEOMETRY.chipTop + GEOMETRY.chipRow + 14)
    expect(lanesTop(1, 2)).toBe(lanesTop(1, 0) + liveBandPush(2))
  })
})

describe('live lane tools', () => {
  it('stay hidden until the chip is tapped (the cursor lane’s pin shows anyway), then close on an outside tap', () => {
    scene()
    const { result } = renderHook(() => useVisibleLanes())
    const lane = partitionLanes(result.current).live.find(l => l.kind === 'selected-cursor')!
    render(<BottomLanes lanes={[{ ...lane, top: 10, index: 0 }]} />)
    // Its pin is on its chip from the start (owner 2026-12-01); the arrows wait for a tap.
    expect(screen.getByRole('button', { name: 'Save this span' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Focus endpoint' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Salad to the cursor/ }))
    expect(screen.getByRole('button', { name: 'Focus endpoint' })).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(useUi.getState().laneTools).toBeNull()
    expect(screen.queryByRole('button', { name: 'Focus endpoint' })).toBeNull()
  })

  it('show a saved live span\'s rename and delete only after a tap', () => {
    scene()
    const { result } = renderHook(() => useVisibleLanes())
    const lane = partitionLanes(result.current).live.find(l => l.kind === 'saved')!
    render(<BottomLanes lanes={[{ ...lane, top: 10, index: 0 }]} />)
    expect(screen.queryByRole('button', { name: 'Delete span' })).toBeNull()
    act(() => ui.toggleLaneTools(lane.key))
    expect(screen.getByRole('button', { name: 'Delete span' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename span' })).toBeInTheDocument()
  })
})

describe('the Cursor tag’s menu', () => {
  const item = () => screen.queryByRole('menuitem', { name: 'Move Salad to here' })

  it('moves the selected instant to the cursor, and only offers it with one selected that can move', () => {
    scene()
    const id = useView.getState().currentSelectedInstantId!
    const { rerender } = render(<CursorTag />)
    act(() => { useUi.setState({ tagMenu: 'cursor' }) })
    const target = useView.getState().timeCenter
    fireEvent.click(item()!)
    expect(entities.getInstant(id)?.tsEpochMs).toBe(target)
    expect(useUi.getState().tagMenu).toBeNull()
    // On it now: nothing left to move.
    act(() => { useUi.setState({ tagMenu: 'cursor' }) })
    rerender(<CursorTag />)
    expect(item()).toBeNull()
    act(() => { useUi.setState({ tagMenu: null, toast: null }); useView.setState({ ...initialViewState(), viewFocusMode: 'cursor', timeCenter: target + MINUTE }) })
    act(() => { useUi.setState({ tagMenu: 'cursor' }) })
    expect(screen.getByRole('menu', { name: 'Cursor tools' })).toBeInTheDocument()
    expect(item()).toBeNull()
    act(() => { useUi.setState({ tagMenu: null }) })
  })
})
