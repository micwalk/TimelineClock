// Names and marks the app writes itself (not what you type): computed instants, group summaries,
// the glyphs on chips. One place to change how they read. Not user-facing settings yet; edit here.

/** Glyphs on chips and buttons. */
export const MARKS = {
  /** After an occurrence's name, on a repeat's summary, and on "Apply to all future". */
  repeat: '⟳',
  /** A snooze in short names ("Test Alarm ⟲2") and on folded snooze badges and bells. */
  snooze: '⟲',
  /** Drop an instant (the NOW button while following Now). */
  drop: '＋',
  /** A todo's chip and row (domain/todos), by its state: open, done, passed (a repeat's next one came), won't do. */
  todoOpen: '☐',
  todoDone: '✓',
  /** Before the name of a ✓ that ends a stretch worked ("✅ Laundry"); done with nothing worked keeps its name and box. Names saved before 0.14.0 used todoDone. */
  todoDoneName: '✅',
  todoPassed: '↷',
  todoDropped: '–',
  /** A todo started after its time (its ▶ instant: "▶ Laundry"). */
  todoStart: '▶',
  /** Where a todo was paused (its ⏸ instant: "⏸ Laundry"). */
  todoPause: '⏸',
  /** A length in text (an import preview's "⌛ 20m"); drawn as HourglassIcon elsewhere. */
  length: '⌛',
  /** An offset in text (a distance from something, before or after it); drawn as OffsetIcon elsewhere. */
  offset: '↦',
} as const

/**
 * What the app says about todos (domain/todos). No guilt: facts, never judgements ("since
 * 7:00a", not "late"; "passed", not "missed"; "31m · planned 20m", not "11m over").
 */
export const TODO_COPY = {
  /** The instant where a stretch worked on a todo ended in done: "✅ Feed cats". */
  doneName: (name: string) => `${MARKS.todoDoneName} ${name}`,
  /** The instant where a todo was started after its time: "▶ Feed cats". */
  startName: (name: string) => `${MARKS.todoStart} ${name}`,
  /** The instant where a todo was paused: "⏸ Feed cats". */
  pauseName: (name: string) => `${MARKS.todoPause} ${name}`,
  /** A todo's ⋯: its stretches' head, and where one counting now ends. */
  stretchesHead: (n: number) => (n === 1 ? '1 stretch' : `${n} stretches`),
  /** A done todo's panel: its ✓ instant, after its stretches ("✓ Done 3:42p"). */
  doneAt: (when: string) => `${MARKS.todoDone} Done ${when}`,
  doneAtTitle: 'Show when it was done on the timeline',
  now: 'now',
  /** A paused todo's row: "12m so far". */
  soFar: (length: string) => `${length} so far`,
  /** A waiting todo's row: "since 7:00a". */
  since: (clock: string) => `since ${clock}`,
  /** What it took, with its length: "31m · planned 20m". */
  planned: (length: string) => `planned ${length}`,
  /** Worked on in pieces: "31m in 2 stretches". */
  stretches: (n: number) => `in ${n} stretches`,
  /** A warning's card: it isn't time yet. */
  getReady: 'get ready',
  /** Done straight away (nothing was timed). */
  done: 'done',
  passed: 'passed',
  dropped: "won't do",
  /** The Done section's head: "4 done today". */
  doneToday: (n: number) => `${n} done today`,
  /** A ✓ folded into its todo's chip: "+12m" after it. */
  foldAfter: (length: string) => `+${length}`,
  /** Its schedule deleted from the timeline (the toast): "Laundry is back on the list". */
  backOnList: (name: string) => `${name} is back on the list`,
  /** The toast's second step: the todo itself. */
  deleteTodo: 'Delete todo',
  /** Making an instant a todo (a selected chip's ☐, a ringing card): "Make it a todo", or every occurrence of a series. */
  makeTodo: (series: string | null) => (series ? `Make every ${series} a todo` : 'Make it a todo'),
} as const

/**
 * Words on the todo controls (the Todos tab, a todo's chip and lane, its ringing card), so they
 * are changed in one place.
 */
