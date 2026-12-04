// How something repeats (domain/series Repeat): Once (when offered), Daily, Weekdays, Weekends,
// Monthly, Yearly, chosen days of the week (tap the letters), or every N days, weeks (alternating
// weeks: 2), months or years. Used by a chip's Repeat tool, a todo's panel and the Alarm button's
// picker. `anchor` is the date it repeats from (the instant's, or the alarm's first): a monthly
// repeat takes its day of the month, a yearly one its date, and an every-N cadence counts from it
// (domain/series anchorRepeat), so the instant being repeated is always one of its dates.
import type { Repeat } from '../../domain/series.ts'
import { EVERY_DAY, REPEAT_MAX_EVERY, WEEKDAYS, WEEKENDS, anchorRepeat, dateKey, ordinal, repeatEvery } from '../../domain/series.ts'

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Week order Monday first, as the letters read. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

const sameDays = (a: readonly number[], b: readonly number[]) => a.length === b.length && b.every(d => a.includes(d))

type Unit = 'interval' | 'weekly' | 'monthly' | 'yearly'
const UNITS: { unit: Unit; label: string }[] = [
  { unit: 'interval', label: 'days' }, { unit: 'weekly', label: 'weeks' }, { unit: 'monthly', label: 'months' }, { unit: 'yearly', label: 'years' },
]

const parse = (date: string) => date.split('-').map(Number) as [number, number, number]

export function RepeatPicker({ value, onChange, allowOnce = false, anchor = dateKey(Date.now()) }: {
  /** null: once (no repeat). */
  value: Repeat | null
  onChange: (r: Repeat | null) => void
  allowOnce?: boolean
  /** The date it repeats from ("YYYY-MM-DD"); today when not given. */
  anchor?: string
}) {
  const [ay, am, ad] = parse(anchor)
  const weekday = new Date(ay, am - 1, ad, 12).getDay()
  const pick = (r: Repeat) => onChange(anchorRepeat(r, anchor))
  const days = value?.kind === 'weekly' ? value.days : []
  const n = value ? repeatEvery(value) : 1
  // Every N (more than one) of a unit.
  const everyOn = !!value && n > 1
  const unit: Unit = value?.kind ?? 'interval'
  const preset = (p: readonly number[]) => value?.kind === 'weekly' && n <= 1 && sameDays(value.days, p)
  const toggleDay = (d: number) => {
    const next = days.includes(d) ? days.filter(x => x !== d) : [...days, d]
    if (next.length === 0) { if (allowOnce) onChange(null); return }
    pick({ kind: 'weekly', days: next, ...(value?.kind === 'weekly' && n > 1 ? { every: n } : {}) })
  }
  // Every `count` of `u`: weeks keep the days picked (else the anchor's).
  const everyOf = (u: Unit, count: number): Repeat => {
    const c = Math.min(REPEAT_MAX_EVERY[u], Math.max(2, count))
    if (u === 'interval') return { kind: 'interval', every: c }
    if (u === 'weekly') return { kind: 'weekly', days: days.length > 0 ? days : [weekday], every: c }
    return { kind: u, every: c }
  }
  const count = everyOn ? n : 2
  const chip = (label: string, on: boolean, act: () => void, title?: string) => (
    <button type="button" className={`repeat-chip glow-box${on ? ' is-on' : ''}`} aria-pressed={on} title={title} onClick={act}>{label}</button>
  )
  const monthName = new Date(ay, am - 1, ad, 12).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return (
    <div className="repeat-picker" role="group" aria-label="Repeat">
      <div className="repeat-picker__row">
        {allowOnce && chip('Once', value === null, () => onChange(null))}
        {chip('Daily', preset(EVERY_DAY), () => pick({ kind: 'weekly', days: [...EVERY_DAY] }))}
        {chip('Weekdays', preset(WEEKDAYS), () => pick({ kind: 'weekly', days: [...WEEKDAYS] }))}
        {chip('Weekends', preset(WEEKENDS), () => pick({ kind: 'weekly', days: [...WEEKENDS] }))}
        {chip('Monthly', value?.kind === 'monthly' && n <= 1, () => pick({ kind: 'monthly' }), `Every month on the ${ordinal(ad)}`)}
        {chip('Yearly', value?.kind === 'yearly' && n <= 1, () => pick({ kind: 'yearly' }), `Every year on ${monthName}`)}
      </div>
      <div className="repeat-picker__days">
        {WEEK.map(d => (
          <button key={d} type="button" className={`repeat-day glow-box${days.includes(d) ? ' is-on' : ''}`} aria-pressed={days.includes(d)}
            aria-label={DAY_LABELS[d]} onClick={() => toggleDay(d)}>{LETTERS[d]}</button>
        ))}
      </div>
      <div className="repeat-picker__every">
        {chip('Every', everyOn, () => pick(everyOf(unit, count)))}
        <button type="button" className="repeat-step" aria-label="Fewer" onClick={() => pick(everyOf(unit, count - 1))}>−</button>
        <span className="repeat-every mono" aria-live="polite">{count}</span>
        <button type="button" className="repeat-step" aria-label="More" onClick={() => pick(everyOf(unit, count + 1))}>+</button>
        <span className="repeat-units" role="group" aria-label="Unit">
          {UNITS.map(u => (
            <button key={u.unit} type="button" className={`repeat-unit${everyOn && unit === u.unit ? ' is-on' : ''}`} aria-pressed={everyOn && unit === u.unit}
              onClick={() => pick(everyOf(u.unit, count))}>{u.label}</button>
          ))}
        </span>
      </div>
    </div>
  )
}
