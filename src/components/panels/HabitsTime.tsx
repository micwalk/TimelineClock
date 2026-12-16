// The Habits tab's Time overview: every habit's time spent (the spans its entries start, a todo's
// time worked) by Day | Week | Month, stacked in one bar a period, scrolling back as a habit's own
// charts do. A tap on a period reads it out in the key under the chart (each habit's time and
// share); a double tap shows it on the timeline; a habit in the key opens its page.
import { useMemo, useState } from 'react'
import { ArrowLeftIcon, ClockIcon } from '@heroicons/react/20/solid'
import { HABIT_UI } from '../../config/labels.ts'
import type { HabitPeriod } from '../../domain/habits.ts'
import { HABIT_RANGES, maxChartBack } from '../../domain/habits.ts'
import type { StackBucket } from '../../domain/habitTags.ts'
import { spentStacks, stackSlots } from '../../domain/habitTags.ts'
import { formatDurationShort } from '../../domain/format.ts'
import { ui } from '../../store/ui.ts'
import type { Habit } from '../../hooks/useHabits.ts'
import { useMinuteNow } from '../../hooks/useHabits.ts'
import { useChartPan } from '../../hooks/useChartPan.ts'
import { useEased } from '../../hooks/useEased.ts'
import { ChartColumns } from './ChartColumns.tsx'
import type { Win } from './habitChart.ts'
import { H, PAD, PLOT_SHARE, W, barPath, bucketLabel, columns, readIndex, shownRange } from './habitChart.ts'

const PERIODS: HabitPeriod[] = ['day', 'week', 'month']
/** The gap between a bar's segments (SVG units: about 2px), the surface showing through. */
const SEG_GAP = 1.5

/** A habit's colour in the stack: its slot's series token, the rest Other's. */
const colourOf = (slot: number | 'other' | undefined) => (slot === undefined || slot === 'other' ? 'var(--c-series-other)' : `var(--c-series-${slot + 1})`)

/** `habits`: the tab's habits (not archived), in its order: the stack's order, first at the bottom. */
export function HabitsTime({ habits }: { habits: Habit[] }) {
  const now = useMinuteNow()
  const [period, setPeriod] = useState<HabitPeriod>('week')
  const [back, setBack] = useState(0)
  const timed = useMemo(() => habits.filter(h => h.durations), [habits])
  const slots = useMemo(() => stackSlots(timed.map(h => h.tag)), [timed])
  const series = useMemo(() => timed.map(h => ({ tag: h.tag.id, actuals: h.actuals })), [timed])
  const n = HABIT_RANGES[period]
  const earliest = useMemo(() => Math.min(...timed.flatMap(h => h.actuals.filter(a => a.durationMs !== undefined).map(a => a.ts))), [timed])
  const maxBack = maxChartBack(Number.isFinite(earliest) ? earliest : undefined, now, period, n)
  const ext = useMemo(() => spentStacks(series, period, now, 3 * n, { back: back - n }), [series, period, now, n, back])
  const pan = useChartPan({ back, maxBack, columns: n, plotShare: PLOT_SHARE, onBack: setBack })
  const win: Win = { first: n, n, shift: pan.shift, back }
  return (
    <div className="habit-page habit-time" role="tabpanel">
      <div className="habit-page__head">
        <button type="button" className="habit-page__back" aria-label={HABIT_UI.back} onClick={() => ui.openHabit(null)}><ArrowLeftIcon aria-hidden /></button>
        <ClockIcon className="habit-time__icon" aria-hidden />
        <span className="habit-time__title">
          <b>{HABIT_UI.timeAllTitle}</b>
          <span>{HABIT_UI.timeAllSub}</span>
        </span>
      </div>
      {timed.length === 0 ? <p className="list-empty">{HABIT_UI.timeNone}</p> : (
        <>
          <div className="habit-page__period">
            <div className="habit-seg" role="radiogroup" aria-label="Period">
              {PERIODS.map(p => (
                <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? 'is-on' : ''} onClick={() => { setPeriod(p); setBack(0) }}>{HABIT_UI.periods[p]}</button>
              ))}
            </div>
            {back > 0 && <button type="button" className="habit-chart__latest" onClick={() => pan.goTo(0)}>{HABIT_UI.latest}</button>}
          </div>
          <StackChart buckets={ext} win={win} period={period} timed={timed} slots={slots} pan={pan.bind} />
        </>
      )}
    </div>
  )
}

