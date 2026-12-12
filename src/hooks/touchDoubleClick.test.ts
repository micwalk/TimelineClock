import { afterEach, describe, expect, it, vi } from 'vitest'
import { startTouchDoubleClick, tapCount } from './touchDoubleClick.ts'

const real = new WeakSet<Event>()
const fire = (el: Element, e: Event) => { real.add(e); el.dispatchEvent(e) }
const down = (el: Element, pointerType: string) => {
  const e = new MouseEvent('pointerdown', { bubbles: true }) as MouseEvent & { pointerType: string }
  Object.defineProperty(e, 'pointerType', { value: pointerType })
  fire(el, e)
}
const tap = (el: Element, pointerType = 'touch') => {
  down(el, pointerType)
  const click = new MouseEvent('click', { bubbles: true, detail: 1, clientX: 10, clientY: 10 })
  fire(el, click)
  return click
}

describe('startTouchDoubleClick', () => {
  let stop = () => {}
  afterEach(() => { stop(); vi.useRealTimers(); document.body.innerHTML = '' })

  it('sends a dblclick for two touch taps the browser sends none for', () => {
    vi.useFakeTimers()
    stop = startTouchDoubleClick(window, e => real.has(e))
    const el = document.body.appendChild(document.createElement('button'))
    const onDbl = vi.fn()
    el.addEventListener('dblclick', onDbl)
    expect(tapCount(tap(el))).toBe(1)
    expect(tapCount(tap(el))).toBe(2)
    vi.runAllTimers()
    expect(onDbl).toHaveBeenCalledTimes(1)
  })

  it("sends none when the browser sends its own", () => {
    vi.useFakeTimers()
    stop = startTouchDoubleClick(window, e => real.has(e))
    const el = document.body.appendChild(document.createElement('button'))
    const onDbl = vi.fn()
    el.addEventListener('dblclick', onDbl)
    tap(el); tap(el)
    fire(el, new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
    vi.runAllTimers()
    expect(onDbl).toHaveBeenCalledTimes(1)
  })

  it('leaves mouse clicks to the browser', () => {
    vi.useFakeTimers()
    stop = startTouchDoubleClick(window, e => real.has(e))
    const el = document.body.appendChild(document.createElement('button'))
    const onDbl = vi.fn()
    el.addEventListener('dblclick', onDbl)
    tap(el, 'mouse'); tap(el, 'mouse')
    vi.runAllTimers()
    expect(onDbl).not.toHaveBeenCalled()
  })
})
