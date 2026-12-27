// A habit's page in the Habits tab (docs/prd_habits.md §4.2): one chart by Day | Week | Month and
// the tiles under it, how often, when in the day, time spent (the spans its entries start), its numbers, as a todo, snoozes; the tile picked
// (owner 2026-12-14: a light box, lit when picked; Frequency first) is what the chart shows. Then
// its entries. Nothing to set up: all from its instants and todos. A tap on its emoji changes it (onto
// another habit's, the two merge, asked first).
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeftIcon, ChevronDownIcon, EyeIcon, FunnelIcon, PlusIcon } from '@heroicons/react/20/solid'
import { HABIT_UI, MARKS, TODO_UI } from '../../config/labels.ts'
import type { DurationStats, HabitBucket, HabitChart, HabitPeriod } from '../../domain/habits.ts'
import type { DoneBucket, SnoozeBucket } from '../../domain/habits.ts'
import { HABIT_RANGES, buckets, maxChartBack, doneByBucket, spentByBucket, usualSpent, frequencyStats, gapText, snoozesByBucket, sumByBucket, timesByBucket, trend, usualTimes } from '../../domain/habits.ts'
import { minuteClock, numShort, numText as fmt, usualText, withUnit } from '../../domain/habitLines.ts'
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
import { useMinuteNow, useNamedHabit, useRepeatHabit } from '../../hooks/useHabits.ts'
import { habitNames } from '../../domain/reminders.ts'
import { HabitNames } from './HabitNames.tsx'
import { InfoTip } from '../common/InfoTip.tsx'
import { InlineInput } from '../common/InlineInput.tsx'
import { TagPicker } from '../common/TagPicker.tsx'
import { useChartPan } from '../../hooks/useChartPan.ts'
import { useEased } from '../../hooks/useEased.ts'
import { avgPerPeriod } from '../../domain/habitRecent.ts'
import { ChartColumns } from './ChartColumns.tsx'
import type { Win } from './habitChart.ts'
import { H, PAD, PLOT_SHARE, W, barPath, bucketLabel, columns, readIndex, shownRange } from './habitChart.ts'

const PERIODS: HabitPeriod[] = ['day', 'week', 'month']

/** What the chart shows: the tile picked, remembered per habit (settings `habitCharts`). */
type ChartView = HabitChart

/** A habit's page; with names (docs/prd_reminders.md §2.1), all of it or one name's. */
export function HabitPage({ habit }: { habit: Habit }) {
  const groups = useEntities(s => s.groups)
  const names = useMemo(() => habitNames(habit.tag.id, { groups: groups ?? [], tags: [habit.tag] }), [habit.tag, groups])
  const [name, setName] = useState<string | null>(null)
  const on = name !== null && names.includes(name) ? name : null
  const named = useNamedHabit(habit.tag, names, on)
  return <Page habit={named ?? habit} names={<HabitNames habit={habit} names={names} on={on} onPick={setName} />} />
}

/** A repeating todo without an emoji: its stats alone, read as a habit's. */
export function RepeatPage({ seriesId }: { seriesId: string }) {
  const habit = useRepeatHabit(seriesId)
  return habit && <Page habit={habit} />
}

