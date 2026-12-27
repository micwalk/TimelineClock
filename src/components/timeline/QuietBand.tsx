// The quiet hours of the repeat whose occurrence is selected or being moved (docs/prd_reminders.md
// §2.3): shaded stretches behind everything, so one that waits for morning shows why. Laid out like
// the sky: elements only change size with the zoom, a pan moves them.
import { useMemo, useRef } from 'react'
import { useFrameListener, useFrameValueWhile } from '../../engine/hooks.ts'
import type { Frame } from '../../engine/viewportEngine.ts'
import type { QuietHours } from '../../domain/series.ts'
import { isMinutesRepeat, quietWindows, seriesZone } from '../../domain/series.ts'
import { DAY } from '../../domain/time.ts'
import { formatClockCompact } from '../../domain/format.ts'
import { useEntities } from '../../store/entities.ts'
import { useView } from '../../store/view.ts'
import { REPEAT_UI } from '../../config/labels.ts'
import { translateMain } from './axisPlace.ts'

/** Zoomed out past this they are stripes too thin to read: not drawn. */
const MAX_WIDTH = 10 * DAY

export function QuietBand() {
  const id = useView(s => s.moveMode?.instantId ?? s.currentSelectedInstantId ?? (s.viewFocusMode === 'instant' ? s.focusedInstantId : null))
  const seriesId = useEntities(s => (id ? s.instants.find(i => i.id === id)?.seriesId : undefined))
  const series = useEntities(s => (seriesId ? s.groups?.find(g => g.id === seriesId) : undefined))
  const quiet = series && isMinutesRepeat(series.repeat) ? series.repeat.quiet : undefined
  if (!quiet?.length) return null
  return <Windows quiet={quiet} zone={seriesZone(series!)} />
}

function Windows({ quiet, zone }: { quiet: QuietHours[]; zone?: string }) {
  // The day on screen, counted so that a pan within it makes nothing again.
  const day = useFrameValueWhile<number | null>(true, f => (f.end - f.start > MAX_WIDTH ? null : Math.floor(f.start / DAY)), null)
  const days = useFrameValueWhile(true, f => Math.min(12, Math.ceil((f.end - f.start) / DAY)), 1)
  const list = useMemo(() => (day === null ? [] : quietWindows(quiet, day * DAY - DAY, (day + days + 2) * DAY, zone)), [quiet, zone, day, days])
  return <div className="tl-quiet" aria-hidden>{list.map(w => <Band key={w.start} start={w.start} end={w.end} />)}</div>
}

function Band({ start, end }: { start: number; end: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef({ size: -1, orientation: '' as Frame['orientation'] | '' })
  useFrameListener(f => {
    const el = ref.current
    if (!el) return
    const a = f.pos(start)
    const b = f.pos(end)
    el.style.transform = translateMain(f.orientation, Math.min(a, b))
    const size = Math.abs(b - a)
    if (Math.abs(size - last.current.size) > 0.01 || last.current.orientation !== f.orientation) {
      last.current = { size, orientation: f.orientation }
      el.style.width = f.orientation === 'horizontal' ? `${size}px` : '100%'
      el.style.height = f.orientation === 'horizontal' ? '100%' : `${size}px`
    }
  })
  return <div ref={ref} className="tl-quiet__band"><span className="tl-quiet__label">{REPEAT_UI.quietBand(formatClockCompact(start, false), formatClockCompact(end, false))}</span></div>
}
