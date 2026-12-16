// The scrolling part of a Habits tab chart (a habit's page, the Time overview): what it draws,
// clipped to its columns, a hit target per column and the period labels riding with them.
import { useId } from 'react'
import type { ReactNode } from 'react'
import { HABIT_UI } from '../../config/labels.ts'
import type { HabitPeriod } from '../../domain/habits.ts'
import * as act from '../../store/actions.ts'
import type { Period, Win } from './habitChart.ts'
import { H, LABEL_FADE, PAD, W, bucketLabel, columns } from './habitChart.ts'

/**
 * The scrolling part of a chart: what `children` draws, clipped to its columns,
 * a hit target per column (a tap reads it out, a double tap shows it on the timeline) and the period
 * labels, which ride with their columns: every few periods, counted back from the latest.
 */
export function ChartColumns({ bs, win, period, left, onHit, children }: { bs: readonly Period[]; win: Win; period: HabitPeriod; left: number; onHit: (start: number) => void; children: ReactNode }) {
  const clip = useId()
  const { step, x0, cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const every = Math.ceil(win.n / 3)
  // Periods behind the latest, so labels stay on the same periods as they scroll.
  const behind = (i: number) => win.first + win.n - 1 + win.back - i
  const near = (i: number) => x0(i) > left - 2 * step && x0(i) < W
  return (
    <>
      <clipPath id={clip}><rect x={left} y={0} width={W - left - PAD.r} height={H} /></clipPath>
      <g clipPath={`url(#${clip})`}>
        {children}
        {bs.map((b, i) => near(i) && (
          <rect key={b.start} x={x0(i)} y={PAD.t} width={step} height={plotH} className="habit-chart__hit"
            onClick={() => onHit(b.start)} onMouseEnter={() => onHit(b.start)} onDoubleClick={() => act.showPeriod(b.start, b.end)}>
            <title>{HABIT_UI.showPeriod(bucketLabel(b, period))}</title>
          </rect>
        ))}
      </g>
      {/* Not clipped (half a label reads as nothing): one riding off either edge fades out instead. */}
      {bs.map((b, i) => near(i) && behind(i) >= 0 && behind(i) % every === 0 && (
        <text key={`t${b.start}`} x={cx(i)} y={H - 4} className="habit-chart__tick" textAnchor="middle"
          opacity={Math.max(0, Math.min(1, (cx(i) - left) / LABEL_FADE, (W - PAD.r + step / 2 - cx(i)) / LABEL_FADE))}>{bucketLabel(b, period)}</text>
      ))}
    </>
  )
}
