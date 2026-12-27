import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { SavedInstantColumns } from './InstantColumns.tsx'
import { savedLayoutAt, useSavedLayoutSource } from './savedLayout.ts'
import { useLayout } from '../../store/layout.ts'
import { useSettings } from '../../store/settings.ts'
import { engine } from '../../engine/viewportEngine.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { ui, useUi } from '../../store/ui.ts'
import { useAlarms } from '../../store/alarms.ts'
import { formatClockCompact } from '../../domain/format.ts'
import { MINUTE } from '../../domain/time.ts'
import { nextSunEvent } from '../../domain/sun.ts'
import * as actions from '../../store/actions.ts'
import { HABIT_UI, TODO_UI } from '../../config/labels.ts'

function Columns() {
  useSavedLayoutSource()
  return <SavedInstantColumns />
}

beforeEach(() => {
  // No sky location (the zone's city would add sunrise and sunset chips).
  useSettings.setState({ tunables: {}, skyLocation: null })
  engine.cancelTransition()
  useEntities.setState({ instants: [], spans: [], groups: [] })
  useView.setState(initialViewState())
  useAlarms.setState({ ringing: [] })
  useLayout.setState({ orientation: 'horizontal', dir: 1 })
})

// The last rendered frame is what components draw from; anchor times to it.
const twentyMinutesAgo = () => engine.getFrame().now - 20 * MINUTE

describe('unnamed saved chips', () => {
  it('show just their time; once selected, a name hint that opens the name box', () => {
    const t = twentyMinutesAgo()
    const id = entities.createInstant(t, '')
    render(<Columns />)
    expect(screen.queryByText('?')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Name this instant' })).toBeNull()
    fireEvent.click(screen.getByText(formatClockCompact(t, false)))
    fireEvent.click(screen.getByRole('button', { name: 'Name this instant' }))
    expect(useView.getState().editingInstantId).toBe(id)
  })

  it('still select when the time is tapped', () => {
    const t = twentyMinutesAgo()
    const id = entities.createInstant(t, '')
    render(<Columns />)
    fireEvent.click(screen.getByText(formatClockCompact(t, false)))
    expect(useView.getState().currentSelectedInstantId).toBe(id)
  })

  it('pulse once when freshly dropped', () => {
    const id = entities.createInstant(twentyMinutesAgo(), '')
    const { container } = render(<Columns />)
    expect(container.querySelector('.is-dropped')).toBeNull()
    act(() => ui.markDropped(id))
    expect(container.querySelector('.tl-col--label.is-dropped')).not.toBeNull()
  })
})

describe('saved instant chips', () => {
  it('show the name and a compact time in one chip', () => {
    const t = twentyMinutesAgo()
    entities.createInstant(t, 'Take Meds')
    render(<Columns />)
    expect(screen.getByText('Take Meds')).toBeInTheDocument()
    expect(screen.getByText(formatClockCompact(t, false))).toBeInTheDocument()
  })

  it('show seconds when selected', () => {
    const t = twentyMinutesAgo()
    const id = entities.createInstant(t, 'Take Meds')
    useView.setState({ currentSelectedInstantId: id })
    render(<Columns />)
    expect(screen.getByText(formatClockCompact(t, true))).toBeInTheDocument()
  })

  it('show time since on favorites, and the star unfavorites', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Rice')
    entities.setFavorite(id, true)
    render(<Columns />)
    expect(screen.getByText('· 20m ago')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Unfavorite' }))
    expect(entities.getInstant(id)?.favorite).toBe(false)
  })

  it('show time since beside the time when selected, and under it when focused', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Rice')
    useView.setState({ currentSelectedInstantId: id })
    render(<Columns />)
    expect(screen.getByText('· 20m ago')).toBeInTheDocument()
    act(() => useView.setState({ viewFocusMode: 'instant', focusedInstantId: id }))
    expect(screen.queryByText('· 20m ago')).toBeNull()
    const below = screen.getByText('20m ago')
    expect(below.closest('.chip__when')?.querySelector('.chip__time')).not.toBeNull()
  })

  it('select on click; a double-click focuses, the next one renames', () => {
    const t = twentyMinutesAgo()
    const id = entities.createInstant(t, 'Tea')
    render(<Columns />)
    fireEvent.click(screen.getByText('Tea'))
    expect(useView.getState().currentSelectedInstantId).toBe(id)
    // A double-click: two clicks, then dblclick.
    const doubleClick = (el: HTMLElement) => { fireEvent.click(el, { detail: 1 }); fireEvent.click(el, { detail: 2 }); fireEvent.doubleClick(el) }
    doubleClick(screen.getByText(formatClockCompact(t, true)))
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id, editingInstantId: null })
    doubleClick(screen.getByText('Tea'))
    expect(useView.getState().editingInstantId).toBe(id)
  })

  it('offer tools when selected, including delete', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    useView.setState({ currentSelectedInstantId: id })
    render(<Columns />)
    expect(screen.getByRole('button', { name: 'Favorite' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete instant' }))
    expect(entities.getInstant(id)).toBeUndefined()
  })

  it('shorten snooze names', () => {
    entities.createInstant(twentyMinutesAgo(), 'Snooze 2: Test Alarm')
    render(<Columns />)
    expect(screen.getByText('Test Alarm ⟲2')).toBeInTheDocument()
  })

  it('keep a long name whole in the title', () => {
    const long = 'Take the lasagna out of the oven and let it rest for ten minutes before cutting'
    entities.createInstant(twentyMinutesAgo(), long)
    render(<Columns />)
    const main = screen.getByText(long).closest('button')!
    expect(main.getAttribute('title')).toContain(long)
    expect(screen.getByText(long)).toHaveClass('chip__name')
  })
})

