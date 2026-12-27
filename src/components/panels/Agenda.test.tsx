import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Agenda } from './Agenda.tsx'
import { AgendaButton } from './AgendaButton.tsx'
import { AgendaShell } from './AgendaShell.tsx'
import { useLayout } from '../../store/layout.ts'
import { useUi } from '../../store/ui.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { useView } from '../../store/view.ts'
import * as act_ from '../../store/actions.ts'
import { HABIT_UI, TODO_UI } from '../../config/labels.ts'

function setLayout(agendaPlacement: 'bottom' | 'side' | 'drawer', agendaDocks: ('bottom' | 'side')[] = ['bottom', 'side']) {
  act(() => useLayout.setState({ agendaPlacement, agendaDocks, agendaOverride: null }))
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {} // not implemented by jsdom
  useEntities.setState({ instants: [], spans: [] })
  useUi.setState({ agendaOpen: false })
})

function Harness() {
  return <><AgendaButton /><AgendaShell /></>
}

describe('Agenda drawer', () => {
  it('no menu button and no dialog when docked at the bottom', () => {
    setLayout('bottom')
    render(<Harness />)
    expect(screen.queryByRole('button', { name: 'Open Agenda' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Agenda' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Agenda' })).toBeTruthy()
  })

  it('menu button opens the dialog; Esc closes it and focus returns', () => {
    setLayout('drawer')
    render(<Harness />)
    const btn = screen.getByRole('button', { name: 'Open Agenda' })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    btn.focus()
    fireEvent.click(btn)
    const dlg = screen.getByRole('dialog', { name: 'Agenda' })
    expect(dlg.getAttribute('aria-modal')).toBe('true')
    expect(dlg.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Agenda' })).toBeNull()
    expect(document.activeElement).toBe(btn)
  })

  it('a scrim click closes it', () => {
    setLayout('drawer')
    render(<Harness />)
    const btn = screen.getByRole('button', { name: 'Open Agenda' })
    fireEvent.click(btn)
    fireEvent.click(document.querySelector('.agenda-scrim') as Element)
    expect(screen.queryByRole('dialog', { name: 'Agenda' })).toBeNull()
    expect(document.activeElement).toBe(btn)
  })

  it('a row opens to edit in the drawer (the drawer stays); Show on timeline focuses it and closes the drawer', () => {
    const id = entities.createInstant(Date.now() - 60_000, 'Rice')
    useUi.setState({ listTab: 'instants', rowOpen: null })
    setLayout('drawer')
    const { unmount } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Agenda' }))
    fireEvent.click(screen.getByText('Rice'))
    expect(useUi.getState().rowOpen).toBe(id)
    expect(screen.getByRole('dialog', { name: 'Agenda' })).toBeTruthy()
    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Rice')
    fireEvent.click(screen.getByRole('button', { name: 'Show on timeline' }))
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
    expect(useUi.getState().agendaOpen).toBe(false)
    unmount()
    // Docked: a tap opens the row and shows it on the timeline too.
    act(() => useUi.setState({ rowOpen: null }))
    act(() => useView.setState({ viewFocusMode: 'now', focusedInstantId: null }))
    setLayout('bottom')
    render(<Harness />)
    fireEvent.click(screen.getByText('Rice'))
    expect(useView.getState()).toMatchObject({ viewFocusMode: 'instant', focusedInstantId: id })
    expect(screen.getByRole('region', { name: 'Agenda' })).toBeTruthy()
    act(() => useUi.setState({ rowOpen: null }))
  })

  it('an open row moves by a typed offset (the time box behind Move), and sets an alarm', () => {
    const at = Date.now() + 3_600_000
    const id = entities.createInstant(at, 'Rice')
    useUi.setState({ listTab: 'instants', rowOpen: id, rowPart: null })
    setLayout('bottom')
    render(<Agenda />)
    // No date and time boxes until Move.
    expect(screen.queryByRole('tab', { name: 'Move by' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Move…' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Move by' }))
    fireEvent.change(screen.getByRole('textbox', { name: /^Offset from Rice/ }), { target: { value: '15' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(entities.getInstant(id)?.tsEpochMs).toBe(at + 15 * 60_000)
    expect(useUi.getState().rowPart).toBe(null)
    // Alarms: the picker's choices as switches, several at once, each read out under them.
    fireEvent.click(screen.getByRole('button', { name: 'Alarms…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Alarm at its time' }))
    fireEvent.click(screen.getByRole('button', { name: 'Alarm 15m before' }))
    expect(entities.getInstant(id)?.alarms?.map(a => a.offsetMs).sort((a, b) => a - b)).toEqual([0, 15 * 60_000])
    expect(screen.getByText('15m before')).toBeTruthy()
    expect(screen.getByText('At its time')).toBeTruthy()
    // Tapped off, that one goes.
    fireEvent.click(screen.getByRole('button', { name: 'Alarm 15m before' }))
    expect(entities.getInstant(id)?.alarms?.map(a => a.offsetMs)).toEqual([0])
    // A todo (made elsewhere): its box leads the row, and is its Done. Making one here is hidden for now.
    expect(screen.queryByRole('button', { name: 'Make it a todo' })).toBeNull()
    act(() => { act_.makeInstantTodo(id) })
    expect(entities.getInstant(id)?.todo?.id).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Done/ })).toBeTruthy()
    act(() => useUi.setState({ rowOpen: null, rowPart: null }))
  })

  it('an open row renames, and deletes with Undo in a toast', () => {
    const id = entities.createInstant(Date.now() - 60_000, 'Rice')
    useUi.setState({ listTab: 'instants', rowOpen: id, rowPart: null })
    setLayout('bottom')
    render(<Agenda />)
    const name = screen.getByRole('textbox', { name: 'Name' })
    fireEvent.change(name, { target: { value: 'Rice on' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(entities.getInstant(id)?.ownName).toBe('Rice on')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(entities.getInstant(id)).toBeUndefined()
    expect(useUi.getState().toast?.text).toBe('Deleted Rice on')
    act(() => useUi.getState().toast?.action?.run())
    expect(entities.getInstant(id)?.ownName).toBe('Rice on')
    act(() => useUi.setState({ rowOpen: null, toast: null }))
  })

  it('the filter keeps what matches, by words and by what it has', () => {
    entities.createInstant(Date.now() - 60_000, 'Rice')
    entities.createInstant(Date.now() - 120_000, 'Coffee')
    useUi.setState({ listTab: 'instants', rowOpen: null })
    setLayout('bottom')
    render(<Agenda />)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search instants' }), { target: { value: 'cof' } })
    expect(screen.queryByText('Rice')).toBeNull()
    expect(screen.getByText('Coffee')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByText('Rice')).toBeTruthy()
  })
})

describe('the search box', () => {
  const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
  const type = (name: string, q: string) => fireEvent.change(screen.getByRole('searchbox', { name }), { target: { value: q } })
  const shown = (text: string) => screen.queryAllByText(text).length > 0
  const reset = () => act(() => {
    useEntities.setState({ instants: [], spans: [], todos: [], tags: [], groups: [] })
    useUi.setState({ listTab: 'instants', rowOpen: null, agendaPicked: null, habitOpen: null, agendaFilter: { q: '', named: false, alarms: false, notes: false } })
  })
  beforeEach(reset)
  afterEach(reset)

  it('searches the open tab only, and the next one once you change tabs', () => {
    const now = Date.now()
    const a = entities.createInstant(now - 3 * 3_600_000, 'Start')
    const b = entities.createInstant(now - 2 * 3_600_000, 'Stop')
    entities.createSpan(a, b, 'Gym session')
    entities.createSpan(b, a, 'Dinner')
    act_.addTodo('gym socks')
    act_.addTodo('call mum')
    act_.addHabit('🏋️', 'Gym')
    act_.addHabit('🧘', 'Yoga')
    act_.createCollection('Gym plan')
    act_.createCollection('Kitchen')
    setLayout('bottom')
    render(<Agenda />)
    type('Search instants', 'gym')
    expect(screen.getByText('Nothing matches.')).toBeTruthy()
    tab('All Spans')
    expect([shown('Gym session'), shown('Dinner')]).toEqual([true, false])
    tab('Todos')
    expect([shown('gym socks'), shown('call mum')]).toEqual([true, false])
    tab('Groups')
    expect([shown('Gym plan'), shown('Kitchen'), shown('System')]).toEqual([true, false, false])
    tab('Alarms')
    expect(screen.queryByText('Gym plan')).toBeNull()
    tab('Habits')
    expect([shown('Gym'), shown('Yoga')]).toEqual([true, false])
    type('Search habits', '')
    expect(shown('Yoga')).toBe(true)
  })

  it('typing on a habit’s page goes back to the list, and Esc empties the box', () => {
    act_.addHabit('🧘', 'Yoga')
    act(() => useUi.setState({ listTab: 'habits', habitOpen: '🧘' }))
    setLayout('bottom')
    render(<Agenda />)
    type('Search habits', 'yo')
    expect(useUi.getState().habitOpen).toBeNull()
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(useUi.getState().agendaFilter.q).toBe('')
  })

  it('a todo to find, or one just added, is never hidden by a search', () => {
    act_.addTodo('call mum')
    act(() => useUi.setState({ listTab: 'todos' }))
    setLayout('bottom')
    render(<Agenda />)
    type('Search todos', 'zzz')
    expect(shown('call mum')).toBe(false)
    act(() => act_.findTodo(useEntities.getState().todos[0].id))
    expect(shown('call mum')).toBe(true)
    type('Search todos', 'zzz')
    const box = screen.getByRole('textbox', { name: TODO_UI.addLabel })
    fireEvent.change(box, { target: { value: 'buy milk' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(shown('buy milk')).toBe(true)
  })
})

describe('select mode', () => {
  const scene = () => {
    const now = Date.now()
    const ids = [1, 2, 3].map(k => entities.createInstant(now - k * 60_000, k === 3 ? 'Rice' : `gym ${k}`))
    act(() => { useUi.setState({ listTab: 'instants', rowOpen: null, agendaPicked: null, agendaFilter: { q: '', named: false, alarms: false, notes: false } }) })
    return ids
  }
  const search = (q: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search instants' }), { target: { value: q } })
  const row = (name: string) => screen.getByText(name).closest('[role="checkbox"]') as HTMLElement

  it('find a word, tick all it found, delete them; ticks outlive a new search', () => {
    const [a, b, rice] = scene()
    setLayout('bottom')
    render(<Agenda />)
    fireEvent.click(screen.getByRole('button', { name: 'Select several' }))
    search('gym')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select everything found' }))
    fireEvent.click(row('gym 1'))
    expect(screen.getByRole('checkbox', { name: 'Select everything found' }).getAttribute('aria-checked')).toBe('mixed')
    search('rice')
    fireEvent.click(row('Rice'))
    expect(useUi.getState().agendaPicked).toEqual(new Set([b, rice]))
    expect(screen.getByText(/of 1 found · 1 not shown/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete 2 instants?')).toBeTruthy()
    expect(entities.getInstant(b)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Delete 2' }))
    expect(useEntities.getState().instants.map(i => i.id)).toEqual([a])
    expect(useUi.getState().agendaPicked).toBeNull()
    act(() => useUi.getState().toast?.action?.run())
    expect(useEntities.getState().instants.length).toBe(3)
  })

  it('Rename: shows what changes before it does, adds to the end or replaces', () => {
    const [a, b, rice] = scene()
    setLayout('bottom')
    render(<Agenda />)
    fireEvent.click(screen.getByRole('button', { name: 'Select several' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select everything found' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Add' }), { target: { value: 'kg' } })
    const only = screen.getByRole('checkbox', { name: /Only names ending in a number/ }) as HTMLInputElement
    expect(only.checked).toBe(true)
    const named = [a, b, rice].map(id => entities.getInstant(id)!.ownName)
    const numbered = named.filter(n => /\d$/.test(n))
    expect(screen.getByText(`${numbered[0]} → ${numbered[0]} kg`)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Find & replace' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Find' }), { target: { value: 'rice' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Replace with' }), { target: { value: 'Pasta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename 1' }))
    expect(entities.getInstant(rice)?.ownName).toBe('Pasta')
    expect(useUi.getState().toast?.text).toBe('Renamed 1')
    act(() => useUi.getState().toast?.action?.run())
    expect(entities.getInstant(rice)?.ownName).toBe('Rice')
  })

  it('Esc leaves select mode before it closes the drawer', () => {
    scene()
    setLayout('drawer')
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Agenda' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select several' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(useUi.getState()).toMatchObject({ agendaPicked: null, agendaOpen: true })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(useUi.getState().agendaOpen).toBe(false)
  })
})

describe('pin and layout button', () => {
  const horiz = () => act(() => useLayout.setState({ orientation: 'horizontal' }))
  const vert = () => act(() => useLayout.setState({ orientation: 'vertical' }))
  it('at the bottom: no pin, the layout button moves it to the left, pinned', () => {
    horiz(); setLayout('bottom')
    render(<Agenda />)
    expect(screen.queryByRole('button', { name: /pin Agenda/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Move Agenda to the left' }))
    expect(useLayout.getState().agendaPlacement).toBe('side')
  })
  it('pinned on the left: the pin is lit and unpins it; the layout button moves it under the timeline', () => {
    horiz(); setLayout('side')
    render(<Agenda />)
    expect(screen.getByRole('button', { name: 'Unpin Agenda (slide out)' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Move Agenda under the timeline' }))
    expect(useLayout.getState().agendaPlacement).toBe('bottom')
  })
  it('sliding out on the left: the pin (unlit) and the layout button both show', () => {
    horiz(); setLayout('drawer')
    render(<Agenda />)
    expect(screen.getByRole('button', { name: 'Pin Agenda open' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Move Agenda under the timeline' })).toBeTruthy()
  })
  it('no pin without room for the side, no layout button without room for the bottom', () => {
    horiz(); setLayout('drawer', [])
    render(<Agenda />)
    expect(screen.queryByRole('button', { name: /pin Agenda/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Move Agenda/ })).toBeNull()
  })
  it('vertical: the pin only', () => {
    vert(); setLayout('side', ['side'])
    render(<Agenda />)
    expect(screen.queryByRole('button', { name: /^Move Agenda/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Agenda (slide out)' }))
    expect(useLayout.getState().agendaPlacement).toBe('drawer')
  })
})

describe('a row\'s eye', () => {
  it('opens its Visibility in the open row; Hide everywhere hides it', () => {
    useEntities.setState({ instants: [], spans: [], groups: [] })
    const id = entities.createInstant(Date.now() - 60_000, 'Tea')
    useUi.setState({ listTab: 'instants', rowOpen: id, rowPart: null })
    render(<Agenda />)
    fireEvent.click(screen.getByRole('button', { name: 'Visibility' }))
    expect(screen.getByRole('slider', { name: 'Label up to' })).toBeTruthy()
    expect(screen.getByText(/^Auto: Label up to 3 days/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hide everywhere' }))
    expect(entities.getInstant(id)?.hidden).toBe(true)
    act(() => useUi.setState({ rowOpen: null, rowPart: null }))
  })
})

describe('an open row\'s habit', () => {
  it('untagged: a dotted ＋ second in its tools; tagged: its emoji opens the picker, no tool', () => {
    useEntities.setState({ instants: [], spans: [], groups: [], tags: [] })
    const id = entities.createInstant(Date.now() - 60_000, 'Tea')
    useUi.setState({ listTab: 'instants', rowOpen: id, rowPart: null })
    const { container } = render(<Agenda />)
    const tools = [...container.querySelectorAll('.row-edit__tools > button')]
    expect(tools[1].getAttribute('aria-label')).toBe(HABIT_UI.addTag)
    fireEvent.click(tools[1])
    expect(useUi.getState().rowPart).toBe('tag')
    act(() => { act_.setTag(id, '🍵'); useUi.setState({ rowPart: null }) })
    expect(screen.queryByRole('button', { name: HABIT_UI.addTag })).toBeNull()
    const emoji = container.querySelector('.agenda-row__tag') as HTMLElement
    fireEvent.pointerDown(emoji); fireEvent.pointerUp(emoji); fireEvent.click(emoji)
    expect(useUi.getState().rowPart).toBe('tag')
    expect(useUi.getState().rowOpen).toBe(id)
    act(() => useUi.setState({ rowOpen: null, rowPart: null }))
  })
})
