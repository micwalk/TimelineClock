// A box that opens out of a smaller one (the habit picker out of its strip of recent emoji): the
// first frame shows only the part of the box the small one covered, its top-left on the small
// one's, and it grows to its whole self where it is. Clipped, not scaled, so its text never
// stretches. Pure: the caller measures both boxes and plays the frames (Web Animations).

export interface Box { left: number; top: number; width: number; height: number }

export interface GrowFrame { transform: string; clipPath: string }

/** How far past its edges the last frame's clip reaches, px, so the box's glow isn't cut. */
export const GROW_GLOW_PX = 40

const round = (n: number) => Math.round(n * 10) / 10 + 0
const px = (n: number) => `${round(Math.max(0, n))}px`

/**
 * The first and last frames growing `to` out of `from` (both as the screen has them), the first
 * with `fromRadius` corners. Null when there is nothing to grow (`to` no bigger than `from`, or
 * either box empty).
 */
export function growFrames(from: Box, to: Box, fromRadius: number): [GrowFrame, GrowFrame] | null {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) return null
  if (to.width <= from.width && to.height <= from.height) return null
  const dx = from.left - to.left
  const dy = from.top - to.top
  const right = to.width - Math.min(from.width, to.width)
  const bottom = to.height - Math.min(from.height, to.height)
  return [
    { transform: `translate(${round(dx)}px, ${round(dy)}px)`, clipPath: `inset(0px ${px(right)} ${px(bottom)} 0px round ${px(fromRadius)})` },
    { transform: 'translate(0px, 0px)', clipPath: `inset(-${GROW_GLOW_PX}px -${GROW_GLOW_PX}px -${GROW_GLOW_PX}px -${GROW_GLOW_PX}px round 0px)` },
  ]
}
