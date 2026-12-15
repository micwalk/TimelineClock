// Done at a past time (docs/prd_habits.md §2.7: "I took it 30 min ago, the todo was an hour ago,
// I never tapped it"): its time, 15m, 30m or 1h ago, or a typed time ("8:30a", "40m ago"); the
// submit says where the ✓ lands. On a todo's ringing card (Done earlier…) and in its Todos panel.
import { HABIT_UI, MARKS } from '../../config/labels.ts'
import { formatClockCompact, formatDurationShort } from '../../domain/format.ts'
import { MINUTE } from '../../domain/time.ts'
import { parseDoneAt } from '../../domain/todos.ts'
import * as act from '../../store/actions.ts'
import { PhraseBox } from './PhraseBox.tsx'

const AGO_MIN = [15, 30, 60]

export function DoneAtBox({ todoId, plannedTs, onDone }: { todoId: string; plannedTs?: number; onDone?: () => void }) {
  const now = act.nowTime()
  const done = (at: number) => { act.doneTodoAt(todoId, at); onDone?.() }
  const clock = (ts: number) => formatClockCompact(ts, false)
  return (
    <div className="done-at" data-no-pan>
      <span className="done-at__title">{HABIT_UI.doneAt}</span>
      <div className="done-at__choices">
        {plannedTs !== undefined && plannedTs < now && (
          <button type="button" className="done-at__choice glow-box" onClick={() => done(plannedTs)}>
            {HABIT_UI.atItsTime}<small className="mono">{clock(plannedTs)}</small>
          </button>
        )}
        {AGO_MIN.map(m => (
          <button key={m} type="button" className="done-at__choice glow-box" onClick={() => done(now - m * MINUTE)}>
            {HABIT_UI.ago(formatDurationShort(m * MINUTE))}<small className="mono">{clock(now - m * MINUTE)}</small>
          </button>
        ))}
      </div>
      <PhraseBox<number>
        className="done-at__box"
        word={() => HABIT_UI.doneAt}
        name={read => (read === null ? HABIT_UI.doneAt : `${HABIT_UI.doneAt} ${clock(read)}`)}
        placeholder={HABIT_UI.doneAtBox}
        parse={text => parseDoneAt(text, act.nowTime())}
        go={read => `→ ${MARKS.todoDone} ${clock(read)}`}
        onSubmit={done}
      />
    </div>
  )
}
