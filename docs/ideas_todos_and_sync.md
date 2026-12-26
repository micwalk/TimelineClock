# Ideas parked for later: todo dependencies, plans, and external sources

Status: **parked** (2026-12-01; §6 and §7 added 2026-12-25). The owner's thinking after Thanksgiving 2026, logged to pick up
after first-class spans (docs/prd_spans.md), which come first. Nothing here is designed in
detail yet. The hard part is data entry and a UI that's easy to understand, not the data model.

Related: docs/prd_todos_phase2.md §2d (Runs: a linear "after" chain), docs/explore_time_tracking.md.

## 1. Dependencies (a DAG, not a chain)

**What happened.** The Thanksgiving plan (src/test/timeline-clock-thanksgiving-2026.json) was
17 instants. 13 were really fixed offsets from one moment, **Turkey out** (T):
Pre-warm cooler T−15, Sprouts prep T−5, Sprouts oven +10, Stuffing in +15, Sides +20,
Mash / Uncover stuffing / Flip sprouts +35, Carve +40, Cranberry +50, Finish +55, Dinner +60.
The turkey took an extra hour, and those 11 had to be moved by hand, several times.

**Travel is the same shape, scheduled backward from a fixed time:**
flight departs (fixed) ← check in −2h ← drive −1h ← finish suitcase −1h. Running late, you check
traffic: the drive is only 30m. You update that one, and the items before it should follow.

**What it needs:**
- A **DAG**, not Phase 2's linear Runs: one item (turkey done) can be what two others wait for
  (stuffing, mash), and an item may wait for more than one.
- Offsets **before** an item (the cooler is T−15; the whole travel plan) as well as after.
- An offset from an item's **completion** (✓), not only from its planned time: done late pushes
  what follows; done early may pull it in.
- A length change (the drive is 30m, not 1h) moves what hangs off it.
- Prep items that come before something (the cooler, T−15) follow its *planned* time, since they
  must happen before it's done.
- Answering a "not yet" (the 165°F check) by snoozing the gating item moves everything after it.
  Snoozing a todo already moves it; dependents would come along.
- Alarms must not drift continuously with Now (Android sync churn). Moves happen on discrete
  events: a move, a snooze, a ✓, a length change.
- Agent-written imports (the import skill) should be able to write the links, so a plan made in
  a chat arrives linked.

**Owner's lean:** option B from the 2026-12-01 discussion: real dependency tracking stored on the
dependent (`after: [{ id, offsetMs, from: 'planned' | 'done' }]`-ish), with "move everything
after this" (ripple) possibly as a cheap fallback for unlinked plans. Design after spans.

## 2. Subtasks (hierarchy)

