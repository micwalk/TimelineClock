// A repeating todo's settings in its panel (TodosList RepeatPick): a dynamic interval's gaps, what may
// be done and how long until the next (docs/prd_reminders.md §2.2; also in a chip's ⟳ tool), what the
// next one counts from, and Ring again until done (§2.4).
import { useState } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import type { SeriesRecord } from '../../domain/series.ts'
import { NAG_MAX, NAG_MIN, nextAfterDone } from '../../domain/series.ts'
import type { GapChoice } from '../../domain/choices.ts'
import { MAX_CHOICES } from '../../domain/choices.ts'
import { formatDurationShort } from '../../domain/format.ts'
import { parseTimerInput } from '../../domain/quickCreate.ts'
import { MINUTE } from '../../domain/time.ts'
import { CHOICE_UI, TODO_UI } from '../../config/labels.ts'
import * as act from '../../store/actions.ts'
import { InfoTip } from '../common/InfoTip.tsx'

const gapText = (ms: number) => formatDurationShort(ms).replace(/\s/g, '')
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * A dynamic interval, where Every stands for a plain one: "4 then 3h", "8 then 6h", and "Otherwise
 * 3h" for a Done that is neither. A tap on one changes it in the two boxes under them, which are
 * open from the start while there are none.
 */
export function DynamicGaps({ gaps, usualMs, onSet }: {
  gaps: readonly GapChoice[]
  /** Otherwise: the interval underneath. */
  usualMs: number
  onSet: (gaps: GapChoice[], usualMs?: number) => void
}) {
  /** What the boxes are for: one of the gaps, Otherwise, or a new one. */
  const [editing, setEditing] = useState<{ was: string } | 'usual' | 'new' | null>(null)
  const [choice, setChoice] = useState('')
  const [gap, setGap] = useState('')
  const what = editing ?? (gaps.length === 0 ? 'new' : null)
  const was = what && typeof what === 'object' ? what.was : null
  const word = choice.trim()
  const ms = parseTimerInput(gap)
  const good = ms !== null && ms >= MINUTE
  const there = gaps.some(g => same(g.choice, word))
  const ready = good && (what === 'usual' || (!!word && (was !== null || there || gaps.length < MAX_CHOICES)))
  const edit = (to: { was: string } | 'usual' | 'new', c: string, g: string) => { setEditing(to); setChoice(c); setGap(g) }
  const save = () => {
    if (!ready) return
    if (what === 'usual') onSet([...gaps], ms!)
    else {
      const one = { choice: word, ms: ms! }
      const at = gaps.findIndex(g => same(g.choice, was ?? word))
      // In its place; a name another one had takes that one over.
      onSet(at < 0 ? [...gaps, one] : gaps.map((g, k) => (k === at ? one : g)).filter((g, k) => k === at || !same(g.choice, word)))
    }
    edit('new', '', '')
    setEditing(null)
  }
  return (
    <div className="todo-next-pick choice-setup" role="group" aria-label={CHOICE_UI.head}>
      <span className="todo-next-pick__label">{CHOICE_UI.head} <InfoTip label={CHOICE_UI.about}>{CHOICE_UI.headHint}</InfoTip></span>
      <div className="choice-setup__list">
        {gaps.map(g => (
          <span key={g.choice} className={`choice-setup__item${was === g.choice ? ' is-on' : ''}`}>
            <button type="button" className="choice-setup__edit" title={CHOICE_UI.edit(g.choice)} onClick={() => edit({ was: g.choice }, g.choice, gapText(g.ms))}>
              <b>{g.choice}</b> {CHOICE_UI.then} {formatDurationShort(g.ms)}
            </button>
            <button type="button" className="choice-setup__x" aria-label={CHOICE_UI.remove(g.choice)} title={CHOICE_UI.remove(g.choice)}
              onClick={() => { setEditing(null); onSet(gaps.filter(x => x !== g)) }}><XMarkIcon aria-hidden /></button>
          </span>
        ))}
        {gaps.length > 0 && (
          <span className={`choice-setup__item choice-setup__item--usual${what === 'usual' ? ' is-on' : ''}`}>
            <button type="button" className="choice-setup__edit" title={CHOICE_UI.otherwiseTitle} onClick={() => edit('usual', '', gapText(usualMs))}>
              {CHOICE_UI.otherwise} {formatDurationShort(usualMs)}
            </button>
          </span>
        )}
        {!what && gaps.length < MAX_CHOICES && (
          <button type="button" className="choice-setup__add" aria-label={CHOICE_UI.add} title={CHOICE_UI.add} onClick={() => edit('new', '', '')}><PlusIcon aria-hidden /></button>
        )}
      </div>
      {what && (
        <form className="choice-setup__form" onSubmit={e => { e.preventDefault(); save() }}>
          {what === 'usual' ? <span>{CHOICE_UI.otherwise}</span> : <>
            <input className="choice-setup__box" value={choice} onChange={e => setChoice(e.target.value)} onKeyDown={e => e.stopPropagation()} aria-label={CHOICE_UI.choiceLabel} placeholder={CHOICE_UI.choicePlaceholder} maxLength={24} autoComplete="off" autoFocus={what === 'new'} />
            <span>{CHOICE_UI.then}</span>
          </>}
          <input key={was ?? String(what)} className="choice-setup__box mono" value={gap} onChange={e => setGap(e.target.value)} onKeyDown={e => e.stopPropagation()} aria-label={CHOICE_UI.gapLabel} placeholder={CHOICE_UI.gapPlaceholder} aria-invalid={!!gap && !good} autoComplete="off"
            autoFocus={what !== 'new'} onFocus={e => e.currentTarget.select()} />
          <button type="submit" className="repeat-unit is-on" disabled={!ready}>{what === 'usual' || was !== null || there ? CHOICE_UI.save : CHOICE_UI.addOne}</button>
        </form>
      )}
    </div>
  )
}

