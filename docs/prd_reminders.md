# Habits with reminders

Status: **draft for the owner's review** (2026-12-24). Nothing here is built. Mockups: the "Timeline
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

## 2. The model

Instants, spans and alarms stay the only primitives. Above them there is one idea:

> **A habit is a log of what happened, and may have reminders.**

| Setting | Choices | Today's name for it |
|---|---|---|
| **Logged** | when I tap; by itself (its time passing counts) | repeating todo; plain repeat |
| **Count from** | the last time; the clock | Next from Done; Due |
| **Next one** | a repeat; or a gap, which an amount can set | Repeat |
| **Ring between** | two times, or any time | Between |

| | Logged | Count from | Next one | Between |
|---|---|---|---|---|
| Gym | (no reminder) | | | |
| Wake up | by itself | clock | daily, moved by hand | |
| Bins | tap | clock | Tuesdays | |
| Brush teeth | tap | last time | 24h | 7a–11p |
| Medicine | tap | last time | 4 → 3h, 8 → 6h | 7a–11p |

**One rule for counting from the last time:** *next = the last entry + its gap, held to Between.* It is
worked out from the log each time, never kept as state of its own. Logging early or late, dragging,
deleting and undo then need no rules of their own.

A one-off todo stays a todo. A plain repeating alarm stays a repeat.

### 2.1 Names under an emoji (sub-names)

The emoji stays the habit's key. An entry and a reminder may carry a **name under it**: 💊 *Med A*,
💊 *Vitamin D*, 🏋️ *Legs*. One level, never nested. A reminder follows its own name, so Vitamin D
never resets Med A. A reminder with no name follows every entry of its emoji.

### 2.2 Amounts and gaps

An amount is the number an entry's name starts with, as habits read now ("8"). A reminder maps amounts
to gaps: **logging a 4 sets the next one 3 hours on, by itself.** Any other amount, or none, takes the
reminder's usual gap.

### 2.3 Looking ahead

The timeline shows the next one and those after it, worked out as if each is logged on time with the
last amount. The next one's alarm is set; the others are forecasts (dashed).

- **Tap any of them** to change its amount, move it, or skip it. A change makes it a real instant that
  **stays put** (solid), with its alarm set. The ones after it follow on from it.
- **Back to auto** undoes that one's change.
- **Logged late:** forecasts shift. One you moved stays, unless it would now come sooner than the gap
  asks for: then it moves to the earliest that does, and says so.
- **Moved sooner than its gap by hand:** allowed, and says so ("Sooner than the 6h the one before asks
  for"). The app says what it sees; it doesn't decide.
- **At night:** one due outside Between shows at its opening time, "waits for 7a". Moved into the night
  by hand, it rings there: you asked for it.
- A plan you moved fills the place of the forecast it stands for: a forecast that would land less than
  one gap before it isn't made.

### 2.4 Boring ones

An emoji means "I want to follow this". A repeating todo without one keeps its reminder and history; its
stats open from its row in Todos. It isn't listed in the Habits tab.

## 3. Using it

- **Log is one action**, the same on the ringing card, a selected next one and a Habits row. It answers
  the alarm, puts the entry at Now and sets the next one. There is no separate Done. With amounts,
  there is a button for each, saying when the next would be.
- **Ringing card:** Log (or one per amount), Snooze, Earlier… (when it really was), Skip. Start,
  Unschedule and Won't do stay on one-off todos.
- **Quick picker:** after 💊 in the strip, a row of its recent names and amounts. One tap fills in the
  name, the amount and the next reminder. Left alone, it stays a plain 💊.
- **Logging one with a reminder** always counts for it, however early: no "Done: …?" to answer.
- **Not answered:** it rings again every 10 minutes (a setting) until logged or skipped, as the next
  isn't set until then. Never outside Between.
- **Habit page:** All and each name on top; an **amount a day** chart and the **last 24 hours** total
  where entries have amounts; "skipped 3 of 30" from the skipped dates a repeat already keeps.

## 4. Data

Two optional fields on entries and three on a reminder; no new kind of record.

```ts
InstantRecord.sub?: string        // the name under its emoji ("Med A")
InstantRecord.gapMs?: number      // its own gap to the next, when not its reminder's

SeriesRecord.sub?: string
SeriesRecord.gaps?: { amount: number; ms: number }[]
SeriesRecord.nagMin?: number      // ring again until answered
```

`Logged`, `Count from` and `Ring between` are what `todo`, `todo.after` and a minutes repeat's `end`
already say. Between needs one change: counting from the last time, today it picks the next slot of a
grid from its opening time (7a, 1p, 7p: done at 10:20a, the next is 7p, not 4:20p). It becomes the
exact time, held to Between.

**The rule** is a pure function, `domain/reminders.ts`: `planAhead(reminder, log, changed, until)` → the
next ones, each with its time, amount, and why (on time, held, moved, pushed). The timeline, the alarms
and the Android sync all read it. For repeats counted from the last time it replaces
`makeNextAfterDone`, `doneMoved`, `projectedFrom` and the late-shift offer.

### What happens to what's there

| Now | Then |
|---|---|
| An emoji logged by hand | No change |
| A repeat with an emoji (Wake up) | Logged by itself; no change |
| A repeating todo with an emoji | The same habit and history, logged by tap |
| A repeating todo without one | The same, plus its stats |
| A plain repeating alarm | No change |

Nothing is renamed by itself. Adding a second name to an emoji offers a list of its old entries, by
name, to tick, as the emoji review does.

## 5. Steps

1. **The rule:** `planAhead`, Between held to the exact time, any entry counts. Brush teeth works.
2. **Amounts:** gaps by amount, one-tap logging on the card and the chip. The medicine works.
3. **Looking ahead:** change, move and skip forecasts; back to auto.
4. **Names and the quick picker**, the habit page's filter and totals.
5. **Tidy up:** one reminder editor in place of Repeat, Next from and Emoji on a repeating todo; stats
   for ones without an emoji; ring again until answered. Buttons on the Android notification (the app
   needs installing again).

Each step ships on its own. Undo, backup, the import skill and Help go with the step that changes them.

## 6. Open questions

1. **How far ahead?** Proposed: as far as the view shows, as now.
2. **An early log:** taken at 1p with the next planned for 3p. Proposed: it replaces the 3p one, even
   when you had moved that one.
3. **A daily limit** ("no more than 24 in 24 hours") that warns before you log or plan past it.
   Proposed: later, on the same screens.
4. **"When I wake up"** in place of a fixed 7:00a, from the Wake up habit's time that day. Proposed:
   later; a fixed time first.
