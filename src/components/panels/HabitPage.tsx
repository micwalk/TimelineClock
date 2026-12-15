// A habit's page in the Habits tab (docs/prd_habits.md §4.2): one chart by Day | Week | Month and
// the tiles under it, how often, when in the day, time spent (the spans its entries start), its numbers, as a todo, snoozes; the tile picked
// (owner 2026-12-14: a light box, lit when picked; Frequency first) is what the chart shows. Then
// its entries. Nothing to set up: all from its instants and todos.
import { useMemo, useState } from 'react'
import { ArrowLeftIcon, ChevronDownIcon, EyeIcon, FunnelIcon, PlusIcon } from '@heroicons/react/20/solid'
import { HABIT_UI } from '../../config/labels.ts'
import type { HabitBucket, HabitPeriod } from '../../domain/habits.ts'
import type { DoneBucket, SnoozeBucket, SpentBucket } from '../../domain/habits.ts'
import { HABIT_RANGES, buckets, doneByBucket, spentByBucket, frequencyStats, gapText, snoozesByBucket, timesByBucket, trend, usualTimes } from '../../domain/habits.ts'
import { minuteClock, usualText } from '../../domain/habitLines.ts'
import { formatClockCompact, formatDurationShort, formatRelativeShort } from '../../domain/format.ts'
import { zoneFmt } from '../../domain/zones.ts'
import { entities, useEntities } from '../../store/entities.ts'
import { seriesTag } from '../../domain/series.ts'
import { defaultVisibility } from '../../domain/displayGroups.ts'
import { MIN_REACH_MS, reachVisibility } from '../../domain/reach.ts'
import { HabitZoomStrip } from './ZoomStrip.tsx'
import { settings, useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import { useLayout } from '../../store/layout.ts'
import * as act from '../../store/actions.ts'
import type { Habit } from '../../hooks/useHabits.ts'
import { useMinuteNow } from '../../hooks/useHabits.ts'
import { InlineInput } from '../common/InlineInput.tsx'

const PERIODS: HabitPeriod[] = ['day', 'week', 'month']

/** What the chart shows: the tile picked. */
type ChartView = 'frequency' | 'time' | 'spent' | 'numbers' | 'todo' | 'snoozes'

export function HabitPage({ habit: h }: { habit: Habit }) {
  const now = useMinuteNow()
  const [period, setPeriod] = useState<HabitPeriod>('day')
  const [naming, setNaming] = useState(false)
  const [sure, setSure] = useState(false)
  const [picked, setPicked] = useState<ChartView>('frequency')
  const [showVis, setShowVis] = useState(false)
  const filter = useSettings(s => s.timelineFilter)
  const gapH = useSettings(s => s.tunables.timeClusterGapH ?? 3)
  const only = filter.length === 1 && filter[0] === h.tag.id
  const tag = h.tag.id
  const bs = useMemo(() => buckets(h.actuals, h.plans, period, now, HABIT_RANGES[period]), [h.actuals, h.plans, period, now])
  const freq = frequencyStats(h.actuals, now)
  const times = useMemo(() => usualTimes(h.actuals.map(a => a.ts), gapH), [h.actuals, gapH])
  const counts = bs.map(b => b.count)
  // Whole periods only: the one still going (today) would read as a drop.
  const tr = trend(counts.slice(0, -1), 4)
  const avgPer = counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length)
  const name = h.tag.name
  const hasTodo = !!h.todo && h.todo.scheduled > 0
  // A tile that went (no numbers any more) falls back to Frequency.
  const view: ChartView = (picked === 'numbers' && !h.numbers) || (picked === 'spent' && !h.durations) || (picked === 'todo' && !hasTodo) || (picked === 'snoozes' && !h.snoozes) ? 'frequency' : picked
  const dayTimes = useMemo(() => timesByBucket(h.actuals, bs), [h.actuals, bs])
  const done = useMemo(() => doneByBucket(h.plans, bs, now), [h.plans, bs, now])
  const snoozed = useMemo(() => snoozesByBucket(h.instants, bs, now), [h.instants, bs, now])
  const spent = useMemo(() => spentByBucket(bs), [bs])
  // Whole periods only, as Frequency's trend: the time spent, the last 4 against the 4 before.
  const spentTrend = h.durations ? trend(spent.slice(0, -1).map(x => x.totalMs), 4) : undefined
  const tile = (v: ChartView) => ({ on: view === v, pick: () => setPicked(v) })
  // Unset, a tagged repeat's default (by how often it comes), else a named instant's by itself.
  const repeatOf = useEntities(st => st.groups?.find(g => seriesTag(g) === tag))
  const habitAuto = repeatOf ? defaultVisibility(repeatOf.id, repeatOf.kind === 'series' ? repeatOf.repeat : undefined) : reachVisibility(MIN_REACH_MS)
  return (
    <div className="habit-page" role="tabpanel">
      <div className="habit-page__head">
        <button type="button" className="habit-page__back" aria-label={HABIT_UI.back} onClick={() => ui.openHabit(null)}><ArrowLeftIcon aria-hidden /></button>
        <span className="habit-page__emoji" aria-hidden>{tag}</span>
        {naming ? (
          <InlineInput initial={name ?? ''} ariaLabel={HABIT_UI.nameTag(tag)} placeholder={HABIT_UI.namePlaceholder} className="habit-page__name-input"
            onCommit={v => { act.renameTag(tag, v); setNaming(false) }} onCancel={() => setNaming(false)} />
        ) : (
          <button type="button" className={`habit-page__name${name ? '' : ' is-unnamed'}`} onClick={() => setNaming(true)} title={HABIT_UI.nameTag(tag)}>{name === undefined ? HABIT_UI.nameThis : name || HABIT_UI.blankName}</button>
        )}
        <button type="button" className="habit-row__log" aria-label={HABIT_UI.log(name || tag)} onClick={() => act.logHabit(tag)}><PlusIcon aria-hidden /></button>
      </div>
      <button type="button" className={`habit-page__only${only ? ' is-on' : ''}`} aria-pressed={only}
        onClick={() => settings.setTimelineFilter(only ? [] : [tag])}>
        <FunnelIcon aria-hidden /> {only ? HABIT_UI.shownOnly : HABIT_UI.showOnly}
      </button>

      <div className="habit-seg" role="radiogroup" aria-label="Period">
        {PERIODS.map(p => (
          <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? 'is-on' : ''} onClick={() => setPeriod(p)}>{HABIT_UI.periods[p]}</button>
        ))}
      </div>
      {view === 'frequency' && <CountChart buckets={bs} period={period} />}
      {view === 'time' && <TimeChart buckets={bs} times={dayTimes} period={period} />}
      {view === 'spent' && <SpentChart buckets={bs} period={period} />}
      {view === 'numbers' && <NumbersChart buckets={bs} period={period} />}
      {view === 'todo' && <DoneChart buckets={bs} done={done} period={period} />}
      {view === 'snoozes' && <SnoozeChart buckets={bs} snoozed={snoozed} period={period} />}

      <div className="habit-tiles" role="radiogroup" aria-label={HABIT_UI.chartShows}>
        <Tile {...tile('frequency')} title={HABIT_UI.frequency} rows={[
          [`This ${period}`, String(counts[counts.length - 1] ?? 0)],
          [`Avg a ${period}`, avgPer.toFixed(1).replace(/\.0$/, '')],
          ['Avg gap', freq.avgGapMs !== undefined ? gapText(freq.avgGapMs) : '—'],
          ['Longest gap', freq.longestGapMs !== undefined ? gapText(freq.longestGapMs) : '—'],
          ['Last', freq.sinceLastMs !== undefined ? formatRelativeShort(-freq.sinceLastMs) : '—'],
          ...(tr !== undefined ? [['Trend', `${tr >= 0 ? '↑' : '↓'} ${Math.round(Math.abs(tr) * 100)}% vs the 4 before`] as [string, string]] : []),
        ]} />
        <Tile {...tile('time')} title={HABIT_UI.timeOfDay} rows={[
          ['Usually', usualText(times).replace(/^usually /, '') || '—'],
          ...times.slice(0, 2).map(t => [`${minuteClock(t.minute)}`, `${t.count}× · ${minuteClock(t.earliest)}–${minuteClock(t.latest)}`] as [string, string]),
        ]} />
        {/* Wide: its readouts in two columns, so none wraps in a narrow drawer. */}
        {h.durations && <Tile {...tile('spent')} wide title={HABIT_UI.timeSpent} rows={[
          [`This ${period}`, spentText(spent[spent.length - 1]?.totalMs ?? 0)],
          [`Avg a ${period}`, spentText(avgPerPeriod(spent))],
          ['Avg session', formatDurationShort(h.durations.avgMs)],
          ...(h.durations.count > 2 ? [['Median', formatDurationShort(h.durations.medianMs)] as [string, string]] : []),
          ['Last', formatDurationShort(h.durations.latestMs)],
          ['Longest', formatDurationShort(h.durations.longestMs)],
          ...(h.durations.count > 1 ? [['Shortest', formatDurationShort(h.durations.shortestMs)] as [string, string]] : []),
          ['Sessions', String(h.durations.count)],
          ['In all', formatDurationShort(h.durations.totalMs)],
          ...(spentTrend !== undefined ? [['Trend', `${spentTrend >= 0 ? '↑' : '↓'} ${Math.round(Math.abs(spentTrend) * 100)}%`] as [string, string]] : []),
        ]} />}
        {h.numbers && <Tile {...tile('numbers')} title={HABIT_UI.numbers} rows={[
          ['Average', fmt(h.numbers.avg)], ['Latest', fmt(h.numbers.latest)],
          ...(h.numbers.change !== undefined ? [['30 days', `${h.numbers.change >= 0 ? '↑' : '↓'}${fmt(Math.abs(h.numbers.change))}`] as [string, string]] : []),
          ['Low', fmt(h.numbers.min)], ['High', fmt(h.numbers.max)],
        ]} />}
        {h.todo && hasTodo && <Tile {...tile('todo')} title={HABIT_UI.asTodo} todo rows={[
          ['Done', `${h.todo.done} of ${h.todo.scheduled} (${Math.round((100 * h.todo.done) / h.todo.scheduled)}%)`],
          ["Won't do", String(h.todo.dropped)], ['Passed', String(h.todo.passed)], ['Moved', String(h.todo.moved)],
        ]} />}
        {h.snoozes && <Tile {...tile('snoozes')} title={HABIT_UI.snoozes} rows={[
          ['Rang', String(h.snoozes.rang)], ['Snoozes', String(h.snoozes.snoozes)], ['A time', h.snoozes.perRing.toFixed(1)],
        ]} />}
      </div>

      {/* How its instants show zoomed out: one setting for the habit (owner 2026-12-14), folded away until asked for. */}
      <h4 className="habit-page__h habit-page__fold-h">
        <button type="button" className={`habit-page__fold${showVis ? ' is-open' : ''}`} aria-expanded={showVis} aria-controls="habit-visibility"
          onClick={() => setShowVis(v => !v)}>
          {HABIT_UI.visibility}<EyeIcon aria-hidden /><ChevronDownIcon className="habit-page__chev" aria-hidden />
        </button>
      </h4>
      {showVis && <div id="habit-visibility" className="habit-page__folded"><HabitZoomStrip tag={tag} scope={false} auto={habitAuto} /></div>}

      <h4 className="habit-page__h">{HABIT_UI.entries}</h4>
      <Entries habit={h} now={now} />

      <div className="habit-page__foot">
        <button type="button" onClick={() => act.archiveTag(tag, !h.tag.archived)}>{h.tag.archived ? HABIT_UI.unarchive : HABIT_UI.archive}</button>
        <button type="button" className="is-danger" onClick={() => {
          if (!sure) { setSure(true); return }
          act.removeTagEverywhere(tag)
          ui.openHabit(null)
        }}>{sure ? HABIT_UI.takeOffSure(h.instants.length) : HABIT_UI.takeOff(tag)}</button>
      </div>
    </div>
  )
}

