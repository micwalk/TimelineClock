# Habits and emoji tags: Sprint 1

Status: **draft, fourth pass** (2026-12-14). Nothing built yet. Mockups: the "Habits and emoji tags:
sprint 1 mockup" canvas (phone, vertical first).

## Decided with the owner (2026-12-14)

- **The leading slot holds the star, then the emoji.** Tag names work as drafted.
- **Habits are like series, made by hand and infrequent.** ‹ › on the selected chip step through
  a habit or a series, and only on the selected chip, to keep things from getting busy.
- **Habits are not typed.** Every habit shows its frequency and time of day. Where names hold
  numbers, they are averaged and trended. **Units and goals are Sprint 3.**
- **The quick strip goes above the chip**, with the tools below, and hides itself smartly (§2.1).
- **Typing an emoji at the start of a name sets the tag**, and existing names that start with one
  migrate (§2.3).
- **The emoji step is in Sprint 1** (§3.3).
- **The timeline filter is persistent** and lives in the **Zoom dialog** (§3.4).
- **Migration is a reviewed list** (§2.3): every name with an emoji in it, each ticked or not.
- **Tags on todos are Sprint 1** (§2.5–2.7). The owner tracks meds this way. Only **done** counts as
  the habit; scheduled is shown beside it, with won't do, passed and snoozes where the data
  already has them (no new snooze history for todos). Not how late (owner 2026-12-14: a ✓ is often
  only recorded late, so lateness is false precision).

## The idea

An instant can carry **one emoji, its tag**. The tag is the habit: 🏋️ is "Gym", ⚖️ is "Weight",
💊 is "Meds". Tagging is part of capture: drop an instant, tap 🏋️, done. Or type "💊" at the start of
a name. The value comes from looking back: a **Habits** tab in the Agenda shows each habit's
frequency, time of day and, where names hold numbers, averages and trends.

A habit is **a series you make by hand**. A repeat's occurrences are planned by a rule; a habit's
entries are dropped when they happen. Both are a family of instants, and both get ‹ › stepping and
one page of analysis.

A **todo can carry a tag too**, and that is where **scheduled** meets **actual**. "Take meds" at 8a
is the plan. The ✓ when you took it is the actual, and only the actual counts as the habit.

Tags are **not** multi-tags. An instant or a todo has at most one, and the emoji is the whole tag.

### Use cases

| Habit | What you do | What the analysis says |
|---|---|---|
| 🏋️ Gym | ＋, 🏋️ | every 2.4 days · usually 6:10p · 3 last week |
| 💊 Meds (a repeating todo) | ✓ on its card, or ＋, 💊 | 13 of 14 done · usually 22m late · 1 won't do |
| 💊 "took it 30 min ago" | cursor back 30m, ＋, 💊, Done in the toast | done at 8:30a; the next dose counts from 8:30a |
| ⚖️ Weight | ＋, type "⚖️ 182.4" | avg 183.1 · ↓1.8 in 30d · every 1.3 days · usually 7:05a |
| 😊 Mood | ＋, 😊, type "4" | avg 3.6, 3.2 the week before |
| ⏰ Wake up (an alarm series) | its alarm | usually 6:48a · snoozed 1.4× a morning |

## Sprints

- **Sprint 1 (this):** tags on instants and todos, the strip, the picker, typed emoji and its
  migration, the chip's slot, the emoji step, ‹ ›, the persistent timeline filter, the Habits tab
  and its analysis (frequency, time of day, numbers, todo and snooze metrics), capture that
  matches a due todo, Done at a time, backup and undo.
- **Sprint 2:** graphs on the timeline, tags on plain (non-todo) series, reminders, widgets.
- **Sprint 3:** units and goals.

## 1. Data

