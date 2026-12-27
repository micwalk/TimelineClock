import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { TodosList } from './TodosList.tsx'
import { RingingAlarms } from './RingingAlarms.tsx'
import { entities, useEntities } from '../../store/entities.ts'
import { useAlarms } from '../../store/alarms.ts'
import { initialViewState, useView } from '../../store/view.ts'
import { HOUR, MINUTE } from '../../domain/time.ts'
import { ui, useUi } from '../../store/ui.ts'
import { getTunables } from '../../store/settings.ts'
import * as actions from '../../store/actions.ts'

beforeEach(() => {
  useEntities.setState({ instants: [], spans: [], groups: [], todos: [] })
  useAlarms.setState({ ringing: [], chimes: [] })
  useView.setState(initialViewState())
})

/** A tap on a row: its panel. */
const openRow = (name: string) => fireEvent.click(screen.getByText(name, { selector: '.todo-row__name' }))

describe('the Todos tab', () => {
  it('a name and Enter in the Add box makes an unscheduled todo', () => {
    render(<TodosList />)
    const box = screen.getByRole('textbox', { name: /Add a todo/ })
    fireEvent.change(box, { target: { value: 'Book appointment' } })
    fireEvent.submit(box)
    expect(useEntities.getState().todos).toMatchObject([{ ownName: 'Book appointment', status: 'open' }])
    expect(screen.getByText('Unscheduled')).toBeTruthy()
    expect(screen.getByText('Book appointment')).toBeTruthy()
  })

  it('a pasted list shows each todo it read; unticked ones are left out, and nothing is made until Add', () => {
    render(<TodosList />)
    const box = screen.getByRole('textbox', { name: /Add a todo/ })
    fireEvent.change(box, { target: { value: '- [ ] laundry 20m\n- [x] taxes\n- [ ] call mom' } })
    expect(screen.getByText('3 todos')).toBeTruthy()
    expect(useEntities.getState().todos).toEqual([])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add call mom' }))
    fireEvent.click(screen.getByText('Add 2 todos'))
    expect(useEntities.getState().todos).toMatchObject([
      { ownName: 'laundry', durationMs: 20 * MINUTE, status: 'open' },
      { ownName: 'taxes', status: 'done' },
    ])
  })

  it("dictation splits into todos, and the Android app's quick add fills the box (Add still to tap)", () => {
    render(<TodosList />)
    act(() => ui.setTodoDraft('buy milk then call mom and pick up the kids'))
    expect(useUi.getState().todoDraft).toBeNull()
    expect(screen.getAllByRole('textbox', { name: 'Todo text' }).map(e => (e as HTMLInputElement).value)).toEqual(['buy milk', 'call mom', 'pick up the kids'])
    fireEvent.submit(screen.getByRole('textbox', { name: /Add a todo/ }))
    expect(useEntities.getState().todos.map(t => t.ownName)).toEqual(['Buy milk', 'Call mom', 'Pick up the kids'])
  })

  it('a single todo from quick add is shown for approval too', () => {
    render(<TodosList />)
    act(() => ui.setTodoDraft('call mom at 5pm'))
    expect(screen.getByText('1 todo')).toBeTruthy()
    expect(useEntities.getState().todos).toEqual([])
    fireEvent.click(screen.getByText('Add 1 todo'))
    expect(useEntities.getState().todos.map(t => t.ownName)).toEqual(['call mom'])
  })

  it('shows what it read as you type, its duration with a stopwatch', () => {
    const { container } = render(<TodosList />)
    fireEvent.change(screen.getByRole('textbox', { name: /Add a todo/ }), { target: { value: 'laundry 20m' } })
    expect(container.querySelector('.todo-add__read')!.textContent).toBe('laundry · 20m')
    expect(screen.getByLabelText('takes 20m').querySelector('svg')).toBeTruthy()
  })

  it("a row's box does it (after its charge), and a done one's box opens it again", () => {
    vi.useFakeTimers()
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }] })
    render(<TodosList />)
    fireEvent.click(screen.getByRole('button', { name: 'Done: Dishes' }))
    expect(entities.getTodo('t1')!.status).toBe('open')
    act(() => { vi.advanceTimersByTime(getTunables().doneChargeMs) })
    vi.useRealTimers()
    expect(entities.getTodo('t1')!.status).toBe('done')
    expect(screen.getByText(/1 done today/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open Dishes again' }))
    expect(entities.getTodo('t1')!.status).toBe('open')
  })

  it('a tap on a row opens its panel and closes it; only one on the timeline has a button to go there (owner 2026-12-27)', () => {
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }, { id: 't2', ownName: 'Laundry', createdAt: 0, status: 'open', order: 1 }],
      instants: [{ id: 'i2', tsEpochMs: Date.now() + 5 * MINUTE, ownName: 'Laundry', todo: { id: 't2', role: 'at' } }],
    })
    const { container } = render(<TodosList />)
    openRow('Laundry')
    expect(container.querySelector('.todo-when')).toBeTruthy()
    expect(useView.getState().focusedInstantId).toBeNull()
    openRow('Laundry')
    expect(container.querySelector('.todo-when')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show on timeline: Dishes' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show on timeline: Laundry' }))
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: 'i2' })
    expect(container.querySelector('.todo-when')).toBeNull()
  })

  it('a tap opens one panel: Schedule on top, a box that says what it does, then its duration', () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }] })
    render(<TodosList />)
    openRow('Dishes')
    expect(screen.getByRole('button', { name: /In 1h/ })).toBeTruthy()
    const box = screen.getByRole('textbox', { name: 'Schedule' })
    fireEvent.change(box, { target: { value: '11:58pm' } })
    expect(screen.getByRole('textbox', { name: 'Schedule at' })).toBeTruthy()
    fireEvent.change(box, { target: { value: '20' } })
    expect(screen.getByRole('textbox', { name: 'Schedule in' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Schedule: / }))
    const at = useEntities.getState().instants.find(i => i.todo?.id === 't1')!
    expect(Math.abs(at.tsEpochMs - (Date.now() + 20 * MINUTE))).toBeLessThan(5000)
    // Scheduled, the same panel moves it, and can unschedule it.
    openRow('Dishes')
    expect(screen.getByRole('textbox', { name: 'Move' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Unschedule' }))
    expect(useEntities.getState().instants.some(i => i.todo?.id === 't1' && i.todo.role === 'at')).toBe(false)
  })

  it('its ✎ Rename shows only while its panel is open (right after the name, its place always kept) and opens its name box', () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }] })
    const { container } = render(<TodosList />)
    const pencil = container.querySelector('.todo-row__pencil')!
    expect(pencil).not.toHaveClass('is-shown')
    expect(pencil.getAttribute('aria-hidden')).toBe('true')
    expect(pencil.previousElementSibling).toHaveClass('todo-row__name')
    openRow('Dishes')
    expect(pencil).toHaveClass('is-shown')
    expect(screen.queryByRole('button', { name: /^Rename$/ })).toBeNull() // not in the panel any more
    fireEvent.click(screen.getByRole('button', { name: 'Rename: Dishes' }))
    expect(screen.getByRole('textbox', { name: 'Todo name' })).toBeTruthy()
    expect(container.querySelector('.todo-row__pencil')).toBeNull()
  })

  it("a done todo's panel shows when it was done, after its stretches, and goes there", () => {
    const now = Date.now()
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'done', order: 0, closedAt: now - MINUTE }],
      instants: [
        { id: 'p1', tsEpochMs: now - 30 * MINUTE, ownName: '▶ Dishes', todo: { id: 't1', role: 'start' } },
        { id: 'p2', tsEpochMs: now - 20 * MINUTE, ownName: '⏸ Dishes', todo: { id: 't1', role: 'pause' } },
        { id: 'd1', tsEpochMs: now - MINUTE, ownName: '✓ Dishes', todo: { id: 't1', role: 'done' } },
      ],
      spans: [{ id: 's1', startInstantId: 'p1', endInstantId: 'p2', label: '', visible: true }],
    })
    render(<TodosList />)
    openRow('Dishes')
    const items = screen.getAllByRole('listitem').map(e => e.textContent ?? '')
    expect(items).toHaveLength(2)
    expect(items[1]).toMatch(/^✓ Done /)
    fireEvent.click(screen.getAllByRole('listitem')[1])
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: 'd1' })
  })

  it('a done todo with no stretches still shows when it was done', () => {
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'done', order: 0, closedAt: Date.now() }],
      instants: [{ id: 'd1', tsEpochMs: Date.now(), ownName: '✓ Dishes', todo: { id: 't1', role: 'done' } }],
    })
    render(<TodosList />)
    openRow('Dishes')
    expect(screen.getAllByRole('listitem').map(e => e.textContent)).toEqual([expect.stringMatching(/^✓ Done /)])
  })

  it("a done todo's panel takes time worked off the timeline, then puts it on the timeline ending at the cursor", () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'done', order: 0, closedAt: Date.now() }] })
    render(<TodosList />)
    openRow('Dishes')
    fireEvent.click(screen.getByRole('button', { name: /^Time worked/ }))
    fireEvent.click(screen.getByRole('button', { name: '+15m' }))
    const box = screen.getByRole('textbox', { name: 'Worked' })
    fireEvent.change(box, { target: { value: '10m' } })
    fireEvent.submit(box)
    expect(useEntities.getState().todos[0].extraMs).toBe(25 * MINUTE)
    expect(screen.getByText('not on the timeline')).toBeTruthy()
    expect(screen.getByText(/^25m/, { selector: '.todo-row__sub' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ending at cursor/ }))
    expect(useEntities.getState().todos[0].extraMs).toBeUndefined()
    expect(useEntities.getState().spans).toHaveLength(1)
    expect(useEntities.getState().instants.map(i => i.todo?.role).sort()).toEqual(['pause', 'start'])
  })

  it('its panel sets a duration on one line: 0, 5m, 20m, or one typed, which it then reads', () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }] })
    const { container } = render(<TodosList />)
    openRow('Dishes')
    expect([...container.querySelectorAll('.todo-length button')].map(b => b.textContent)).toEqual(['0', '5m', '20m'])
    fireEvent.click(screen.getByRole('button', { name: '20m' }))
    expect(entities.getTodo('t1')!.durationMs).toBe(20 * MINUTE)
    expect(screen.getByLabelText('takes 20m')).toBeTruthy()
    openRow('Dishes')
    expect(screen.getByRole('button', { name: '20m' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(screen.getByPlaceholderText('1h'), { target: { value: '1h15' } })
    fireEvent.click(screen.getByRole('button', { name: 'Takes 1h 15m' }))
    expect(entities.getTodo('t1')!.durationMs).toBe(75 * MINUTE)
    openRow('Dishes')
    expect(container.querySelector('.todo-length__box')).toHaveTextContent('1h 15m')
    fireEvent.click(screen.getByRole('button', { name: 'No duration' }))
    expect(entities.getTodo('t1')!.durationMs).toBeUndefined()
  })
})

