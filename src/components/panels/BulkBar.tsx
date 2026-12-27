// Several instants at once (the Instants tab's select mode, owner 2026-12-25): a keyword found, the
// rows ticked, then one change to them all: an emoji put on (or taken off), their names, a group, or gone. The
// bar sits under the list; an action opens in it, says what it will touch (domain/bulkEdit) and
// does it in one undoable step.
import { useMemo, useState } from 'react'
import { FaceSmileIcon, FolderIcon, PencilIcon, TrashIcon } from '@heroicons/react/20/solid'
import { planDelete, planRename, planTag, pickedInstants } from '../../domain/bulkEdit.ts'
import type { RenameEdit } from '../../domain/bulkEdit.ts'
import { DEFAULT_COLLECTION, collectionOf, seriesGroupLookup } from '../../domain/collections.ts'
import { splitLeadingTag } from '../../domain/habits.ts'
import { useEntities } from '../../store/entities.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { BULK_UI, HISTORY_COPY } from '../../config/labels.ts'
import { TagPickRow } from '../common/TagPicker.tsx'
import { useBackHandler } from '../../hooks/useBackHandler.ts'
import { GroupSelect } from './GroupSelect.tsx'

type Part = 'emoji' | 'rename' | 'group' | 'delete'

/** How many of the names a change makes are shown before it. */
const CHANGES_SHOWN = 3

/** Done: out of select mode, saying what happened, with Undo. */
function finish(text: string) {
  ui.setAgendaPicked(null)
  ui.showToast(text, { label: HISTORY_COPY.undo, run: act.undo })
}

/** The search word as a habit's name: "gym" → "Gym". */
const nameFrom = (q: string) => (q.trim() && !splitLeadingTag(q).tag ? q.trim()[0].toUpperCase() + q.trim().slice(1) : '')

function Notes({ lines }: { lines: string[] }) {
  const shown = lines.filter(Boolean)
  return shown.length === 0 ? null : <ul className="bulk-bar__notes">{shown.map(l => <li key={l}>{l}</li>)}</ul>
}

function Go({ label, danger, disabled, onBack, onGo }: { label: string; danger?: boolean; disabled?: boolean; onBack: () => void; onGo: () => void }) {
  return (
    <div className="bulk-bar__row">
      <button type="button" className="bulk-bar__back" onClick={onBack}>{BULK_UI.back}</button>
      <button type="button" className={`bulk-bar__go${danger ? ' is-danger' : ''}`} disabled={disabled} onClick={onGo}>{label}</button>
    </div>
  )
}

function EmojiPart({ picked, onBack }: { picked: ReadonlySet<string>; onBack: () => void }) {
  const data = useEntities()
  // Nothing picked yet, an emoji, or none (taking theirs off).
  const [choice, setChoice] = useState<{ tag: string | undefined } | null>(null)
  const [name, setName] = useState(() => nameFrom(useUi.getState().agendaFilter.q))
  const [replace, setReplace] = useState(false)
  const tag = choice?.tag
  const plan = useMemo(() => planTag(picked, tag, data, replace), [picked, tag, data, replace])
  const unnamed = !!tag && data.tags.find(t => t.id === tag)?.name === undefined
  const go = () => {
    if (!choice) return
    const n = act.bulkTag(picked, tag, { replace, name: unnamed ? name : undefined })
    finish(tag ? BULK_UI.tagged(tag, n) : BULK_UI.untagged(n))
  }
  return (
    <div className="bulk-bar__part">
      <TagPickRow id="bulk-emoji" current={tag} onSet={t => setChoice(t ? { tag: t } : null)} onName={(_t, n) => setName(n)} />
      <button type="button" className={`agenda-chip bulk-bar__off${choice && !tag ? ' is-on' : ''}`} aria-pressed={!!choice && !tag}
        onClick={() => setChoice(choice && !tag ? null : { tag: undefined })}>{BULK_UI.noEmoji}</button>
      {unnamed && (
        <label className="bulk-bar__row">
          <span>{BULK_UI.name}</span>
          <input className="row-edit__field bulk-bar__name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.stopPropagation()} />
        </label>
      )}
      {tag && plan.others > 0 && (
        <label className="bulk-bar__row bulk-bar__check">
          <input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} />
          <span>{BULK_UI.replace(plan.others)}</span>
        </label>
      )}
      {choice && (
        <Notes lines={[
          plan.series.length > 0 ? (tag ? BULK_UI.repeats : BULK_UI.repeatsOff)(plan.series.length) : '',
          plan.ends > 0 ? BULK_UI.ends(plan.ends) : '',
        ]} />
      )}
      <Go label={!choice ? BULK_UI.pickOne : tag ? BULK_UI.put(tag, plan.count) : BULK_UI.takeOff(plan.count)} disabled={!choice || plan.count === 0} onBack={onBack} onGo={go} />
    </div>
  )
}