export const TODO_UI = {
  /** The card saying how its alarm was answered on its notification (owner 2026-12-27), to change it. */
  answered: 'Answered',
  answeredDone: (at: string) => `Done ${at}`,
  answeredNext: (at: string) => `next ${at}`,
  answeredSnooze: (at: string) => `Snoozed until ${at}`,
  answeredStopped: 'Not done yet',
  notDone: 'Not done',
  notDoneTitle: 'Open it again: it waits, as before',
  /** The toast after a ✓ that took its plan's place well after it: done then, only recorded late. */
  itWasAt: (time: string) => `It was at ${time}`,
  schedule: 'Schedule',
  /** Moving a todo that has a time to another (act.rescheduleTodo). */
  reschedule: 'Move',
  unschedule: 'Unschedule',
  start: 'Start',
  startNow: 'Start now',
  pause: 'Pause',
  done: 'Done',
  doneAlready: 'Done already',
  /** Beside "since 9:00a" on a row whose time is gone by: done at that time (its box is done now). */
  doneThen: 'Done then',
  doneThenTitle: (at: string) => `Done when it was due, at ${at}. Its box is done now.`,
  /** A todo's ringing card: answer it without starting (it waits in Now). */
  ignore: 'Ignore',
  wontDo: "Won't do",
  rename: 'Rename',
  notTodo: 'Not a todo',
  deleteTodo: 'Delete todo',
  duration: 'Duration',
  noDuration: 'No duration',
  /** A todo's panel: how it repeats (a chip's ⟳ tool, in the Todos tab). */
  repeat: 'Repeat',
  /** Its line under the Repeat heading: "Daily at 7:00a", "Doesn't repeat". */
  repeatsLine: (how: string, at: string) => `${how} at ${at}`,
  noRepeat: 'Doesn’t repeat',
  /** When a repeating todo's next one comes (owner 2026-12-12): its title, and the two ways. */
  nextOne: 'Next from',
  onSchedule: 'Due',
  onScheduleTitle: 'From when this one was due, even if done late (the bins every Tuesday)',
  afterDone: 'Done',
  afterDoneTitle: 'From when you finish this one (an air filter every 3 months)',
  /** Its Repeat line's end, after done. */
  afterDoneLine: 'from done',
  paused: 'paused',
  pauseSeries: 'Pause',
  resumeSeries: 'Resume',
  endSeries: 'End series',
  more: 'More',
  /** A tap on a Todos row: its panel (Schedule or Move on top, its length, and the rest). */
  menuTitle: (verb: string) => `${verb}, duration, rename and more`,
  /** The panel's when box: "Schedule [3p]", then "in" (a length) or "at" (a time) once typed. */
  whenIn: 'in',
  whenAt: 'at',
  whenGo: (at: string) => `→ ${at}`,
  whenGoLabel: (verb: string, at: string) => `${verb}: ${at}`,
  /** The panel's length box, at the end of its presets: "Takes [25m]". */
  takes: 'Takes',
  takesPlaceholder: '1h',
  takesGo: '✓',
  /** A selected todo chip's ⌛ tool, and a double-tap on its plan's length: type how long it takes (0 clears it). */
  lengthTool: 'How long it takes',
  lengthTitle: (name: string) => `How long ${name} takes`,
  lengthGoLabel: (len: string) => `Takes ${len}`,
  /** A todo's panel: time worked that isn't on the timeline ("Worked [25m]"), and putting it there. */
  worked: 'Worked',
  workedHead: 'Time worked',
  workedPlaceholder: '25m, 1h15',
  workedGo: (len: string) => `+ ${len}`,
  workedGoLabel: (len: string) => `Add ${len} worked`,
  workedAdd: (len: string) => `+${len}`,
  workedAddTitle: (len: string) => `Add ${len} worked, not on the timeline`,
  /** Its extra time, after its length: "⌛ 25m not on the timeline". */
  extra: 'not on the timeline',
  extraClear: 'Clear the time not on the timeline',
  /** Putting it on the timeline: ending at the cursor, or from a typed time. */
  placeHead: 'Put it on the timeline',
  placeCursor: 'Ending at cursor',
  placeCursorTitle: 'Save it as a stretch that ends at the cursor',
  placeFrom: 'From',
  placeUntil: 'until',
  placePlaceholder: '2p, until 3p',
  placeGo: (range: string) => `→ ${range}`,
  placeGoLabel: (range: string) => `Put it on the timeline: ${range}`,
  placePick: 'Pick when it started',
  /** A pasted list or dictation in the Add box (TodoImportPreview). */
  importCount: (n: number) => (n === 1 ? '1 todo' : `${n} todos`),
  importAdd: (n: number) => (n === 1 ? 'Add 1 todo' : `Add ${n} todos`),
  importInclude: (name: string) => `Add ${name}`,
  importEdit: 'Todo text',
  importDone: 'done',
  importCancel: 'Cancel',
  openAgain: 'Open it again',
  set: 'Set',
  ok: 'OK',
  fewer: 'Fewer',
  laterCount: (n: number) => `${n} later`,
  /** The Todos tab's sections. */
  sections: { active: 'Active', now: 'Now', today: 'Today', upcoming: 'Upcoming', unscheduled: 'Unscheduled', done: 'Done' },
  addPlaceholder: 'Add a todo… (laundry 4p 20m)',
  addLabel: 'Add a todo: a name, and maybe a time, a length or a repeat',
  whenPlaceholder: '3p, 1h30, tomorrow',
  pickTime: 'Pick a time and date',
  /** Tooltips. */
  startTitle: 'Start: it counts from now until you tap ✓',
  startAgainTitle: 'Start again: it counts from now',
  pauseTitle: 'Pause: save this stretch; ▶ goes on later',
  startCardTitle: 'On it: it counts on the timeline from its time until you tap ✓',
  startNowTitle: 'Start it now: it moves to Now and counts until you tap ✓',
  okTitle: 'Got it: it rings again at its time',
  ignoreTitle: 'Ignore it for now, not started: it waits in the Todos tab’s Now',
  notTodoTitle: 'Keep it on the timeline as a plain instant, with its alarms',
} as const

