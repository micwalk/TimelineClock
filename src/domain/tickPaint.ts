// Where an axis tick's line and label are drawn (components/timeline/TickLayer paints them on
// a canvas): the same boxes the tick elements had, in px, with `along` the tick's place on the
// time axis and `axis` the axis' place across it. Pure.

/** A label's pill: the gap from its line's end, its padding and corner radius, px. */
export const TICK_LABEL = { gap: 7, padX: 4, padY: 2, radius: 5 } as const

export interface Box { x: number; y: number; w: number; h: number }

type Orientation = 'horizontal' | 'vertical'

/** The line: 1px wide, `halfHeight` each way across the axis. */
export function tickLineBox(orientation: Orientation, along: number, axis: number, halfHeight: number): Box {
  return orientation === 'horizontal'
    ? { x: along - 0.5, y: axis - halfHeight, w: 1, h: halfHeight * 2 }
    : { x: axis - halfHeight, y: along - 0.5, w: halfHeight * 2, h: 1 }
}

/**
 * The label's pill: above the line's end, centered on it (horizontal); left of it, its right edge
 * `gap` from the line, centered on it (vertical). The text fills it, one line of `fontSize`.
 */
export function tickLabelBox(orientation: Orientation, along: number, axis: number, halfHeight: number, textWidth: number, fontSize: number): Box {
  const w = textWidth + TICK_LABEL.padX * 2
  const h = fontSize + TICK_LABEL.padY * 2
  const off = halfHeight + TICK_LABEL.gap
  return orientation === 'horizontal'
    ? { x: along - w / 2, y: axis - off - h, w, h }
    : { x: axis - off - w, y: along - h / 2, w, h }
}

/** The gap between a tick's label and its second label (#9), px. */
export const ZONE_LABEL_GAP = 4

/**
 * A second label's pill (#9: another zone's time, or the distance to Now), on the side of the
 * tick's own label away from the axis: above it (horizontal), left of it (vertical). The same
 * size as the label; `textWidth` is its own text's.
 */
export function zoneLabelBox(orientation: Orientation, label: Box, along: number, textWidth: number): Box {
  const w = textWidth + TICK_LABEL.padX * 2
  return orientation === 'horizontal'
    ? { x: along - w / 2, y: label.y - ZONE_LABEL_GAP - label.h, w, h: label.h }
    : { x: label.x - ZONE_LABEL_GAP - w, y: label.y, w, h: label.h }
}

/** In vertical, where second labels must start: clear of the context header's spine at the left edge, px. */
export const ZONE_LABEL_MIN_X = 26

/**
 * A second label that doesn't fit beside a wide label (a day's date or a time with seconds, in
 * vertical): under the label, its right edge on the label's. Labeled ticks are far enough apart for it.
 */
export function zoneLabelBelow(label: Box, textWidth: number): Box {
  const w = textWidth + TICK_LABEL.padX * 2
  return { x: label.x + label.w - w, y: label.y + label.h + 2, w, h: label.h }
}
