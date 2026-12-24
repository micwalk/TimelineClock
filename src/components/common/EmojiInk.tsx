// An emoji centered by what is drawn of it, for one inside a ring. As text, where it lands depends
// on the phone's fonts (their baseline, the emoji's side bearings, whole-pixel rounding), up to a
// pixel off; so it is drawn once, its ink measured, and shown as a picture with the ink in the middle.
import { inkCenter } from '../../domain/ink.ts'

/** Drawn at this size (sharp at 16px on any phone), in a square with room around it. */
const FONT_PX = 80
const SQUARE = 160
/** The picture's side, in the emoji's font size (its CSS width: .emoji-ink). */
const SIDE_EM = 1.25

const pictures = new Map<string, string | null>()

function draw(emoji: string): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SQUARE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.font = `${FONT_PX}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-ui') || 'sans-serif'}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(emoji, SQUARE / 2, SQUARE / 2)
  const c = inkCenter(ctx.getImageData(0, 0, SQUARE, SQUARE).data, SQUARE, SQUARE)
  if (!c) return null
  const side = FONT_PX * SIDE_EM
  const out = document.createElement('canvas')
  out.width = out.height = side
  out.getContext('2d')?.drawImage(canvas, side / 2 - c.x, side / 2 - c.y)
  return out.toDataURL()
}

/** The emoji, its shape in the middle of its box; as text where nothing can be drawn. */
export function EmojiInk({ emoji }: { emoji: string }) {
  let src = pictures.get(emoji)
  if (src === undefined) pictures.set(emoji, (src = draw(emoji)))
  return src ? <img className="emoji-ink" src={src} alt={emoji} draggable={false} /> : emoji
}