/** The stacked bars and, under them, the key: the period read out, habit by habit. */
function StackChart({ buckets: bs, win, period, timed, slots, pan }: {
  buckets: StackBucket[]; win: Win; period: HabitPeriod; timed: Habit[]; slots: Map<string, number | 'other'>; pan: ReturnType<typeof useChartPan>['bind']
}) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 14
  const { step, cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const vis = shownRange(win)
  const max = useEased(Math.max(60_000, ...vis.map(i => bs[i].totalMs)))
  const y = (ms: number) => PAD.t + plotH - (ms / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = readIndex(bs, win, hit, win.first + win.n - 1)
  const b = bs[shown]
  // The average a period over those in view (from the first with any), the one still going left out while it is the latest.
  const done = (win.back === 0 ? vis.slice(0, -1) : vis).map(i => bs[i].totalMs)
  const firstWith = done.findIndex(ms => ms > 0)
  const avg = firstWith < 0 ? 0 : done.slice(firstWith).reduce((a, c) => a + c, 0) / (done.length - firstWith)
  const other = timed.filter(h => slots.get(h.tag.id) === 'other').map(h => h.tag.id)
  /** A bar's segments, bottom up: each habit with its own colour in the tab's order, Other's together on top. */
  const segments = (x: StackBucket) => {
    const own = x.parts.filter(p => p.ms > 0 && slots.get(p.tag) !== 'other').map(p => ({ key: p.tag, ms: p.ms, fill: colourOf(slots.get(p.tag)) }))
    const rest = x.parts.filter(p => other.includes(p.tag)).reduce((a, p) => a + p.ms, 0)
    return rest > 0 ? [...own, { key: 'other', ms: rest, fill: colourOf('other') }] : own
  }
  return (
    <>
      <div className="habit-chart-pan" {...pan} tabIndex={0} aria-label={HABIT_UI.chartScroll}>
        <figure className="habit-chart habit-chart--stack">
          <figcaption className="habit-chart__read">
            <b>{bucketLabel(b, period)}</b> {b.totalMs ? formatDurationShort(b.totalMs) : '—'}
            {avg > 0 && <span className="habit-chart__key"><i className="is-avg-line" /> avg a {period} {formatDurationShort(avg)}</span>}
          </figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img"
            aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: ${formatDurationShort(bs[i].totalMs)}`).join(', ')}>
            <line x1={left} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
            <line x1={left} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
            <text x={left - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{formatDurationShort(max)}</text>
            <text x={left - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
            {avg > 0 && <line x1={left} x2={W - PAD.r} y1={y(avg)} y2={y(avg)} className="habit-chart__avg" />}
            <ChartColumns bs={bs} win={win} period={period} left={left} onHit={setHit}>
              {bs.map((x, i) => {
                const segs = segments(x)
                let base = 0
                return (
                  <g key={x.start} className={`habit-stack${i === shown ? ' is-hit' : ''}`}>
                    {segs.map((sg, k) => {
                      const y0 = y(base)
                      base += sg.ms
                      const y1 = y(base)
                      // A surface gap under each segment but the first; the top one rounded, the rest square.
                      const h = Math.max(0, y0 - y1 - (k > 0 ? SEG_GAP : 0))
                      return k === segs.length - 1
                        ? <path key={sg.key} d={barPath(cx(i) - bw / 2, y1, bw, h)} fill={sg.fill} className="habit-stack__seg" />
                        : <rect key={sg.key} x={cx(i) - bw / 2} y={y1} width={bw} height={h} fill={sg.fill} className="habit-stack__seg" />
                    })}
                  </g>
                )
              })}
            </ChartColumns>
          </svg>
        </figure>
      </div>
      <StackKey bucket={b} label={bucketLabel(b, period)} timed={timed} slots={slots} />
    </>
  )
}

/** The key, as the period read out: each habit's colour, emoji, name, time and share; a tap opens its page. */
function StackKey({ bucket: b, label, timed, slots }: { bucket: StackBucket; label: string; timed: Habit[]; slots: Map<string, number | 'other'> }) {
  const byTag = new Map(b.parts.map(p => [p.tag, p]))
  return (
    <div className="habit-stack-key" role="table" aria-label={`${HABIT_UI.timeAllTitle}: ${label}`}>
      {timed.map(h => {
        const p = byTag.get(h.tag.id)
        const ms = p?.ms ?? 0
        const slot = slots.get(h.tag.id)
        return (
          <button key={h.tag.id} type="button" role="row" className={`habit-stack-key__row${ms ? '' : ' is-none'}`} onClick={() => ui.openHabit(h.tag.id)}>
            <i className="habit-stack-key__swatch" style={{ background: colourOf(slot) }} aria-hidden />
            <span className="habit-stack-key__emoji" aria-hidden>{h.tag.id}</span>
            <span className="habit-stack-key__name" role="cell">{h.tag.name}{slot === 'other' && <small> · {HABIT_UI.timeOther}</small>}</span>
            <span className="habit-stack-key__ms" role="cell">{ms ? formatDurationShort(ms) : '—'}{p && p.sessions > 1 ? <small> · {p.sessions}×</small> : null}</span>
            <span className="habit-stack-key__share" role="cell">{ms && b.totalMs ? `${Math.round((100 * ms) / b.totalMs)}%` : ''}</span>
          </button>
        )
      })}
      <div className="habit-stack-key__row is-total" role="row">
        <i className="habit-stack-key__swatch" aria-hidden />
        <span className="habit-stack-key__emoji" aria-hidden />
        <span className="habit-stack-key__name" role="cell">{HABIT_UI.timeTotal}</span>
        <span className="habit-stack-key__ms" role="cell">{b.totalMs ? formatDurationShort(b.totalMs) : '—'}</span>
        <span className="habit-stack-key__share" role="cell" />
      </div>
    </div>
  )
}
