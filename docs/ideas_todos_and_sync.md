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

### An instant defined by its span (owner's idea, 2026-12-25)

The owner: an offset from an instant is already what a span describes. What is missing is a way to say
that **an instant is defined by its span**, instead of the span by its instants. Also: a todo having a
duration that isn't a span "is kinda fundamentally not what this app is about", and the end instant of a
span often isn't useful.

Claude's working-out, **not decided** (replaces the anchor and offset above, and an earlier "stretch or
hold" version). Two kinds of span, both already familiar:
- **Measured** (a stopwatch): two instants define it; its length is what lies between them. As now.
- **Set** (a timer): one instant and a length define it; the other instant is computed.

**Rules that follow from the definition:**
1. An instant is defined by itself (a time) or by one span, never two. So there are no conflicts, and
   "pinned" just means defined by itself: a flight, a sunset.
2. Changes go from what defines to what is defined. "Turkey out" moves, so what it defines moves.
3. Dragging a computed end changes its span's set length. "Pin here" makes the end define itself, and
   the span is measured again.
4. What happened defines itself: a ✓ or a past instant is a fact, and its span becomes measured.
5. A set span can compute its start instead (check in, 2h before the flight).
6. Moving a span moves its whole chain, as now (the subgraph's block move, §6).

**Quiet ends.** A computed end shows only as the box's edge: no chip, no Agenda row. It gets a chip once
there is something to say: a name, an alarm, a note, a todo, or another span starting there. It stays
computed by its span all the same (unlike a virtual sunset, which a change makes its own).

**What it simplifies:**
- A scheduled todo's length is a set span from its `at`. Today it is `TodoRecord.durationMs`, drawn by a
  stand-in (domain/blocks `TimeBlock`, "never stored as a span"). Worked stretches stay measured spans,
  so plan and actual are the two kinds side by side.
- §3's gap closes: "in the oven, 30m" has an end, which can ring or be the todo "remove from oven".
- A dependency is a set span whose computed instant is another step: no todo-only link.
- `SeriesRecord.durationMs` (the week branch, docs/prd_week.md) is another length outside a span: there it
  could read as "each occurrence starts a set span".

**Open:**
- **An unscheduled todo's length** has no instant to start from. Either it stays an estimate until the
  todo has a time, or a set span may exist unplaced, which is also what a saved plan (§3) is.
  `extraMs` (time worked, not on the timeline) is the same case for a measured one.
- **Done late:** pushing what follows works when it is computed from what was late. A plan computed
  backward from a flight needs its own rule: show the shortfall, or push later things up to the flight.
- **Many from one instant** ("Turkey out" has 11): offsets need a quieter look than boxes.
- Typing a length today moves the end once. It would now make the span set.
- Waiting for several (the latest of them).
