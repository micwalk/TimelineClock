// The Habits tab's overview: every habit's time spent (the spans its entries start, a todo's time
// worked) or, in Count, how many entries it had (any habit, timed or not), by Day | Week | Month,
// stacked in one bar a period, scrolling back as a habit's own charts do. A tap on a period reads
// it out in the key under the chart (each habit's time or count and share); a double tap shows it
// on the timeline; a habit in the key opens its page.
import { Fragment, useMemo, useState } from 'react'
import { ArrowLeftIcon, ChartBarIcon, ClockIcon } from '@heroicons/react/20/solid'
import { HABIT_UI } from '../../config/labels.ts'
import type { HabitPeriod } from '../../domain/habits.ts'
import { HABIT_RANGES, maxChartBack } from '../../domain/habits.ts'
import { avgPerPeriod, recentEntries } from '../../domain/habitRecent.ts'
import type { StackBucket, StackMeasure } from '../../domain/habitTags.ts'
import { spentStacks, stackSlots } from '../../domain/habitTags.ts'
import { formatDurationShort } from '../../domain/format.ts'
import { useSettings } from '../../store/settings.ts'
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
/** The view last picked, this session (Time while any habit has timed spans, else Count). */
let lastMeasure: StackMeasure | undefined
const MEASURES: StackMeasure[] = ['time', 'count']

/** A count, or an average of them: whole, else one decimal. */
const countText = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))
const valueText = (measure: StackMeasure, v: number) => (measure === 'time' ? formatDurationShort(v) : countText(v))

const colourOf = (slot: number | 'other' | undefined) => (slot === undefined || slot === 'other' ? 'var(--c-series-other)' : `var(--c-series-${slot + 1})`)

/** `habits`: the tab's habits then its tags (none archived), in their order: the stack's order, first at the bottom. */
export function HabitsTime({ habits }: { habits: Habit[] }) {
  const now = useMinuteNow()
  const [period, setPeriod] = useState<HabitPeriod>('week')
  const [back, setBack] = useState(0)
  const timed = useMemo(() => habits.filter(h => h.durations), [habits])
  const [measure, setMeasureState] = useState<StackMeasure>(() => lastMeasure ?? (timed.length ? 'time' : 'count'))
  const setMeasure = (m: StackMeasure) => { lastMeasure = m; setMeasureState(m); setBack(0) }
  const shown = useMemo(() => (measure === 'time' ? timed : habits.filter(h => h.actuals.length > 0)), [measure, timed, habits])
  // Timed habits take their colours first, so each keeps its colour in both views.
  const slots = useMemo(() => stackSlots(habits.map(h => h.tag), new Set(timed.map(h => h.tag.id))), [habits, timed])
  const series = useMemo(() => shown.map(h => ({ tag: h.tag.id, actuals: h.actuals })), [shown])
  const n = HABIT_RANGES[period]
  const earliest = useMemo(() => Math.min(...shown.flatMap(h => h.actuals.filter(a => measure === 'count' || a.durationMs !== undefined).map(a => a.ts))), [shown, measure])
  const maxBack = maxChartBack(Number.isFinite(earliest) ? earliest : undefined, now, period, n)
  const ext = useMemo(() => spentStacks(series, period, now, 3 * n, { back: back - n, measure }), [series, period, now, n, back, measure])
  const pan = useChartPan({ back, maxBack, columns: n, plotShare: PLOT_SHARE, onBack: setBack })
  const win: Win = { first: n, n, shift: pan.shift, back }
  const Icon = measure === 'time' ? ClockIcon : ChartBarIcon
  return (
    <div className="habit-page habit-time" role="tabpanel">
      <div className="habit-page__head">
        <button type="button" className="habit-page__back" aria-label={HABIT_UI.back} onClick={() => ui.openHabit(null)}><ArrowLeftIcon aria-hidden /></button>
        <Icon className="habit-time__icon" aria-hidden />
        <span className="habit-time__title">
          <b>{HABIT_UI.timeAllTitle}</b>
          <span>{HABIT_UI.timeAllSub[measure]}</span>
        </span>
      </div>
      <div className="habit-page__period">
        <div className="habit-seg" role="radiogroup" aria-label="Show">
          {MEASURES.map(m => (
            <button key={m} type="button" role="radio" aria-checked={measure === m} className={measure === m ? 'is-on' : ''} onClick={() => setMeasure(m)}>{HABIT_UI.measures[m]}</button>
          ))}
        </div>
        {shown.length > 0 && (
          <div className="habit-seg" role="radiogroup" aria-label="Period">
            {PERIODS.map(p => (
              <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? 'is-on' : ''} onClick={() => { setPeriod(p); setBack(0) }}>{HABIT_UI.periods[p]}</button>
            ))}
          </div>
        )}
        {back > 0 && <button type="button" className="habit-chart__latest" onClick={() => pan.goTo(0)}>{HABIT_UI.latest}</button>}
      </div>
      {shown.length === 0
        ? <p className="list-empty">{measure === 'time' ? HABIT_UI.timeNone : HABIT_UI.empty}</p>
        : <StackChart buckets={ext} win={win} period={period} shown={shown} slots={slots} measure={measure} now={now} pan={pan.bind} />}
    </div>
  )
}

