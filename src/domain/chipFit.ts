// How a selected or focused chip (vertical, with a note: its width kept to the room left on
// screen) fits (owner 2026-12-11): on one line; else on two (its name, then its time and how far
// from Now); else its folded bells give up their offsets for a count ("2🔔"), centred. A plain
// chip with a note can't take two lines: it goes straight to compact bells. A step back to a
// roomier way needs HYSTERESIS_PX to spare, so a time growing a digit doesn't flip it back and forth.

/** Room a roomier way must leave to spare before a chip goes back to it, px. */
export const HYSTERESIS_PX = 8

/** What the group takes, px: its bells (with the gaps between the group's parts), and the chip. */
export interface ChipSizes {
  /** The bells as they read in full ("🔔1m, 15m"), and the gaps. */
  bellsFull: number
  /** The bells as a count and a bell each, and the gaps. */
  bellsCompact: number
  /** The chip on one line. */
  one: number
  /** The chip on two lines, at its least (a little of its name; its time). */
  two: number
}

export interface ChipFitWay { twoLine: boolean; compactBells: boolean }

export const ONE_LINE: ChipFitWay = { twoLine: false, compactBells: false }

/** How the chip fits `room`, given how it fit before (`prev`); `canTwo`: two lines allowed (selected or focused). */
export function chipFit(prev: ChipFitWay, s: ChipSizes | null, room: number, canTwo: boolean): ChipFitWay {
  if (!s || !(s.one > 0) || !Number.isFinite(room)) return ONE_LINE
  const rank = (w: ChipFitWay) => (w.compactBells ? 2 : 0) + (w.twoLine ? 1 : 0)
  // A way roomier than the last one used needs room to spare.
  const fits = (need: number, way: ChipFitWay) => need <= room - (rank(way) < rank(prev) ? HYSTERESIS_PX : 0)
  const ways: [ChipFitWay, number][] = [
    [ONE_LINE, s.bellsFull + s.one],
    ...(canTwo ? [[{ twoLine: true, compactBells: false }, s.bellsFull + s.two] as [ChipFitWay, number]] : []),
    [{ twoLine: false, compactBells: true }, s.bellsCompact + s.one],
  ]
  for (const [way, need] of ways) if (fits(need, way)) return way
  return { twoLine: canTwo, compactBells: true }
}