const rowOf = (name: string) => {
  const id = useEntities.getState().instants.find(i => i.ownName === name)!.id
  return String(savedLayoutAt(engine.getFrame()).rows[id])
}
/** The saved instants' lines (one per instant on screen, whatever happens to its chip). */
const lines = (container: HTMLElement) => container.querySelectorAll('.tl-world .tl-col--line')

describe('overlap layout', () => {
  it('stacks chips that would overlap into rows', () => {
    const t = twentyMinutesAgo()
    entities.createInstant(t, 'Rice')
    entities.createInstant(t + 1000, 'Beans')
    render(<Columns />)
    expect([rowOf('Rice'), rowOf('Beans')].sort()).toEqual(['0', '1'])
  })

  it('makes chips with no room marks (the one nearest Now keeps its chip); a tap on a mark selects it', () => {
    useSettings.setState({ tunables: { chipRowsMax: 1 } })
    const t = twentyMinutesAgo()
    const rice = entities.createInstant(t, 'Rice')
    entities.createInstant(t + 1000, 'Beans')
    entities.createInstant(t + 2000, 'Corn')
    const { container } = render(<Columns />)
    expect(screen.queryByRole('button', { name: /more instants/ })).not.toBeInTheDocument()
    expect(screen.getByText('Corn')).toBeInTheDocument()
    expect(screen.queryByText('Rice')).not.toBeInTheDocument()
    expect(screen.queryByText('Beans')).not.toBeInTheDocument()
    // Every instant keeps its line: the crowded ones as marks.
    expect(lines(container)).toHaveLength(3)
    expect(container.querySelectorAll('.tl-world .tl-col--line.is-mark')).toHaveLength(2)
    const hit = container.querySelector<HTMLElement>(`.tl-col__hit[data-id="${rice}"]`)!
    fireEvent.click(hit)
    expect(useView.getState().currentSelectedInstantId).toBe(rice)
  })

  it('folds an old snooze instant (from before snoozes were alarms) into its original as a ⟲N badge, keeping its line', () => {
    const t = twentyMinutesAgo()
    const orig = entities.createInstant(t, 'Wake', { alarm: true })
    useEntities.setState(s => ({ instants: [...s.instants, { id: 'i_old_snooze', tsEpochMs: t + 1000, ownName: 'Snooze 1: Wake', snoozeOriginalId: orig }] }))
    const { container } = render(<Columns />)
    expect(lines(container)).toHaveLength(2)
    expect(screen.queryByText('Wake ⟲1')).not.toBeInTheDocument()
    const badge = screen.getByRole('button', { name: /1 snooze/ })
    expect(badge).toHaveTextContent('⟲1')
    const before = useView.getState().timeWidth
    fireEvent.click(badge)
    expect(useView.getState().viewFocusMode).toBe('cursor')
    expect(useView.getState().timeWidth).toBeLessThan(before)
  })
})