/** Settings: whether this copy of the app opens without the internet (domain/pwaUpdate offlineState). */
export const OFFLINE_UI = {
  ready: 'Opens offline: a copy is saved on this device',
  saving: 'Saving a copy to open offline…',
  missing: 'Not saved for offline yet: it saves a copy while online',
  unsupported: 'Can’t open offline in this browser',
} as const

/** Words on a ringing alarm's card (components/panels/RingingAlarms, SnoozeRow). */
export const ALARM_UI = {
  dismiss: 'Dismiss',
  snooze: (minutes: number) => `Snooze ${minutes}m`,
  /** The Snooze row's word when it has no quick snooze (its box after it). */
  snoozeLabel: 'Snooze',
  /** The quick snooze's accessible name: where it lands. */
  lands: (at: string) => `until ${at}`,
  untilStart: 'Until start',
  dismissAll: (n: number) => `Dismiss all ${n}`,
  dismissAllTitle: "Dismiss this and cancel the instant's other alarms",
  /** The Snooze row's box says what it does: "Snooze for 20m", or "Snooze until 4p" once a time is typed. */
  snoozeFor: 'Snooze for',
  snoozeUntil: 'Snooze until',
  /** Once typing, the shorter word. */
  for: 'for',
  until: 'until',
  snoozePlaceholder: 'or 20m, 4p…',
  /** Its submit, the landing: "→ 1:35p". */
  snoozeGo: (at: string) => `→ ${at}`,
  snoozeGoLabel: (at: string) => `Snooze until ${at}`,
  mute: 'Mute',
} as const

/** The repeat picker's words (components/common/RepeatPicker): units, its hours of the day and how it ends. */
export const REPEAT_UI = {
  /** The three ways to repeat (owner 2026-12-10). */
  modes: { once: 'Once', calendar: 'Calendar', interval: 'Interval', dynamic: 'Dynamic' },
  dynamicTitle: 'What you did sets how long until the next one',
  /** In the Alarm picker, which leaves a dynamic one's gaps to its todo. */
  dynamicElsewhere: 'Change these on its todo.',
  every: 'Every',
  everyCalendarHint: 'Every 2 weeks, months or years',
  units: { min: 'min', hours: 'hours', days: 'days', weeks: 'weeks', months: 'months', years: 'years' },
  /** An interval's quiet hours (none is due in them; one that would be waits), and its days. */
  quiet: 'Quiet hours',
  quietFrom: 'Quiet from',
  quietTo: 'Quiet until',
  quietClear: 'No quiet hours',
  /** Under them, set; and with only one of the two typed. */
  quietHolds: (to: string) => `One due then waits until ${to}`,
  quietHalf: 'Type both times to set them',
  /** On the shaded stretch behind the timeline while one of its occurrences is selected. */
  quietBand: (from: string, to: string) => `Quiet ${from} to ${to}`,
  onlyOn: 'Only on',
  ends: 'Ends',
  /** Beside Ends, with more than one ticked. */
  endsHint: 'whichever comes first',
  occurrences: 'Occurrences',
  duration: 'Duration',
  durationPlaceholder: '4h, 3d',
  until: 'Date',
  onTimePlaceholder: 'time',
  /** Beside Ends: where it ends. */
  never: 'never',
  /** By a ticked option's box. */
  endsTimes: 'times',
  endsFor: 'for',
  endsOn: 'until',
  lastOne: (when: string, count: number | null) => `Last one ${when}${count === null ? '' : count > 999 ? ' · 999+ times' : ` · ${count === 1 ? 'once' : `${count} times`}`}`,
  /** Counted from done: when the last one is depends on what is done and when (`when` '': can't be told now). */
  lastAbout: (when: string, count: number) => `${when ? `Last one about ${when} · ` : ''}${count > 999 ? '999+ times' : count === 1 ? 'once' : `${count} times`}`,
  noneLeft: 'None left before it ends',
  /** A typed clock time it can't read. */
  badTime: 'Type a time: 10, 10p, 22:00',
  badLength: 'Type a length: 4h, 90m, 3d, 2w',
} as const

/**
 * Names an unnamed instant borrows from the spans it ends (domain/spanNames, docs/prd_spans.md §2):
 * on its chip a start says its span's name; in references (the Agenda, the Cursor tag, alarms)
 * both ends say which span they bound.
 */