/** `names`: its row of names; without, a repeating todo's stats (nothing of an emoji's: no picker, name, ＋, section, zoom or delete). */
function Page({ habit: h, names }: { habit: Habit; names?: ReactNode }) {
  const emoji = !!names
  const now = useMinuteNow()
  const [period, setPeriod] = useState<HabitPeriod>('day')
  const [naming, setNaming] = useState(false)
  const [sure, setSure] = useState(false)
  const [showVis, setShowVis] = useState(false)
  /** The emoji picker (its emoji tapped), and an emoji picked that is another habit's (Merge asks first). */
  const [changing, setChanging] = useState(false)
  const [mergeInto, setMergeInto] = useState<string | null>(null)
  const filter = useSettings(s => s.timelineFilter)
  const gapH = useSettings(s => s.tunables.timeClusterGapH ?? 3)
  const only = filter.length === 1 && filter[0] === h.tag.id
  const tag = h.tag.id
  const picked: ChartView = useSettings(s => s.habitCharts[tag]) ?? 'frequency'
  const bs = useMemo(() => buckets(h.actuals, h.plans, period, now, HABIT_RANGES[period]), [h.actuals, h.plans, period, now])
  const breakDays = useSettings(s => s.tunables.habitBreakDays)
  const freq = frequencyStats(h.actuals, now, breakDays)
  const times = useMemo(() => usualTimes(h.recent.entries.map(a => a.ts), gapH), [h.recent, gapH])
  const counts = bs.map(b => b.count)
  // Whole periods only: the one still going (today) would read as a drop.
  // Nor against the time before it was taken up again (a long break): that would read as a leap.
  const comparable = (since?: number) => since !== undefined && bs.length > 8 && since <= bs[bs.length - 9].start
  const tr = comparable(h.recent.since) ? trend(counts.slice(0, -1), 4) : undefined
  const avgPer = avgPerPeriod(counts, bs, now, h.recent.since)
  const name = h.tag.name
  const hasTodo = !!h.todo && h.todo.scheduled > 0
  // A tile that went (no numbers any more) falls back to Frequency.
  const view: ChartView = (picked === 'numbers' && !h.numbers) || (picked === 'spent' && !h.durations) || (picked === 'todo' && !hasTodo) || (picked === 'snoozes' && !h.snoozes) ? 'frequency' : picked
  // The chart scrolls back through the periods (useChartPan): `back` periods behind the latest,
  // with a screen's worth of periods either side of those shown for a drag to bring in.
  const n = HABIT_RANGES[period]
  const [back, setBack] = useState(0)
  const earliest = useMemo(() => Math.min(...h.actuals.map(a => a.ts), ...h.plans.map(p => p.plannedTs ?? p.ts ?? Infinity)), [h.actuals, h.plans])
  const maxBack = maxChartBack(Number.isFinite(earliest) ? earliest : undefined, now, period, n)
  const ext = useMemo(() => buckets(h.actuals, h.plans, period, now, 3 * n, { back: back - n }), [h.actuals, h.plans, period, now, n, back])
  const pan = useChartPan({ back, maxBack, columns: n, plotShare: PLOT_SHARE, onBack: setBack })
  const win: Win = { first: n, n, shift: pan.shift, back }
  const dayTimes = useMemo(() => timesByBucket(h.actuals, ext), [h.actuals, ext])
  const done = useMemo(() => doneByBucket(h.plans, ext, now), [h.plans, ext, now])
  const snoozed = useMemo(() => snoozesByBucket(h.instants, ext, now), [h.instants, ext, now])
  const spent = useMemo(() => spentByBucket(bs), [bs])
  /** An odd session (left running overnight) as a typical one: what the average and trend go by. */
  const spentUsual = h.durations ? usualSpent(bs, h.durations) : []
  // Whole periods only, as Frequency's trend: the time spent, the last 4 against the 4 before.
  const spentTrend = h.durations && comparable(h.durations.since) ? trend(spentUsual.slice(0, -1), 4) : undefined
  const summed = h.numbersAs === 'sum'
  const sums = sumByBucket(bs)
  // From when its numbers began: the entries before had none to add up.
  const sumPer = avgPerPeriod(sums, bs, now, h.numbers?.since)
  const sumTrend = comparable(h.numbers?.since) ? trend(sums.slice(0, -1), 4) : undefined
  const tile = (v: ChartView) => ({ on: view === v, pick: () => settings.setHabitChart(tag, v === 'frequency' ? null : v) })
  // Unset, a tagged repeat's default (by how often it comes), else a named instant's by itself.
  const repeatOf = useEntities(st => st.groups?.find(g => seriesTag(g) === tag))
  const habitAuto = repeatOf ? defaultVisibility(repeatOf.id, repeatOf.kind === 'series' ? repeatOf.repeat : undefined) : reachVisibility(MIN_REACH_MS)
  return (
    <div className="habit-page" role="tabpanel">
      <div className="habit-page__head">
        <button type="button" className="habit-page__back" aria-label={HABIT_UI.back} onClick={() => (emoji ? ui.openHabit(null) : act.closeRepeatStats())}><ArrowLeftIcon aria-hidden /></button>
        {!emoji && <><span className="habit-page__repeat" aria-hidden>{MARKS.repeat}</span><span className="habit-page__name">{name || TODO_UI.repeat}</span></>}
        {emoji && <><span className="habit-page__emoji-anchor">
          <button type="button" className="habit-page__emoji" aria-label={HABIT_UI.changeEmoji} title={HABIT_UI.changeEmoji} aria-expanded={changing}
            onClick={() => { setMergeInto(null); setChanging(o => !o) }}>{tag}</button>
          {changing && (
            <TagPicker mode="change" current={tag} sheet className="tag-picker--panel tag-picker--emoji"
              onPick={to => {
                if (!to || to === tag) return
                // Another habit's emoji: the two would become one, so ask first.
                if (useEntities.getState().tags.some(t => t.id === to)) setMergeInto(to)
                else act.changeHabitEmoji(tag, to)
              }}
              onClose={() => setChanging(false)} />
          )}
        </span>
        {naming ? (
          <InlineInput initial={name ?? ''} ariaLabel={HABIT_UI.nameTag(tag)} placeholder={HABIT_UI.namePlaceholder} className="habit-page__name-input"
            onCommit={v => { act.renameTag(tag, v); setNaming(false) }} onCancel={() => setNaming(false)} />
        ) : (
          <button type="button" className={`habit-page__name${name ? '' : ' is-unnamed'}`} onClick={() => setNaming(true)} title={HABIT_UI.nameTag(tag)}>{name === undefined ? HABIT_UI.nameThis : name || HABIT_UI.blankName}</button>
        )}
        <button type="button" className="habit-row__log" aria-label={HABIT_UI.log(name || tag)} onClick={() => act.logHabit(tag)}><PlusIcon aria-hidden /></button></>}
      </div>
      {mergeInto && (
        <div className="habit-page__merge" role="alertdialog" aria-label={HABIT_UI.mergeAsk(tag, mergeInto)}>
          <span>{HABIT_UI.mergeAsk(tag, mergeInto)}</span>
          <button type="button" className="is-merge" onClick={() => { act.changeHabitEmoji(tag, mergeInto); setMergeInto(null) }}>{HABIT_UI.merge}</button>
          <button type="button" onClick={() => setMergeInto(null)}>{HABIT_UI.cancel}</button>
        </div>
      )}
      {names}
      {/* Where it is listed in the Habits tab, nothing more. */}
      {emoji && <><div className="habit-list">
        <span id="habit-list-label" className="habit-list__label">{HABIT_UI.sectionGrouping}</span>
        <InfoTip label={HABIT_UI.sectionGroupingAbout}>{HABIT_UI.sectionGroupingHint}</InfoTip>
        <div className="habit-seg" role="radiogroup" aria-labelledby="habit-list-label">
          {(['habit', 'tag'] as const).map(k => (
            <button key={k} type="button" role="radio" aria-checked={(h.tag.kind ?? 'habit') === k} className={(h.tag.kind ?? 'habit') === k ? 'is-on' : ''}
              onClick={() => act.setTagKind(tag, k)}>{HABIT_UI.lists[k]}</button>
          ))}
        </div>
      </div>
      <button type="button" className={`habit-page__only${only ? ' is-on' : ''}`} aria-pressed={only}
        onClick={() => settings.setTimelineFilter(only ? [] : [tag])}>
        <FunnelIcon aria-hidden /> {only ? HABIT_UI.shownOnly : HABIT_UI.showOnly}
      </button></>}

      <div className="habit-page__period">
        <div className="habit-seg" role="radiogroup" aria-label="Period">
          {PERIODS.map(p => (
            <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? 'is-on' : ''} onClick={() => { setPeriod(p); setBack(0) }}>{HABIT_UI.periods[p]}</button>
          ))}
        </div>
        {/* Its numbers added up (doses, steps) or averaged (a weight): remembered per habit; its tile and its row's line follow. */}
        {view === 'numbers' && (
          <div className="habit-seg habit-seg--as" role="radiogroup" aria-label={HABIT_UI.numbersAsLabel}>
            {(['sum', 'avg'] as const).map(as => (
              <button key={as} type="button" role="radio" aria-checked={h.numbersAs === as} className={h.numbersAs === as ? 'is-on' : ''} onClick={() => settings.setHabitNumbers(tag, as)}>{HABIT_UI.numbersAs[as]}</button>
            ))}
          </div>
        )}
        {back > 0 && <button type="button" className="habit-chart__latest" onClick={() => pan.goTo(0)}>{HABIT_UI.latest}</button>}
      </div>
      {/* Drag sideways (or swipe, Shift+wheel, ←/→) for earlier periods; a double tap on one shows it on the timeline. */}
      <div className="habit-chart-pan" {...pan.bind} tabIndex={0} aria-label={HABIT_UI.chartScroll}>
        {view === 'frequency' && <CountChart buckets={ext} win={win} period={period} />}
        {view === 'time' && <TimeChart buckets={ext} win={win} times={dayTimes} period={period} />}
        {view === 'spent' && <SpentChart buckets={ext} win={win} period={period} now={now} durations={h.durations} />}
        {view === 'numbers' && summed && <SumChart buckets={ext} win={win} period={period} now={now} since={h.numbers?.since} unit={h.numbers?.unit} />}
        {view === 'numbers' && !summed && <NumbersChart buckets={ext} win={win} period={period} unit={h.numbers?.unit} />}
        {view === 'todo' && <DoneChart buckets={ext} win={win} done={done} period={period} />}
        {view === 'snoozes' && <SnoozeChart buckets={ext} win={win} snoozed={snoozed} period={period} />}
      </div>

      <div className="habit-tiles" role="radiogroup" aria-label={HABIT_UI.chartShows}>
        <Tile {...tile('frequency')} title={HABIT_UI.frequency} rows={[
          [`This ${period}`, String(counts[counts.length - 1] ?? 0)],
          [`Avg a ${period}`, avgPer === undefined ? '—' : avgPer.toFixed(1).replace(/\.0$/, '')],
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
          [`Avg a ${period}`, spentText(avgPerPeriod(spentUsual, bs, now, h.durations.since) ?? 0)],
          ['Avg session', formatDurationShort(h.durations.avgMs)],
          ...(h.durations.count > 2 ? [['Median', formatDurationShort(h.durations.medianMs)] as [string, string]] : []),
          ['Last', formatDurationShort(h.durations.latestMs)],
          ['Longest', formatDurationShort(h.durations.longestMs)],
          ...(h.durations.count > 1 ? [['Shortest', formatDurationShort(h.durations.shortestMs)] as [string, string]] : []),
          ['Sessions', String(h.durations.count)],
          ['In all', formatDurationShort(h.durations.totalMs)],
          ...(spentTrend !== undefined ? [['Trend', `${spentTrend >= 0 ? '↑' : '↓'} ${Math.round(Math.abs(spentTrend) * 100)}%`] as [string, string]] : []),
        ]} />}
        {h.numbers && summed && <Tile {...tile('numbers')} wide title={HABIT_UI.numbersIn(h.numbers.unit)} rows={[
          [`This ${period}`, fmt(sums[sums.length - 1] ?? 0)],
          [`Avg a ${period}`, sumPer === undefined ? '—' : fmt(sumPer)],
          ['Avg each', fmt(h.numbers.avg)], ['Latest', fmt(h.numbers.latest)],
          ['In all', fmt(h.numbers.total)],
          ...(sumTrend !== undefined ? [['Trend', `${sumTrend >= 0 ? '↑' : '↓'} ${Math.round(Math.abs(sumTrend) * 100)}%`] as [string, string]] : []),
        ]} />}
        {h.numbers && !summed && <Tile {...tile('numbers')} title={HABIT_UI.numbersIn(h.numbers.unit)} rows={[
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
      {/* What the averages leave out, when they do: nothing is dropped without saying so. */}
      {(h.recent.left > 0 || !!h.durations?.odd) && (
        <p className="habit-page__note">
          {h.recent.left > 0 && h.recent.since !== undefined && HABIT_UI.averagesSince(bucketLabel({ start: h.recent.since, end: h.recent.since }, 'week'), h.recent.left)}
          {h.recent.left > 0 && !!h.durations?.odd && ' '}
          {!!h.durations?.odd && HABIT_UI.oddLeftOut(h.durations.odd)}
        </p>
      )}

      {/* How its instants show zoomed out: one setting for the habit (owner 2026-12-14), folded away until asked for. */}
      {emoji && <><h4 className="habit-page__h habit-page__fold-h">
        <button type="button" className={`habit-page__fold${showVis ? ' is-open' : ''}`} aria-expanded={showVis} aria-controls="habit-visibility"
          onClick={() => setShowVis(v => !v)}>
          {HABIT_UI.visibility}<EyeIcon aria-hidden /><ChevronDownIcon className="habit-page__chev" aria-hidden />
        </button>
      </h4>
      {showVis && <div id="habit-visibility" className="habit-page__folded"><HabitZoomStrip tag={tag} scope={false} auto={habitAuto} /></div>}</>}

      <h4 className="habit-page__h">{HABIT_UI.entries}</h4>
      <Entries habit={h} now={now} />

      {emoji && <div className="habit-page__foot">
        <button type="button" onClick={() => act.archiveTag(tag, !h.tag.archived)}>{h.tag.archived ? HABIT_UI.unarchive : HABIT_UI.archive}</button>
        <button type="button" className="is-danger" aria-expanded={sure} onClick={() => setSure(v => !v)}>{HABIT_UI.deleteIt[h.tag.kind ?? 'habit']}</button>
      </div>}
      {sure && (
        <div className="habit-page__merge habit-page__delete" role="alertdialog" aria-label={HABIT_UI.deleteAsk(tag, h.tag.name ?? '')}>
          <span><b>{HABIT_UI.deleteAsk(tag, h.tag.name ?? '')}</b> {HABIT_UI.deleteExplain(tag, h.instants.length)}</span>
          <button type="button" className="is-merge" onClick={() => {
            act.removeTagEverywhere(tag)
            ui.openHabit(null)
          }}>{HABIT_UI.deleteIt[h.tag.kind ?? 'habit']}</button>
          <button type="button" onClick={() => setSure(false)}>{HABIT_UI.cancel}</button>
        </div>
      )}
    </div>
  )
}

/** A tile of readouts; picked, the chart above shows it (a light box, lit when picked). */
function Tile({ title, rows, todo = false, wide = false, on, pick }: { title: string; rows: [string, string][]; todo?: boolean; wide?: boolean; on: boolean; pick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`habit-tile${todo ? ' is-todo' : ''}${wide ? ' is-wide' : ''}${on ? ' is-on' : ''}`} onClick={pick}>
      <h4>{title}</h4>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </button>
  )
}