describe('vertical chips', () => {
  it('start at chipStart, moved across by the layout cross offset', () => {
    useLayout.setState({ orientation: 'vertical' })
    entities.createInstant(twentyMinutesAgo(), 'Take Meds')
    entities.createInstant(twentyMinutesAgo() + 1000, 'Rice')
    const { container } = render(<Columns />)
    const chips = [...container.querySelectorAll('.tl-col__chip')] as HTMLElement[]
    expect(chips.map(c => c.style.left)).toEqual(['152px', '152px'])
    // Side by side: the layout moves one of them right of column 0 (the label's transform carries it).
    const cross = Object.values(savedLayoutAt(engine.getFrame()).crossOffsets)
    expect(Math.min(...cross)).toBe(0)
    expect(Math.max(...cross)).toBeGreaterThan(0)
  })
})

describe('layering', () => {
  it("puts a saved instant's line in a lines-layer element that never contains its chip", () => {
    entities.createInstant(twentyMinutesAgo(), 'Rice')
    const { container } = render(<Columns />)
    const line = container.querySelector('.tl-col--line') as HTMLElement
    const label = screen.getByRole('group', { name: 'Instant Rice' })
    expect(line.closest('.tl-world')).not.toBeNull()
    expect(line.querySelector('.tl-col__line')).not.toBeNull()
    expect(line.contains(label)).toBe(false)
    expect(label.contains(line)).toBe(false)
    expect(label).toHaveClass('tl-col--label')
    expect(label.querySelector('.tl-col__chip')).not.toBeNull()
    expect(line.querySelector('.tl-col__chip')).toBeNull()
  })
})