describe('a plain alarm ringing', () => {
  it('has no Todo on its card (that is in the bell\'s tools, before it rings), and one Snooze row', () => {
    const now = Date.now()
    useEntities.setState({ instants: [{ id: 'i1', tsEpochMs: now - MINUTE, ownName: 'Trash out', alarms: [{ id: 'a1', offsetMs: 0 }] }] })
    useAlarms.setState({ ringing: [{ instantId: 'i1', alarmId: 'a1', label: 'Trash out', tsEpochMs: now - MINUTE, triggeredAt: now }] })
    render(<RingingAlarms />)
    expect(screen.queryByRole('button', { name: /todo/i })).toBeNull()
    expect(screen.getByRole('button', { name: /Snooze 5m/ })).toBeTruthy()
    // The box says what it does, and its submit is where it lands.
    const box = screen.getByRole('textbox', { name: 'Snooze for' })
    fireEvent.change(box, { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: /^Snooze until/ }))
    expect(useAlarms.getState().ringing).toEqual([])
    const snoozed = entities.getInstant('i1')!.alarms!.find(a => a.snoozeOf)!
    expect(now - MINUTE - snoozed.offsetMs).toBeGreaterThan(now + 19 * MINUTE)
  })
})

describe('a todo ringing', () => {
  it('asks ▶ Start or Done, then Snooze (5m, or for / until what you type), then Ignore, Unschedule or Won\'t do', () => {
    const now = Date.now()
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Feed cats', createdAt: 0, status: 'open', order: 0 }],
      instants: [{ id: 'i1', tsEpochMs: now - MINUTE, ownName: 'Feed cats', todo: { id: 't1', role: 'at' }, alarms: [{ id: 'a1', offsetMs: 0 }] }],
    })
    useAlarms.setState({ ringing: [{ instantId: 'i1', alarmId: 'a1', label: 'Feed cats', tsEpochMs: now - MINUTE, triggeredAt: now }] })
    render(<RingingAlarms />)
    for (const name of [/^Start$/, /✓ Done$/, /Snooze 5m/, /^Ignore$/, /^Unschedule$/, /Won't do/]) expect(screen.getByRole('button', { name })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Move|^Done earlier/ })).toBeNull()
    // A time reads "until"; the todo moves there.
    const box = screen.getByRole('textbox', { name: 'Snooze for' })
    fireEvent.change(box, { target: { value: '11:59pm' } })
    expect(screen.getByRole('textbox', { name: 'Snooze until' })).toBeTruthy()
    // The panel's mute (sound off, cards kept) is a small 🔇 by its title.
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }))
    expect(useAlarms.getState().muted).toBe(true)
    expect(screen.getByRole('button', { name: /Muted/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Start$/ }))
    expect(entities.getInstant('i1')!.favorite).toBe(true)
    expect(useAlarms.getState().ringing).toEqual([])
  })

  it('a todo chime shows the same card, without Ignore', () => {
    const now = Date.now()
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Feed cats', createdAt: 0, status: 'open', order: 0 }],
      instants: [{ id: 'i1', tsEpochMs: now - MINUTE, ownName: 'Feed cats', todo: { id: 't1', role: 'at' }, alarms: [{ id: 'a1', offsetMs: 0, answered: 'chimed' }] }],
    })
    useAlarms.setState({ chimes: [{ instantId: 'i1', alarmId: 'a1', label: 'Feed cats', tsEpochMs: now - MINUTE, triggeredAt: now }] })
    render(<RingingAlarms />)
    for (const name of [/^Start$/, /✓ Done$/, /Snooze 5m/, /Won't do/]) expect(screen.getByRole('button', { name })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Ignore$/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Snooze 5m/ }))
    expect(useAlarms.getState().chimes).toEqual([])
    expect(entities.getInstant('i1')!.tsEpochMs).toBeGreaterThan(now + 4 * MINUTE)
  })

  it("a waiting row's ▶ Start counts from now", () => {
    const now = Date.now()
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Feed cats', createdAt: 0, status: 'open', order: 0 }],
      instants: [{ id: 'i1', tsEpochMs: now - 20 * MINUTE, ownName: 'Feed cats', todo: { id: 't1', role: 'at' }, alarms: [{ id: 'a1', offsetMs: 0, answered: 'dismissed' }] }],
    })
    render(<TodosList />)
    fireEvent.click(screen.getByRole('button', { name: 'Start: Feed cats' }))
    expect(useEntities.getState().instants.find(i => i.todo?.role === 'start')).toMatchObject({ favorite: true })
  })
})

