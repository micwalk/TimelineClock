// Where a drawn shape sits in its picture (an emoji's ink: components/common/EmojiInk).

/** Alpha below this is a soft shadow or an anti-aliased edge, not the shape. */
const SOLID = 48

/** The middle of what is drawn in RGBA pixels, px from the top left; null with nothing drawn. */
export function inkCenter(rgba: ArrayLike<number>, width: number, height: number): { x: number; y: number } | null {
  let x0 = width, x1 = -1, y0 = height, y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] < SOLID) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 < 0 ? null : { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 }
}