const fmt = (x: number) => (Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2)).replace(/\.?0+$/, '')

/** A tile of readouts; picked, the chart above shows it (a light box, lit when picked). */
function Tile({ title, rows, todo = false, wide = false, on, pick }: { title: string; rows: [string, string][]; todo?: boolean; wide?: boolean; on: boolean; pick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`habit-tile${todo ? ' is-todo' : ''}${wide ? ' is-wide' : ''}${on ? ' is-on' : ''}`} onClick={pick}>
      <h4>{title}</h4>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </button>
  )
}

/** A bucket's label: "Mon 14", "Dec 8", "Dec". */
function bucketLabel(b: HabitBucket, period: HabitPeriod): string {
  if (period === 'month') return zoneFmt('habit-month', { month: 'short' }).format(b.start)
  if (period === 'week') return zoneFmt('habit-week', { month: 'short', day: 'numeric' }).format(b.start)
  return zoneFmt('habit-day', { weekday: 'short', day: 'numeric' }).format(b.start)
}

const W = 320
const H = 120
const PAD = { l: 22, r: 4, t: 10, b: 18 }

/**
 * Counts per period: one bar each (rounded at its top, from the baseline), the planned count as a
 * dashed outline behind it; a tap reads a bar out. One series and its plan: a key says which is which.
 */