export const SPAN_NAMES = {
  /** A start shared by several spans names them all, longest first: "Stopwatch, Lap 1". */
  join: ', ',
  startOf: (span: string) => `start of ${span}`,
  endOf: (span: string) => `end of ${span}`,
  /** An unnamed span whose unnamed start is off screen: its label says where it started ("from 8:15p"). */
  from: (start: string) => `from ${start}`,
  /** A span being moved: the move bar's name (for screen readers; the span's chip says which). */
  moving: 'Moving span',
  /** Moving a span, the clocks right of its start's and end's chips: type when it starts (the span goes there) or ends (its length). */
  typeStart: 'Type when it starts',
  typeEnd: 'Type when it ends',
  /** The span's eye: how it is drawn (SpanShowTool). */
  drawAs: 'Draw as',
  box: 'Box',
  line: 'Line',
  /** The span's eye: what its reading counts (#27), the time or a percent, and its time mode while it runs, as on a CDJ. */
  readAs: 'Read as',
  readTime: 'Time',
  readPercent: 'Percent',
  timeMode: 'Time mode',
  remain: 'Remain',
  elapsed: 'Elapsed',
  /** On the time of a selected span: a tap flips its time mode. */
  flipHint: { remain: 'Remaining. Tap for elapsed', elapsed: 'Elapsed. Tap for remaining' },
  /** The span's eye and a favorite's: how lengths of a week or more are counted (SpanRecord.units). */
  countIn: 'Count in',
  countAuto: 'Auto',
  countWeeks: 'Weeks',
  countAutoHint: 'Days, then months, then years',
  countWeeksHint: 'Weeks and days, however long (12w 3d)',
} as const

/** A sunrise's and a sunset's icon, leading its chip and standing in for it zoomed out (owner 2026-12-16; never a habit). */
export const SUN_ICONS = { sunrise: '🌄', sunset: '🌅' } as const

/** Names of instants the app computes. */
export const LABELS = {
  sunrise: 'Sunrise',
  sunset: 'Sunset',
  /** A clock change where the clocks go back (daylight saving ends). */
  dstEnds: 'DST ends 🕰️⬅',
  /** A clock change where the clocks go forward (daylight saving begins). */
  dstBegins: 'DST begins 🕰️➡',
  /** Solstices and equinoxes (domain/seasons), named for the season they begin where you are (Settings › Sky; the north without a location). */
  vernalEquinox: 'Vernal Equinox',
  summerSolstice: 'Summer Solstice',
  autumnalEquinox: 'Autumnal Equinox',
  winterSolstice: 'Winter Solstice',
  /** The group every instant is in until you move it (domain/collections). */
  defaultGroup: 'Default',
  /** An imported file's Default group, or everything in a file from before groups. */
  importedGroup: 'Imported',
} as const

/** Undo and redo (store/history): the control bar's buttons and the toast after each step. */
export const HISTORY_COPY = {
  undo: 'Undo',
  redo: 'Redo',
  /** The buttons' names: "Undo Rename (Ctrl+Z)"; with nothing to undo, the plain word. */
  undoWhat: (what: string | null) => (what ? `Undo ${what}` : 'Nothing to undo'),
  redoWhat: (what: string | null) => (what ? `Redo ${what}` : 'Nothing to redo'),
  /** The toast: "Undone: Delete instant · Redo". */
  undone: (what: string) => `Undone: ${what}`,
  redone: (what: string) => `Redone: ${what}`,
  /** The zoom button and its slider (components/panels/ZoomButton). */
  zoom: 'Zoom',
  zoomTitle: 'Time on screen',
  zoomHold: 'Time on screen (hold it and slide to zoom)',
} as const

/** Settings › Data › Start over (components/panels/StartOver): wiping things for a clean slate. */
export const RESET_UI = {
  title: 'Start over',
  intro: 'For a clean slate. Each asks you to type reset first.',
  /** What has to be typed, any case. */
  word: 'reset',
  typeIt: 'Type reset to confirm',
  cancel: 'Cancel',
  undoNote: 'Undo takes it back.',
  settings: {
    button: 'Reset settings…',
    go: 'Reset settings',
    what: 'Every setting goes back to how a new install has it: look, timeline, places and zones, alarms and sounds, todos, Advanced, recent timers and alarms. Your data stays. Undo can’t bring settings back.',
    done: 'Settings reset.',
  },
  alarms: {
    button: 'Delete all alarms…',
    go: 'Delete all alarms',
    what: (n: number) => `${n === 1 ? 'The one alarm' : `All ${n} alarms`}, rung or still to ring, go, and repeats come with none from now on. Instants, timers and todos stay.`,
    done: 'Deleted all alarms.',
  },
  data: {
    button: 'Delete all data…',
    go: 'Delete all data',
    what: (counts: string) => `Everything you saved goes${counts ? ` (${counts})` : ''}, and every group but Default, which is emptied and named Default again. Settings stay.`,
    done: 'Deleted all data.',
  },
  everything: {
    button: 'Reset everything…',
    go: 'Reset everything',
    what: 'All your data and every setting, as on a new install. Undo brings back the data, not the settings.',
    done: 'Deleted all data and reset settings.',
  },
} as const

/** Words for notes on instants (#36): the chip's note tool, its box, the Agenda. */
export const NOTE_UI = {
  tool: 'Note',
  /** The page beside a selected or focused chip with no note yet. */
  add: 'Add a note',
  toolEdit: 'Edit note',
  title: 'Note',
  placeholder: 'Add a note: details, links…',
  hint: 'Click away or Ctrl+Enter saves · Esc cancels',
  save: 'Save note',
  remove: 'Remove note',
  /** On the note's card under a chip: a tap opens it to edit. */
  open: 'Note: tap to edit',
  /** The note mark at a chip's right end: what a tap does. */
  mark: 'Has a note: select to read it',
  fold: 'Fold the note away',
  unfold: 'Show the note',
  /** An unnamed chip saying its note's first words in its name's place. */
  previewTitle: 'Its note’s first words. Selected, tap them to name it',
  /** On a span's chip: whose note it shows (its start's). */
  fromStart: (name: string) => `Note on ${name}`,
} as const

