// Undo and Redo in the control bar (store/history): a pair that always sits together, the
// traditional curved arrows. Their names say what they would take back or do again.
import type { CSSProperties } from 'react'
import { HISTORY_COPY } from '../../config/labels.ts'
import { useHistory } from '../../store/history.ts'
import * as act from '../../store/actions.ts'
import { RedoIcon, UndoIcon } from '../common/HistoryIcons.tsx'
import { CtlButton } from './CtlButton.tsx'

export function HistoryButtons({ style }: { style?: CSSProperties }) {
  const undo = useHistory(s => s.undo)
  const redo = useHistory(s => s.redo)
  return (
    <div className="ctl-history" role="group" aria-label={`${HISTORY_COPY.undo} and ${HISTORY_COPY.redo.toLowerCase()}`} style={style}>
      <CtlButton icon={UndoIcon} className="ctl-history__btn" label={HISTORY_COPY.undoWhat(undo)} title={`${HISTORY_COPY.undoWhat(undo)} (Ctrl+Z)`}
        disabled={!undo} onClick={act.undo} />
      <CtlButton icon={RedoIcon} className="ctl-history__btn" label={HISTORY_COPY.redoWhat(redo)} title={`${HISTORY_COPY.redoWhat(redo)} (Ctrl+Shift+Z)`}
        disabled={!redo} onClick={act.redo} />
    </div>
  )
}
