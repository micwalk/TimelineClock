// A saved span's reading, the same on its label box (vertical) and its chip (both orientations):
// its name, then while it contains Now the time remaining or elapsed (big, in the lane's colour)
// with its length small ("/3m"), otherwise its length, as precise as the zoom allows. Or the
// percent of it, remaining or elapsed (#27). Which of the two reads as on a CDJ (owner
// 2026-12-23): a small REMAIN lamp lit beside the digits, elapsed plain; and a tap on the time of
// a selected span flips it (`onFlip`). `units` 'weeks' counts long lengths in weeks.
import { useRef, type MouseEvent, type ReactNode } from 'react'
import { SPAN_NAMES } from '../../config/labels.ts'
import { LiveText } from '../../engine/LiveText.tsx'
import { engine } from '../../engine/viewportEngine.ts'
import { truncateText } from '../../domain/format.ts'
import type { LengthUnits } from '../../domain/format.ts'
import type { SpanReadingKind } from '../../domain/entities.ts'
import { readingUnit, timeMode } from '../../domain/spanReading.ts'
import type { TimeRef } from '../../domain/spans.ts'
import { spanElapsedTicks, spanElapsedValue, spanPercentTicks, spanPercentTotal, spanPercentValue, spanReadingTicks, spanReadingTotal, spanReadingValue, spanRuns } from '../../domain/spans.ts'
import { tapCount } from '../../hooks/touchDoubleClick.ts'

type Frame = Parameters<typeof spanReadingValue>[2]

/** Each reading: what it says, and when it wants every frame. */
const READINGS = {
  length: { value: spanReadingValue, ticks: spanReadingTicks },
  elapsed: { value: spanElapsedValue, ticks: spanElapsedTicks },
  percent: { value: (a: TimeRef, b: TimeRef, f: Frame) => spanPercentValue(a, b, f, 'remain'), ticks: spanPercentTicks },
  percentElapsed: { value: (a: TimeRef, b: TimeRef, f: Frame) => spanPercentValue(a, b, f, 'elapsed'), ticks: spanPercentTicks },
} as const

export function SpanReading({ name, implied, nameMax = 14, a, b, nameSlot, onValueDoubleClick, onFlip, reading = 'length', units }: {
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
  /** A tap on the time: the other time mode (remaining or elapsed), while the two read apart. */
  onFlip?: () => void
  /** What it says while it contains Now (SpanRecord.reading). */
  reading?: SpanReadingKind
  /** Long lengths in weeks (SpanRecord.units). */
  units?: LengthUnits
}) {
  const shown = truncateText(name, nameMax)
  const say = READINGS[reading]
  const percent = readingUnit(reading) === 'percent'
  const mode = timeMode(reading)
  // At once on the first tap; a double tap (focus, or type the length) takes its first one back.
  const flipped = useRef(false)
  const onClick = onFlip && ((e: MouseEvent) => {
    const first = tapCount(e.nativeEvent) <= 1
    if (first ? !percent && !spanRuns(a, b, engine.getFrame()) : !flipped.current) return
    flipped.current = first
    onFlip()
  })
  return (
    <>
      {nameSlot ?? (name && <span className={`span-read__name${implied ? ' is-implied' : ''}`} title={shown !== name ? name : undefined}>{shown}</span>)}
      <span
        className={`span-read__time${onFlip ? ' is-flip' : ''}`}
        title={onFlip && SPAN_NAMES.flipHint[mode]}
        onClick={onClick}
        onDoubleClick={onValueDoubleClick && (e => { e.stopPropagation(); onValueDoubleClick() })}
      >
        <LiveText className="span-read__value mono" compute={(f, ctx) => { if (say.ticks(a, b, f)) ctx.fast(); return say.value(a, b, f, units) }} />
        <span className="span-read__side">
          {mode === 'remain' && <LiveText className="span-read__lamp" compute={f => (percent || spanRuns(a, b, f) ? SPAN_NAMES.remain : '')} />}
          <LiveText className="span-read__total mono" compute={f => (percent ? spanPercentTotal : spanReadingTotal)(a, b, f, units)} />
        </span>
      </span>
    </>
  )
}