/** Move mode's words (components/timeline/InstantColumns). */
export const MOVE_UI = {
  /** The moving chip's badge (a repeat's later ones moving too show in its lit ⟳, not here: a phone has no room). */
  badge: 'Moving',
  /** The toggle, lit: its later ones move too (a tap: it alone). */
  allFuture: 'Moving this and all later ones: tap to move only this one',
  /** The toggle, off. */
  thisOne: 'Moving only this one: tap to move all later ones too',
  /** In the Cursor tag's menu: the selected instant comes to the cursor. */
  toHere: (name: string) => `Move ${name} to here`,
  /** Its toast: "Oven on: 40m earlier". */
  moved: (name: string, by: string, earlier: boolean) => `${name}: ${by} ${earlier ? 'earlier' : 'later'}`,
} as const

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Several instants at once: the Instants tab's select mode (components/panels/BulkBar). */
export const BULK_UI = {
  select: 'Select several',
  done: 'Done',
  all: 'Select everything found',
  day: (day: string) => `Select ${day}`,
  bar: 'Edit the selected instants',
  /** "7 selected of 9 found · 3 not shown". */
  selected: (n: number) => `${n} selected`,
  found: (n: number) => ` of ${n} found`,
  notShown: (n: number) => ` · ${n} not shown`,
  emoji: 'Emoji',
  group: 'Group',
  delete: 'Delete',
  back: 'Back',
  rename: 'Rename',
  renameHow: 'How to change their names',
  addEnd: 'Add to end',
  findReplace: 'Find & replace',
  addText: 'Add',
  addHint: 'mg',
  find: 'Find',
  replaceWith: 'Replace with',
  replaceHint: 'empty takes it out',
  numbersOnly: (n: number, of: number) => `Only names ending in a number (${n} of ${of})`,
  /** "Med A 4 → Med A 4 mg × 9". */
  change: (from: string, to: string, n: number) => `${from} → ${to || 'no name'}${n > 1 ? ` × ${n}` : ''}`,
  moreChanges: (n: number) => `and ${count(n, 'other name')}`,
  already: (n: number) => `${n} already ${n === 1 ? 'ends' : 'end'} with it`,
  unnamed: (n: number) => `${n} without a name stay${n === 1 ? 's' : ''} so`,
  renameN: (n: number) => (n === 0 ? 'Nothing to rename' : `Rename ${n}`),
  renamed: (n: number) => `Renamed ${n}`,
  noEmoji: 'No emoji',
  pickOne: 'Pick an emoji',
  name: 'Name it',
  replace: (n: number) => `Replace the emoji ${n === 1 ? 'one has' : `${n} have`} already`,
  put: (tag: string, n: number) => (n === 0 ? `None to put ${tag} on` : `Put ${tag} on ${n}`),
  takeOff: (n: number) => (n === 0 ? 'None has an emoji' : `Take it off ${n}`),
  repeats: (n: number) => `${n === 1 ? 'A repeat gets' : `${n} repeats get`} it as a whole, every occurrence`,
  repeatsOff: (n: number) => `${n === 1 ? 'A repeat loses' : `${n} repeats lose`} it as a whole, every occurrence`,
  ends: (n: number) => `${n === 1 ? 'The end of a span is' : `The ends of ${n} spans are`} left out: the start counts it`,
  others: (n: number) => `${count(n, 'other emoji', 'other emoji')} stay${n === 1 ? 's' : ''}`,
  tagged: (tag: string, n: number) => `${tag} on ${n}`,
  untagged: (n: number) => `Emoji taken off ${n}`,
  /** They are all in that one already. */
  pickGroup: (group: string) => `Already in ${group}`,
  move: (n: number, group: string) => `Move ${n} to ${group}`,
  moved: (n: number, group: string) => `${n} moved to ${group}`,
  wholeRepeats: 'Repeats and todos move as a whole',
  ask: (n: number) => (n === 0 ? 'Nothing here can be deleted' : `Delete ${count(n, 'instant')}?`),
  goes: (spans: number, alarms: number) => {
    const list = [spans > 0 ? count(spans, 'span') : '', alarms > 0 ? count(alarms, 'alarm') + ' to ring' : ''].filter(Boolean)
    return list.length > 0 ? `${list.join(' and ')} ${spans + alarms === 1 ? 'goes' : 'go'} too` : ''
  },
  todos: (n: number) => `${count(n, 'todo')} ${n === 1 ? 'loses its' : 'lose their'} time and ${n === 1 ? 'goes' : 'go'} back to the list`,
  skips: (n: number) => `${n} still to come ${n === 1 ? 'is' : 'are'} skipped: the repeat goes on from there`,
  fixed: (n: number) => `${count(n, 'time')} set by the sun or the clocks stay${n === 1 ? 's' : ''}`,
  deleteN: (n: number) => `Delete ${n}`,
  deleted: (n: number) => `Deleted ${count(n, 'instant')}`,
} as const

