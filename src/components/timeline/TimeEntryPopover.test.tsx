import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TimeEntry } from './TimeEntryPopover.tsx'
import { DAY, HOUR, MINUTE } from '../../domain/time.ts'
import { settings } from '../../store/settings.ts'
import { dispParts } from '../../domain/zones.ts'

/** The hh:mm:ss box (an offset also has a days box). */
const field = () => screen.getByRole('textbox', { name: /hh:mm:ss/ })
const days = () => screen.getByRole('textbox', { name: 'Days' })
const shown = () => [...document.querySelectorAll('.time-digits__num')].map(n => n.textContent).join(':')

describe('TimeEntry', () => {
  it('is an hh:mm:ss box (with a days box for an offset) showing the starting value until you type', () => {
    render(<TimeEntry title="t" offset={{ initialMs: 2 * DAY + HOUR + 5 * MINUTE, from: 'Now', onSubmit: () => {} }} onCancel={() => {}} />)
    expect(shown()).toBe('01:05:00')
    expect(days()).toHaveAttribute('placeholder', '2')
    expect([...document.querySelectorAll('.time-digits__unit')].map(n => n.textContent)).toEqual(['d', 'h', 'm', 's'])
  })

  it('an offset reaches days, months or years away (no hours cap)', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry title="t" offset={{ initialMs: 0, from: 'Now', onSubmit }} onCancel={() => {}} />)
    fireEvent.change(days(), { target: { value: '200' } })
    fireEvent.change(field(), { target: { value: '130' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenCalledWith(200 * DAY + HOUR + 30 * MINUTE)
  })

  it('typed days replace the starting ones (3 over 0 is 3, not 30); untyped, they stay', () => {
    const onSubmit = vi.fn()
    const { unmount } = render(<TimeEntry title="t" offset={{ initialMs: 0, from: 'Now', onSubmit }} onCancel={() => {}} />)
    // Nothing in the box for a digit to join.
    expect(days()).toHaveValue('')
    expect(days()).toHaveAttribute('placeholder', '0')
    fireEvent.change(days(), { target: { value: '3' } })
    fireEvent.keyDown(days(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenLastCalledWith(3 * DAY)
    unmount()

    render(<TimeEntry title="t" offset={{ initialMs: -(2 * DAY + HOUR), from: 'Now', onSubmit }} onCancel={() => {}} />)
    fireEvent.keyDown(days(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenLastCalledWith(-(2 * DAY + HOUR))
    fireEvent.change(days(), { target: { value: '0' } })
    fireEvent.keyDown(days(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenLastCalledWith(-HOUR)
  })

  it('a clock time has a date: another day, month or year', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry title="t" clock={{ initialTs: new Date(2026, 9, 19, 8, 0).getTime(), onSubmit }} onCancel={() => {}} />)
    const date = screen.getByLabelText('Date')
    expect(date).toHaveValue('2026-10-19')
    fireEvent.change(date, { target: { value: '2027-04-03' } })
    fireEvent.change(field(), { target: { value: '930' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenCalledWith({ h: 9, m: 30, s: 0 }, new Date(2027, 3, 3, 9, 30).getTime())
  })

  it('a clock time can be typed in another zone (the second labels, a place)', () => {
    const onSubmit = vi.fn()
    settings.setSecondaryZone('Asia/Tokyo')
    try {
      render(<TimeEntry title="t" clock={{ initialTs: Date.UTC(2026, 9, 19, 3, 0), onSubmit }} onCancel={() => {}} />)
      const tokyo = screen.getByRole('radio', { name: 'Tokyo' })
      expect(screen.getAllByRole('radio')[0]).toHaveAttribute('aria-checked', 'true')
      fireEvent.click(tokyo)
      expect(tokyo).toHaveAttribute('aria-checked', 'true')
      // Untyped, the start time as Tokyo reads it, on Tokyo's date.
      expect(shown()).toBe('12:00:00')
      expect(screen.getByLabelText('Date')).toHaveValue('2026-10-19')
      fireEvent.change(field(), { target: { value: '930' } })
      fireEvent.keyDown(field(), { key: 'Enter' })
      // 9:30 PM in Tokyo (UTC+9) is 12:30 UTC; the callers get it as the timeline's zone reads it.
      const ts = Date.UTC(2026, 9, 19, 12, 30)
      const d = dispParts(ts)
      expect(onSubmit).toHaveBeenCalledWith({ h: d.hour, m: d.minute, s: 0 }, ts)
    } finally {
      settings.setSecondaryZone(null)
    }
  })

  it('fills from the right as digits are typed', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry title="t" offset={{ initialMs: 0, from: 'Now', onSubmit }} onCancel={() => {}} />)
    fireEvent.change(field(), { target: { value: '1' } })
    expect(shown()).toBe('00:01:00')
    fireEvent.change(field(), { target: { value: '130' } })
    expect(shown()).toBe('01:30:00')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenCalledWith(HOUR + 30 * MINUTE)
  })

  it('offsets can be before (−)', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry title="t" offset={{ initialMs: 0, from: 'Now', onSubmit }} onCancel={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /After Now/ }))
    fireEvent.change(field(), { target: { value: '13' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(onSubmit).toHaveBeenCalledWith(-13 * MINUTE)
  })

  it('± keeps the field focused (a phone keyboard stays up) and still flips the sign', () => {
    render(<TimeEntry title="t" offset={{ initialMs: 0, from: 'Now', onSubmit: () => {} }} onCancel={() => {}} />)
    field().focus()
    const sign = screen.getByRole('button', { name: /After Now/ })
    // A press that moves no focus: its mousedown is cancelled.
    expect(fireEvent.mouseDown(sign)).toBe(false)
    fireEvent.click(sign)
    expect(document.activeElement).toBe(field())
    expect(screen.getByRole('button', { name: /Before Now/ })).toBeTruthy()
  })

  it('an alarm’s offset at 0 starts on before (−): warnings are the usual kind', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry title="t" offset={{ initialMs: 0, from: 'Rice', before: true, onSubmit }} onCancel={() => {}} />)
    expect(screen.getByRole('button', { name: /Before Rice/ })).toHaveTextContent('−')
    fireEvent.change(field(), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(onSubmit).toHaveBeenCalledWith(-10 * MINUTE)
  })

  it('clock times use AM/PM, take 24-hour input, and flag impossible ones', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry title="t" clock={{ initialTs: new Date(2026, 0, 1, 8, 0).getTime(), onSubmit }} onCancel={() => {}} />)
    fireEvent.change(field(), { target: { value: '975' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(field().getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(field(), { target: { value: '1730' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenLastCalledWith({ h: 17, m: 30, s: 0 }, new Date(2026, 0, 1, 17, 30).getTime())
    fireEvent.change(field(), { target: { value: '930' } })
    fireEvent.click(screen.getByRole('button', { name: 'Toggle AM/PM' }))
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onSubmit).toHaveBeenLastCalledWith({ h: 21, m: 30, s: 0 }, new Date(2026, 0, 1, 21, 30).getTime())
  })

  it('switches between a time and an offset when given both', () => {
    const onClock = vi.fn()
    const onOffset = vi.fn()
    render(<TimeEntry title="t" clock={{ initialTs: Date.now(), onSubmit: onClock }} offset={{ initialMs: 0, from: 'Now', onSubmit: onOffset }} onCancel={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'From Now' }))
    fireEvent.change(field(), { target: { value: '5' } })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onOffset).toHaveBeenCalledWith(5 * MINUTE)
    expect(onClock).not.toHaveBeenCalled()
  })
})
