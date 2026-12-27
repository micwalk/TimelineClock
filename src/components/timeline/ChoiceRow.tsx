// The row over a selected chip that says which one it is (docs/prd_reminders.md §2.1, §2.2): its
// emoji's names, until it says one (or while the emoji strip is open), and its repeat's choices, each
// with the gap it sets. Picked, both go into its name ("Med A 8"); nothing else is stored.
import type { InstantRecord } from '../../domain/entities.ts'
import { choiceIn, nameIn } from '../../domain/choices.ts'
import type { GapChoice } from '../../domain/choices.ts'
import { formatDurationShort } from '../../domain/format.ts'
import * as act from '../../store/actions.ts'
import { CHOICE_UI } from '../../config/labels.ts'

export function ChoiceRow({ inst, names, gaps, raised }: { inst: InstantRecord; names: string[]; gaps?: readonly GapChoice[]; /** The emoji strip is open: this sits over it. */ raised: boolean }) {
  /* eslint-disable no-restricted-syntax -- which it says, read from what was typed */
  const name = nameIn(inst.ownName, names)
  const choice = choiceIn(inst.ownName, gaps)?.choice
  /* eslint-enable no-restricted-syntax */
  return (
    <div className={`choice-row glow-box${raised ? ' is-raised' : ''}`} data-no-pan role="toolbar" aria-label={CHOICE_UI.row}
      onMouseDown={e => e.preventDefault()} onClick={e => e.stopPropagation()}>
      {names.length > 0 && (
        <span className="choice-row__names">
          {names.map(n => (
            <button key={n} type="button" className={`choice-row__btn${n === name ? ' is-on' : ''}`} aria-pressed={n === name} title={CHOICE_UI.pickName(n)}
              onClick={() => { act.endNaming(); act.pickName(inst.id, n === name ? null : n) }}>{n}</button>
          ))}
        </span>
      )}
      {gaps && (
        <span className="choice-row__gaps">
          {gaps.map(g => {
            const gap = formatDurationShort(g.ms)
            const on = g.choice === choice
            return (
              <button key={g.choice} type="button" className={`choice-row__btn${on ? ' is-on' : ''}`} aria-pressed={on}
                aria-label={on ? CHOICE_UI.unpick(g.choice) : CHOICE_UI.pick(g.choice, gap)} title={on ? CHOICE_UI.unpick(g.choice) : CHOICE_UI.pick(g.choice, gap)}
                onClick={() => { act.endNaming(); act.setChoice(inst.id, on ? null : g.choice) }}>
                {g.choice}<span className="choice-row__gap" aria-hidden>{gap}</span>
              </button>
            )
          })}
        </span>
      )}
    </div>
  )
}