/** Favorites' words: their lane on the timeline (domain/laneZoom), the Favorites tab. */
export const FAVORITE_UI = {
  laneTitle: 'On the timeline',
  onTimeline: 'Lane',
  listOnly: 'List only',
  listOnlyNote: 'Only in Favorites: no lane on the timeline (it still shows while selected).',
  anyZoom: 'Any zoom',
  /** No range picked: shown while it starts near Now, or while it runs (domain/laneZoom autoLaneShown). */
  auto: 'Auto',
  /** The lane's eye on the timeline. */
  laneTool: 'When its lane shows',
  ahead: 'Ahead',
  since: 'Since',
  /** Before a countdown's length and after a count-up's. */
  to: 'to go',
  ago: 'since',
  empty: 'No favorites yet. Star an instant to count down to it or up from it.',
} as const

/** The Agenda's instant lists (components/panels/InstantList): filters, day headers, a row opened to edit. */
export const AGENDA_UI = {
  /** The box at the top: it searches the open tab only, and says so. */
  search: {
    instants: 'Search instants',
    favorites: 'Search favorites',
    todos: 'Search todos',
    spans: 'Search spans',
    alarms: 'Search alarms',
    groups: 'Search groups',
    habits: 'Search habits',
  },
  clearSearch: 'Clear search',
  named: 'Named',
  alarms: 'Alarms',
  /** An open row's bell: its alarms. */
  alarmsTool: 'Alarms…',
  notes: 'Notes',
  /** Scrolls the list to Now. */
  toNow: 'Now',
  today: 'Today',
  yesterday: 'Yesterday',
  tomorrow: 'Tomorrow',
  /** An instant with no name and nothing to borrow one from. */
  unnamed: 'unnamed',
  nameBox: 'Name',
  move: 'Move',
  /** The time box's switch for an offset from where it is. */
  moveBy: 'Move by',
  moveOnTimeline: 'Drag on the timeline',
  repeat: 'Repeat',
  show: 'Show on timeline',
  favorite: 'Favorite',
  unfavorite: 'Unfavorite',
  note: 'Note',
  visibility: 'Visibility',
  delete: 'Delete',
  deleted: (name: string) => `Deleted ${name}`,
  deleteOne: 'Delete this one',
  deleteLater: 'This and all later',
  /** A sunrise, sunset or clock change: where the world puts it. */
  fixed: 'Set by the sun or the clocks: it doesn’t move',
  nothingFound: 'Nothing matches.',
  count: (shown: number, all: number) => (shown === all ? `${all}` : `${shown} of ${all}`),
} as const

/** An Agenda row's alarms (components/panels/RowAlarms). */
export const ALARM_ROW_UI = {
  atTime: 'At its time',
  /** The chip for an alarm at the instant's time (the Alarm picker's). */
  onTime: 'On time',
  chips: 'When it rings',
  chipLabel: (when: string) => `Alarm ${when.toLowerCase()}`,
  other: 'Another: how long before (20, 1h30), or after (+20)',
  before: (len: string) => `${len} before`,
  after: (len: string) => `${len} after`,
  snooze: '(snooze)',
  rings: (at: string) => `rings ${at}`,
  answered: (a: 'dismissed' | 'snoozed' | 'chimed') => a,
  type: 'Type when it rings, before or after',
  sound: 'Sound',
  remove: 'Delete alarm',
  nonePast: 'No alarms. It has passed.',
  cancelAll: (n: number) => `Cancel all ${n}`,
} as const