/** The stacked bars and, under them, the key: the period read out, habit by habit. */
function StackChart({ buckets: bs, win, period, shown: timed, slots, measure, now, pan }: {
  buckets: StackBucket[]; win: Win; period: HabitPeriod; shown: Habit[]; slots: Map<string, number | 'other'>; measure: StackMeasure; now: number; pan: ReturnType<typeof useChartPan>['bind']
}) {
  const val = (v: number) => valueText(measure, v)
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 14
  const { step, cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const vis = shownRange(win)
  const max = useEased(Math.max(measure === 'time' ? 60_000 : 4, ...vis.map(i => bs[i].total)))
  const y = (ms: number) => PAD.t + plotH - (ms / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const at = readIndex(bs, win, hit, win.first + win.n - 1)
  const b = bs[at]
  // The average a period over the whole ones in view, since the last long break in any of it (domain/habitRecent).
  const breakDays = useSettings(s => s.tunables.habitBreakDays)
  const since = useMemo(() => recentEntries(timed.flatMap(h => (measure === 'count' ? h.actuals : h.actuals.filter(a => a.durationMs !== undefined))).sort((a, c) => a.ts - c.ts), breakDays).since, [timed, measure, breakDays])
  const avg = avgPerPeriod(vis.map(i => bs[i].total), vis.map(i => bs[i]), now, since) ?? 0
  const other = timed.filter(h => slots.get(h.tag.id) === 'other').map(h => h.tag.id)
  /** A bar's segments, bottom up: each habit with its own colour in the tab's order, Other's together on top. */
  const segments = (x: StackBucket) => {
    const own = x.parts.filter(p => p.value > 0 && slots.get(p.tag) !== 'other').map(p => ({ key: p.tag, ms: p.value, fill: colourOf(slots.get(p.tag)) }))
    const rest = x.parts.filter(p => other.includes(p.tag)).reduce((a, p) => a + p.value, 0)
    return rest > 0 ? [...own, { key: 'other', ms: rest, fill: colourOf('other') }] : own
  }
  return (
    <>
      <div className="habit-chart-pan" {...pan} tabIndex={0} aria-label={HABIT_UI.chartScroll}>
        <figure className="habit-chart habit-chart--stack">
          <figcaption className="habit-chart__read">
            <b>{bucketLabel(b, period)}</b> {b.total ? val(b.total) : '—'}
            {avg > 0 && <span className="habit-chart__key"><i className="is-avg-line" /> avg a {period} {val(avg)}</span>}
          </figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img"
            aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: ${val(bs[i].total)}`).join(', ')}>
            <line x1={left} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
            <line x1={left} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
            <text x={left - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{measure === 'time' ? formatDurationShort(max) : Math.round(max)}</text>
            <text x={left - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
            {avg > 0 && <line x1={left} x2={W - PAD.r} y1={y(avg)} y2={y(avg)} className="habit-chart__avg" />}
            <ChartColumns bs={bs} win={win} period={period} left={left} onHit={setHit}>
              {bs.map((x, i) => {
                const segs = segments(x)
                let base = 0
                return (
                  <g key={x.start} className={`habit-stack${i === at ? ' is-hit' : ''}`}>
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
      <StackKey bucket={b} label={bucketLabel(b, period)} timed={timed} slots={slots} measure={measure} />
    </>
  )
}

/** The key, as the period read out: each habit's colour, emoji, name, time and share; a tap opens its page. */
function StackKey({ bucket: b, label, timed, slots, measure }: { bucket: StackBucket; label: string; timed: Habit[]; slots: Map<string, number | 'other'>; measure: StackMeasure }) {
  const byTag = new Map(b.parts.map(p => [p.tag, p]))
  const firstTag = timed.find(h => h.tag.kind === 'tag')
  return (
    <div className="habit-stack-key" role="table" aria-label={`${HABIT_UI.timeAllTitle}: ${label}`}>
      {timed.map(h => {
        const p = byTag.get(h.tag.id)
        const ms = p?.value ?? 0
        const slot = slots.get(h.tag.id)
        return (
          <Fragment key={h.tag.id}>
          {h === firstTag && <div className="habit-stack-key__head" role="row"><span role="cell">{HABIT_UI.lists.tag}</span></div>}
          <button type="button" role="row" className={`habit-stack-key__row${ms ? '' : ' is-none'}`} onClick={() => ui.openHabit(h.tag.id)}>
            <i className="habit-stack-key__swatch" style={{ background: colourOf(slot) }} aria-hidden />
            <span className="habit-stack-key__emoji" aria-hidden>{h.tag.id}</span>
            <span className="habit-stack-key__name" role="cell">{h.tag.name}{slot === 'other' && <small> · {HABIT_UI.timeOther}</small>}</span>
            <span className="habit-stack-key__ms" role="cell">{ms ? valueText(measure, ms) : '—'}{measure === 'time' && p && p.sessions > 1 ? <small> · {p.sessions}×</small> : null}</span>
            <span className="habit-stack-key__share" role="cell">{ms && b.total ? `${Math.round((100 * ms) / b.total)}%` : ''}</span>
          </button>
          </Fragment>
        )
      })}
      <div className="habit-stack-key__row is-total" role="row">
        <i className="habit-stack-key__swatch" aria-hidden />
        <span className="habit-stack-key__emoji" aria-hidden />
        <span className="habit-stack-key__name" role="cell">{HABIT_UI.timeTotal}</span>
        <span className="habit-stack-key__ms" role="cell">{b.total ? valueText(measure, b.total) : '—'}</span>
        <span className="habit-stack-key__share" role="cell" />
      </div>
    </div>
  )
}
