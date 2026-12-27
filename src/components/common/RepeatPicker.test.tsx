import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { Repeat, RepeatEnds } from '../../domain/series.ts'
import { RepeatPicker } from './RepeatPicker.tsx'
import { stepMinutes } from '../../domain/series.ts'
import { HOUR } from '../../domain/time.ts'

function Harness({ initial, onEnds, start }: { initial: Repeat | null; onEnds?: (e: RepeatEnds) => void; start?: number }) {
  const [value, setValue] = useState<Repeat | null>(initial)
  const time = '10:00'
  const [ends, setEnds] = useState<RepeatEnds>({})
  return (
    <>
      <RepeatPicker value={value} onChange={setValue} allowOnce anchor="2026-12-10" time={time}
        ends={ends} onEnds={e => { setEnds(e); onEnds?.(e) }} start={start} zone="America/Los_Angeles" />
      <output data-testid="value">{JSON.stringify(value)}</output>
      <output data-testid="time">{time}</output>
    </>
  )
}
const value = () => JSON.parse(screen.getByTestId('value').textContent!) as Repeat | null
const button = (name: string) => screen.getByRole('button', { name })

describe('RepeatPicker: Once, Calendar or Interval (owner 2026-12-10)', () => {
  it('Calendar starts daily; Interval every hour; Once is none', () => {
    render(<Harness initial={null} />)
    expect(button('Once').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button('Calendar'))
    expect(value()).toEqual({ kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })
    fireEvent.click(button('Interval'))
    expect(value()).toEqual({ kind: 'minutes', every: 60 })
    expect(button('hours').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button('Once'))
    expect(value()).toBeNull()
  })

  it('Calendar: Every turns on at 2 and off again (it could not be unticked)', () => {
    render(<Harness initial={{ kind: 'weekly', days: [2] }} />)
    fireEvent.click(button('Every'))
    expect(value()).toMatchObject({ kind: 'weekly', days: [2], every: 2 })
    fireEvent.click(button('More weeks'))
    expect(value()).toMatchObject({ every: 3 })
    fireEvent.click(button('Every'))
    expect(value()).toEqual({ kind: 'weekly', days: [2] })
  })

  it('a typed count replaces the old one (3 over 2 is 3, not 23); left untyped, it stays', () => {
    render(<Harness initial={{ kind: 'weekly', days: [2], every: 2 }} />)
    const tap = () => fireEvent.click(screen.getByRole('button', { name: /^2 .*: type a number$/ }))
    const box = () => screen.getByRole('textbox', { name: 'How many' })
    tap()
    expect(box()).toHaveValue('')
    expect(box()).toHaveAttribute('placeholder', '2')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(value()).toMatchObject({ kind: 'weekly', every: 2 })
    tap()
    fireEvent.change(box(), { target: { value: '3' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(value()).toMatchObject({ kind: 'weekly', every: 3 })
  })

  it('Calendar: Monthly every 2 months reads months', () => {
    render(<Harness initial={{ kind: 'monthly', day: 10 }} />)
    fireEvent.click(button('Every'))
    expect(value()).toMatchObject({ kind: 'monthly', every: 2 })
    expect(screen.getByText('months')).toBeTruthy()
  })

  it('Interval: the minute stepper goes 15 → 20 → 30, and past 45 to an hour; hours read as hours; days', () => {
    expect([stepMinutes(15, 1), stepMinutes(20, 1), stepMinutes(45, 1), stepMinutes(1, -1), stepMinutes(20, -1)]).toEqual([20, 30, 60, 1, 15])
    render(<Harness initial={{ kind: 'minutes', every: 15 }} />)
    fireEvent.click(button('More'))
    expect(value()).toEqual({ kind: 'minutes', every: 20 })
    fireEvent.click(button('hours'))
    expect(value()).toEqual({ kind: 'minutes', every: 60 })
    fireEvent.click(button('More'))
    expect(value()).toEqual({ kind: 'minutes', every: 120 })
    fireEvent.click(button('days'))
    expect(value()).toMatchObject({ kind: 'interval', every: 2 })
  })

  const type = (label: string, text: string) => {
    const box = screen.getByRole('textbox', { name: label })
    fireEvent.focus(box)
    fireEvent.change(box, { target: { value: text } })
    fireEvent.blur(box)
  }
  it('Interval: quiet hours show hints that change nothing; they are set once both are typed, over midnight or not', () => {
    render(<Harness initial={{ kind: 'minutes', every: 180 }} />)
    const from = screen.getByRole('textbox', { name: 'Quiet from' })
    expect(from).toHaveValue('')
    expect(from).toHaveAttribute('placeholder', '10:00p')
    // Going into a box and out of it sets nothing.
    fireEvent.focus(from)
    fireEvent.blur(from)
    expect(value()).toEqual({ kind: 'minutes', every: 180 })
    // Nor does one of the two.
    type('Quiet from', '2')
    expect(from).toHaveValue('2:00a')
    expect(value()).toEqual({ kind: 'minutes', every: 180 })
    type('Quiet until', '8')
    expect(value()).toEqual({ kind: 'minutes', every: 180, quiet: [{ from: '02:00', to: '08:00' }] })
    expect(screen.getByText('One due then waits until 8:00a')).toBeTruthy()
    type('Quiet from', '11p')
    expect(value()).toMatchObject({ quiet: [{ from: '23:00', to: '08:00' }] })
    // Another interval keeps them; emptying one takes them off, the other left typed.
    fireEvent.click(button('More'))
    expect(value()).toMatchObject({ every: 240, quiet: [{ from: '23:00', to: '08:00' }] })
    type('Quiet until', '')
    expect(value()).toEqual({ kind: 'minutes', every: 240 })
    type('Quiet until', '7')
    expect(value()).toMatchObject({ quiet: [{ from: '23:00', to: '07:00' }] })
    fireEvent.click(button('No quiet hours'))
    expect(value()).toEqual({ kind: 'minutes', every: 240 })
    expect(from).toHaveValue('')
  })

  it('Interval: Only on ticks its days off, nothing else', () => {
    render(<Harness initial={{ kind: 'minutes', every: 30 }} />)
    fireEvent.click(button('Saturday'))
    fireEvent.click(button('Sunday'))
    expect(value()).toEqual({ kind: 'minutes', every: 30, days: [1, 2, 3, 4, 5] })
    fireEvent.click(button('Saturday'))
    fireEvent.click(button('Sunday'))
    expect(value()).toEqual({ kind: 'minutes', every: 30 })
  })
})

describe('RepeatPicker: Ends, any together, whichever comes first', () => {
  it('Occurrences, Duration and Until tick on and off on their own', () => {
    const onEnds = vi.fn()
    const start = Date.UTC(2026, 11, 10, 18)
    render(<Harness initial={{ kind: 'minutes', every: 20 }} onEnds={onEnds} start={start} />)
    expect(screen.getByText('never')).toBeTruthy()
    fireEvent.click(button('Occurrences'))
    expect(onEnds).toHaveBeenLastCalledWith({ count: 10 })
    expect(screen.getByText(/10 times/)).toBeTruthy()
    fireEvent.click(button('Duration'))
    const box = screen.getByRole('textbox', { name: 'Duration' })
    fireEvent.change(box, { target: { value: '2h' } })
    fireEvent.blur(box)
    expect(onEnds).toHaveBeenLastCalledWith({ count: 10, lengthMs: 2 * HOUR })
    // 2 hours of every 20 minutes is 7, before the 10th.
    expect(screen.getByText(/7 times/)).toBeTruthy()
    fireEvent.click(button('Occurrences'))
    expect(onEnds).toHaveBeenLastCalledWith({ lengthMs: 2 * HOUR })
    fireEvent.click(button('Duration'))
    expect(onEnds).toHaveBeenLastCalledWith({})
    expect(screen.getByText('never')).toBeTruthy()
  })

  it('its three options stay on one line; what one needs shows only once it is ticked', () => {
    render(<Harness initial={{ kind: 'minutes', every: 20 }} onEnds={() => {}} start={Date.UTC(2026, 11, 10, 18)} />)
    const line = button('Occurrences').parentElement!
    expect([...line.children].map(c => c.textContent)).toEqual(['Occurrences', 'Duration', 'Until'])
    expect(document.querySelector('.repeat-picker__ends-set')).toBeNull()
    fireEvent.click(button('Until'))
    expect(screen.getByLabelText('Last day')).toBeTruthy()
    expect(screen.queryByText('whichever comes first')).toBeNull()
    fireEvent.click(button('Occurrences'))
    expect(screen.getByText('whichever comes first')).toBeTruthy()
    expect(line.children).toHaveLength(3)
  })

  it('Until: a week after the first one by default', () => {
    const onEnds = vi.fn()
    render(<Harness initial={{ kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] }} onEnds={onEnds} start={Date.UTC(2026, 11, 10, 18)} />)
    fireEvent.click(button('Until'))
    expect(onEnds).toHaveBeenLastCalledWith({ until: '2026-12-17' })
    expect(screen.getByText(/8 times/)).toBeTruthy()
  })
})