/** Habits and emoji tags (docs/prd_habits.md; components/timeline/TagStrip, panels/HabitsList). */
/** Choices with a gap each, one ahead skipped or put back, and ringing again (docs/prd_reminders.md). */
export const CHOICE_UI = {
  /** The toast after a plain Done when there are choices ("✅ Med A 2:05p · which?"), a button each. */
  which: 'which?',
  /** One put ahead by hand would have come too soon after a late one. */
  movedOn: (at: string) => `the next one moves on to ${at}`,
  /** On the ringing card: "Done 4", and under it when the next would be. */
  done: (choice: string) => `Done ${choice}`,
  next: (at: string) => `next ${at}`,
  /** The row over a selected chip. */
  row: 'Which one',
  pick: (choice: string, gap: string) => `${choice}: the next one ${gap} after`,
  unpick: (choice: string) => `Not ${choice}`,
  skip: 'Skip',
  skipTitle: 'Skip this one: the ones after it keep their times',
  skipThis: 'Skip this one',
  skipNote: 'the ones after it stay',
  move: 'Move this one: it stays where you put it',
  reset: 'Reset',
  resetTitle: 'Put it back to where it is worked out to be',
  /** A dynamic interval (the repeat picker). */
  head: 'What you did sets the next one',
  otherwise: 'Otherwise',
  otherwiseTitle: 'When you don’t say which, or it is none of these',
  about: 'What this does',
  edit: (choice: string) => `Change ${choice}`,
  addOne: 'Add',
  save: 'Change',
  headHint: 'Say what you may do and how long until the next: 4 then 3h, 8 then 6h. Done then asks which. It always counts from when you finish, so one done late never brings the next too close.',
  add: 'Add a choice',
  choicePlaceholder: '4',
  gapPlaceholder: '3h',
  choiceLabel: 'What you do',
  gapLabel: 'The next one after',
  then: 'then',
  remove: (choice: string) => `Take off ${choice}`,
  /** A repeating todo's snooze, one line (owner 2026-12-27): how long, and whether it snoozes itself. */
  snooze: 'Snooze',
  snoozeLength: 'Snooze length',
  autoSnooze: 'Auto snooze',
  /** Its ☐: the second word goes on a small phone. */
  autoSnoozeParts: ['Auto', ' snooze'],
  snoozeAbout: 'About snooze',
  snoozeHint: 'How long Snooze is when this rings. With Auto snooze, one you don’t answer rings again after that long, until you do it, ignore it or skip it. It keeps its time (“since 2:00p”) and never rings in quiet hours.',
  /** What an emoji's entries are of: 💊 Med A, Vitamin D (its page, the strip over a chip; owner 2026-12-26: "subcategories"; `names` in code). */
  names: 'Subcategories',
  namesAll: 'All',
  addName: 'Add a subcategory',
  namePlaceholder: 'Subcategory',
  removeName: (name: string) => `Take ${name} off the subcategories (its entries stay as they are)`,
  suggested: 'You also wrote',
  pickName: (name: string) => `Call it ${name}`,
  /** A repeating todo's own page. */
  stats: 'Stats',
  statsTitle: (name: string) => `How often you do ${name || 'it'}`,
} as const