/**
 * Counts per period: one bar each (rounded at its top, from the baseline), the planned count as a
 * dashed outline behind it; a tap reads a bar out. One series and its plan: a key says which is which.
 */
function CountChart({ buckets: bs, win, period }: { buckets: HabitBucket[]; win: Win; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const vis = shownRange(win)
  const max = useEased(Math.max(1, ...vis.map(i => Math.max(bs[i].count, bs[i].planned))))
  const { step, cx } = columns(win)
  const plotH = H - PAD.t - PAD.b
  const bw = Math.max(3, Math.min(18, step - 2))
  const y = (n: number) => PAD.t + plotH - (n / max) * plotH
  const anyPlan = vis.some(i => bs[i].planned > 0)
  const shown = readIndex(bs, win, hit, win.first + win.n - 1)
  const b = bs[shown]
  const top = Math.round(max)
  return (
    <figure className="habit-chart">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(b, period)}</b> {b.count}{b.planned > 0 ? ` · planned ${b.planned}, ${b.plannedDone} done` : ''}
        {anyPlan && <span className="habit-chart__key"><i className="is-done" /> done <i className="is-plan" /> planned</span>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={`${vis.map(i => `${bucketLabel(bs[i], period)}: ${bs[i].count}`).join(', ')}`}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(top)} y2={y(top)} className="habit-chart__grid" />
        <text x={PAD.l - 4} y={y(top) + 4} className="habit-chart__tick" textAnchor="end">{top}</text>
        <text x={PAD.l - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        <ChartColumns bs={bs} win={win} period={period} left={PAD.l} onHit={setHit}>
          {bs.map((x, i) => (
            <g key={x.start} className={i === shown ? 'is-hit' : undefined}>
              {x.planned > 0 && <rect x={cx(i) - bw / 2 - 1.5} y={y(x.planned) - 1.5} width={bw + 3} height={y(0) - y(x.planned) + 1.5} rx={4} className="habit-chart__plan" />}
              {x.count > 0 && <path d={barPath(cx(i) - bw / 2, y(x.count), bw, y(0) - y(x.count))} className="habit-chart__bar" />}
            </g>
          ))}
        </ChartColumns>
      </svg>
    </figure>
  )
}

/** Numbers found in names, added up: a bar per period, the average a period as a dashed line. A tap reads a period out. */
function SumChart({ buckets: bs, win, period, now, since, unit }: { buckets: HabitBucket[]; win: Win; period: HabitPeriod; now: number; since?: number; unit?: string }) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 14
  const { step, cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const sums = useMemo(() => sumByBucket(bs), [bs])
  const vis = shownRange(win)
  const top = Math.max(...vis.map(i => sums[i]))
  const max = useEased(top > 0 ? top : 1)
  const y = (v: number) => PAD.t + plotH - (v / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const si = readIndex(bs, win, hit, win.first + win.n - 1)
  const n = bs[si].values.length
  // Over the whole periods in view, as Duration's.
  const per = avgPerPeriod(vis.map(i => sums[i]), vis.map(i => bs[i]), now, since) ?? 0
  return (
    <figure className="habit-chart habit-chart--numbers">
      <figcaption className="habit-chart__read"><b>{bucketLabel(bs[si], period)}</b> {n ? `${withUnit(fmt(sums[si]), unit)}${n > 1 ? ` in ${n} · avg ${fmt(sums[si] / n)}` : ''}` : '—'}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: ${withUnit(fmt(sums[i]), unit)}`).join(', ')}>
        <line x1={left} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={left} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
        <text x={left - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{numShort(max)}</text>
        <text x={left - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        {per > 0 && <line x1={left} x2={W - PAD.r} y1={y(per)} y2={y(per)} className="habit-chart__avg"><title>{`Avg a ${period}: ${withUnit(fmt(per), unit)}`}</title></line>}
        <ChartColumns bs={bs} win={win} period={period} left={left} onHit={setHit}>
          {sums.map((v, i) => v > 0 && (
            <g key={bs[i].start} className={i === si ? 'is-hit' : undefined}>
              <path d={barPath(cx(i) - bw / 2, y(v), bw, y(0) - y(v))} className="habit-chart__bar" />
            </g>
          ))}
        </ChartColumns>
      </svg>
    </figure>
  )
}

/** Numbers found in names: the average per period as a line, its low–high as a whisker. On its own scale, its own chart. */
function NumbersChart({ buckets: bs, win, period, unit }: { buckets: HabitBucket[]; win: Win; period: HabitPeriod; unit?: string }) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 14
  const vis = shownRange(win)
  // The scale from the periods in view; none in view, from those either side, so it never vanishes mid-scroll.
  const inView = vis.flatMap(i => bs[i].values)
  const scaleFrom = inView.length ? inView : bs.flatMap(b => b.values)
  const lo = useEased(scaleFrom.length ? Math.min(...scaleFrom) : 0)
  const hi = useEased(scaleFrom.length ? Math.max(...scaleFrom) : 1)
  const span = hi - lo || 1
  const { cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const y = (v: number) => PAD.t + plotH - ((v - lo) / span) * plotH
  const pts = bs.map((b, i) => (b.values.length ? { i, x: cx(i), avg: b.values.reduce((a, c) => a + c, 0) / b.values.length, min: Math.min(...b.values), max: Math.max(...b.values) } : null))
  const line = pts.filter((p): p is NonNullable<typeof p> => !!p)
  const lastShown = [...vis].reverse().find(i => pts[i]) ?? win.first + win.n - 1
  const si = readIndex(bs, win, hit, lastShown)
  const shown = pts[si]
  return (
    <figure className="habit-chart habit-chart--numbers">
      <figcaption className="habit-chart__read"><b>{bucketLabel(bs[si], period)}</b> {shown ? `avg ${withUnit(fmt(shown.avg), unit)}${shown.min !== shown.max ? ` (${fmt(shown.min)}–${fmt(shown.max)})` : ''}` : '—'}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={line.filter(p => vis.includes(p.i)).map(p => `${bucketLabel(bs[p.i], period)}: ${fmt(p.avg)}`).join(', ')}>
        <line x1={left} x2={W - PAD.r} y1={y(lo)} y2={y(lo)} className="habit-chart__grid" />
        <line x1={left} x2={W - PAD.r} y1={y(hi)} y2={y(hi)} className="habit-chart__grid" />
        <text x={PAD.l + 10} y={y(hi) + 4} className="habit-chart__tick" textAnchor="end">{numShort(hi)}</text>
        <text x={PAD.l + 10} y={y(lo) + 4} className="habit-chart__tick" textAnchor="end">{numShort(lo)}</text>
        <ChartColumns bs={bs} win={win} period={period} left={left} onHit={setHit}>
          {line.map(p => p.min !== p.max && <line key={`w${p.i}`} x1={p.x} x2={p.x} y1={y(p.min)} y2={y(p.max)} className="habit-chart__whisker" />)}
          <polyline points={line.map(p => `${p.x},${y(p.avg)}`).join(' ')} className="habit-chart__line" />
          {line.map(p => <circle key={p.i} cx={p.x} cy={y(p.avg)} r={p === shown ? 5 : 4} className="habit-chart__dot" />)}
        </ChartColumns>
      </svg>
    </figure>
  )
}

const DAY_MIN = 1440
const CLOCK_TICKS: [number, string][] = [[0, '12a'], [360, '6a'], [720, '12p'], [1080, '6p'], [1440, '12a']]

/** When in the day, period by period: a dot per time it happened (midnight at the top), so drift and a second dose show. */
function TimeChart({ buckets: bs, win, times, period }: { buckets: HabitBucket[]; win: Win; times: number[][]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 8
  const { cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const y = (min: number) => PAD.t + (min / DAY_MIN) * plotH
  const vis = shownRange(win)
  const lastWith = [...vis].reverse().find(i => times[i].length) ?? win.first + win.n - 1
  const shown = readIndex(bs, win, hit, lastWith)
  const list = times[shown] ?? []
  return (
    <figure className="habit-chart habit-chart--time">
      <figcaption className="habit-chart__read"><b>{bucketLabel(bs[shown], period)}</b> {list.length ? [...list].sort((a, b) => a - b).map(minuteClock).join(', ') : '—'}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: ${times[i].map(minuteClock).join(', ') || 'none'}`).join('; ')}>
        {CLOCK_TICKS.map(([m, label]) => (
          <g key={`${m}${label}`}>
            <line x1={left} x2={W - PAD.r} y1={y(m)} y2={y(m)} className="habit-chart__grid" />
            <text x={left - 4} y={y(m) + 3} className="habit-chart__tick" textAnchor="end">{label}</text>
          </g>
        ))}
        <ChartColumns bs={bs} win={win} period={period} left={left} onHit={setHit}>
          {times.map((list, i) => list.map((m, k) => <circle key={`${bs[i].start}:${k}`} cx={cx(i)} cy={y(m)} r={i === shown ? 4.5 : 3.5} className="habit-chart__dot" />))}
        </ChartColumns>
      </svg>
    </figure>
  )
}

