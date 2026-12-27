import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { LONG_PRESS_MS, useLongPress } from './useLongPress.ts'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** Held, the button gives way to another in its place, as an Agenda row does to the Todos tab. */
function Swap({ onTap, onOther, onLong }: { onTap: () => void; onOther: () => void; onLong: (held: unknown) => void }) {
  const [held, setHeld] = useState(false)
  const press = useLongPress(h => { onLong(h); setHeld(true) }, onTap)
  return held ? <button onClick={onOther}>other</button> : <button {...press}>box</button>
}

describe('useLongPress', () => {
  it('a hold never ends in a click on what it opened; the next tap works', () => {
    const onTap = vi.fn(), onOther = vi.fn(), onLong = vi.fn()
    render(<Swap onTap={onTap} onOther={onOther} onLong={onLong} />)
    fireEvent.pointerDown(screen.getByText('box'), { button: 0, pointerId: 3 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS) })
    expect(onLong).toHaveBeenCalledTimes(1)
    const other = screen.getByText('other')
    fireEvent.pointerUp(other)
    fireEvent.click(other)
    expect(onOther).not.toHaveBeenCalled()
    fireEvent.pointerDown(other); fireEvent.pointerUp(other); fireEvent.click(other)
    expect(onOther).toHaveBeenCalledTimes(1)
    expect(onTap).not.toHaveBeenCalled()
  })
  it('while still held, the browser selects nothing in what it opened; afterwards it can', () => {
    render(<Swap onTap={() => {}} onOther={() => {}} onLong={() => {}} />)
    fireEvent.pointerDown(screen.getByText('box'), { button: 0, pointerId: 3 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS) })
    const other = screen.getByText('other')
    const select = () => fireEvent(other, new Event('selectstart', { bubbles: true, cancelable: true }))
    expect(select()).toBe(false)
    expect(fireEvent.contextMenu(other)).toBe(false)
    fireEvent.pointerUp(other)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(select()).toBe(true)
  })
  it('a right-click has no pointer held', () => {
    const onLong = vi.fn()
    render(<Swap onTap={() => {}} onOther={() => {}} onLong={onLong} />)
    fireEvent.contextMenu(screen.getByText('box'))
    expect(onLong).toHaveBeenCalledWith(null)
  })
})
