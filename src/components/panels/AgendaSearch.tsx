// The search box at the top of the Agenda (owner 2026-12-26): it searches the tab that is open, and
// only that one; the words stay as you change tabs. The lists filter themselves (hooks/useAgendaSearch).
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { AGENDA_UI } from '../../config/labels.ts'
import { ui, useUi } from '../../store/ui.ts'
import { IconButton } from '../common/IconButton.tsx'

export function AgendaSearch() {
  const q = useUi(s => s.agendaFilter.q)
  const label = useUi(s => AGENDA_UI.search[s.listTab])
  const search = (text: string) => {
    ui.setAgendaFilter({ q: text })
    // From a habit's page (or All activity, or the review), back to the list it searches.
    const u = useUi.getState()
    if (text.trim() && u.listTab === 'habits') {
      if (u.habitOpen) ui.openHabit(null)
      if (u.tagReviewOpen) ui.setTagReviewOpen(false)
    }
  }
  return (
    <label className="agenda-search" role="search">
      <MagnifyingGlassIcon className="agenda-search__icon" aria-hidden />
      <input type="search" value={q} placeholder={label} aria-label={label} enterKeyHint="search" autoComplete="off"
        onChange={e => search(e.target.value)}
        onKeyDown={e => {
          // Esc empties the box; empty, it does what it does anywhere (closes the drawer). Tab stays the drawer's.
          if (e.key === 'Tab' || (e.key === 'Escape' && !q)) return
          e.stopPropagation()
          if (e.key === 'Escape') ui.clearAgendaSearch()
          // Enter puts a phone's keyboard away: the list is already searched.
          if (e.key === 'Enter') e.currentTarget.blur()
        }} />
      {q && <IconButton icon={XMarkIcon} label={AGENDA_UI.clearSearch} color="var(--ink-dim)" bare className="agenda-search__clear" onClick={() => ui.clearAgendaSearch()} />}
    </label>
  )
}

/** Where a list found nothing. */
export const NothingFound = () => <p className="list-empty">{AGENDA_UI.nothingFound}</p>