```ts
// InstantRecord gains:
tag?: string                 // one emoji (one grapheme): an actual. Never on a todo's `at`/`was` (they show their todo's)

// TodoRecord gains:
tag?: string                 // the todo's habit; a repeating todo's series template carries it to each one made

// A tag: stored in `timeline.tags.v1`, in backups as `data.tags`.
interface TagRecord {
  emoji: string              // the key; one grapheme (Intl.Segmenter); ZWJ sequences and skin tones allowed
  name?: string              // "Gym"; absent = unnamed
  usedAt: number             // last put on anything: the recents order
  createdAt: number
  archived?: true            // out of recents and the picker; everything keeps it
  kind?: 'tag'               // only marks things (🎄), not a habit to keep up; absent = a habit (§4.1)
}
```

- **Actual vs scheduled.** An instant's own `tag` is an actual. A todo's `at` (and `was`) instant
  shows its todo's tag but doesn't hold it: it is the plan. When a todo is done, its ✓ instant gets
  `tag` set from the todo, so the actual holds it. Stretches' ▶/⏸ instants don't: the ✓ is the one
  count.
- **What counts as the habit:** instants holding the tag, at or before Now. Hidden ones count.
  Tagging a virtual instant makes it real, as any change does.
- **Numbers are found, not declared:** `readNumber(label)` takes a name's leading number ("182.4",
  "182.4 lb", "4 - good day"; `.` or `,` decimal).
- **The emoji is the key.** Changing a tag's emoji (on its page) rewrites every instant and todo
  that has it, as one undo step. Changing it to one already in use merges the two, after asking.
- A tag record is made the first time an emoji is used. `syncTags` on load makes one for any tag in
  use that has none.
- Sanitizers: `sanitizeTag` (one grapheme, at most 16 code units; never one of the app's own marks,
  §2.3), `sanitizeTagRecord`. Tags are independent of groups; a group export carries the tag
  records its instants and todos use.

## 2. Entry

Principle 8 holds: a plain drop (a double-tap on the Cursor tag) shows nothing.

### 2.1 The quick strip (owner: above the chip, smart hiding)

The quick strip is one row: **☐ Make it a todo**, a rule, the **most recently used tags**
(`recentTagCount`, 5; one fewer while the ☐ or Not a todo shows, so it fits a phone) and a ⋯. It floats
**above the chip**, on its earlier side, with the tools staying under the chip. It takes no room and
draws over the chips it covers.

There are three steps, each opened from the one before:

1. **The slot**: the chip's leading slot, after the star if there is one (and, since 0.16.0, a todo's box). Untagged, it is a faint
   dotted ＋ (only while selected). Tagged, it is the emoji.
2. **The strip**: one tap on the slot opens it.
3. **The picker**: ⋯ on the strip opens it (§2.2).

- **It opens by itself** only on a new instant with **no name and no tag**: dropped from the Cursor ＋ or
  the Now ＋ (so capture stays ＋, 🏋️), a plain drop's first selection, or an unnamed one's name box
  opening. Deselected and selected again, it starts folded, however it was opened (owner 2026-12-24);
  which ones are new is this session's memory, never saved.
- **Tap an emoji:** the tag goes on (`act.setTag`; one undo step with the drop). The strip folds into
  the slot. The name box stays open ("pizza", "182.4"); its placeholder is the tag's name. A tap
  elsewhere ends naming as now, and the chip reads "🏋️ *Gym*".