/** When the next one comes: on its schedule, or one repeat after this one is done (owner 2026-12-12). A dynamic one is always from done, so it has none of this. */
export function NextFrom({ series }: { series: SeriesRecord }) {
  return (
    <div className="todo-next-pick" role="group" aria-label={TODO_UI.nextOne}>
      <span className="todo-next-pick__label">{TODO_UI.nextOne}</span>
      <div className="repeat-units">
        {(['schedule', 'done'] as const).map(w => {
          const on = (w === 'done') === nextAfterDone(series)
          return (
            <button key={w} type="button" className={`repeat-unit${on ? ' is-on' : ''}`} aria-pressed={on}
              title={w === 'done' ? TODO_UI.afterDoneTitle : TODO_UI.onScheduleTitle} onClick={() => act.setTodoRepeatAfter(series.id, w)}>
              {w === 'done' ? TODO_UI.afterDone : TODO_UI.onSchedule}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const NAGS = [5, 10, 15, 30, 60]

export function RingAgain({ series }: { series: SeriesRecord }) {
  const min = series.todo?.nagMin
  // One set elsewhere (an import) shows too.
  const list = min && !NAGS.includes(min) && min >= NAG_MIN && min <= NAG_MAX ? [...NAGS, min].sort((a, b) => a - b) : NAGS
  return (
    <div className="todo-next-pick" role="group" aria-label={CHOICE_UI.nag}>
      <span className="todo-next-pick__label">{CHOICE_UI.nag} <InfoTip label={CHOICE_UI.about}>{CHOICE_UI.nagHint}</InfoTip></span>
      <div className="repeat-units">
        <button type="button" className={`repeat-unit${min ? '' : ' is-on'}`} aria-pressed={!min} onClick={() => act.setSeriesNag(series.id, null)}>{CHOICE_UI.nagOff}</button>
        {list.map(m => (
          <button key={m} type="button" className={`repeat-unit${m === min ? ' is-on' : ''}`} aria-pressed={m === min} onClick={() => act.setSeriesNag(series.id, m)}>{formatDurationShort(m * MINUTE)}</button>
        ))}
      </div>
    </div>
  )
}
