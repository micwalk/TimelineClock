import { describe, expect, it } from 'vitest'
import { nextTap } from './doubleTap.ts'

describe('nextTap', () => {
  it('starts a count with no tap before it', () => {
    expect(nextTap(null, 1000, 10, 10, 400, 30).count).toBe(1)
  })
  it('counts a second tap close in time and place', () => {
    const first = nextTap(null, 1000, 10, 10, 400, 30)
    expect(nextTap(first, 1250, 20, 15, 400, 30).count).toBe(2)
  })
  it('starts again when too late or too far', () => {
    const first = nextTap(null, 1000, 10, 10, 400, 30)
    expect(nextTap(first, 1500, 10, 10, 400, 30).count).toBe(1)
    expect(nextTap(first, 1100, 60, 10, 400, 30).count).toBe(1)
  })
  it('keeps counting past two (a triple tap is not a second double)', () => {
    let tap = nextTap(null, 0, 0, 0, 400, 30)
    tap = nextTap(tap, 200, 0, 0, 400, 30)
    tap = nextTap(tap, 400, 0, 0, 400, 30)
    expect(tap.count).toBe(3)
  })
})
