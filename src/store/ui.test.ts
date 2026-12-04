import { describe, expect, it } from 'vitest'
import { ui, useUi } from './ui.ts'

describe('a bell’s offset box', () => {
  it('stays open while its bell is selected (folding into its chip or out of it), and closes with the selection', () => {
    ui.selectBell('a1')
    ui.setTypingBell('a1')
    ui.selectBell('a1')
    expect(useUi.getState().typingBell).toBe('a1')
    ui.selectBell('a2')
    expect(useUi.getState().typingBell).toBeNull()
    ui.setTypingBell('a2')
    ui.selectBell(null)
    expect(useUi.getState().typingBell).toBeNull()
  })
})