describe('chip polish: renaming and vertical tools', () => {
  it('renaming keeps the chip as it is (its box, its time in it): only the name is a text box', () => {
    const t = twentyMinutesAgo()
    const id = entities.createInstant(t, 'Tea')
    useView.setState({ currentSelectedInstantId: id, editingInstantId: id })
    const { container } = render(<Columns />)
    const input = screen.getByRole('textbox', { name: 'Instant name' })
    expect(container.querySelectorAll('input, textarea')).toHaveLength(1)
    expect(input).toHaveClass('chip__name')
    const chip = container.querySelector('.chip--editing')
    expect(chip).toHaveClass('glow-box')
    expect(chip!.contains(input)).toBe(true)
    // Not inside a button (typing a space would press it).
    expect(input.closest('button')).toBeNull()
    expect(chip!.querySelector('.chip__time')).not.toBeNull()
    expect(container.querySelector('.tl-col__below > .chip__time')).toBeNull()
  })

  it('while naming, a tool ends naming (the name commits) and does its thing, without taking focus first', () => {
    const id = entities.createInstant(engine.getFrame().now + 20 * MINUTE, '')
    useView.setState({ currentSelectedInstantId: id, editingInstantId: id })
    render(<Columns />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Instant name' }), { target: { value: 'Tea' } })
    const bell = screen.getByRole('button', { name: 'Set alarm' })
    expect(fireEvent.mouseDown(bell)).toBe(false) // default prevented: the name box keeps focus
    fireEvent.click(bell)
    expect(entities.getInstant(id)).toMatchObject({ ownName: 'Tea', alarms: [{ offsetMs: 0 }] })
    expect(useView.getState().editingInstantId).toBeNull()
  })

  it('puts a vertical selected chip\'s tools in the row below it', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    useView.setState({ currentSelectedInstantId: id })
    useLayout.setState({ orientation: 'vertical', dir: 1 })
    const { container } = render(<Columns />)
    const below = container.querySelector('.tl-col__below')
    expect(below).not.toBeNull()
    expect(below!.contains(screen.getByRole('button', { name: 'Delete instant' }))).toBe(true)
    expect(container.querySelector('.chip--saved')!.contains(below)).toBe(false)
  })

  it('makes a note the body of one card with its chip, focused but not selected too (#36)', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    entities.patchInstant(id, () => ({ note: 'Two bags' }))
    useView.setState({ viewFocusMode: 'instant', focusedInstantId: id })
    useLayout.setState({ orientation: 'vertical', dir: 1 })
    const { container } = render(<Columns />)
    const card = container.querySelector('.tl-col__below--card')
    expect(card).not.toBeNull()
    expect(card!.querySelector('.tl-col__tools')).toBeNull()
    expect(card!.textContent).toContain('Two bags')
    expect(container.querySelector('.tl-col__chip.has-card')).not.toBeNull()
  })

  it('adds a note from a page beside the chip, not among its tools; once there is one, the chip\'s mark takes its place', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    useView.setState({ currentSelectedInstantId: id })
    const { container } = render(<Columns />)
    const add = screen.getByRole('button', { name: 'Note' })
    expect(add.classList.contains('chip__note-add')).toBe(true)
    expect(container.querySelector('.tl-col__tools')!.contains(add)).toBe(false)
    fireEvent.click(add)
    expect(container.querySelector('.chip-note__input')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Note' })).toBeNull()
    act(() => entities.patchInstant(id, () => ({ note: 'Two bags' })))
    expect(container.querySelector('.chip__note-add')).toBeNull()
    expect(container.querySelector('.chip__note-mark')).not.toBeNull()
  })

  it('shows a folded note in one tap on a plain chip\'s note mark: selected, the note unfolded', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    entities.patchInstant(id, () => ({ note: 'Two bags' }))
    useUi.setState({ notesFolded: { [id]: true } })
    const { container } = render(<Columns />)
    expect(container.querySelector('.tl-col__below--card')).toBeNull()
    fireEvent.click(container.querySelector('.chip__note-mark')!)
    expect(useView.getState().currentSelectedInstantId).toBe(id)
    const card = container.querySelector('.tl-col__below--card')
    expect(card).not.toBeNull()
    expect(card!.textContent).toContain('Two bags')
    // The card frames the chip: its head is where the chip sits.
    expect(card!.firstElementChild!.classList.contains('tl-col__card-head')).toBe(true)
  })

  it('folds the note into an unseen card, so its tools stay where they were (no frame, the note hidden)', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    entities.patchInstant(id, () => ({ note: 'Two bags' }))
    useView.setState({ currentSelectedInstantId: id })
    const { container } = render(<Columns />)
    expect(container.querySelector('.tl-col__chip.has-card')).not.toBeNull()
    fireEvent.click(container.querySelector('.chip__note-mark')!)
    const card = container.querySelector('.tl-col__below--card')
    expect(card!.classList.contains('is-folded')).toBe(true)
    expect(container.querySelector('.tl-col__chip.has-card')).toBeNull()
    expect(card!.querySelector('.chip-note')!.getAttribute('aria-hidden')).toBe('true')
    expect(card!.querySelector('.tl-col__tools')).not.toBeNull()
    act(() => ui.toggleNoteFolded(id))
  })

  it('puts "Apply to all future" under the chip and its tools while they show, beside a plain chip', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    useUi.setState({ seriesHint: id })
    const { container, rerender } = render(<Columns />)
    expect(container.querySelector('.tl-col__chip > .tl-col__apply')).not.toBeNull()
    act(() => useView.setState({ currentSelectedInstantId: id }))
    rerender(<Columns />)
    const below = container.querySelector('.tl-col__below')!
    const apply = below.querySelector(':scope > .tl-col__apply')
    expect(apply).not.toBeNull()
    expect(apply!.previousElementSibling!.classList.contains('tl-col__tools')).toBe(true)
    act(() => useUi.setState({ seriesHint: null }))
  })

  it('puts horizontal tools under the chip too, but beside a moving chip (its badge is under it)', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    useView.setState({ currentSelectedInstantId: id })
    const { container, rerender } = render(<Columns />)
    expect(container.querySelector('.tl-col__below .tl-col__tools')).not.toBeNull()
    act(() => useView.setState({ moveMode: { instantId: id, originalCenter: twentyMinutesAgo() } }))
    rerender(<Columns />)
    expect(container.querySelector('.tl-col__below')).toBeNull()
    expect(container.querySelector('.tl-col__tools')).not.toBeNull()
  })
})