export const HABIT_UI = {
  /** The habit's visibility (one for all its instants, owner 2026-12-14): who it is for. */
  visibilityFor: (tag: string, name?: string) => `For every ${tag}${name ? ` ${name}` : ''}`,
  /** Unset: each shows as it would by itself. */
  visibilityAuto: (what: string) => `each by itself (${what} here), close to Now keeps its Label`,
  /** The habit page's section (folded): how its instants show zoomed out. */
  visibility: 'Visibility',
  tab: 'Habits',
  addTag: 'Tag it with an emoji',
  /** The chip's slot with no tag yet (selected): opens the strip, which says what the instant is. */
  addWhat: 'Make it a todo, or tag it with an emoji',
  strip: 'Todo and emoji',
  /** A todo's panel section (§2.5). */
  habit: 'Emoji',
  more: 'More emoji…',
  removeTag: 'Take off',
  pickerTitle: 'Emoji',
  search: 'Search, or type an emoji to add one',
  pickTyped: (emoji: string) => `Use ${emoji}`,
  recent: 'Recent',
  yours: 'Your emoji',
  suggestions: 'Suggestions',
  /** An unnamed tag's name where a name goes. */
  nameThis: 'Name this…',
  nameTag: (emoji: string) => `Name ${emoji}`,
  /** §2.6: a tag goes on near a due todo with that tag. */
  doneMatch: (name: string, due: string) => `Done: ${name}? (was due ${due})`,
  doneMatchAction: 'Done',
  /** After a dose taken late on a schedule. */
  doneLate: (name: string, at: string, next: string) => `✓ ${name} at ${at}. Next at ${next}.`,
  moveNext: (to: string) => `Move it to ${to}`,
  fromDone: 'Always count from done',
  /** ‹ › on a selected chip. */
  /** A forecast's one button (a repeat after done, past its next): to the next one, which has the tools. */
  toForecastHead: 'Next due',
  toForecastHeadTitle: 'A forecast (as if each is done on time): go to the next one due',
  prev: (what: string) => `Previous ${what}`,
  next: (what: string) => `Next ${what}`,
  /** The Habits tab. */
  empty: 'No habits yet. Tag an instant with an emoji (tap a selected chip’s dotted ＋, or start its name with one) and it shows here.',
  lastUsed: 'Last used first',
  /** Ordered by hand (a row dragged by its grip); the link back to last used first. */
  ownOrder: 'Your order',
  byLastUsed: 'Sort by last used',
  dragToReorder: 'Drag to reorder',
  /** ＋ New habit: an emoji first, then its name. */
  newHabit: 'New habit',
  newHabitTitle: 'New habit: pick its emoji',
  /** A habit's emoji, tapped on its page. */
  changeEmoji: 'Change emoji',
  changeEmojiTitle: (emoji: string) => `Change ${emoji} to…`,
  /** Picking a habit's emoji that is another habit's. */
  mergeAsk: (from: string, into: string) => `You use ${into} already. Make ${from} part of it?`,
  merge: 'Merge',
  cancel: 'Cancel',
  /** The picker in the new-habit mode: an emoji that is a habit already opens it. */
  openExisting: (emoji: string) => `You use ${emoji} already: open it`,
  /** The Time overview (every habit's time spent, stacked). */
  timeAll: 'All activity · time spent and how often',
  timeAllTitle: 'All activity',
  /** The overview's two views: time spent (timed spans) or how often (every entry). */
  measures: { time: 'Time', count: 'Count' },
  timeAllSub: { time: 'Time spent, those with timed spans, stacked', count: 'How often, habits and tags, stacked' },
  timeNone: 'No time tracked yet. A habit counts time when its instant starts a span (a stopwatch tagged 🏋️), or its todo is worked on.',
  /** Under a habit's tiles: what its averages leave out. */
  averagesSince: (date: string, left: number) => `Averages are since ${date}, after a long break: ${left} earlier ${left === 1 ? 'entry isn’t' : 'entries aren’t'} in them.`,
  oddLeftOut: (n: number) => `${n} unusually long or short ${n === 1 ? 'session counts as a typical one' : 'sessions count as typical ones'}.`,
  timeOther: 'Other',
  timeTotal: 'Total',
  /** The Habits tab's two lists. Picked on an emoji's page, and only where it is listed (owner 2026-12-24):
      "tag" is this list's word alone, never what an emoji on an instant is called. */
  lists: { habit: 'Habits', tag: 'Tags' },
  sectionGrouping: 'Section grouping',
  /** Behind its (?). */
  sectionGroupingAbout: 'About section grouping',
  sectionGroupingHint: 'Only sets which section of this tab it’s listed in. Habits: things you do regularly. Tags: anything else you mark, like 🎄.',
  tagsSub: 'Anything else you mark, like 🎄',
  archived: (n: number) => `Archived (${n})`,
  log: (name: string) => `Log ${name} now`,
  back: 'Back to habits',
  /** The chart, scrolled back: back to the latest periods. */
  latest: 'Latest ›',
  /** The chart's label for a screen reader: how it scrolls. */
  chartScroll: 'Chart: drag sideways or use the arrow keys for earlier periods; double-tap a period to see it on the timeline',
  /** A chart column's hint (its title). */
  showPeriod: (period: string) => `${period}: double-tap to see it on the timeline`,
  showOnly: 'Show only this on the timeline',
  shownOnly: 'Showing only this on the timeline',
  archive: 'Archive',
  unarchive: 'Bring back',
  /** Its page's foot: deletes the habit; what it tagged stays, without the emoji. */
  deleteIt: { habit: 'Delete habit', tag: 'Delete tag' },
  deleteAsk: (emoji: string, name: string) => `Delete ${emoji}${name ? ` ${name}` : ''}?`,
  deleteExplain: (emoji: string, n: number) =>
    `${n ? `Your ${n} instant${n === 1 ? '' : 's'} stay${n === 1 ? 's' : ''} on the timeline, with ${emoji} taken off` : `Nothing on the timeline has ${emoji}`}; todos and repeats lose it too. Undo puts it back.`,
  /** The review of names with emoji (§2.3). */
  reviewCard: (n: number, sample: string) => `${n} name${n === 1 ? ' has' : 's have'} an emoji (${sample})`,
  review: 'Review…',
  /** A habit's name box: empty leaves it unnamed; a space leaves it blank on purpose. */
  namePlaceholder: 'Name (a space: none)',
  /** A habit left without a name on purpose, on its page (a tap names it). */
  blankName: '✎',
  holdForHabit: 'Hold for its habit',
  /** An open Agenda row's emoji. */
  tapToChange: 'Tap to change its habit, hold for the habit',
  reviewSettings: 'Review emoji in names…',
  reviewTitle: 'Emoji in names',
  reviewHelp: 'Ticked names get the emoji as their tag. A leading one is ticked for you; one in the middle or at the end waits for you.',
  reviewFoot: 'Unticked ones won’t be asked about again. Undo takes it all back.',
  apply: (n: number) => `Apply ${n}`,
  reviewDone: (n: number) => `${n} tagged`,
  place: { start: '', end: 'end', middle: 'middle', only: '' } as Record<'start' | 'end' | 'middle' | 'only', string>,
  /** The Zoom dialog's filter (§3.4). */
  show: 'Show',
  all: 'All',
  everything: 'everything',
  only: (emojis: string) => `only ${emojis}`,
  filterOn: (emojis: string) => `Timeline shows only ${emojis}`,
  showAll: 'Show all',
  /** Stats. */
  periods: { day: 'Day', week: 'Week', month: 'Month' },
  frequency: 'Frequency',
  timeOfDay: 'Time of day',
  /** Its numbers' tile, with their unit when the entries agree on one ("Numbers · mg"). */
  numbersIn: (unit?: string) => (unit ? `Numbers · ${unit}` : 'Numbers'),
  /** Its numbers added up a period, or averaged (the switch over their chart). */
  numbersAs: { sum: 'Total', avg: 'Average' },
  numbersAsLabel: 'Numbers as',
  /** How long it lasts: the spans its entries start (a stopwatch tagged gym). */
  timeSpent: 'Duration',
  /** The Duration chart's key: bars the time spent in all, dots the average session. */
  spentTotal: 'total',
  spentAvg: 'avg session',
  asTodo: 'As a todo',
  snoozes: 'Snoozes',
  entries: 'Entries',
  chartShows: 'What the chart shows',
} as const
