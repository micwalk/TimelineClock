// What a saved chip's group takes, px, from what is in it at its natural widths (whatever it is
// squeezed to now, on one line or two, its bells in full or as a count): its bells both ways, the
// chip on one line and on two at its least (domain/chipFit). Read in a ResizeObserver, never in a
// frame listener. Also the chip's fixed part (all but its name), so CSS keeps room for its note
// mark whatever else gives way (--chip-fixed).
import type { ChipSizes } from '../../domain/chipFit.ts'

let ctx: CanvasRenderingContext2D | null | undefined
/** A text's width in an element's font, px (its laid-out box may be wrapped or cut). */
function textWidth(el: HTMLElement): number {
  if (ctx === undefined) ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return el.offsetWidth
  ctx.font = getComputedStyle(el).font
  return ctx.measureText(el.textContent ?? '').width
}

const inFlow = (el: Element): boolean => {
  const cs = getComputedStyle(el)
  return cs.position !== 'absolute' && cs.position !== 'fixed' && cs.display !== 'none'
}
const kids = (el: Element | null): Element[] => (el ? [...el.children].filter(inFlow) : [])
const px = (v: string) => parseFloat(v) || 0

/** A flex row's width with these children's widths: its padding and border, the children, the gaps. */
function row(el: HTMLElement, widths: number[]): number {
  const cs = getComputedStyle(el)
  const edges = px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.borderLeftWidth) + px(cs.borderRightWidth)
  return edges + widths.reduce((a, w) => a + w, 0) + px(cs.columnGap) * Math.max(0, widths.length - 1)
}

/** An element's natural width: what overflows it (cut text) counted. */
function natural(el: Element): number {
  // An icon: its box (no offsetWidth on SVG).
  if (!(el instanceof HTMLElement)) return el.getBoundingClientRect().width
  const w = Math.max(el.offsetWidth, el.scrollWidth)
  if (el.classList.contains('chip__name')) {
    const max = px(getComputedStyle(el).maxWidth)
    const text = textWidth(el)
    return max > 0 ? Math.min(text, max) : text
  }
  // Focused: the time over how far from Now, one as wide as the wider.
  if (el.classList.contains('chip__when')) return Math.max(0, ...kids(el).map(natural))
  return w
}

/** A folded bell (timeline.css .chip-bell--offset): its padding, its bell and the gap before its offsets, px. */
const OFFSET_BELL = 4 + 6 + 15 + 3
/** A bell with a count ("2🔔", .chip-bell): its padding and bell, the gap, a digit; at least its circle, px. */
const COUNT_BELL = { edges: 4 + 4 + 15, gap: 1, digit: 7, min: 26 }
/** What a chip's second line holds (its time and how far from Now): the rest stay on the first. */
const TIME_PARTS = ['chip__time', 'chip__when', 'chip__plan', 'chip__sun-place', 'chip__rel', 'chip__line2']

export interface ChipMeasure extends ChipSizes {
  /** The chip's own part but its name (padding, its todo box, its note mark…), px. */
  fixed: number
}

export function measureChipSizes(group: HTMLElement, chip: HTMLElement): ChipMeasure | null {
  const main = chip.querySelector<HTMLElement>(':scope > .chip__main')
  const line2 = chip.querySelector<HTMLElement>(':scope > .chip__line2')
  if (!main) return null
  // The bells, in full and as a count, whichever way they read now.
  const parts = kids(group)
  let full = 0
  let compact = 0
  for (const b of parts) {
    if (b === chip || !(b instanceof HTMLElement)) continue
    const offsets = b.querySelector<HTMLElement>('.chip-bell__offset')
    if (!offsets) { full += b.offsetWidth; compact += b.offsetWidth; continue }
    const n = Number(b.dataset.count) || 1
    full += OFFSET_BELL + textWidth(offsets)
    compact += Math.max(COUNT_BELL.min, COUNT_BELL.edges + (n > 1 ? COUNT_BELL.gap + COUNT_BELL.digit * String(n).length : 0))
  }
  const gaps = px(getComputedStyle(group).columnGap) * Math.max(0, parts.length - 1)
  // The chip: on one line; on two at its least (a little of its name over its time).
  const others = kids(chip).filter(k => k !== main && k !== line2).map(natural)
  const all = [...kids(main), ...kids(line2)]
  const isTime = (k: Element) => TIME_PARTS.some(c => k.classList.contains(c))
  const one = row(chip, [...others, row(main, all.map(natural))])
  const least = (k: Element) => {
    const w = natural(k)
    return k.classList.contains('chip__name') ? Math.min(w, 2 * px(getComputedStyle(k).fontSize)) : w
  }
  const line1 = row(chip, [...others, row(main, all.filter(k => !isTime(k)).map(least))])
  const time = row(chip, [row(main, all.filter(k => isTime(k) && !k.classList.contains('chip__rel')).map(natural))])
  const fixed = row(chip, [...others, 0]) + row(main, [])
  return {
    bellsFull: Math.ceil(full + gaps),
    bellsCompact: Math.ceil(compact + gaps),
    one: Math.ceil(one),
    two: Math.ceil(Math.max(line1, time)),
    fixed: Math.ceil(fixed),
  }
}