describe('a kept sunset', () => {
  const SF = { lat: 37.77, lon: -122.42 }
  // A sunset already shows every day: its ⟳ only means something once it has an alarm (a repeating sunset alarm).
  it('offers ⟳ only once it has an alarm', () => {
    const ts = nextSunEvent(Date.now(), SF, 'sunset')!
    const id = entities.createInstant(ts, 'Sunset')
    entities.patchInstant(id, () => ({ sun: { event: 'sunset', ...SF } }))
    useView.setState({ viewFocusMode: 'instant', focusedInstantId: id, currentSelectedInstantId: id, timeCenter: ts })
    render(<Columns />)
    expect(screen.queryByRole('button', { name: 'Repeat' })).toBeNull()
    act(() => { entities.patchInstant(id, () => ({ alarms: [{ id: 'a1', offsetMs: 30 * MINUTE }] })) })
    fireEvent.click(screen.getByRole('button', { name: 'Repeat' }))
    expect(screen.getByText('Repeat this alarm at each sunset')).toBeTruthy()
  })

  it('is hidden, never deleted (the sun still sets), and never moved', () => {
    const ts = nextSunEvent(Date.now(), SF, 'sunset')!
    const id = entities.createInstant(ts, 'Sunset')
    entities.patchInstant(id, () => ({ sun: { event: 'sunset', ...SF } }))
    useView.setState({ viewFocusMode: 'instant', focusedInstantId: id, currentSelectedInstantId: id, timeCenter: ts })
    render(<Columns />)
    expect(screen.queryByRole('button', { name: 'Delete instant' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Move instant' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Visibility' }))
    expect(screen.getByRole('button', { name: 'Hide everywhere' })).toBeTruthy()
  })
})

describe('the eye: Visibility', () => {
  it('sets how far out the instant stays as a chip, and Auto goes back; Hide everywhere still hides', () => {
    const id = entities.createInstant(twentyMinutesAgo(), 'Tea')
    useView.setState({ currentSelectedInstantId: id })
    render(<Columns />)
    fireEvent.click(screen.getByRole('button', { name: 'Visibility' }))
    expect(screen.getByText(/^Auto: Label up to 3 days, Mark up to/)).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Label up to' }), { key: 'ArrowRight' })
    expect(entities.getInstant(id)?.visibility).toEqual({ label: 'week', mark: 10 * 365 * 24 * 3600_000 })
    fireEvent.click(screen.getByRole('button', { name: 'Auto' }))
    expect(entities.getInstant(id)?.visibility).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Hide everywhere' }))
    expect(entities.getInstant(id)?.hidden).toBe(true)
  })
})