- **Typing a name first** folds the strip too. The slot brings it back.
- On a tagged chip, the strip opens with its tag lit; tap it to take the tag off.
- On a todo's chip, the strip sets **the todo's** tag (§2.5).
- **☐ is a switch, not one of the habits** (owner 2026-12-23; it was among a bell's tools): a todo can
  be a habit too. In the todo colour, set apart; a tap (`act.makeInstantTodo`) leaves the strip open,
  so ☐ then 💊 is a todo that counts for Meds. A tag the instant had goes to its todo (the plan shows
  it hollow, the ✓ counts). On an open todo that
  doesn't repeat its place is **Not a todo** (the struck-through box, `act.untodo`; owner 2026-12-27),
  until time was worked on it; on any other todo it folds away. Not on fixed
  times (sun, clock changes), and not in the picker.

### 2.2 The tag picker

It opens from the strip's ⋯: a popover from the chip (`useKeepOnScreen`), a sheet on phones.

1. **One box**: "Search, or type an emoji to add one". Words filter by name. An emoji shows "Use 🧘"
   first, and "🧘 Yoga" names the new tag in the same step.
2. **Recent**: the same 5.
3. **Your emoji** (habits and plain tags): named ones A–Z, then unnamed ones by last use, two to a
   row (owner 2026-12-23: most names are a word). The current tag is lit; **Remove tag** ends the list.
4. **Suggestions** while there are fewer than 8 tags: 16 starters (`TAG_SUGGESTIONS`). No full
   emoji picker ships (bundle size).

### 2.3 Typing an emoji (owner)

**A name that starts with an emoji sets the tag**: committing "💊 Take meds" tags it 💊 and keeps
"Take meds" as the name. "⚖️ 182.4" is a weight reading with no tap on the strip. This works in
every name box: chips, Agenda rows, the Todos Add box and a todo's rename ("💊 take meds 8a daily"
makes a repeating todo tagged 💊).

- The emoji leaves the name (`splitLeadingTag`, domain/habits). A name of only an emoji ("💊") is
  just the tag, and the chip borrows the tag's name.
- A different emoji typed over a tagged instant replaces its tag.
- The app's own marks are never tags: ✓ ▶ ⏸ ⟳ ⌛ ↦ ⟲ and the rest of config/labels `MARKS`, the
  DST and sun names.
- **Migration (owner: existing names too, as a list to tick):** names already holding an emoji can
  become tags. This covers instants (not computed ones; on a todo's ✓/▶/⏸ the emoji after the
  mark), todos and series templates.
  - **The card:** the Habits tab shows "31 names have an emoji (💊 ×14, 🏋️ ×9, 🍕 ×8)
    [Review…]" while any are untagged and not yet reviewed. Settings › Data has the same Review…
    for later (after an import, say).
  - **The review** (`TagReview`, a sheet): one section per emoji, most used first, with a tick for
    the whole section; under it each name as it would read, "💊 Take meds → [💊] Take meds", with its
    date and a tick. **A leading emoji is ticked; one in the middle or at the end is not**, so
    "Lunch 🍕" waits for a tick. A name with several emojis offers the first; a tap on it cycles to
    the next.
  - **What it does:** the emoji becomes the tag and leaves the name when it was at the start or the
    end; one in the middle stays in the name too ("Ate 🍕 with Sam" keeps its words whole). A name of
    only the emoji becomes unnamed.
  - **Apply N** is one undo step. Rows left unticked are remembered as reviewed
    (`tagReviewed: string[]` of instant and todo ids in settings), so the card counts only new ones.

### 2.4 From the Habits tab

Each habit row has a **＋** that logs it at Now (`act.logHabit`). A toast follows with Undo and
"Name it", which opens the new row's name box for "182.4". With a todo of that tag due, it works as
§2.6.

### 2.5 Tags on todos