function CountChart({ buckets: bs, period }: { buckets: HabitBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const max = Math.max(1, ...bs.map(b => Math.max(b.count, b.planned)))
  const plotW = W - PAD.l - PAD.r
  const plotH = H - PAD.t - PAD.b
  const step = plotW / bs.length
  const bw = Math.max(3, Math.min(18, step - 2))
  const y = (n: number) => PAD.t + plotH - (n / max) * plotH
  const anyPlan = bs.some(b => b.planned > 0)
  const shown = hit ?? bs.length - 1
  const b = bs[shown]
  return (
    <figure className="habit-chart">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(b, period)}</b> {b.count}{b.planned > 0 ? ` · planned ${b.planned}, ${b.plannedDone} done` : ''}
        {anyPlan && <span className="habit-chart__key"><i className="is-done" /> done <i className="is-plan" /> planned</span>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={`${bs.map(x => `${bucketLabel(x, period)}: ${x.count}`).join(', ')}`}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
        <text x={PAD.l - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{max}</text>
        <text x={PAD.l - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        {bs.map((x, i) => {
          const cx = PAD.l + step * i + step / 2
          return (
            <g key={x.start} className={i === shown ? 'is-hit' : undefined}>
              {x.planned > 0 && <rect x={cx - bw / 2 - 1.5} y={y(x.planned) - 1.5} width={bw + 3} height={y(0) - y(x.planned) + 1.5} rx={4} className="habit-chart__plan" />}
              {x.count > 0 && <path d={barPath(cx - bw / 2, y(x.count), bw, y(0) - y(x.count))} className="habit-chart__bar" />}
              {/* Bigger than the bar: the whole column is its hit target. */}
              <rect x={cx - step / 2} y={PAD.t} width={step} height={plotH} className="habit-chart__hit" onClick={() => setHit(i)} onMouseEnter={() => setHit(i)}>
                <title>{`${bucketLabel(x, period)}: ${x.count}`}</title>
              </rect>
            </g>
          )
        })}
        {[0, Math.floor(bs.length / 2), bs.length - 1].map(i => (
          <text key={i} x={PAD.l + step * i + step / 2} y={H - 4} className="habit-chart__tick" textAnchor="middle">{bucketLabel(bs[i], period)}</text>
        ))}
      </svg>
    </figure>
  )
}

/** A bar with its top corners rounded (4px), anchored square on the baseline. */
function barPath(x: number, top: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h)
  return `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + h}Z`
}

/** Numbers found in names: the average per period as a line, its low–high as a whisker. On its own scale, its own chart. */
function NumbersChart({ buckets: bs, period }: { buckets: HabitBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const all = bs.flatMap(b => b.values)
  if (all.length === 0) return null
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const span = hi - lo || 1
  const plotW = W - PAD.l - PAD.r - 14
  const plotH = H - PAD.t - PAD.b
  const step = plotW / bs.length
  const y = (v: number) => PAD.t + plotH - ((v - lo) / span) * plotH
  const pts = bs.map((b, i) => (b.values.length ? { i, x: PAD.l + 14 + step * i + step / 2, avg: b.values.reduce((a, c) => a + c, 0) / b.values.length, min: Math.min(...b.values), max: Math.max(...b.values) } : null))
  const line = pts.filter((p): p is NonNullable<typeof p> => !!p)
  const shown = hit !== null && pts[hit] ? pts[hit]! : line[line.length - 1]
  return (
    <figure className="habit-chart habit-chart--numbers">
      <figcaption className="habit-chart__read"><b>{bucketLabel(bs[shown.i], period)}</b> avg {fmt(shown.avg)}{shown.min !== shown.max ? ` (${fmt(shown.min)}–${fmt(shown.max)})` : ''}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={line.map(p => `${bucketLabel(bs[p.i], period)}: ${fmt(p.avg)}`).join(', ')}>
        <line x1={PAD.l + 14} x2={W - PAD.r} y1={y(lo)} y2={y(lo)} className="habit-chart__grid" />
        <line x1={PAD.l + 14} x2={W - PAD.r} y1={y(hi)} y2={y(hi)} className="habit-chart__grid" />
        <text x={PAD.l + 10} y={y(hi) + 4} className="habit-chart__tick" textAnchor="end">{fmt(hi)}</text>
        <text x={PAD.l + 10} y={y(lo) + 4} className="habit-chart__tick" textAnchor="end">{fmt(lo)}</text>
        {line.map(p => p.min !== p.max && <line key={`w${p.i}`} x1={p.x} x2={p.x} y1={y(p.min)} y2={y(p.max)} className="habit-chart__whisker" />)}
        <polyline points={line.map(p => `${p.x},${y(p.avg)}`).join(' ')} className="habit-chart__line" />
        {line.map(p => <circle key={p.i} cx={p.x} cy={y(p.avg)} r={p === shown ? 5 : 4} className="habit-chart__dot" />)}
        {bs.map((b, i) => <rect key={b.start} x={PAD.l + 14 + step * i} y={PAD.t} width={step} height={plotH} className="habit-chart__hit" onClick={() => setHit(i)} onMouseEnter={() => setHit(i)} />)}
      </svg>
    </figure>
  )
}

/** The x of a period's column, and its hit target, shared by the charts. */
function columns(n: number, left = PAD.l) {
  const plotW = W - left - PAD.r
  const step = plotW / n
  return { step, cx: (i: number) => left + step * i + step / 2, x0: (i: number) => left + step * i }
}

/** Period labels under a chart: the first, the middle, the last. */
function PeriodTicks({ bs, period, cx }: { bs: HabitBucket[]; period: HabitPeriod; cx: (i: number) => number }) {
  return <>{[0, Math.floor(bs.length / 2), bs.length - 1].map(i => (
    <text key={i} x={cx(i)} y={H - 4} className="habit-chart__tick" textAnchor="middle">{bucketLabel(bs[i], period)}</text>
  ))}</>
}

const DAY_MIN = 1440
const CLOCK_TICKS: [number, string][] = [[0, '12a'], [360, '6a'], [720, '12p'], [1080, '6p'], [1440, '12a']]

/** When in the day, period by period: a dot per time it happened (midnight at the top), so drift and a second dose show. */
function TimeChart({ buckets: bs, times, period }: { buckets: HabitBucket[]; times: number[][]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 8
  const { step, cx, x0 } = columns(bs.length, left)
  const plotH = H - PAD.t - PAD.b
  const y = (min: number) => PAD.t + (min / DAY_MIN) * plotH
  const lastWith = times.map((t, i) => (t.length ? i : -1)).filter(i => i >= 0).pop() ?? bs.length - 1
  const shown = hit ?? lastWith
  const list = times[shown] ?? []
  return (
    <figure className="habit-chart habit-chart--time">
      <figcaption className="habit-chart__read"><b>{bucketLabel(bs[shown], period)}</b> {list.length ? [...list].sort((a, b) => a - b).map(minuteClock).join(', ') : '—'}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={bs.map((b, i) => `${bucketLabel(b, period)}: ${times[i].map(minuteClock).join(', ') || 'none'}`).join('; ')}>
        {CLOCK_TICKS.map(([m, label]) => (
          <g key={`${m}${label}`}>
            <line x1={left} x2={W - PAD.r} y1={y(m)} y2={y(m)} className="habit-chart__grid" />
            <text x={left - 4} y={y(m) + 3} className="habit-chart__tick" textAnchor="end">{label}</text>
          </g>
        ))}
        {times.map((list, i) => list.map((m, k) => <circle key={`${i}:${k}`} cx={cx(i)} cy={y(m)} r={i === shown ? 4.5 : 3.5} className="habit-chart__dot" />))}
        {bs.map((b, i) => <rect key={b.start} x={x0(i)} y={PAD.t} width={step} height={plotH} className="habit-chart__hit" onClick={() => setHit(i)} onMouseEnter={() => setHit(i)} />)}
        <PeriodTicks bs={bs} period={period} cx={cx} />
      </svg>
    </figure>
  )
}

/**
 * Duration: per period, the time spent in all (bars) and the average session (dots), on one time
 * scale; the average a period as a dashed line. A tap reads a period out.
 */
function SpentChart({ buckets: bs, period }: { buckets: HabitBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 14
  const { step, cx, x0 } = columns(bs.length, left)
  const plotH = H - PAD.t - PAD.b
  const spent = spentByBucket(bs)
  const max = Math.max(60_000, ...spent.map(x => x.totalMs))
  const y = (ms: number) => PAD.t + plotH - (ms / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = hit ?? bs.length - 1
  const sh = spent[shown]
  const perPeriod = avgPerPeriod(spent)
  return (
    <figure className="habit-chart habit-chart--spent">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(bs[shown], period)}</b> {sh.totalMs ? `${formatDurationShort(sh.totalMs)}${sh.sessions > 1 ? ` in ${sh.sessions} · avg ${formatDurationShort(sh.avgMs!)}` : ''}` : '—'}
        <span className="habit-chart__key"><i className="is-spent" /> {HABIT_UI.spentTotal} <i className="is-avg" /> {HABIT_UI.spentAvg}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img"
        aria-label={bs.map((b, i) => `${bucketLabel(b, period)}: ${formatDurationShort(spent[i].totalMs)}${spent[i].sessions ? `, ${spent[i].sessions} sessions` : ''}`).join(', ')}>
        <line x1={left} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={left} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
        <text x={left - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{formatDurationShort(max)}</text>
        <text x={left - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        {perPeriod > 0 && <line x1={left} x2={W - PAD.r} y1={y(perPeriod)} y2={y(perPeriod)} className="habit-chart__avg"><title>{`Avg a ${period}: ${formatDurationShort(perPeriod)}`}</title></line>}
        {spent.map((x, i) => x.totalMs > 0 && (
          <g key={bs[i].start} className={i === shown ? 'is-hit' : undefined}>
            <path d={barPath(cx(i) - bw / 2, y(x.totalMs), bw, y(0) - y(x.totalMs))} className="habit-chart__bar" />
            {x.sessions > 1 && <circle cx={cx(i)} cy={y(x.avgMs!)} r={i === shown ? 4.5 : 3.5} className="habit-chart__dot" />}
          </g>
        ))}
        {bs.map((b, i) => <rect key={b.start} x={x0(i)} y={PAD.t} width={step} height={plotH} className="habit-chart__hit" onClick={() => setHit(i)} onMouseEnter={() => setHit(i)} />)}
        <PeriodTicks bs={bs} period={period} cx={cx} />
      </svg>
    </figure>
  )
}

/** A length in the Duration tile; none reads "—", not "0s". */
const spentText = (ms: number) => (ms > 0 ? formatDurationShort(ms) : '—')

/** The time spent a period, averaged over the periods shown before the one still going. */
function avgPerPeriod(spent: readonly SpentBucket[]): number {
  const done = spent.slice(0, -1)
  const first = done.findIndex(x => x.sessions > 0)
  if (first < 0) return 0
  const since = done.slice(first)
  return since.reduce((a, x) => a + x.totalMs, 0) / since.length
}

/** As a todo: per period, those whose time came as the outline, the done ones filled (never how late: a ✓ is often only recorded late). */
function DoneChart({ buckets: bs, done, period }: { buckets: HabitBucket[]; done: DoneBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const { step, cx, x0 } = columns(bs.length)
  const plotH = H - PAD.t - PAD.b
  const max = Math.max(1, ...done.map(d => Math.max(d.planned, d.done)))
  const y = (n: number) => PAD.t + plotH - (n / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = hit ?? bs.length - 1
  const d = done[shown]
  return (
    <figure className="habit-chart habit-chart--done">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(bs[shown], period)}</b> {d.planned ? `${d.done} of ${d.planned} done` : '—'}{d.missed ? ` · ${d.missed} not done` : ''}
        <span className="habit-chart__key"><i className="is-done is-todo" /> done <i className="is-plan" /> planned</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={bs.map((b, i) => `${bucketLabel(b, period)}: ${done[i].done} of ${done[i].planned} done`).join('; ')}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
        <text x={PAD.l - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{max}</text>
        <text x={PAD.l - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        {done.map((x, i) => (
          <g key={i} className={i === shown ? 'is-hit' : undefined}>
            {x.planned > 0 && <rect x={cx(i) - bw / 2 - 1.5} y={y(x.planned) - 1.5} width={bw + 3} height={y(0) - y(x.planned) + 1.5} rx={4} className="habit-chart__plan" />}
            {x.done > 0 && <path d={barPath(cx(i) - bw / 2, y(x.done), bw, y(0) - y(x.done))} className="habit-chart__bar habit-chart__bar--todo" />}
          </g>
        ))}
        {bs.map((b, i) => <rect key={b.start} x={x0(i)} y={PAD.t} width={step} height={plotH} className="habit-chart__hit" onClick={() => setHit(i)} onMouseEnter={() => setHit(i)} />)}
        <PeriodTicks bs={bs} period={period} cx={cx} />
      </svg>
    </figure>
  )
}

/** Snoozes per period as bars, how many times it rang as the outline behind. */
function SnoozeChart({ buckets: bs, snoozed, period }: { buckets: HabitBucket[]; snoozed: SnoozeBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const { step, cx, x0 } = columns(bs.length)
  const plotH = H - PAD.t - PAD.b
  const max = Math.max(1, ...snoozed.map(s => Math.max(s.snoozes, s.rang)))
  const y = (n: number) => PAD.t + plotH - (n / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = hit ?? bs.length - 1
  const s = snoozed[shown]
  return (
    <figure className="habit-chart habit-chart--snooze">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(bs[shown], period)}</b> {s.rang ? `rang ${s.rang} · snoozed ${s.snoozes}` : '—'}
        <span className="habit-chart__key"><i className="is-done" /> snoozes <i className="is-plan" /> rang</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={bs.map((b, i) => `${bucketLabel(b, period)}: rang ${snoozed[i].rang}, snoozed ${snoozed[i].snoozes}`).join('; ')}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
        <text x={PAD.l - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{max}</text>
        <text x={PAD.l - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        {snoozed.map((x, i) => (
          <g key={i} className={i === shown ? 'is-hit' : undefined}>
            {x.rang > 0 && <rect x={cx(i) - bw / 2 - 1.5} y={y(x.rang) - 1.5} width={bw + 3} height={y(0) - y(x.rang) + 1.5} rx={4} className="habit-chart__plan" />}
            {x.snoozes > 0 && <path d={barPath(cx(i) - bw / 2, y(x.snoozes), bw, y(0) - y(x.snoozes))} className="habit-chart__bar habit-chart__bar--snooze" />}
          </g>
        ))}
        {bs.map((b, i) => <rect key={b.start} x={x0(i)} y={PAD.t} width={step} height={plotH} className="habit-chart__hit" onClick={() => setHit(i)} onMouseEnter={() => setHit(i)} />)}
        <PeriodTicks bs={bs} period={period} cx={cx} />
      </svg>
    </figure>
  )
}

/** Its instants, newest first: actuals solid, plans hollow; a tap shows one on the timeline. */
function Entries({ habit: h, now }: { habit: Habit; now: number }) {
  const [more, setMore] = useState(false)
  const rows = useMemo(() => {
    const acts = h.actuals.map(a => ({ id: a.id, instId: a.id, ts: a.ts, label: a.label, plan: false, lasted: a.durationMs }))
    const plans = h.plans.filter(p => p.ts !== undefined && p.status === 'open')
      .map(p => ({ id: `plan:${p.todoId}`, instId: act.todoAtId(p.todoId), ts: p.ts!, label: entities.getTodo(p.todoId)?.label ?? '', plan: true, lasted: undefined }))
    return [...acts, ...plans].sort((a, b) => b.ts - a.ts)
  }, [h.actuals, h.plans])
  const show = (instId: string | undefined) => {
    if (!instId || !entities.getInstant(instId)) return
    act.focusInstant(instId)
    if (useLayout.getState().agendaPlacement === 'drawer') ui.closeAgenda()
  }
  const list = more ? rows : rows.slice(0, 30)
  return (
    <div className="habit-entries">
      {list.map(r => (
        <button key={r.id} type="button" className={`habit-entry${r.plan ? ' is-plan' : ''}`} onClick={() => show(r.instId)}>
          <span className="habit-entry__when">{zoneFmt('habit-entry', { weekday: 'short', month: 'short', day: 'numeric' }).format(r.ts)} {formatClockCompact(r.ts, false)}</span>
          <span className="habit-entry__name">{r.label || (r.plan ? '' : h.tag.name ?? '')}{r.lasted !== undefined && <span className="habit-entry__lasted"> · {formatDurationShort(r.lasted)}</span>}</span>
          <span className="habit-entry__rel">{formatRelativeShort(r.ts - now)}</span>
        </button>
      ))}
      {!more && rows.length > 30 && <button type="button" className="habit-more" onClick={() => setMore(true)}>+ {rows.length - 30} more</button>}
    </div>
  )
}