Consider hierarchical tasks alongside dependencies: "Thanksgiving dinner" ⊃ "Turkey" ⊃
(in, check, out, carve). Open questions: is a parent a span (its children's extent), a todo,
or a group? Does ✓ on all children ✓ the parent? How does the Todos tab nest them (todo import
already flattens nesting: "subtasks later")? Likely ties to blocks: a parent drawn as a block
around its children.

## 3. Saved plans ("saved timer", recipes)

Heating mac and cheese: prep → place in oven → wait 30m → remove from oven. You'd want to save
it once and later run it by tapping **Done / Next**.
- Today, a todo with a 30m length on "place in oven" doesn't generate "remove from oven" as a
  task (or an alarm at its end).
- Idea: a **plan template**: named steps, each with a length or wait, and links between steps
  (§1). Starting it places the steps from Now (or backward from a target time, as in §1's
  travel plan). A wait step is a timer: its end rings and becomes the next step.
- Done / Next: the current step's card (or lane chip) offers ✓ and moves to the next. Waits
  start their countdown on the previous step's ✓.
- Where templates live: like recent timers (the Timer picker's recent list), or as a series
  without a rule? Saved from an existing run ("save these 4 as a plan")?

## 4. External sources (calendar, Home Assistant, Donetick)

**Owner's direction:** read-only imports, each its own group. The owner can handle auth/API
details (or write a Home Assistant plugin); the UX is what needs designing.

**Getting the work calendar without Google sign-in in the app.** Work free/busy is already
shared to the owner's personal Google Calendar. Google gives a **secret iCal address** only for
calendars you own (Settings › the calendar › Integrate calendar), so a calendar shared *to* you
usually shows only its public address, which works only if it is public. Options to check:
- That calendar's settings page in Google Calendar on the web: whether "Secret address in iCal
  format" appears.
- Home Assistant as the hub: its Google Calendar integration (the sign-in happens once, in HA,
  and it sees calendars shared to the account) or its remote-calendar integration (reads an ICS
  URL) exposes `calendar.*` entities, and the app reads those from HA's API, the same
  connection as todos. This also avoids browser CORS on ICS URLs, which a static site can't
  fetch directly.
- Home Assistant must be reachable over HTTPS (the Netlify page can't call `http://`).

**UX ideas to design:**
- Each source (a calendar, a todo list) is a **group**, read-only. Its records remember where
  they came from; local additions (bells, visibility, hide, todo stretches) don't edit the
  source. ✓ may be the one thing sent back (HA `todo.update_item`).
- **Group colouring rules:** a group's colour paints its blocks and chips (needs span blocks,
  docs/prd_spans.md).
- **Selective sync/show:** some todos in a list wanted, others not; per-item hide that survives
  re-syncs (keyed by the source's id), and maybe rules (label/assignee/prefix filters).
- **Over-busy calendars:** invited-but-not-attending meetings. Use the RSVP status where the
  source gives it (declined hidden, tentative/needs-action dimmer); a per-event hide that
  survives syncs; free/busy-only sources draw as plain "Busy" blocks.
- Recurrence belongs to the source (Donetick creates the next chore; sensor-made todos like the
  litter box arrive through HA). Don't map them to the app's series.
- Tokens stay on the device and are never exported in backups.

## 5. Spans, later: a crowd collapses into a span

Zoomed out, 20 instants close together could draw as their first and last, joined by an implied
span reading "+20" (or "20 instants"): the old "+N" chip collapse, modernized with spans. A tap
zooms in on them. This is the inverse of prd_spans §3 (a short span becomes an instant). It
needs a rule that fits principle 7 and the current crowding rule (a crowded chip becomes a
Mark, never "+N", owner 2026-11-26): perhaps only for a group's instants, or only past the
Mark stage.

## 6. Subgraphs: a set of instants edited on its own timeline (owner 2026-12-25)

Status: **logged, not to be built yet.**

**The owner's idea:** define a set of instants as a unit, like a subgraph (a node group). On the main
timeline it is one **block** that moves as a whole. Editing it jumps to a timeline of its own, which
**starts at zero** and shows only that set.

Open questions:
- What is zero: its start, or whichever instant the rest hang from? The travel plan (§1) hangs from its
  end, and the turkey plan has steps before "Turkey out".
- Moving the block shifts everything alike, which suits "dinner at 6, not 5". The turkey running an hour
  late is different: what came before stays and only what follows moves. That needs §1's links inside it.
- Placed twice, does an edit change both, or that one (as a repeat asks "this one / all later")?
- Once it is running, do steps already done stay where they happened when the block moves?
- Its relation to a parent todo (§2), a saved plan (§3) and the existing Groups (an on/off switch,
  like a calendar). "Group" is already taken as a name.

Already there to build on: ticks as offsets from Now (domain/offsetTicks), span boxes, moving a span
with everything chained to it (domain/spans `spanChain`).

## 7. Which of these is the concept? (open, 2026-12-25)

The owner's goal: many features, as few new unique concepts as possible. Three candidates for
dependencies: something only todos have (§1), subgraphs (§6), or **computed instants**. The owner on
the last (2026-12-24): "I have a long term idea for the idea of computed instants (like a view in
database terms). Recurrence is basically one example but so are sunsets and we could also then layer
Todo dependency chains on that idea or like 20 min before sunset too."

Claude's suggestion, **not decided**: they are layers of one concept, "this instant's time is worked
out from another's" (an anchor and an offset).
- **Dependencies** are that link on a todo's instant. The only todo-specific part is that Done moves
  the anchor to when it really happened.
- **A subgraph** is what hangs from one instant, shown as a block, with that instant as zero.
- **A saved plan** (§3) is a subgraph with no date yet.
- The times stay stored and are rewritten on a move, a snooze, a ✓ or a length change (as a repeat's
  occurrences are), so alarms and the Android app see ordinary instants. What has happened stops
  following.
- Start with one anchor per instant: one thing can still hold up many. Waiting for several (the
  latest of them) can come later.

### Fixed-length spans (owner's idea, 2026-12-26)

The owner's path here: an offset from an instant is already what a span describes, so an instant should
be able to be **defined by its span**; and simplest, a span may have a **fixed length**: typing a length
turns it on, and then moving either end moves the other to keep it. Claude filled in the rest below;
**not decided**. (Replaces the anchor and offset above, and earlier "stretch or hold" and "set or
measured" versions, which gave links a direction. This has none.)

**What it is for: a dinner of many dishes, all out at the same time** (Christmas 2026 went like
Thanksgiving, §1). Changing the plan was the painful part:
- Push everything back an hour.
- The food goes in 5 minutes late. Put in is a todo, so a snooze defers it, but Take out doesn't follow.
- A second step that becomes active only once the first is cleared (a sequence); estimated against
  actual lengths.

**Two words, both "fixed":**
- A span may have a **fixed length**. Any other span stretches, as now: that is the slack in a plan.
- An instant may have a **fixed time**: what has happened, a sunset (`isFixedTime`), or one you fix (dinner
  at 6:00). Everything else can be moved.

**Rules:**
1. Moving an instant carries whatever fixed lengths join to it, through a chain of them. A drag, a typed
   time, a snooze and a ✓ all count as moves.
2. A fixed time beats a fixed length. With Put in done, dragging Take out changes the length.
3. A stretching span never moves anything. It shows what is left: "15m" becomes "10m".
4. A length typed where the instants are already settled (a loop, or both ends fixed) is over-defined:
   the app says so and leaves that span stretching (see "Like a CAD sketch").
5. **An open todo holds back what follows it.** Past its time and not done, the far end of its fixed
   length doesn't ring; it is drawn as an estimate, and lands when ✓ is tapped.
6. A todo's ✓ is a fact at Now. For an instant's todo (Put in) it is that instant, and the cooking counts
   from there. For a todo with a length of its own (Chop, 20m) it is the end of its span: the estimate
   becomes the actual, and what starts at that end becomes active. A sequence is spans sharing instants.
7. Moving a span moves its whole chain, stretching ones too, as now; what has happened stays.

**Like a CAD sketch** (the owner's comparison, 2026-12-26: Fusion 360's parameters, over- and
under-defined models):
- A fixed length is a driving dimension; an ordinary span is a driven one, it only reads. A fixed time grounds.
- On one axis no solver is needed. Instants joined by fixed lengths are one rigid piece that can only slide;
  a fixed time in it settles it. Over-defined is a loop, or a second fixed time in one piece.
- **Two differences.** Under-defined is healthy here: it is the slack. And being late over-defines a plan by
  itself: an edit can be refused, what happened can't. So ask when editing, absorb when running (the
  length gives, and says by how much).
- A subgraph (§6) is a component with its own origin. Fusion's two pastes, linked or independent, are the
  two answers to "placed twice".

**The dinner:** each dish is Put in → (fixed: cooking) → Take out → (stretches: spare) → Dinner.

| | In | Cooks | Out | Spare before 6:00 |
|---|---|---|---|---|
| Roast | 3:00p | 2h 30m | 5:30p | 30m |
| Potatoes | 4:45p | 1h | 5:45p | 15m |
| Rolls | 5:40p | 15m | 5:55p | 5m |

- **Potatoes in 5m late:** snoozed or ✓ late, they come out at 5:50p with 10m spare. Nothing else moves.
- **Everything an hour later, at 4:00p:** dinner, potatoes and rolls move. The roast is in, so it still comes
  out at 5:30p, and its spare reads 1h 30m: something to deal with, not hide.
- **The roast needs 20m more:** snooze Take out. Put in has happened, so its length grows.

**Dishes with several steps** (owner's examples, 2026-12-26: the ham; mash stirred halfway; Brussels sprouts
flipped twice). Steps relate in three ways, all made of the same spans:

| | Example | Made of | Done late |
|---|---|---|---|
| **Next** | take out, glaze, put back in | spans sharing an instant | everything after moves |
| **During** | stir, flip, remove foil | a fixed length from Put in | nothing else moves: the oven kept cooking |
| **Ready by** | prep the glaze | a fixed length back from where it is needed | that step waits for you |

The test between the first two: does the cooking clock keep running while you do it?

The ham (times made up): prep 20m, in 3:00p, 2h, out 5:00p, glaze 10m, back in 5:10p, 25m, out 5:35p, spare 25m,
dinner 6:00p. Prep glaze hangs 20m before the first Out (4:40p); Remove foil 10m after Back in (5:20p).
- Prep runs 10m over: every step above moves 10m, Prep glaze and Remove foil too; spare 15m.
- Glazing takes 15m, not 10m: Back in, Remove foil and the last Out move 5m; spare 20m.
- Foil comes off 5m late: nothing moves.

What this adds:
- **Not every step has a time.** Prep butter, butter the ham, add juice are a checklist inside one span (Ham
  prep, 20m) that ends at Put in, not three instants with alarms. A note does today; ticked steps, each ✓
  leaving an instant as history, would be §2's subtasks.
- **Waiting for several needs no logic.** Glazing needs the ham out and the glaze ready, but you tap ✓, and
  you won't until both are so. What follows counts from that ✓.
- **Halfway** and **twice**: typed as such, worked out as lengths (30m: 15m; 10m and 20m). Open: whether they
  follow when the cooking time changes, as a percent would.
- **Dragging a During step should move it alone**, changing its length. Carrying Put in with it would move the
  whole dish. An exception to rule 1.

**Entering it:** a length tool on a selected instant: type 45m, after or before, and it makes the fixed
span and its other end, name box open. From Dinner backward: Take out 15m before, Put in 1h before that.

**Ends that don't matter** stay quiet: only the box's edge, until it has a name, an alarm, a note, a todo,
or another span there.

**Todo lengths become fixed-length spans** from the todo's instant, in place of `TodoRecord.durationMs` and
its stand-in (domain/blocks `TimeBlock`). `SeriesRecord.durationMs` (docs/prd_week.md, its branch) is the
same question.

**Steps, each useful alone:**
1. **Move by** (+1h, −15m) for several ticked instants, beside Emoji, Group and Delete in All Instants (0.15.1).
2. Fixed length on spans, with snooze and ✓ as moves. Take out follows Put in.
3. Holding back what follows an open todo.
4. Fixing an instant's time, and spare time that says when it runs short.
5. Todo lengths as spans. Then subgraphs (§6).

**Open:**
- Dragging one of many joined to the same instant ("Stuffing in", 15m after "Turkey out") carries them all.
  Perhaps the toggle a repeat's move has: this one alone, or all.
- **The app closed:** Snooze on the Android notification is handled natively, so Take out's alarm would stay put
  until the app opens. The native side has to know the link; the reminders branch (sets a repeat's next
  one natively) may be a start.
- An unscheduled todo's length has no instant yet: an estimate until it has a time, or an unplaced span.
- What goes where (which oven, which burner), and two things wanting one oven. Not designed.