describe('a todo warning ringing', () => {
  it('says get ready, and asks Start now or OK', () => {
    const now = Date.now()
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 }],
      instants: [{ id: 'i1', tsEpochMs: now + 10 * MINUTE, ownName: 'Laundry', todo: { id: 't1', role: 'at' }, alarms: [{ id: 'w', offsetMs: 10 * MINUTE }, { id: 'a1', offsetMs: 0 }] }],
    })
    useAlarms.setState({ ringing: [{ instantId: 'i1', alarmId: 'w', label: 'Laundry in 10m', tsEpochMs: now + 10 * MINUTE, triggeredAt: now }] })
    render(<RingingAlarms />)
    expect(screen.getByText(/get ready/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^OK$/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Start now/ }))
    expect(entities.getInstant('i1')!.favorite).toBe(true)
  })
})

describe('Start and finding a todo', () => {
  it('an open row has a green ▶; a counting one has none, nor Not a todo', () => {
    const now = Date.now()
    useEntities.setState({
      todos: [
        { id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 },
        { id: 't2', ownName: 'Laundry', createdAt: 0, status: 'open', order: 0 },
      ],
      instants: [{ id: 'i2', tsEpochMs: now - MINUTE, ownName: 'Laundry', favorite: true, todo: { id: 't2', role: 'at' } }],
      spans: [{ id: 's2', startInstantId: 'i2', endInstantId: '__NOW__', label: '', visible: true, endIsNow: true }],
    })
    render(<TodosList />)
    const tools = screen.getByRole('button', { name: 'Start: Dishes' }).parentElement!
    expect([...tools.children].map(c => c.getAttribute('aria-label') ?? c.textContent)).toEqual(['Start: Dishes'])
    expect(screen.queryByRole('button', { name: 'Start: Laundry' })).toBeNull()
    openRow('Laundry')
    expect(screen.queryByRole('button', { name: /Not a todo/ })).toBeNull()
  })

  it("its emoji is changed from its row: a dotted ＋ while the panel is open, then a tap on the emoji; no section in the panel", () => {
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }],
      tags: [{ id: '🍵', usedAt: 2, createdAt: 1 }, { id: '💊', usedAt: 1, createdAt: 1 }],
    })
    const { container } = render(<TodosList />)
    const tag = () => useEntities.getState().todos[0].tag
    const pick = (emoji: string) => fireEvent.click([...container.querySelectorAll('.todo-tag-pick button')].find(b => b.textContent === emoji)!)
    const add = container.querySelector('.todo-row__tag-add')!
    expect(add.getAttribute('aria-hidden')).toBe('true')
    openRow('Dishes')
    expect(add.getAttribute('aria-hidden')).toBe('false')
    expect(container.querySelector('.todo-tag-pick')).toBeNull()
    fireEvent.click(add)
    pick('🍵')
    expect(tag()).toBe('🍵')
    expect(container.querySelector('.todo-tag-pick')).toBeNull()
    // Its panel closed, the emoji still opens it, and doesn't leave for the timeline.
    openRow('Dishes')
    const emoji = container.querySelector('.todo-row__tag')!
    fireEvent.pointerDown(emoji); fireEvent.pointerUp(emoji); fireEvent.click(emoji)
    expect(container.querySelector('.todo-when--tag')).toBeTruthy()
    pick('💊')
    expect(tag()).toBe('💊')
  })

  it("its emoji's subcategories are picked under the emoji, and one can be added there", () => {
    useEntities.setState({
      todos: [{ id: 't1', ownName: 'Stuff', createdAt: 0, status: 'open', order: 0 }],
      tags: [{ id: '💊', name: 'Meds', names: ['Med A', 'Vitamin D'], usedAt: 1, createdAt: 1 }],
    })
    const { container } = render(<TodosList />)
    const label = () => useEntities.getState().todos[0].ownName
    const open = () => { const e = container.querySelector('.todo-row__tag')!; fireEvent.pointerDown(e); fireEvent.pointerUp(e); fireEvent.click(e) }
    openRow('Stuff')
    fireEvent.click(container.querySelector('.todo-row__tag-add')!)
    expect(screen.queryByRole('button', { name: 'Med A' })).toBeNull()
    fireEvent.click([...container.querySelectorAll('.todo-tag-pick button')].find(b => b.textContent === '💊')!)
    // It has subcategories: the picker stays for one.
    fireEvent.click(screen.getByRole('button', { name: 'Med A' }))
    expect(label()).toBe('Med A Stuff')
    expect(container.querySelector('.todo-tag-pick')).toBeNull()
    open()
    expect(screen.getByRole('button', { name: 'Med A' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Add a subcategory' }))
    const box = screen.getByRole('textbox', { name: 'Add a subcategory' })
    fireEvent.change(box, { target: { value: 'Zinc' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(label()).toBe('Zinc Stuff')
    expect(useEntities.getState().tags[0].names).toEqual(['Med A', 'Vitamin D', 'Zinc'])
  })

  it('findTodo opens the Todos tab and lights its row', () => {
    useEntities.setState({ todos: [{ id: 't1', ownName: 'Dishes', createdAt: 0, status: 'open', order: 0 }] })
    const { container } = render(<TodosList />)
    act(() => actions.findTodo('t1'))
    expect(useUi.getState().listTab).toBe('todos')
    expect(container.querySelector('.todo-row.is-found')).toBeTruthy()
    expect(container.querySelector('.todo-item.is-open .todo-when')).toBeTruthy()
  })

  it("a repeat's later one, left out of the tab, shows once looked for", () => {
    const o = (id: string, occurrence: string) => ({ id, ownName: id, createdAt: 0, status: 'open' as const, order: 0, seriesId: 's', occurrence })
    useEntities.setState({ todos: [o('Bins one', '2030-01-01'), o('Bins two', '2030-01-02')] })
    render(<TodosList />)
    expect(screen.queryByTitle('Bins two')).toBeNull()
    act(() => actions.findTodo('Bins two'))
    expect(screen.getByTitle('Bins two')).toBeTruthy()
  })
})

describe('a todo’s Repeat section (owner 2026-12-03)', () => {
  it('is one line until opened: how it repeats, then the picker, Once picked while it doesn\'t repeat', () => {
    actions.addTodo('Water plants 11:59pm 15m')
    const { container } = render(<TodosList />)
    const repeatSection = () => container.querySelector('.todo-repeat-pick') as HTMLElement
    openRow('Water plants')
    const section = repeatSection()
    expect(section).toHaveTextContent('Doesn’t repeat')
    expect(screen.queryByRole('button', { name: 'Once' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Repeat/ }))
    expect(screen.getByRole('button', { name: 'Once' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }))
    expect(repeatSection()).toHaveTextContent('Daily at 11:59p')
    fireEvent.click(screen.getByRole('button', { name: 'Once' }))
    expect(repeatSection()).toHaveTextContent('Doesn’t repeat')
  })

  const openRepeat = (name: string) => { openRow(name); fireEvent.click(screen.getByRole('button', { name: /^Repeat/ })) }
  const mode = (name: string) => screen.getByRole('button', { name })
  const series = () => useEntities.getState().groups[0]
  const type = (what: string, gap: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'What you do' }), { target: { value: what } })
    typeGap(gap)
  }
  const typeGap = (gap: string) => {
    const box = screen.getByRole('textbox', { name: 'The next one after' })
    fireEvent.change(box, { target: { value: gap } })
    fireEvent.submit(box)
  }

  it('Dynamic, beside Interval: its gaps stand where Every does, always from done (owner 2026-12-27)', () => {
    actions.addTodo('Stuff 11:59pm')
    const { container } = render(<TodosList />)
    openRepeat('Stuff')
    fireEvent.click(mode('Dynamic'))
    // Picking it only shows the boxes: nothing repeats yet.
    expect(useEntities.getState().groups).toEqual([])
    expect(mode('Dynamic')).toHaveAttribute('aria-pressed', 'true')
    type('4', '3h')
    fireEvent.click(screen.getByRole('button', { name: 'Add a choice' }))
    type('8', '6h')
    // Anything else: as long as after the first.
    expect(series()).toMatchObject({ repeat: { kind: 'minutes', every: 180 }, todo: { after: 'done', gaps: [{ choice: '4', ms: 3 * HOUR }, { choice: '8', ms: 6 * HOUR }] } })
    expect(container.querySelector('.todo-repeat-pick')).toHaveTextContent('Dynamic: 4 → 3h, 8 → 6h')
    expect(screen.queryByText('Every')).toBeNull()
    expect(screen.queryByText('Next from')).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Quiet from' })).toBeTruthy()
    // Otherwise, changed; then a choice, in its place.
    fireEvent.click(screen.getByRole('button', { name: 'Otherwise 3h' }))
    typeGap('5h')
    expect(series().repeat).toMatchObject({ every: 300 })
    fireEvent.click(screen.getByRole('button', { name: '4 then 3h' }))
    type('2', '90m')
    expect(series().todo!.gaps).toEqual([{ choice: '2', ms: 90 * MINUTE }, { choice: '8', ms: 6 * HOUR }])
    // To Interval: a plain one from done; back again, the gaps are as they were.
    fireEvent.click(mode('Interval'))
    expect(series().todo!.gaps).toBeUndefined()
    expect(screen.getByText('Every')).toBeTruthy()
    expect(screen.getByText('Next from')).toBeTruthy()
    fireEvent.click(mode('Dynamic'))
    expect(series().todo!.gaps).toHaveLength(2)
    expect(series().repeat).toMatchObject({ every: 300 })
    // To Calendar: nothing left of them.
    fireEvent.click(mode('Calendar'))
    expect(series().todo!.gaps).toBeUndefined()
    expect(series().repeat.kind).toBe('weekly')
  })

  it('its quiet hours stay, set for either', () => {
    actions.addTodo('Stuff every 2 hours 9a-9p')
    render(<TodosList />)
    openRepeat('Stuff')
    const quiet = (series().repeat as { quiet?: unknown }).quiet
    expect(quiet).toBeTruthy()
    fireEvent.click(mode('Dynamic'))
    type('4', '3h')
    expect(series().repeat).toMatchObject({ kind: 'minutes', every: 120, quiet })
  })

  it('its snooze: how long, and Auto snooze (owner 2026-12-27)', () => {
    actions.addTodo('Stuff every 2 hours 9a-9p')
    render(<TodosList />)
    openRepeat('Stuff')
    const length = screen.getByRole('combobox', { name: 'Snooze length' })
    const auto = screen.getByRole('checkbox', { name: 'Auto snooze' })
    expect([(length as HTMLSelectElement).value, auto.getAttribute('aria-checked')]).toEqual(['5', 'false'])
    fireEvent.change(length, { target: { value: '15' } })
    expect(series().todo).toEqual({ snoozeMin: 15 })
    fireEvent.click(auto)
    expect(series().todo).toEqual({ snoozeMin: 15, autoSnooze: true })
    // The usual length isn't kept; Auto stays.
    fireEvent.change(length, { target: { value: '5' } })
    expect(series().todo).toEqual({ autoSnooze: true })
    fireEvent.click(auto)
    expect(series().todo).toEqual({})
  })
})