- **Set** by a leading emoji in its name (§2.3), by the strip on its chip (§2.1; the `at` chip's
  slot shows the todo's tag, dimmer, with no ring), or by a tap on the
  emoji leading its Todos row (untagged: the dotted ＋ there while its panel is open). The panel has
  no section for it (owner 2026-12-26).
- **A series has one emoji** (owner 2026-12-14: "I have no use case where a recurrence would have
  different emoji per instance"). Tagging any occurrence, a repeating todo's plan or ✓, or one of
  its todos tags the whole series, past and ahead, with nothing to confirm: the series (`tag`, or a
  repeating todo's template `todo.tag`), every occurrence stored, and a repeating todo's todos and
  their ✓s. The ones it makes later, and those computed ahead, carry it.
- **Shown:** the `at` chip and a todo's planned block show the emoji **hollow** (outline, dimmer:
  `is-planned`). The ✓ instant shows it solid. The Todos row leads with it.
- **Counted:** only the ✓ (actual). Scheduled, won't do and passed are shown beside it (§4.2).

### 2.6 Capture matches a due todo (owner: "great")

When a tag is put on an instant (the strip, typing, the Habits tab ＋), and an **open todo with that
tag** is due near it, a toast offers to make the instant that todo's done:

> 💊 **Done: Take meds?** (was due 8:00a) [Done]

"Due near it" means its `at` is up to `tagMatchBeforeH` (4h) before the instant, or up to
`tagMatchAfterH` (1h) after it; or it is waiting in Now. The nearest one wins.

**Done** makes the dropped instant the todo's ✓ (`act.doneTodoWith(todoId, instantId)`: the
instant takes the `done` role and keeps its time and its name, or reads "✓ Take meds" if it had
none), with everything `doneTodo` does: alarms silenced, the plan resolved, the celebration, and
the next one made **from the instant's time**. One undo step with the drop. Ignored, the instant
stays a plain 💊 actual and the todo stays open.

### 2.7 Done at a past time (owner: "I took it 30 min ago, the todo was an hour ago, I never tapped it")

**Replaced in 0.16.0 (owner 2026-12-26):** Done earlier… and the Done at box are gone from the
ringing card and the panel. A Todos row whose time is gone by has **Done then** beside "since
9:00a": done when it was due (`act.doneThen`); its box is done now. What follows is history.

Two ways in, both ending in `doneTodo(todoId, { at })`, which already takes the time:

- **From the timeline:** move the cursor back to when you took it, then ＋, 💊. §2.6's toast makes
  it the done, there. No new UI.
- **From the todo:** its ringing card (a quiet link after Snooze, **Done earlier…**) and its Todos
  panel open **Done at**. From the selected `at` chip, the ✓'s long-press already opens that
  panel, so it's two steps with no new gesture. The choices: at its time · 15m ago ·
  30m ago · 1h ago, then a box ("8:30a", "40m ago"; `parseWhen`'s past forms), its submit saying
  where it lands ("→ ✓ 8:30a").

**The next dose:**
- A repeat counted from when it's done (`SeriesTodo.after: 'done'`) counts from the done's time, so
  a late dose moves the next one by itself. This works today; only the time was missing.
- A repeat on a schedule keeps its schedule. Done more than `lateShiftMin` (15m) late, the done
  toast offers both: **"Next at 4:00p · Move it to 8h after this (4:30p)"**, which moves only that
  next one (its `at`, alarms re-armed), and **"Always count from done"**, which switches the series'
  Next from to Done.

## 3. On the timeline

- **The leading slot: the star, then the emoji**: "★💊 Meds 8:05a".
- **An unnamed tagged instant borrows its tag's name**, in italics: "🏋️ *Gym* 6:10p".
- A name shows as typed: "⚖️ 182.4".
- A todo's `at` shows its tag hollow; its ✓ solid.
- **Crowding:** a tagged instant holds its place like a named one (`isMinorInstant` false).
- Lanes, the Cursor tag and references put the emoji before the name: "since 🏋️ Gym".

### 3.1 The tools' background (owner)

Horizontal backs the tool row with an opaque box (`--box-bg-strong`; timeline.css
`.tl-col__below .tl-col__tools`); vertical doesn't. The fix makes them the same in both
orientations. The setting is **Settings › Timeline › "Tools on a dark backing"**
(`toolsBacked`, default on, as horizontal is today), applied to the tool row, the strip and ‹ ›.
It is a small change of its own and can ship before this.

### 3.2 Previous and next (‹ ›)

On the **selected** chip only, first in its tool row: "‹ 🏋️ ›" for a tagged instant, "‹ ⟳ ›" for a
repeat's occurrence. A tap selects the previous or next one of its family and glides to it
(`act.stepFamily`, `findAdjacent` over the family). The pair stays under the new chip, so taps walk
the family; at an end the arrow is dim. Keys: `[` `]`.

- **Habit:** the tag's instants, actuals and plans: a todo's `at` with the tag is in its habit's
  family.
- **Series:** occurrences past and ahead, computed ones too (a tap past the horizon holds the
  virtual one).
- **A tagged occurrence** walks its series.

### 3.3 The emoji step (owner: yes)

Where an untagged instant would be a **Mark**, a tagged one shows **its emoji alone**: a small
round chip on its line (`emojiStepPx`, 20px), no name or time. A planned one is hollow. A month on
screen reads like a habit calendar.

- **The ladder:** Label → Emoji → Mark → Hidden. Emoji takes the Mark's range. It becomes a Mark only
  when crowded (the chips' overlap layout at its small width; `overflow: 'mark'`, same priorities;
  never "+N"). A tagged instant's Visibility strip reads Label / Emoji / Mark.
- **Morph:** the chip shrinks to its emoji (name and time fade, the pill rounds), and the emoji
  shrinks to a Mark's stub. Each change is animated.
- A tap selects (a Label again), a double tap focuses. Ringing, selected, focused, moved or edited
  instants keep their Labels.

### 3.4 The timeline filter (owner: persistent, in the Zoom dialog)

The Zoom dialog says how much time is on screen; the filter says what is on it. It is a second
section under the slider (components/panels/ZoomButton, `ZoomFilter`):

- **Show:** "All" and then your habits as emoji toggles, recent first, on one line that scrolls
  sideways (the strip's look; long-press one for its name). Tapping habits picks several; **All**
  clears them. With no tags yet the section isn't there.
- **The reminder:** a filter that persists and hides things needs to be seen. While on, the Zoom
  button wears a lit badge with its emoji ("💊", or "💊+2"), the Agenda's All Instants says
  "Timeline shows only 💊 · Show all" over its rows, and the dialog's All is unlit. A tap on the
  badge's button opens the dialog as usual.
- A habit's page has **Show only this on the timeline**, and the Agenda's tag filter has **Also on
  the timeline**: the same setting.
- **While on:** only instants with one of its tags are drawn, actuals and a todo's planned `at`
  alike. This works as for a group switched off: `shownInstants` gains a tag test. Spans go when an
  end goes. Now, the cursor and the sky stay. Alarms still ring. Previous/Next, landing and capture
  follow it.
- **Persistent:** saved in settings (`timelineFilter: { tags: string[] }`), so it survives a reload.
  The lit button is the reminder that it's on; principle 7 holds because it's a user choice, like a
  group switch.
- Later: the same section could filter by group, by named, or by has alarm (the Agenda's filters).

## 4. The Habits tab

**Habits** is a seventh Agenda tab.

### 4.1 The list

One row per tag that isn't archived, last used first. The migration card (§2.3) sits on top while
it has names to review.

- The emoji (big), the name ("Name this…" when unnamed), a ＋ at the right.
- **A 7-day strip**: a cell per day, lit by its count of actuals. A day with a plan shows a hollow
  ring, filled once done.
- **Two short lines:**
  - **always:** frequency and time of day: "every 2.4 days · usually 6:10p", or "2.1 a day ·
    usually 8:20a";
  - **with numbers in names:** "avg 183.1 · ↓1.8 in 30d";
  - **with a todo:** "13 of 14 done · usually 22m late". This line replaces the numbers line
    when both apply.

**Tags** (owner 2026-12-23: a heart on baby things, 🎄 on Christmas, "not really habits that I want to
track"): emoji that only mark things (`TagRecord.kind: 'tag'`, picked on their page: Section grouping,
Habits | Tags, its (?) saying it is only where it is listed, owner 2026-12-24) sit under the habits in a section of their own, folded by default (its line shows their emoji), two
to a row, with how often each was used and a tap to the same page. They are out of the habits' list, and
in the strip, the picker, the timeline filter and the All activity chart like any other (there after the
habits, never taking a habit's colour). A new emoji starts as a habit.

**What averages are from** (owner 2026-12-23: "I tracked it once 3 months ago, and then more recently";
domain/habitRecent): the entries since the last long break, a gap of at least `habitBreakDays` (14) and 5
times the usual one, so a monthly habit's months are no breaks. With fewer than 3 since, those before it
count too, the break itself never. A session 5 times the median length (or a fifth) is out of the average
length once there are 5, and counts as a typical one in the time a period. Totals, longest, low, high and the charts keep everything; a line under the
tiles says what was left out.

Archived tags sit under a folded "Archived (2)".

### 4.2 A habit's page (the analysis)

A tap on a row opens its page in the tab, with ← back. Groups › Repeating rows open the same page
for a series. **Every habit shows the same three blocks, with no setup:**

- **Header:** emoji (a tap changes it), name, ＋, **Show only this on the timeline**.
- **Period:** Day | Week | Month (14 days, 12 weeks, 12 months; `habitRanges`), scrolling back.
- **Chart** (`HabitChart`): a bar per period of actuals. Scheduled ones are a hollow bar outline
  behind it. Where names hold numbers, their average per period is a line with a min–max whisker,
  on its own scale at the right.

**Frequency** (always): this period, average per period, average gap, longest gap, last ("2d ago"),
and a trend ("↑ 20% vs the 4 weeks before"; `trendPeriods`).

**Time of day** (always): usually (a circular mean, so 11:50p and 12:10a average to midnight) ± its
spread, earliest, latest. **Entries are clustered on the clock face first**: a gap of
`timeClusterGapH` (3h) or more with none in it splits them, so twice-daily meds read "usually 8:20a
and 8:35p", not "2:28a". Each cluster gets its own usual time, and the list row shows up to two. A
small strip of each entry's time of day over the range shows drift.

**Numbers** (when names hold them): average, latest, change over 30 days, min, max, trend. Or added
up (owner 2026-12-26; a switch over the chart, Total | Average, kept per habit; until picked, Total for
what usually comes several times a day): this period, average a period, average each, latest, in all.

**Todo** (when the habit has todos), from what the data already holds:
- done of scheduled ("13 of 14", and the rate);
- ~~how late~~ dropped (owner 2026-12-14): a ✓ is often only recorded late. A todo with no
  length keeps only its ✓ once done (it takes its plan's place, the plan's time kept as
  `plannedTs`), with an "It was at" toast for one recorded late;
- won't do (`dropped`) and passed (`passed`) counts;
- moved: a todo whose `at` was moved (rescheduled or snoozed) is counted once as "moved". This
  comes from `was` instants and from `at` differing from its occurrence's planned time. **No new
  snooze history is added** (owner).

**Snoozes** (when its instants have alarms: an alarm series like the wake-up, or tagged instants
with alarms): snoozes per occurrence, from the alarms with `snoozeOf` on each instant ("snoozed
1.4× a morning"); answered in time vs missed (`answered`). This is all already stored.

**Entries:** its instants by day, actuals and plans (hollow), as All Instants rows opened in place.
**Archive**, and **Take 💊 off everything** (asked first; one undo step).

Periods are cut in the timeline's zone (`displayZone`): days by `dispDayStart`, weeks by
`weekStartsOn` (from the locale), months by the calendar.

### 4.3 The Agenda filter

The filter bar (`ui.agendaFilter`) gains a tag chip: All Instants shows only that tag's rows, with
**Also on the timeline** (§3.4).

## 5. Behind it

- **domain/habits.ts** (pure, tested): `splitLeadingTag(label, marks)`, `readNumber`,
  `habitEntries(instants, todos, family, now)` → actuals and plans, `bucket`, `gaps`, `trend`,
  `usualTimes` (clusters on the clock face, then a circular mean and spread for each), `numberStats`, `todoStats` (done of scheduled, lateness,
  dropped, passed, moved), `snoozeStats`, `habitLines`, `recentTags`, `matchDueTodo(todos,
  instants, tag, ts)` (§2.6), `emojiInNames(data, reviewed)` → the review's rows, `applyTagReview(rows)` (§2.3).
- **domain/families.ts**: `familyOf`, `familyInstants`, `stepFamily`.
- **store/tags.ts** (Zustand, saved). **Actions**, all `undoable`: `setTag`, `setTodoTag(id, emoji,
  'this' | 'later')`, `logHabit`, `doneTodoWith(todoId, instantId)`, `doneTodo(…, { at })` from the
  Done at box, `shiftNextOccurrence`, `renameTag`, `changeTagEmoji`, `archiveTag`,
  `removeTagEverywhere`, `applyTagReview`; `setTimelineFilter` (a setting; not undoable).
  `stepFamily` is view only.
- **Components:** `TagStrip`, `TagPicker`, the chip's `TagSlot` and `FamilySteps`, the emoji stage
  (savedLayout's stageOf, drawn by InstantLines with the Marks), `ZoomFilter` (in the Zoom dialog) and the Zoom button's badge, `TagReview`,
  `DoneAtBox` (TimeEntry/PhraseBox); panels `HabitsList`, `FamilyPage`, `HabitChart`.
- **Backup:** `data.tags`; `tag` on instants and todos, sanitized. A combining import merges tags by
  emoji. Update the import skill (`tag` fields, `data.tags`) with importSkill tests.
- **Copy** in config/labels `HABIT_UI`. **Tunables:** `recentTagCount` 5, `emojiStepPx` 20,
  `tagMatchBeforeH` 4, `tagMatchAfterH` 1, `timeClusterGapH` 3, `lateShiftMin` 15, `habitRanges`, `trendPeriods` 4,
  `weekStartsOn`.
- **Help:** the strip, typed emoji, ‹ › and `[` `]`, the filter in the Zoom dialog, the review, Done at.
- **Version:** 0.14.0, web only.

## Calls made by Claude (override any)

| Call | Why |
|---|---|
| The emoji is the tag's key | One emoji, one habit; readable backups; merging is natural. |
| A plan shows its todo's tag; only an actual holds one | Done counts and scheduled doesn't, by construction, with no filtering rules to get wrong. |
| §2.6 asks in a toast; it doesn't link by itself | You liked the toast. Auto-linking with Undo would save a tap: say if you want it. |
| Migration is a review list (owner); leading emoji ticked, middle and end not | Leading ones are almost always tags; "Lunch 🍕" might be decoration. You tick what you mean. |
| A middle emoji stays in the name as well as becoming the tag | Taking it out would break the sentence. |
| The Zoom button wears a badge while the filter is on | A persistent filter hidden in a dialog could look like lost history (principle 7). |
| Done at lives on the ringing card and the Todos panel (the chip's ✓ long-press already opens the panel) | No new gesture. The timeline route (cursor back, ＋, 💊) needs no new UI at all. |
| A late scheduled dose offers to move only the next one, or switch to "from done" | Your schedule stays yours, and the common fix is one tap. |
| "Moved" stands in for todo snoozes | It comes from data we have; there is no new history (owner). |
| The filter shows planned `at`s of its tags too | Plan against practice is the point of the filter for meds. |
| The tools' backing ships as its own small fix | It isn't habits, and it's wanted either way. |

## Open questions

None now. (Q1 became the review list. Q2, "does logging from the Habits tab's ＋ also ask Done:
Take meds?", is settled as yes: §2.6 asks whenever a tag goes on, however it got there.)

## Later

- **Sprint 2:** graphs on the timeline (a numbers habit as a line graph in a lane from first entry
  to last, by zoom, as a favorite's lane is). Tags on plain series (an answered alarm as the
  actual). Visibility by how often a habit happens. Reminders ("no 🏋️ for 5 days"). Android: a
  widget to log one habit; quick add taking "⚖️ 182.4".
- **Sprint 3:** units ("lb", shown and averaged by) and goals ("3× a week": streaks, the strip
  full at the goal).
- A year heatmap. Tag colours (shared with groups' colours, #12).
