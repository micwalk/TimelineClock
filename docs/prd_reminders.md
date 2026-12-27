# Reminders: a better next time for repeating todos

Status: **built** (all of §5, in 0.16.0); the owner's answers are in §6, with what is left open. Mockups: the "Timeline
Clock reminders mockup" canvas (its first screen can be tried).

## 1. The problem

Something you do again and again can be made four ways today: a habit logged by hand, a repeat with an
emoji, a repeating todo with one, a repeating todo without. Each has its own rules for when the next one
comes, what counts, and what a late or early one does. New needs multiply across them:

- **The gap depends on what you did.** A medicine taken as 4 or as 8: 3 hours after a 4, 6 after an 8.
- **Not at night.** One due at 1a shouldn't ring then, nor be dropped: it waits for morning.
- **Since the last time, whenever that was.** Brush teeth: remind me 24 hours after the last. Brushing
  early has to count (today only an entry near a due todo is matched to it).
- **See ahead, and change it.** Will one fall in a meeting, or while asleep? Then move that one.
- **Several of a kind.** 💊 is more than one medicine.

**Nothing here is for one kind of habit** (owner 2026-12-24). A medicine is the hard case that shapes
it, but every part has to earn its place with the others too: a rule or a number only a medicine would
use is left out.

## 2. The model

Instants, spans and alarms stay the only primitives. Above them there is one idea:

> **A habit is a log of what happened, and may have reminders.**

**It replaces no system.** A reminder that waits for you *is* a repeating todo, the one there is now,
with its Start, Pause and Done; one that doesn't is a repeat, as now. What changes is only how a repeating
todo works out its next one. There is no new screen, record or verb for reminders:

| | Is | With this |
|---|---|---|
| **Alarm** | a sound on an instant | the same: bells, snooze, sounds, timers, the Alarm button |
| **Repeat** | makes the same instant again | the same |
| **Todo** | waits until you answer: ▶ Start, ✓ Done | the same; a repeating one gets a better next time |
| **Habit** | an emoji: what happened, added up | the same; any entry of it now counts for its todo |

| Setting | Choices | Today's name for it |
|---|---|---|
| **Answered** | when I tap Done; by itself (its time passing counts) | repeating todo; plain repeat |
| **Count from** | the last time; the clock | Next from Done; Due |
| **Next one** | a repeat; or a gap, which what you did can set | Repeat |
| **Quiet hours** | two times, or none | Quiet hours |

| | Answered | Count from | Next one | Quiet hours |
|---|---|---|---|---|
| Gym, whenever | (no reminder) | | | |
| Gym, every 2 days | tap, timed | last time | 2 days | |
| Wake up | by itself | clock | daily, moved by hand | |
| Bins | tap | clock | Tuesdays | |
| Brush teeth | tap | last time | 24h | 11p–7a |
| Medicine | tap | last time | 4 → 3h, 8 → 6h | 11p–7a |
| Water the plants | tap | last time | a little → 3 days, a soak → 8 days | 8p–8a |
| Walk the dog | tap | last time | short → 4h, long → 7h | 10p–7a |

**One rule for counting from the last time:** *next = when the last entry ended + its gap, held out of quiet hours.* It is
worked out from the log each time, never kept as state of its own. Logging early or late, dragging,
deleting and undo then need no rules of their own.

A one-off todo stays a todo. A plain repeating alarm stays a repeat.

### 2.1 Names under an emoji (called subcategories in the app, owner 2026-12-26)

The emoji stays the habit's key. An entry and a reminder may carry a **name under it**: 💊 *Med A*,
💊 *Vitamin D*, 🏋️ *Legs*. One level, never nested. A reminder follows its own name, so Vitamin D
never resets Med A. A reminder with no name follows every entry of its emoji.

It is read from what a thing is called, as whole words anywhere in it ("Med A 8"); nothing else is
stored. It is picked over a chip, or under the emoji in a Todos or Agenda row's picker, where one can
be added too. A repeating todo's goes on the repeat and every one still to do.

### 2.2 What you did sets the gap

