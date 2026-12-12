// A saved span's reading, the same on its label box (vertical) and its chip (both orientations):
// its name, then while it contains Now the time left (big, in the lane's colour) and its length
// small ("/3m"), otherwise its length, as precise as the zoom allows. A span read as a percent
// (#27, `percent`) says how much is left ("62% left") with its length small beside it.
import type { ReactNode } from 'react'
import { LiveText } from '../../engine/LiveText.tsx'
import { truncateText } from '../../domain/format.ts'
import type { TimeRef } from '../../domain/spans.ts'
import { spanPercentTicks, spanPercentTotal, spanPercentValue, spanReadingTicks, spanReadingTotal, spanReadingValue } from '../../domain/spans.ts'

export function SpanReading({ name, implied, nameMax = 14, a, b, nameSlot, onValueDoubleClick, percent }: {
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
  /** Read as the percent left (SpanRecord.reading 'percent'). */
  percent?: boolean
}) {
  const shown = truncateText(name, nameMax)
  return (
    <>
      {nameSlot ?? (name && <span className={`span-read__name${implied ? ' is-implied' : ''}`} title={shown !== name ? name : undefined}>{shown}</span>)}
      <span
        className="span-read__time"
        onDoubleClick={onValueDoubleClick && (e => { e.stopPropagation(); onValueDoubleClick() })}
      >
        {percent ? (
          <>
            <LiveText className="span-read__value mono" compute={(f, ctx) => { if (spanPercentTicks(a, b, f)) ctx.fast(); return spanPercentValue(a, b, f) }} />
            <LiveText className="span-read__total mono" compute={f => spanPercentTotal(a, b, f)} />
          </>
        ) : (
          <>
            <LiveText className="span-read__value mono" compute={(f, ctx) => { if (spanReadingTicks(a, b, f)) ctx.fast(); return spanReadingValue(a, b, f) }} />
            <LiveText className="span-read__total mono" compute={f => spanReadingTotal(a, b, f)} />
          </>
        )}
      </span>
    </>
  )
}