/**
 * Duration: per period, the time spent in all (bars) and the average session (dots), on one time
 * scale; the average a period as a dashed line. A tap reads a period out.
 */
function SpentChart({ buckets: bs, win, period, now, durations }: { buckets: HabitBucket[]; win: Win; period: HabitPeriod; now: number; durations?: DurationStats }) {
  const [hit, setHit] = useState<number | null>(null)
  const left = PAD.l + 14
  const { step, cx } = columns(win, left)
  const plotH = H - PAD.t - PAD.b
  const spent = useMemo(() => spentByBucket(bs), [bs])
  const vis = shownRange(win)
  const max = useEased(Math.max(60_000, ...vis.map(i => spent[i].totalMs)))
  const y = (ms: number) => PAD.t + plotH - (ms / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = readIndex(bs, win, hit, win.first + win.n - 1)
  const sh = spent[shown]
  // Over the whole periods in view, as the tile's.
  const inView = vis.map(i => bs[i])
  const perPeriod = (durations && avgPerPeriod(usualSpent(inView, durations), inView, now, durations.since)) ?? 0
  return (
    <figure className="habit-chart habit-chart--spent">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(bs[shown], period)}</b> {sh.totalMs ? `${formatDurationShort(sh.totalMs)}${sh.sessions > 1 ? ` in ${sh.sessions} · avg ${formatDurationShort(sh.avgMs!)}` : ''}` : '—'}
        <span className="habit-chart__key"><i className="is-spent" /> {HABIT_UI.spentTotal} <i className="is-avg" /> {HABIT_UI.spentAvg}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img"
        aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: ${formatDurationShort(spent[i].totalMs)}${spent[i].sessions ? `, ${spent[i].sessions} sessions` : ''}`).join(', ')}>
        <line x1={left} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={left} x2={W - PAD.r} y1={y(max)} y2={y(max)} className="habit-chart__grid" />
        <text x={left - 4} y={y(max) + 4} className="habit-chart__tick" textAnchor="end">{formatDurationShort(max)}</text>
        <text x={left - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        {perPeriod > 0 && <line x1={left} x2={W - PAD.r} y1={y(perPeriod)} y2={y(perPeriod)} className="habit-chart__avg"><title>{`Avg a ${period}: ${formatDurationShort(perPeriod)}`}</title></line>}
        <ChartColumns bs={bs} win={win} period={period} left={left} onHit={setHit}>
          {spent.map((x, i) => x.totalMs > 0 && (
            <g key={bs[i].start} className={i === shown ? 'is-hit' : undefined}>
              <path d={barPath(cx(i) - bw / 2, y(x.totalMs), bw, y(0) - y(x.totalMs))} className="habit-chart__bar" />
              {x.sessions > 1 && <circle cx={cx(i)} cy={y(x.avgMs!)} r={i === shown ? 4.5 : 3.5} className="habit-chart__dot" />}
            </g>
          ))}
        </ChartColumns>
      </svg>
    </figure>
  )
}

/** A length in the Duration tile; none reads "—", not "0s". */
const spentText = (ms: number) => (ms > 0 ? formatDurationShort(ms) : '—')

/** As a todo: per period, those whose time came as the outline, the done ones filled (never how late: a ✓ is often only recorded late). */
function DoneChart({ buckets: bs, win, done, period }: { buckets: HabitBucket[]; win: Win; done: DoneBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const { step, cx } = columns(win)
  const plotH = H - PAD.t - PAD.b
  const vis = shownRange(win)
  const max = useEased(Math.max(1, ...vis.map(i => Math.max(done[i].planned, done[i].done))))
  const top = Math.round(max)
  const y = (n: number) => PAD.t + plotH - (n / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = readIndex(bs, win, hit, win.first + win.n - 1)
  const d = done[shown]
  return (
    <figure className="habit-chart habit-chart--done">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(bs[shown], period)}</b> {d.planned ? `${d.done} of ${d.planned} done` : '—'}{d.missed ? ` · ${d.missed} not done` : ''}
        <span className="habit-chart__key"><i className="is-done is-todo" /> done <i className="is-plan" /> planned</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: ${done[i].done} of ${done[i].planned} done`).join('; ')}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(top)} y2={y(top)} className="habit-chart__grid" />
        <text x={PAD.l - 4} y={y(top) + 4} className="habit-chart__tick" textAnchor="end">{top}</text>
        <text x={PAD.l - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        <ChartColumns bs={bs} win={win} period={period} left={PAD.l} onHit={setHit}>
          {done.map((x, i) => (
            <g key={bs[i].start} className={i === shown ? 'is-hit' : undefined}>
              {x.planned > 0 && <rect x={cx(i) - bw / 2 - 1.5} y={y(x.planned) - 1.5} width={bw + 3} height={y(0) - y(x.planned) + 1.5} rx={4} className="habit-chart__plan" />}
              {x.done > 0 && <path d={barPath(cx(i) - bw / 2, y(x.done), bw, y(0) - y(x.done))} className="habit-chart__bar habit-chart__bar--todo" />}
            </g>
          ))}
        </ChartColumns>
      </svg>
    </figure>
  )
}

