// Settings › Data › Start over: reset settings, delete all alarms, delete all data, or all of it,
// each only once "reset" is typed (domain/reset). Data and alarms go as one undoable step, and the
// toast after offers Undo; settings never are history.
import { useState } from 'react'
import { useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { alarmCount, confirmsReset, dataCounts } from '../../domain/reset.ts'
import { timelineZone } from '../../domain/places.ts'
import { HISTORY_COPY, RESET_UI } from '../../config/labels.ts'

type Wipe = 'settings' | 'alarms' | 'data' | 'everything'
const WIPES: readonly Wipe[] = ['settings', 'alarms', 'data', 'everything']

export function StartOver() {
  const [wipe, setWipe] = useState<Wipe | null>(null)
  const [typed, setTyped] = useState('')
  const open = (w: Wipe) => { setWipe(w === wipe ? null : w); setTyped('') }
  const close = () => { setWipe(null); setTyped('') }

  const run = () => {
    if (!wipe || !confirmsReset(typed)) return
    const w = wipe
    close()
    const zoneBefore = timelineZone(useSettings.getState().zones)
    const scrollTop = document.querySelector('.settings__panel')?.scrollTop ?? null
    if (w === 'alarms') act.deleteAllAlarms()
    if (w === 'data' || w === 'everything') act.deleteAllData()
    if (w === 'settings' || w === 'everything') act.resetSettings()
    const undo = w === 'settings' ? undefined : { label: HISTORY_COPY.undo, run: act.undo }
    ui.showToast(RESET_UI[w].done, undo)
    // Back to the phone's zone remounts the app (ZonedApp): open Settings again where it was.
    if (timelineZone(useSettings.getState().zones) !== zoneBefore) ui.openSettings('data', scrollTop)
  }

  return (
    <div className="start-over" role="group" aria-label={RESET_UI.title}>
      <h4 className="start-over__title">{RESET_UI.title}</h4>
      <p className="start-over__intro">{RESET_UI.intro}</p>
      <div className="data-settings__buttons">
        {WIPES.map(w => (
          <button key={w} type="button" aria-expanded={wipe === w} className={`settings__action settings__action--plain start-over__pick glow-box${wipe === w ? ' is-on' : ''}`} onClick={() => open(w)}>
            {RESET_UI[w].button}
          </button>
        ))}
      </div>
      {wipe && <Confirm wipe={wipe} typed={typed} onType={setTyped} onCancel={close} onRun={run} />}
    </div>
  )
}

function Confirm({ wipe, typed, onType, onCancel, onRun }: { wipe: Wipe; typed: string; onType: (t: string) => void; onCancel: () => void; onRun: () => void }) {
  const instants = useEntities(s => s.instants)
  const spans = useEntities(s => s.spans)
  const groups = useEntities(s => s.groups)
  const collections = useEntities(s => s.collections)
  const todos = useEntities(s => s.todos)
  const tags = useEntities(s => s.tags)
  const what = wipe === 'alarms' ? RESET_UI.alarms.what(alarmCount(instants))
    : wipe === 'data' ? RESET_UI.data.what(dataCounts({ instants, spans, groups, collections, todos, tags }))
    : RESET_UI[wipe].what
  const ok = confirmsReset(typed)
  return (
    <form className="data-settings__import start-over__confirm" onSubmit={e => { e.preventDefault(); onRun() }}>
      <p className="data-settings__summary">{what}{wipe === 'alarms' || wipe === 'data' ? ` ${RESET_UI.undoNote}` : ''}</p>
      <input
        className="start-over__input"
        aria-label={RESET_UI.typeIt}
        placeholder={RESET_UI.typeIt}
        value={typed}
        autoFocus
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={e => onType(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}
      />
      <div className="data-settings__buttons">
        <button type="button" className="settings__action settings__action--plain glow-box" onClick={onCancel}>{RESET_UI.cancel}</button>
        <button type="submit" className="settings__action start-over__go glow-box" disabled={!ok}>{RESET_UI[wipe].go}</button>
      </div>
    </form>
  )
}
