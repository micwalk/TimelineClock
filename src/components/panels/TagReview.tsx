// The review of names with emoji (docs/prd_habits.md §2.3): every instant and todo whose name has
// an emoji and no tag yet, grouped by emoji, each shown as it would read. A leading emoji is ticked;
// one in the middle or at the end waits for a tick. Apply tags the ticked ones (one undo step); every
// name shown is remembered as reviewed, so the card counts only new ones.
import { useMemo, useState } from 'react'
import { ArrowLeftIcon } from '@heroicons/react/20/solid'
import { HABIT_UI } from '../../config/labels.ts'
import type { TagReviewRow } from '../../domain/habits.ts'
import { emojiInNames, reviewGroups } from '../../domain/habits.ts'
import { storedInstants } from '../../domain/entities.ts'
import { zoneFmt } from '../../domain/zones.ts'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'

const key = (r: TagReviewRow) => `${r.kind}:${r.id}`

export function TagReview() {
  const instants = useEntities(s => s.instants)
  const todos = useEntities(s => s.todos)
  const reviewed = useSettings(s => s.tagReviewed)
  // The rows as they were when it opened: applying doesn't reshuffle what is on screen.
  const [rows] = useState(() => emojiInNames(storedInstants(instants), todos ?? [], new Set(reviewed)))
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map(r => [key(r), r.ticked])))
  const [options, setOptions] = useState<Record<string, number>>({})
  const option = (r: TagReviewRow) => (options[key(r)] ?? 0) % r.options.length
  const groups = useMemo(() => reviewGroups(rows, option), [rows, options]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = rows.filter(r => ticks[key(r)]).length
  const close = () => ui.setTagReviewOpen(false)
  const apply = () => {
    const n = act.applyTagReview(rows.map(r => ({ row: r, option: option(r), ticked: !!ticks[key(r)] })))
    close()
    ui.showToast(HABIT_UI.reviewDone(n ?? 0))
  }
  const setAll = (list: TagReviewRow[], on: boolean) => setTicks(t => ({ ...t, ...Object.fromEntries(list.map(r => [key(r), on])) }))
  return (
    <div className="tag-review" role="tabpanel">
      <div className="habit-page__head">
        <button type="button" className="habit-page__back" aria-label={HABIT_UI.back} onClick={close}><ArrowLeftIcon aria-hidden /></button>
        <h3 className="tag-review__title">{HABIT_UI.reviewTitle}</h3>
      </div>
      <p className="tag-review__help">{HABIT_UI.reviewHelp}</p>
      <div className="tag-review__list">
        {groups.map(g => {
          const on = g.rows.filter(r => ticks[key(r)]).length
          const all = on === g.rows.length
          return (
            <section key={g.tag} className="tag-review__group">
              <label className="tag-review__head">
                <input type="checkbox" checked={all} ref={el => { if (el) el.indeterminate = on > 0 && !all }} onChange={() => setAll(g.rows, !all)} />
                <span className="tag-review__emoji">{g.tag}</span>
                <span className="tag-review__count">{on} of {g.rows.length}</span>
              </label>
              {g.rows.map(r => {
                const o = r.options[option(r)]
                const ticked = !!ticks[key(r)]
                return (
                  <label key={key(r)} className={`tag-review__row${ticked ? ' is-on' : ''}`}>
                    <input type="checkbox" checked={ticked} onChange={() => setTicks(t => ({ ...t, [key(r)]: !ticked }))} />
                    <span className="tag-review__names">
                      <span className="tag-review__before">{r.label}</span>
                      <span className="tag-review__after">→ {r.options.length > 1
                        ? <button type="button" className="tag-review__cycle" title="Another emoji in this name" onClick={e => { e.preventDefault(); setOptions(x => ({ ...x, [key(r)]: option(r) + 1 })) }}>{o.tag}</button>
                        : <span className="tag-review__tag">{o.tag}</span>} {o.name || <i>unnamed</i>}</span>
                    </span>
                    <span className="tag-review__where">{HABIT_UI.place[o.place] || zoneFmt('review-day', { month: 'short', day: 'numeric' }).format(r.ts)}</span>
                  </label>
                )
              })}
            </section>
          )
        })}
      </div>
      <div className="tag-review__foot">
        <span>{HABIT_UI.reviewFoot}</span>
        <button type="button" className="glow-box" disabled={rows.length === 0} onClick={apply}>{HABIT_UI.apply(total)}</button>
      </div>
    </div>
  )
}