/** Snoozes per period as bars, how many times it rang as the outline behind. */
function SnoozeChart({ buckets: bs, win, snoozed, period }: { buckets: HabitBucket[]; win: Win; snoozed: SnoozeBucket[]; period: HabitPeriod }) {
  const [hit, setHit] = useState<number | null>(null)
  const { step, cx } = columns(win)
  const plotH = H - PAD.t - PAD.b
  const vis = shownRange(win)
  const max = useEased(Math.max(1, ...vis.map(i => Math.max(snoozed[i].snoozes, snoozed[i].rang))))
  const top = Math.round(max)
  const y = (n: number) => PAD.t + plotH - (n / max) * plotH
  const bw = Math.max(3, Math.min(18, step - 2))
  const shown = readIndex(bs, win, hit, win.first + win.n - 1)
  const s = snoozed[shown]
  return (
    <figure className="habit-chart habit-chart--snooze">
      <figcaption className="habit-chart__read">
        <b>{bucketLabel(bs[shown], period)}</b> {s.rang ? `rang ${s.rang} · snoozed ${s.snoozes}` : '—'}
        <span className="habit-chart__key"><i className="is-done" /> snoozes <i className="is-plan" /> rang</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="habit-chart__svg" role="img" aria-label={vis.map(i => `${bucketLabel(bs[i], period)}: rang ${snoozed[i].rang}, snoozed ${snoozed[i].snoozes}`).join('; ')}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} className="habit-chart__base" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(top)} y2={y(top)} className="habit-chart__grid" />
        <text x={PAD.l - 4} y={y(top) + 4} className="habit-chart__tick" textAnchor="end">{top}</text>
        <text x={PAD.l - 4} y={y(0) + 4} className="habit-chart__tick" textAnchor="end">0</text>
        <ChartColumns bs={bs} win={win} period={period} left={PAD.l} onHit={setHit}>
          {snoozed.map((x, i) => (
            <g key={bs[i].start} className={i === shown ? 'is-hit' : undefined}>
              {x.rang > 0 && <rect x={cx(i) - bw / 2 - 1.5} y={y(x.rang) - 1.5} width={bw + 3} height={y(0) - y(x.rang) + 1.5} rx={4} className="habit-chart__plan" />}
              {x.snoozes > 0 && <path d={barPath(cx(i) - bw / 2, y(x.snoozes), bw, y(0) - y(x.snoozes))} className="habit-chart__bar habit-chart__bar--snooze" />}
            </g>
          ))}
        </ChartColumns>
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
      // eslint-disable-next-line no-restricted-syntax -- its habit is the page's title: only what was typed adds to it
      .map(p => ({ id: `plan:${p.todoId}`, instId: act.todoAtId(p.todoId), ts: p.ts!, label: entities.getTodo(p.todoId)?.ownName ?? '', plan: true, lasted: undefined }))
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