function RenamePart({ picked, onBack }: { picked: ReadonlySet<string>; onBack: () => void }) {
  const instants = useEntities(s => s.instants)
  const [how, setHow] = useState<RenameEdit['how']>('end')
  const [added, setAdded] = useState('')
  // What the rows were found by is likely what changes.
  const [find, setFind] = useState(() => useUi.getState().agendaFilter.q.trim())
  const [text, setText] = useState('')
  const [numbersOnly, setNumbersOnly] = useState(true)
  const edit = useMemo<RenameEdit>(() => (how === 'end' ? { how, text: added, numbersOnly } : { how, find, text }), [how, added, numbersOnly, find, text])
  const plan = useMemo(() => {
    const p = planRename(picked, edit, instants)
    // None ends in a number: nothing to tell apart, so it goes on them all.
    return edit.how === 'end' && p.numbered === 0 ? planRename(picked, { ...edit, numbersOnly: false }, instants) : p
  }, [picked, edit, instants])
  const n = plan.changes.length
  const kinds = useMemo(() => {
    const by = new Map<string, { from: string; to: string; n: number }>()
    for (const c of plan.changes) {
      const k = by.get(c.from)
      if (k) k.n++
      else by.set(c.from, { from: c.from, to: c.to, n: 1 })
    }
    return [...by.values()].sort((a, b) => b.n - a.n)
  }, [plan])
  const go = () => {
    if (n === 0) return
    finish(BULK_UI.renamed(act.bulkRename(picked, how === 'end' && plan.numbered === 0 ? { ...edit, numbersOnly: false } as RenameEdit : edit)))
  }
  const field = (label: string, value: string, set: (v: string) => void, first: boolean, placeholder?: string) => (
    <label className="bulk-bar__row bulk-bar__field">
      <span>{label}</span>
      <input key={label} className="row-edit__field bulk-bar__name" value={value} placeholder={placeholder} autoFocus={first} autoCapitalize="off"
        onChange={e => set(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') go() }} />
    </label>
  )
  return (
    <div className="bulk-bar__part">
      <div className="habit-seg" role="radiogroup" aria-label={BULK_UI.renameHow}>
        {(['end', 'replace'] as const).map(k => (
          <button key={k} type="button" role="radio" aria-checked={how === k} className={how === k ? 'is-on' : ''} onClick={() => setHow(k)}>{k === 'end' ? BULK_UI.addEnd : BULK_UI.findReplace}</button>
        ))}
      </div>
      {how === 'end'
        ? field(BULK_UI.addText, added, setAdded, true, BULK_UI.addHint)
        : <>{field(BULK_UI.find, find, setFind, !find)}{field(BULK_UI.replaceWith, text, setText, !!find, BULK_UI.replaceHint)}</>}
      {how === 'end' && plan.numbered > 0 && plan.others > 0 && (
        <label className="bulk-bar__row bulk-bar__check">
          <input type="checkbox" checked={numbersOnly} onChange={e => setNumbersOnly(e.target.checked)} />
          <span>{BULK_UI.numbersOnly(plan.numbered, plan.numbered + plan.others)}</span>
        </label>
      )}
      <Notes lines={[
        ...kinds.slice(0, CHANGES_SHOWN).map(k => BULK_UI.change(k.from, k.to, k.n)),
        kinds.length > CHANGES_SHOWN ? BULK_UI.moreChanges(kinds.length - CHANGES_SHOWN) : '',
        plan.already > 0 ? BULK_UI.already(plan.already) : '',
        plan.unnamed > 0 && (how === 'end' ? added : find).trim() ? BULK_UI.unnamed(plan.unnamed) : '',
      ]} />
      <Go label={BULK_UI.renameN(n)} disabled={n === 0} onBack={onBack} onGo={go} />
    </div>
  )
}

function GroupPart({ picked, onBack }: { picked: ReadonlySet<string>; onBack: () => void }) {
  const { instants, collections, groups } = useEntities()
  const rows = pickedInstants(picked, instants)
  const lookup = seriesGroupLookup(groups)
  const from = rows.map(i => collectionOf(i, lookup) ?? DEFAULT_COLLECTION)
  // Starts on the group they share, if they do (nothing to move until another is picked).
  const [group, setGroup] = useState(() => (new Set(from).size === 1 ? from[0] : DEFAULT_COLLECTION))
  const n = from.filter(g => g !== group).length
  const label = collections.find(c => c.id === group)?.label ?? ''
  return (
    <div className="bulk-bar__part">
      <GroupSelect value={group} onChange={setGroup} />
      <Notes lines={[rows.some(i => i.seriesId || i.todo) ? BULK_UI.wholeRepeats : '']} />
      <Go label={n === 0 ? BULK_UI.pickGroup(label) : BULK_UI.move(n, label)} disabled={n === 0} onBack={onBack} onGo={() => { act.bulkMoveToGroup(picked, group); finish(BULK_UI.moved(n, label)) }} />
    </div>
  )
}

function DeletePart({ picked, onBack }: { picked: ReadonlySet<string>; onBack: () => void }) {
  const data = useEntities()
  const plan = useMemo(() => planDelete(picked, data, act.nowTime()), [picked, data])
  const n = plan.instants.length + plan.todos.length + plan.skips.length
  return (
    <div className="bulk-bar__part">
      <p className="bulk-bar__ask">{BULK_UI.ask(n)}</p>
      <Notes lines={[
        BULK_UI.goes(plan.spans, plan.alarms),
        plan.todos.length > 0 ? BULK_UI.todos(plan.todos.length) : '',
        plan.skips.length > 0 ? BULK_UI.skips(plan.skips.length) : '',
        plan.fixed > 0 ? BULK_UI.fixed(plan.fixed) : '',
      ]} />
      <Go danger label={BULK_UI.deleteN(n)} disabled={n === 0} onBack={onBack} onGo={() => { act.bulkDelete(picked); finish(BULK_UI.deleted(n)) }} />
    </div>
  )
}

export function BulkBar({ picked }: { picked: ReadonlySet<string> }) {
  const [part, setPart] = useState<Part | null>(null)
  const n = useEntities(s => pickedInstants(picked, s.instants).length)
  const back = () => setPart(null)
  useBackHandler(!!part, back)
  const button = (p: Part, label: string, Icon: typeof TrashIcon) => (
    <button type="button" className={`bulk-bar__act is-${p}`} disabled={n === 0} onClick={() => { ui.closeToast(); setPart(p) }}><Icon aria-hidden />{label}</button>
  )
  return (
    <div className="bulk-bar glow-box" role="group" aria-label={BULK_UI.bar} data-no-pan>
      {part && n > 0
        ? part === 'emoji' ? <EmojiPart picked={picked} onBack={back} /> : part === 'rename' ? <RenamePart picked={picked} onBack={back} /> : part === 'group' ? <GroupPart picked={picked} onBack={back} /> : <DeletePart picked={picked} onBack={back} />
        : (
          <div className="bulk-bar__acts">
            {button('emoji', BULK_UI.emoji, FaceSmileIcon)}
            {button('rename', BULK_UI.rename, PencilIcon)}
            {button('group', BULK_UI.group, FolderIcon)}
            {button('delete', BULK_UI.delete, TrashIcon)}
          </div>
        )}
    </div>
  )
}