A reminder may have **choices**, each with its own gap: *4 → 3h, 8 → 6h*; *short → 4h, long → 7h*. A
choice is a word or a number. **Logging one sets the next that far on, by itself.** With no choice, or
one it doesn't know, the reminder's usual gap applies. A choice that is a number is also the entry's
number, as habits read now, so its chart comes with it.

In the repeat picker this is **Dynamic** (owner 2026-12-27), a mode beside Interval, since the two answer the
same question. It always counts from when it was done: counted from when it was due, one done late would
bring the next too close. The usual gap is its **Otherwise**.

### 2.3 Looking ahead

The timeline shows the next one and those after it, worked out as if each is logged on time with the
last choice. The next one's alarm is set; the others are forecasts (dashed). A choice picked ahead goes on for all those
after it, as it will once done, and while one is moved those after it move along (owner 2026-12-27).

- **Tap any of them** to change its choice, move it, or skip it. A change makes it a real instant that
  **stays put** (solid), with its alarm set. The ones after it follow on from it.
- **A skipped one is a time let go**, not a turn: it only takes a turn that comes about then (less than
  the shortest gap from it). That turn goes by and the rest keep the beat, counted from the one before,
  not from the time skipped. With another choice the turn is
  somewhere else, and comes as it would with nothing skipped.
- **Reset** (↶, as a sunset you changed has) puts it back where it is worked out to be.
- It is moved with the timeline's own move and ± steps, not with buttons of its own.
- **Logged late:** forecasts shift. One you moved stays, unless it would now come sooner than the gap
  asks for: then it moves to the earliest that does, and says so. So do others you moved after it, each
  in its turn: two never come at once.
