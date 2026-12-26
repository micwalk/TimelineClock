// What an instant, a todo or a repeat is called, wherever it is named in text: the alarm cards and
// notifications, lane chips, the Agenda, menus, toasts, spoken labels. The one answer, so nothing
// says "3:40p" for an instant whose chip says "Adderall".
//
// A record's `ownName` is only what was typed for it, '' when nothing was: read it to edit it, to
// copy it onto another record, or to ask whether it has one. To say what something is called, ask
// here. In order, the first there is:
//   own    its own name ("Rice on")
//   todo   on an instant a todo made, the todo's own name
//   habit  its emoji's name, its own or its todo's or repeat's (💊 "Adderall")
//   span   the span it starts or ends (domain/spanNames: "start of Drive")
//   emoji  its emoji, when its habit has no name (💊)
//   time   when it is ("3:40p")
// The chip on the timeline follows the same order, with a look of its own for each (InstantColumns).
import type { InstantRecord } from './entities.ts'
import type { GroupRecord, SeriesRecord } from './series.ts'
import { seriesTag } from './series.ts'
import type { SpanNames } from './spanNames.ts'
import type { TagRecord } from './habits.ts'
import { tagShown } from './habits.ts'
import type { TodoRecord } from './todos.ts'
import { chipName, formatClockCompact } from './format.ts'

export type NameKind = 'own' | 'todo' | 'habit' | 'span' | 'emoji' | 'time'
export interface Name { text: string; kind: NameKind }

/** What an instant is named from. */
type Nameable = Pick<InstantRecord, 'id' | 'tsEpochMs' | 'ownName' | 'todo' | 'tag' | 'seriesId' | 'virtual'>

export interface NameSources {
  /** Borrowed span names (domain/spanNames spanNamesOf). */
  spans: Pick<SpanNames, 'reference'>
  todos: readonly TodoRecord[]
  groups: readonly GroupRecord[]
  tags: readonly TagRecord[]
}

export interface Names {
  /** An instant's name and where it comes from. */
  name(i: Nameable): Name
  /** An instant's name, always something to say. */
  of(i: Nameable): string
  /** An instant's name, or undefined when only its time could be said (a caller with a better word: "Alarm"). */
  known(i: Nameable): string | undefined
  /** An end's name said beside its own span ("Oven on → 9:10p"), where "end of Dinner" would say the span twice. */
  end(i: Nameable): string
  /** A todo's name; `at` is its instant (when it is to be done), for one that has nothing else to say. '' when nothing is known. */
  todo(t: TodoRecord, at?: Nameable): Name
  /** A repeat's name, or undefined. */
  series(s: SeriesRecord): string | undefined
}

const byId = <T extends { id: string }>(list: readonly T[]) => {
  let map: Map<string, T> | null = null
  return (id: string | undefined): T | undefined => (id ? (map ??= new Map(list.map(x => [x.id, x]))).get(id) : undefined)
}

export function namesFrom({ spans, todos, groups, tags }: NameSources): Names {
  const todoOf = byId(todos)
  const groupOf = byId(groups)
  const tagOf = byId(tags)
  const habitName = (tag: string | undefined) => tagOf(tag)?.name?.trim() || undefined
  const clock = (ts: number) => formatClockCompact(ts, false)

  const emojiOf = (i: Nameable): string | undefined => tagShown(i, id => todoOf(id)?.tag)?.tag
    // A repeating todo's computed one (past what is stored) has no record yet: its series' emoji.
    ?? (i.virtual && !i.todo ? seriesEmoji(groupOf(i.seriesId)) : undefined)
  const seriesEmoji = (s: SeriesRecord | undefined) => (s ? seriesTag(s) : undefined)

  const name = (i: Nameable): Name => {
    if (i.ownName) return { text: chipName(i.ownName), kind: 'own' }
    const todo = todoOf(i.todo?.id)
    if (todo?.ownName) return { text: todo.ownName, kind: 'todo' }
    const emoji = emojiOf(i)
    const habit = habitName(emoji)
    if (habit) return { text: habit, kind: 'habit' }
    const span = spans.reference.get(i.id)
    if (span) return { text: span, kind: 'span' }
    if (emoji) return { text: emoji, kind: 'emoji' }
    return { text: clock(i.tsEpochMs), kind: 'time' }
  }
  return {
    name,
    of: i => name(i).text,
    known: i => { const n = name(i); return n.kind === 'time' ? undefined : n.text },
    end: i => { const n = name(i); return n.kind === 'span' ? emojiOf(i) ?? clock(i.tsEpochMs) : n.text },
    todo: (t, at) => {
      if (t.ownName) return { text: t.ownName, kind: 'own' }
      const habit = habitName(t.tag)
      if (habit) return { text: habit, kind: 'habit' }
      if (at) return name(at)
      return t.tag ? { text: t.tag, kind: 'emoji' } : { text: '', kind: 'time' }
    },
    series: s => s.ownName || habitName(seriesEmoji(s)) || seriesEmoji(s),
  }
}
