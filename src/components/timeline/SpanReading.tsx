// A saved span's reading, the same on its label box (vertical) and its chip (both orientations):
// its name, then while it contains Now the time left (big, in the lane's colour) and its length
// small ("/3m"), otherwise its length, as precise as the zoom allows. A span read as a percent
// (#27, `reading`) says how much is left ("62% left") with its length small beside it; one read as
// the time gone by says "12w 3d in" while it contains Now. `units` 'weeks' counts long lengths in weeks.
import type { ReactNode } from 'react'
import { LiveText } from '../../engine/LiveText.tsx'
import { truncateText } from '../../domain/format.ts'
import type { LengthUnits } from '../../domain/format.ts'
import type { SpanReadingKind } from '../../domain/entities.ts'
import type { TimeRef } from '../../domain/spans.ts'
import { spanElapsedTicks, spanElapsedValue, spanPercentTicks, spanPercentTotal, spanPercentValue, spanReadingTicks, spanReadingTotal, spanReadingValue } from '../../domain/spans.ts'

/** Each reading: what it says, the whole length small beside it, and when it wants every frame. */
const READINGS = {
  length: { value: spanReadingValue, total: spanReadingTotal, ticks: spanReadingTicks },
  elapsed: { value: spanElapsedValue, total: spanReadingTotal, ticks: spanElapsedTicks },
  percent: { value: spanPercentValue, total: spanPercentTotal, ticks: spanPercentTicks },
} as const

export function SpanReading({ name, implied, nameMax = 14, a, b, nameSlot, onValueDoubleClick, reading = 'length', units }: {
  /** The span's name ('' for none). */
  name: string
  /** The name is its start's, borrowed while that chip is off screen (useSpanLabel): in italics. */
  implied?: boolean
  /** Truncate the name to this many characters (the same on label boxes and chips). */
  nameMax?: number
  a: TimeRef
  b: TimeRef
  /** Replaces the name (the rename box). */
  nameSlot?: ReactNode
  /** Double-tap on the time: type the length instead. */
  onValueDoubleClick?: () => void
  /** What it says while it contains Now (SpanRecord.reading). */
  reading?: SpanReadingKind
  /** Long lengths in weeks (SpanRecord.units). */
  units?: LengthUnits
}) {
  const shown = truncateText(name, nameMax)
  const say = READINGS[reading]
  return (
    <>
      {nameSlot ?? (name && <span className={`span-read__name${implied ? ' is-implied' : ''}`} title={shown !== name ? name : undefined}>{shown}</span>)}
      <span
        className="span-read__time"
        onDoubleClick={onValueDoubleClick && (e => { e.stopPropagation(); onValueDoubleClick() })}
      >
        <LiveText className="span-read__value mono" compute={(f, ctx) => { if (say.ticks(a, b, f)) ctx.fast(); return say.value(a, b, f, units) }} />
        <LiveText className="span-read__total mono" compute={f => say.total(a, b, f, units)} />
      </span>
    </>
  )
}