- **Moved sooner than its gap by hand:** allowed, and says so ("Sooner than the 6h the one before asks
  for"). The app says what it sees; it doesn't decide.
- **At night:** quiet hours are a shaded band on the timeline; one due in them shows at their end, "waits for 7a". Moved into the night
  by hand, it rings there: you asked for it.
- A plan you moved fills the place of the forecast it stands for: a forecast that would land less than
  one gap before it isn't made.

### 2.4 Timed ones (the gym)

An entry is an instant, or an instant with a span: that is how time is kept now, and it stays. ▶ Start on
its card, row or chip counts on its lane; ✓ Done ends it, saves the span, and the habit page has the time.

- **Starting takes the next one's place**, as an entry does: it stops ringing, and nothing rings for it
  while it runs. **Done sets the next**, from when it ended.
- **Started some other way counts the same:** a running stopwatch given 🏋️ is that todo started. A star
  alone isn't: it also tracks the time *since* something. (Before 0.16.0 a toast offered to make the
  stopwatch's start its *Done*, while it was still running.)
- **Forgot to start:** Done, then its time in the Todos panel (Time worked), as now.
- **Paused:** still open and not done, so no next one yet, as now.
- **No setting for it.** ▶ Start leads on the card when the todo has a Duration, or one of its last five
  times was timed; else Done leads (teeth, a medicine) and Start is a quieter button.

### 2.5 Boring ones

An emoji means "I want to follow this". A repeating todo without one keeps its reminder and history; its
stats open from its row in Todos. It isn't listed in the Habits tab.

## 3. Using it

- **Done is the one verb**, on the ringing card, the chip, the Todos row and the Android notification, as
  now. It answers the alarm, puts the entry at Now and sets the next one. With choices there is a Done for
  each, saying when the next would be. On a Habits row, ＋ does the same.
- **Ringing card:** the todo's card there is now: ▶ Start and ✓ Done (which leads: §2.4), Snooze, Done
  earlier…, and Skip in place of Won't do on a repeating one.
- **Set up where a repeating todo is now:** its panel's Repeat section (every, or Dynamic; quiet hours, Next from),
  which gains the choices. No settings screen of its own.
- **Quick picker:** after 💊 in the strip, a row of its recent names and choices. One tap fills in the
  name, the choice and the next reminder. Left alone, it stays a plain 💊.
- **Logging one early takes the next one's place**, however early, even when you had moved that one
  (owner 2026-12-24). Today a popup offers this, and only near the due time (up to 1 hour before, 4
  after); here it is assumed, with no popup. Undo takes it back. Others you moved further ahead stay
  (§2.3).
- **Not answered:** with **Auto snooze** (off unless set; owner 2026-12-27) it rings again after its snooze (its own length, 5 minutes to an hour) until done, started or skipped, as the next
  isn't set until then. Never in quiet hours.
- **Habit page:** All and each name on top, filtering the tiles and charts it has now; those skipped are its As a todo tile's Won't do.

## 4. Data

Two optional fields on a repeating todo and one on an emoji; no new kind of record, and nothing new on an
entry. Its name and its choice are read from what it is called ("Med A 8": domain/choices.ts), so editing the
name is editing them, and old entries fit as they are.

```ts
SeriesTodo.gaps?: { choice: string; ms: number }[]   // "4", "8"; "short", "long"
SeriesTodo.snoozeMin?: number                        // how long its Snooze is (absent: 5)
SeriesTodo.autoSnooze?: true                         // not answered, it rings again after that long, until done
TagRecord.names?: string[]                           // "Med A", "Vitamin D" under 💊
```

`Answered`, `Count from` and `Quiet hours` are what `todo`, `todo.after` and a minutes repeat's `quiet`
already say.

**The rule** is pure, in `domain/series.ts`: `chainOf` (the one to do, those stored ahead: put there by hand
or skipped), the forecasts between and after them (`virtualOccurrences`), and `planNext` (what comes next once one
is done). The timeline, the actions and the Android sync all read it (`domain/nativeRepeats.ts`; the app has
the same rule in `Repeats.java`, for when the page isn't running). The "Done" popup (`matchDueTodo`) and the
late-shift offer stay for one-off todos and repeats counted from their schedule.

### What happens to what's there

| Now | Then |
|---|---|
| An emoji logged by hand | No change |
| A repeat with an emoji (Wake up) | Logged by itself; no change |
| A repeating todo with an emoji | The same habit and history, logged by tap |
| A repeating todo without one | The same, plus its stats |
| A plain repeating alarm | No change |

Nothing is renamed by itself. Adding a name offers what the emoji's entries were often called; those already
called that are in it at once.

## 5. Steps

1. **Any entry counts**, started or done. Brush teeth and the gym work. **Built** (0.16.0) on today's
   machinery (`countEntry`). Two repeats on one emoji: the entry's name says whose it is, else a toast asks.
2. **Choices:** a gap for each, a Done for each on the card and the chip. The medicine works. **Built** (0.16.0).
3. **Looking ahead:** change, move and skip forecasts; Reset. **Built** (0.16.0).
4. **Names and the quick picker**, the habit page's filter. **Built** (0.16.0).
5. **Tidy up:** stats for ones without an emoji; Auto snooze; Done on the Android notification.
   **Built** (0.16.0; the app needs installing again).

Each step ships on its own. Undo, backup, the import skill and Help go with the step that changes them.

## 6. Decided, and open

Decided by the owner (2026-12-24):

- **Logging early replaces the next one**, moved or not, without asking.
- **No daily limit** ("no more than N in 24 hours"): not now, and only medicines would use it. The
  "last 24 hours" total is left out for the same reason.

Open:

1. **How far ahead?** Proposed: as far as the view shows, as now.
2. **"When I wake up"** in place of a fixed 7:00a, from the Wake up habit's time that day. Proposed:
   later; a fixed time first.
3. **Several quiet hours** (work, then sleep), each with its days. The data and the rule take a list
   already; the picker sets one.
4. **A quiet span** ("going to a movie"): a setting on a span that holds alarms until its end, for this
   once, whatever they belong to. It would be the same rule with one more source of quiet hours. Or
   not at all: with the movie on the timeline you see what falls in it, and can move that one.
5. **Computed instants** (the owner's longer idea: like a view in a database). A repeat's next ones, a
   sunset and these forecasts are the same thing: an instant worked out from others, that turns real
   when you change it and can go back. "20 minutes before sunset" and a todo that starts when another is
   done would be two more ways to work one out. So forecasts should be plain computed instants
   (`virtual`, as repeats and sunsets do now) with one way to make them real and one to reset them,
   not a kind of its own.
