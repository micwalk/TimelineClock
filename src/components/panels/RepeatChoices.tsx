// In a repeating todo's panel (TodosList RepeatPick): its choices, each with the gap to the next one
// (docs/prd_reminders.md §2.2), only for one counted from done every so long; and Ring again until
// done (§2.4). Typing a choice that is there changes its gap.
import { useState } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/20/solid'
import type { SeriesRecord } from '../../domain/series.ts'
import { NAG_MAX, NAG_MIN, nextAfterDone, takesGaps } from '../../domain/series.ts'
import { MAX_CHOICES } from '../../domain/choices.ts'
import { formatDurationShort } from '../../domain/format.ts'
import { parseTimerInput } from '../../domain/quickCreate.ts'
import { MINUTE } from '../../domain/time.ts'
import { CHOICE_UI } from '../../config/labels.ts'
import * as act from '../../store/actions.ts'
import { InfoTip } from '../common/InfoTip.tsx'

export function RepeatChoices({ series }: { series: SeriesRecord }) {
  const gaps = series.todo?.gaps ?? []
  const [choice, setChoice] = useState('')
  const [gap, setGap] = useState('')
  const [open, setOpen] = useState(false)
  if (!nextAfterDone(series) || !takesGaps(series.repeat)) return null
  const word = choice.trim()
  const ms = parseTimerInput(gap)
  const replaces = gaps.some(g => g.choice.toLowerCase() === word.toLowerCase())
  const ready = !!word && ms !== null && ms >= MINUTE && (replaces || gaps.length < MAX_CHOICES)
  const add = () => {
    if (!ready) return
    act.setSeriesGaps(series.id, [...gaps.filter(g => g.choice.toLowerCase() !== word.toLowerCase()), { choice: word, ms: ms! }])
    setChoice('')
    setGap('')
  }
  return (
    <div className="todo-next-pick choice-setup" role="group" aria-label={CHOICE_UI.head}>
      <span className="todo-next-pick__label">{CHOICE_UI.head} <InfoTip label={CHOICE_UI.about}>{CHOICE_UI.headHint}</InfoTip></span>
      <div className="choice-setup__list">
        {gaps.map(g => (
          <span key={g.choice} className="choice-setup__item">
            <button type="button" className="choice-setup__edit" title={CHOICE_UI.edit(g.choice)} onClick={() => { setOpen(true); setChoice(g.choice); setGap(formatDurationShort(g.ms).replace(/\s/g, '')) }}>
              <b>{g.choice}</b> {CHOICE_UI.then} {formatDurationShort(g.ms)}
            </button>
            <button type="button" className="choice-setup__x" aria-label={CHOICE_UI.remove(g.choice)} title={CHOICE_UI.remove(g.choice)}
              onClick={() => act.setSeriesGaps(series.id, gaps.filter(x => x !== g))}><XMarkIcon aria-hidden /></button>
          </span>
        ))}
        {!open && gaps.length < MAX_CHOICES && (
          <button type="button" className="choice-setup__add" onClick={() => setOpen(true)}><PlusIcon aria-hidden /> {CHOICE_UI.add}</button>
        )}
      </div>
      {open && (
        <form className="choice-setup__form" onSubmit={e => { e.preventDefault(); add() }}>
          <input className="choice-setup__box" value={choice} onChange={e => setChoice(e.target.value)} onKeyDown={e => e.stopPropagation()} aria-label={CHOICE_UI.choiceLabel} placeholder={CHOICE_UI.choicePlaceholder} maxLength={24} autoComplete="off" autoFocus />
          <span>{CHOICE_UI.then}</span>
          <input className="choice-setup__box mono" value={gap} onChange={e => setGap(e.target.value)} onKeyDown={e => e.stopPropagation()} aria-label={CHOICE_UI.gapLabel} placeholder={CHOICE_UI.gapPlaceholder} aria-invalid={!!gap && ms === null} autoComplete="off" />
          <button type="submit" className="repeat-unit is-on" disabled={!ready}>{replaces ? CHOICE_UI.save : CHOICE_UI.addOne}</button>
        </form>
      )}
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