describe('marks', () => {
  it('a tap on a mark selects it (a Label again); a repeat\'s Visibility sets its whole series', () => {
    const DAYMS = 24 * 3600_000
    const id = entities.createInstant(engine.getFrame().now - 20 * MINUTE, 'Tea')
    entities.patchInstant(id, () => ({ visibility: { label: 'hour', mark: 'always' } }))
    useView.setState({ viewFocusMode: 'cursor', timeWidth: 2 * DAYMS, timeCenter: engine.getFrame().now })
    act(() => { engine.cancelTransition() })
    const { container } = render(<Columns />)
    act(() => { engine.requestFrame() })
    const hit = container.querySelector('.tl-col--line.is-mark .tl-col__hit') as HTMLElement | null
    if (hit) {
      fireEvent.click(hit)
      expect(useView.getState().currentSelectedInstantId).toBe(id)
    }
    // A repeat's occurrence: its eye edits the series'.
    useSettings.setState({ groupVisibility: {} })
    const occ = entities.createInstant(engine.getFrame().now + DAYMS, 'Wake')
    entities.patchInstant(occ, () => ({ seriesId: 'g1', occurrence: '2026-10-21' }))
    useEntities.setState(s => ({ groups: [{ id: 'g1', kind: 'series', ownName: 'Wake', time: '07:00', repeat: { kind: 'interval', every: 1 }, alarms: [], from: '2026-10-01' }] , instants: s.instants }))
    act(() => useView.setState({ currentSelectedInstantId: occ }))
    fireEvent.click(screen.getByRole('button', { name: 'Visibility' }))
    expect(screen.getByText('For every Wake')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Label up to' }), { key: 'ArrowRight' })
    // (A daily repeat's Mark goes up to a year by default: about 300 of them on screen.)
    expect(useSettings.getState().groupVisibility.g1).toEqual({ label: 'week', mark: 'year' })
    expect(entities.getInstant(occ)?.visibility).toBeUndefined()
  })
})

describe('a repeating todo’s length typed on its chip', () => {
  it('sets the later ones too (owner 2026-12-03), as its Todos panel does', () => {
    useEntities.setState({ groups: [], todos: [] })
    // Today's occurrence 20 minutes ahead, so its chip is on screen.
    const d = new Date(engine.getFrame().now + 20 * MINUTE)
    const clock = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'a' : 'p'}`
    actions.addTodo(`feed cats ${clock} daily 5m`)
    const series = useEntities.getState().groups[0]
    const first = useEntities.getState().instants.filter(i => i.seriesId === series.id).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0]
    render(<Columns />)
    act(() => actions.selectInstant(first.id))
    fireEvent.click(screen.getByRole('button', { name: TODO_UI.lengthTool }))
    fireEvent.change(screen.getByRole('textbox', { name: /^Length/ }), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    const mine = useEntities.getState().todos.filter(t => t.seriesId === series.id)
    expect(mine.length).toBeGreaterThan(1)
    expect(mine.every(t => t.durationMs === 20 * MINUTE)).toBe(true)
    expect(entities.getGroup(series.id)!.todo).toEqual({ durationMs: 20 * MINUTE })
  })
})

describe('the strip over a selected chip', () => {
  const tags = ['💊', '🏋️', '🧘', '🚿', '📖', '☕'].map((id, n) => ({ id, usedAt: 100 - n, createdAt: 0 }))
  const box = () => screen.queryByRole('button', { name: 'Make it a todo' })
  const notTodo = () => screen.queryByRole('button', { name: TODO_UI.notTodo })
  const emojis = (c: HTMLElement) => [...c.querySelectorAll('.tag-strip__tag')].map(e => e.textContent)
  /** A tap `ms` after now, clear of a double tap's window. */
  const tapLater = (el: HTMLElement, ms = 5000) => {
    const e = createEvent.click(el)
    Object.defineProperty(e, 'timeStamp', { value: performance.now() + ms })
    fireEvent(el, e)
  }

  it('☐ first makes it a todo and stays open for its habit', () => {
    useEntities.setState({ tags, todos: [] })
    const id = entities.createInstant(engine.getFrame().now + 20 * MINUTE, 'Meds')
    const { container } = render(<Columns />)
    act(() => actions.selectInstant(id))
    expect(box()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: HABIT_UI.addWhat }))
    // One recent fewer beside the ☐.
    expect(emojis(container)).toEqual(['💊', '🏋️', '🧘', '🚿'])
    fireEvent.click(box()!)
    const todo = useEntities.getState().todos[0]
    expect(entities.getInstant(id)?.todo).toEqual({ id: todo.id, role: 'at' })
    // Not a todo in its place, the emoji where they were; a double tap's second tap does nothing.
    expect(box()).toBeNull()
    fireEvent.click(notTodo()!)
    expect(entities.getInstant(id)?.todo).toEqual({ id: todo.id, role: 'at' })
    expect(emojis(container)).toEqual(['💊', '🏋️', '🧘', '🚿'])
    fireEvent.click(container.querySelector('.tag-strip__tag')!)
    expect(entities.getTodo(todo.id)?.tag).toBeUndefined()
  })

  it('opens by itself on a new one, and is folded once selected again', () => {
    useEntities.setState({ tags, todos: [] })
    const { container } = render(<Columns />)
    const open = () => !!container.querySelector('.tag-strip')
    const slot = () => screen.getByRole('button', { name: HABIT_UI.addWhat })
    let id = ''
    act(() => { id = actions.dropAndName(engine.getFrame().now + 20 * MINUTE) })
    expect(open()).toBe(true)
    // It outlives the name box, and goes with the selection.
    act(() => useView.setState({ editingInstantId: null }))
    expect(open()).toBe(true)
    act(() => useView.setState({ currentSelectedInstantId: null }))
    act(() => actions.selectInstant(id))
    expect(open()).toBe(false)
    // Its slot opens it, for this selection only.
    fireEvent.click(slot())
    expect(open()).toBe(true)
    act(() => useView.setState({ currentSelectedInstantId: null }))
    act(() => actions.selectInstant(id))
    expect(open()).toBe(false)
    // Naming a still unnamed one is its first edit.
    fireEvent.click(screen.getByRole('button', { name: 'Name this instant' }))
    expect(open()).toBe(true)
  })

  it('its slot tapped while naming keeps the name and opens the strip', () => {
    useEntities.setState({ tags, todos: [] })
    const { container } = render(<Columns />)
    let id = ''
    act(() => { id = actions.dropAndName(engine.getFrame().now + 20 * MINUTE) })
    fireEvent.change(screen.getByRole('textbox', { name: 'Instant name' }), { target: { value: 'Oven on' } })
    fireEvent.click(screen.getByRole('button', { name: HABIT_UI.addWhat }))
    expect(entities.getInstant(id)?.ownName).toBe('Oven on')
    expect(useView.getState().editingInstantId).toBeNull()
    expect(container.querySelector('.tag-strip')).not.toBeNull()
    // Not naming any more, it folds it.
    fireEvent.click(screen.getByRole('button', { name: HABIT_UI.addWhat }))
    expect(container.querySelector('.tag-strip')).toBeNull()
  })

  it('opens the first time a plain drop is selected, and on an older one not at all', () => {
    useEntities.setState({ tags, todos: [] })
    const old = entities.createInstant(engine.getFrame().now + 20 * MINUTE, '')
    const { container } = render(<Columns />)
    const open = () => !!container.querySelector('.tag-strip')
    act(() => { actions.dropInstant() })
    const id = useEntities.getState().instants.find(i => i.id !== old)!.id
    expect(open()).toBe(false)
    act(() => actions.selectInstant(id))
    expect(open()).toBe(true)
    act(() => actions.selectInstant(old))
    expect(open()).toBe(false)
    act(() => actions.selectInstant(id))
    expect(open()).toBe(false)
  })

  it('Not a todo, in the ☐’s place, keeps the instant, its alarm and its habit (owner 2026-12-27)', () => {
    useEntities.setState({ tags, todos: [] })
    const id = entities.createInstant(engine.getFrame().now + 20 * MINUTE, 'Meds')
    actions.makeInstantTodo(id)
    actions.setTag(id, '💊')
    const { container } = render(<Columns />)
    act(() => { actions.selectInstant(id); ui.setTagStrip(id, true) })
    tapLater(notTodo()!)
    expect(useEntities.getState().todos).toEqual([])
    const inst = entities.getInstant(id)!
    expect([inst.todo, inst.ownName, inst.tag, inst.alarms?.length]).toEqual([undefined, 'Meds', '💊', 1])
    // A switch: the strip stays, its ☐ back.
    expect(container.querySelector('.tag-strip')).not.toBeNull()
    expect(notTodo()).toBeNull()
    tapLater(box()!, 9000)
    expect(entities.getInstant(id)?.todo?.role).toBe('at')
  })

  it('no Not a todo on a repeating todo, one worked on, or a done one', () => {
    useEntities.setState({ tags, todos: [] })
    const now = engine.getFrame().now
    const d = new Date(now + 20 * MINUTE)
    actions.addTodo(`feed cats ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'a' : 'p'} daily`)
    const occurrence = useEntities.getState().instants.filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0].id
    const single = entities.createInstant(now + 30 * MINUTE, 'Laundry')
    const todoId = actions.makeInstantTodo(single)!
    render(<Columns />)
    const open = (id: string) => act(() => { actions.selectInstant(id); ui.setTagStrip(id, true) })
    open(occurrence)
    expect(notTodo()).toBeNull()
    expect(box()).toBeNull()
    open(single)
    expect(notTodo()).not.toBeNull()
    act(() => entities.patchTodo(todoId, { startedId: single }))
    expect(notTodo()).toBeNull()
    act(() => entities.patchTodo(todoId, { startedId: undefined, status: 'done' }))
    expect(notTodo()).toBeNull()
  })

  it('a repeating todo has all the recents and no ☐', () => {
    useEntities.setState({ tags, todos: [] })
    const d = new Date(engine.getFrame().now + 20 * MINUTE)
    actions.addTodo(`meds ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'a' : 'p'} daily`)
    const id = useEntities.getState().instants.filter(i => i.seriesId).sort((a, b) => a.tsEpochMs - b.tsEpochMs)[0].id
    const { container } = render(<Columns />)
    act(() => { actions.selectInstant(id); ui.setTagStrip(id, true) })
    expect(box()).toBeNull()
    expect(emojis(container)).toHaveLength(5)
    fireEvent.click(container.querySelector('.tag-strip__tag')!)
    expect(useEntities.getState().todos[0].tag).toBe('💊')
  })

  it('a todo’s box comes first, then its emoji, then its name (owner 2026-12-27); a tap on the box only selects', () => {
    useEntities.setState({ tags, todos: [] })
    const id = entities.createInstant(engine.getFrame().now + 20 * MINUTE, 'Med A')
    actions.makeInstantTodo(id)
    actions.setTodoTag(useEntities.getState().todos[0].id, '💊')
    const { container } = render(<Columns />)
    const order = () => [...container.querySelector('.chip--saved')!.children].map(k => k.classList[0])
    expect(order()).toEqual(['chip__todo-hold', 'chip__tag', 'chip__main'])
    fireEvent.click(container.querySelector('.chip__todo-hold')!)
    expect(useView.getState().currentSelectedInstantId).toBe(id)
    expect(useEntities.getState().todos[0].status).toBe('open')
    expect(order()).toEqual(['chip__todo-btn', 'chip__tag', 'chip__main'])
  })
})
