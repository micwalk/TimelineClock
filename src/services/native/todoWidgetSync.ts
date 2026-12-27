// The page's side of the Android app's todo widgets (docs/prd_todo_import_widgets.md §3–4): it
// writes the todos to the app when they change, and on start and each return to the app takes
// what the widgets asked for: text from quick add goes into the Todos tab's Add box (read and
// shown, added on Add), a todo ticked there, or Done on its alarm's notification, is done when it
// was, a tap opens its row.
import { instantsByTodo } from '../../domain/todos.ts'
import { splitSpoken } from '../../domain/todoImport.ts'
import { sanitizeInbox, widgetSnapshot } from '../../domain/todoWidget.ts'
import { formatClockCompact } from '../../domain/format.ts'
import { isList } from '../../domain/todoImport.ts'
import { storedInstants } from '../../domain/entities.ts'
import { nativeRepeats, parseNativeNext } from '../../domain/nativeRepeats.ts'
import { entities, namesIn, useEntities } from '../../store/entities.ts'
import { useSettings } from '../../store/settings.ts'
import { ui } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { TodoWidget } from './todoWidgetPlugin.ts'
import { diag } from './diagLog.ts'
import { handledKeys, takeIn } from './handled.ts'

let last = ''

/** Writes the todos for the widgets (skipped when nothing they show changed). */
export async function syncTodoWidget() {
  const { todos, instants, groups } = useEntities.getState()
  const repeats = nativeRepeats(groups ?? [], storedInstants(instants), todos ?? [], useSettings.getState().alarmRings.sound, namesIn())
  const snap = widgetSnapshot(todos ?? [], instantsByTodo(instants), Date.now(), ts => formatClockCompact(ts, false), namesIn(), repeats)
  const json = JSON.stringify({ ...snap, written: 0 })
  if (json === last) return
  last = json
  await TodoWidget.setSnapshot({ json: JSON.stringify(snap) })
}

/** Takes what the widgets asked for. */
export async function drainTodoWidget() {
  const inbox = sanitizeInbox((await TodoWidget.drain({ have: handledKeys() })).inbox)
  for (const d of inbox.dones) {
    if (!takeIn(d.key)) continue
    // One the app set by itself while the page slept, or one the page lost with its last changes
    // (killed before they were saved): by now, its repeat's one to do.
    const seriesId = parseNativeNext(d.id)?.seriesId ?? (entities.getTodo(d.id) ? undefined : d.series)
    const id = seriesId ? act.dueTodoOf(seriesId) : d.id
    // Passed counts too: waking up, a repeat's next one may have passed it before this was read (services/todoSync).
    const status = id && entities.getTodo(id)?.status
    if (id && (status === 'open' || status === 'passed')) { diag(`done from outside (${status})`); act.doneElsewhere(id, d.at, d.choice) }
  }
  if (inbox.adds.length > 0) {
    diag(`quick add (${inbox.adds.length})`)
    const now = Date.now()
    // Several waiting: each one's pieces on lines of their own, so they read as one list.
    const text = inbox.adds.length === 1 ? inbox.adds[0] : inbox.adds.flatMap(a => (isList(a) ? [a] : splitSpoken(a, now))).join('\n')
    act.showTodosTab()
    ui.setTodoDraft(text)
  } else if (inbox.open !== null) {
    // The next one the app set by itself: by now, its repeat's one to do.
    const next = parseNativeNext(inbox.open)
    const id = next ? act.dueTodoOf(next.seriesId) : inbox.open
    if (id && entities.getTodo(id)) act.openTodoFromWidget(id)
    else act.showTodosTab()
  }
}
