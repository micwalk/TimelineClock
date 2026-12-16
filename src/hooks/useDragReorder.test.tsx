import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render } from '@testing-library/react'
import { useRef } from 'react'
import { useDragReorder } from './useDragReorder.ts'

function List({ onDrop }: { onDrop: (id: string, to: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const { start } = useDragReorder(ref, '.row', onDrop)
  return <div ref={ref}>{['a', 'b'].map((id, k) => <div key={id} className="row"><span data-testid={`grip-${id}`} onPointerDown={start(id, k)} /></div>)}</div>
}

describe('useDragReorder', () => {
  it("refuses a long press's selection and callout while a drag is on (Android cancels the drag for them)", () => {
    const onDrop = vi.fn()
    const { getByTestId } = render(<List onDrop={onDrop} />)
    const before = new Event('contextmenu', { cancelable: true })
    document.dispatchEvent(before)
    expect(before.defaultPrevented).toBe(false)
    fireEvent.pointerDown(getByTestId('grip-a'))
    for (const type of ['contextmenu', 'selectstart']) {
      const e = new Event(type, { cancelable: true, bubbles: true })
      document.body.dispatchEvent(e)
      expect(e.defaultPrevented).toBe(true)
    }
    act(() => { window.dispatchEvent(new Event('pointerup')) })
    const after = new Event('contextmenu', { cancelable: true })
    document.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
