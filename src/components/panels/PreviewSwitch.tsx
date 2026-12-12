// TC Preview only (the Android test app for pull requests, docs/android.md): which preview this
// is, and a button to load another, so switching doesn't depend on the launcher shortcut; and
// Refresh, to load a PR's latest deploy now rather than at the next hourly check (services/pwaUpdate).
import { useState } from 'react'
import { useShell } from '../../store/shell.ts'
import { isPreviewShell, previewNumber } from '../../domain/version.ts'
import { changePreview } from '../../services/nativeShell.ts'
import { refreshApp } from '../../services/pwaUpdate.ts'

export function PreviewSwitch() {
  const preview = useShell(s => isPreviewShell(s.shellVersion))
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  if (!preview) return null
  const pr = previewNumber(window.location.hostname)
  return (
    <section className="settings__group">
      <h3>TC Preview</h3>
      <div className="settings__row">
        <span>{pr !== null ? `Preview of PR #${pr}` : `Loading ${window.location.hostname}`}</span>
        <button type="button" className="settings__action settings__action--plain glow-box preview-switch__btn"
          onClick={async () => setFailed(!(await changePreview()))}>Change preview</button>
        <button type="button" className="settings__action settings__action--plain glow-box preview-switch__btn" disabled={refreshing}
          title="Load this preview's latest version now" onClick={() => { setRefreshing(true); void refreshApp() }}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      {failed && <p className="sky-settings__note">This preview app can’t switch from here: long-press its icon › Change preview.</p>}
    </section>
  )
}
