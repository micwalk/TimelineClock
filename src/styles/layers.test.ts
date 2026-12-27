// Buttons draw over labels (owner 2026-12-26): whatever has tools on the timeline is stacked over
// every plain chip, span label and tag. jsdom doesn't lay out, so this reads the rules' z-index.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(`src/styles/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const theme = read('theme.css')
const css = read('timeline.css')

const token = (name: string) => Number(new RegExp(`${name}:\\s*(\\d+)`).exec(theme)?.[1])

/** The z-index a rule with exactly this selector (one of its list) sets: the last such rule wins. */
function z(selector: string): number {
  let value: string | undefined
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(/,\s*\n/).some(s => s.trim() === selector)) continue
    value = /z-index:\s*([^;]+);/.exec(body)?.[1] ?? value
  }
  const m = /^(?:calc\()?var\((--z-[a-z-]+)\)(?:\s*([+-])\s*(\d+)\))?$/.exec(value ?? '')
  if (!m) throw new Error(`no z-index for ${selector}: ${value}`)
  return token(m[1]) + (m[2] === '-' ? -1 : 1) * Number(m[3] ?? 0)
}

const LIVE = ':not(.is-now):not(.is-cursor)'
const selected = z(`.tl-col--label.is-selected${LIVE}`)
const focusedPlain = z(`.tl-col--label.is-focused${LIVE}`)
const moving = z('.tl-col--label.is-moving')
const loneButton = z('.tl-col--label:has(.chip__move-time, > .tl-col__chip > .tl-col__apply):not(:has(.popover))')
const selectedSpan = z('.tl-lane--labels.is-selected')
const laneButton = z('.tl-lane--labels:has(.span-chip__end-btn)')

/** The highest any plain label gets: chips by state, span labels, the Now and Cursor tags. */
const labels = Math.max(
  z('.tl-col--label'), z('.tl-col--label:hover'), z('.tl-col--label.is-span-end'), z('.tl-col--label.is-capture'),
  z('.tl-lane--labels'), z('.tl-lane--labels.is-hot'),
  z('.tl-col--label.is-now'), z('.tl-col--label.is-cursor'), z('.tl-col--label.is-now.is-focused'),
)

describe('buttons draw over labels', () => {
  it.each([
    ['a selected instant', selected],
    ['a focused instant with its tools', z(`.tl-col--label.is-focused:where(:has(.tl-col__tools))${LIVE}`)],
    ['a moving instant', moving],
    ['a chip with a lone button', loneButton],
    ['a selected span', selectedSpan],
    ['the ☰, rotate and zone buttons', token('--z-controls')],
  ])('%s is over every plain label', (_what, level) => {
    expect(level).toBeGreaterThan(labels)
    expect(level).toBeLessThan(token('--z-popovers'))
  })

  it('nothing lowers a selected chip whose emoji strip is open: over the ＋ of the Now and Cursor tags', () => {
    expect(css).not.toMatch(/:has\([^{}]*\.tag-strip[^{}]*\{[^{}]*z-index/)
    expect(selected).toBeGreaterThan(z('.tl-col--label.is-cursor'))
  })

  it("a selected span's tools are over a focused chip that has none", () => {
    expect(selectedSpan).toBeGreaterThan(focusedPlain)
  })

  it('a lane chip with a stop, lap or pin is over the plain span labels', () => {
    expect(laneButton).toBeGreaterThan(z('.tl-lane--labels'))
  })

  it('a box opened from a lane is over every chip and its tools', () => {
    expect(z('.tl-lane--labels:has(.popover--chip)')).toBeGreaterThan(Math.max(selected, moving, selectedSpan, token('--z-controls')))
  })

  it("a focused todo's plan bar stays under chips with tools", () => {
    expect(z('.tl-lane--lines.is-over')).toBeLessThan(Math.min(focusedPlain, loneButton, selectedSpan))
  })
})
