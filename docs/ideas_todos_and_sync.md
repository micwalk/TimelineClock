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

### Plans: a tree under an expected time (owner, 2026-12-26)

Status: worked out in conversation, **not decided, not to be built yet**. Replaces the earlier versions
(anchor and offset; stretch or hold; set or measured; dinner moved by hand).

**What it is for.** A dinner of many dishes (Thanksgiving, §1; Christmas 2026 went the same way). In the
owner's words: "the root time that you start planning from is an expected dinner time. And then you plan
all the dishes backwards from there". It is not a fixed time: "the turkey needs to cook however long it
needs to cook", and that "needs to push dinner backwards because you can't have dinner before things are
done cooking. But then all the things that haven't been put into the oven yet, those should automatically
push backwards too". So it is a tree, not a chain, and changes flow both ways in time.

**The rule: what has started pushes dinner; what hasn't follows dinner.** On each change:
1. Forward: what has happened, plus its lengths, says when each started dish can be ready.
2. Dinner is the latest of its expected time and those. It says what it waits for ("6:40p · Turkey").
3. Back: everything not started moves as far as dinner moved. What has started stays where it is, and the
   time it will wait grows.

**What has started keeps its timers, always** (owner 2026-12-26). At Christmas everything was pushed back an hour
by exporting, having Claude edit the file and importing it. That moved the ham's Take out too, with the
ham already in: overcooked, and the glazing missed. Food that waits can be kept warm; overcooked can't be
undone. So no push, by hand, in bulk or by the plan, moves the end of a fixed length already begun. Only
changing that length does.

(Project planners call this the critical path, scheduled as late as possible. A tree on one axis needs
two passes, no solver.)

**What it needs, all of it on spans and instants:**
- **A fixed length** on a span (owner): typing a length turns it on; moving either end moves the other. Cooking.
- **A least and a most** (owner 2026-12-26: "a min/max length on spans as an option", not a thing called buffer): a
  fixed length is a least equal to its most. With only a least ("30m+") a span gives, down to it, and then
  pushes: the turkey's rest, "wait to board", what joins a dish to dinner. Below, "buffer" means that.
- **A percent of a span** (owner): an instant defined as a percent of a span: Stir at 50%. The end of a
  fixed-length span is its 100%. A place given as a length ("15m in", "20m before the end") is not this: it is
  just another fixed-length span (owner 2026-12-26).
- **Expected or fixed**: dinner is expected (it can be pushed); a flight or a sunset is fixed, and says how
  short it runs instead. What has happened is fixed.
- Any other span only reads its length, as now, and moves nothing.

**Example.** Dinner 6:00p. Turkey in 1:30p, 4h, out 5:30p, rest at least 30m. Potatoes in 4:45p, 1h, out 5:45p.
Sprouts in 5:20p, 30m, out 5:50p, flipped at a third and two thirds. Set the table 20m before dinner.

| What happens | Dinner | Potatoes (in since 4:45p) | Sprouts in | Table |
|---|---|---|---|---|
| At 5:00p the turkey needs 40m more | 6:40p | out 5:45p, wait 55m | 6:00p | 6:20p |
| Sprouts go in 5m late | 6:00p | no change | 5:25p | 5:40p |
| Sprouts forgotten until 5:35p | 6:05p | out 5:45p, wait 20m | 5:35p | 5:45p |

**Buffers.** A delay moves what comes after it until a buffer takes it up: the nearest one first, down to its
least, then the next. With none left it pushes an expected time, or a fixed one says how short it runs.
- The owner thought of sharing a delay over several buffers by weight, as CSS flex does, without making it
  complicated. Proposed: no weights. Nearest first is what really happens when you run late, and it moves the
  fewest things and alarms. A least length says what a weight would: how much this one matters.
- Airport: leave 11:00a, drive 1h, security 45m, wait to board 45m (at least 10m), board 1:30p (fixed).
  Leaving 20m late: the wait is 25m, boarding unmoved. 40m late: the wait is 5m, 5m under its least.
- A longer drive known *before* leaving is its length typed longer (owner 2026-12-26): "If begin doesn't have any other
  spans, adjust that first", so you leave earlier; else the buffer gives.

**Checked against the real Christmas files** (2026-12-25: the plan Claude wrote, the owner's export at 8:42p, Claude's
+60m file at 8:48p; not in the repo, which is public):
- **The ham was knowable.** "Cook Ham" was a span in the export, begun 7:32p, 1h 45m long. The +60m file made it
  2h 45m. "Never move the end of a span already begun" is enough to catch it, with nothing new stored.
- **One instant did three jobs:** "Ham out → uncover mac, raise main oven to 375°F". The ham's part had to stay at
  9:17p and the mac's and oven's had to move to 10:17p. "Croissants, mac and potatoes out" is the same: one late dish
  would move the others' end. So **each dish needs its own instants**, even at one time. When a push would pull
  a shared one two ways, the started dish keeps it, and the app says what else was on it.
- **The plan had no spans at all**, 14 todos. Its lengths were only in notes ("about 35 min") or implied (mac 47m,
  potatoes 32m, croissants 13m), so nothing could follow anything. Agents should write the cooking spans.
- **A buffer with a least length, in the wild:** croissants "needs 30 min out before baking", planned 34m.
- **Flips aren't thirds:** 15m and 25m into 35m, so two fixed-length spans from Sprouts in, not percents.
- **Two kinds of length:** Potatoes in is a todo of 2m (hands on), the cooking is 32m. The first is the todo's own
  span, the second hangs from it.
- **One pair of hands:** at 9:27p three dishes come out (3m) while the ham is sliced (5m), eating at 9:30p. Overlaps of
  hands-on time could be pointed out. Not designed.
- **The glaze was missing:** the owner had added it, but not to the group, so it wasn't exported. Joined to the ham by a
  span, it would belong to the plan without anyone assigning a group: what hangs together is the plan, and moving
  or exporting a plan should take all of it.

**Rules around it:**
- Changes come from a move, a snooze, a typed length or a ✓, never by drifting with Now (alarms).
- **An open todo holds back what follows it.** Past its time and not done, Take out doesn't ring; the plan
  shows what putting it in now would do ("in now: dinner 6:05p").
- A todo's ✓ is a fact at Now: on Put in, the cooking counts from there; on a todo with a length of its
  own (Chop, 20m) it is the end of its span, and the next step becomes active (a sequence).
- **Late pushes, early asks.** Dinner keeps its expected time and doesn't come earlier by itself: things not
  started may no longer make it.
- Moving dinner by hand moves what hasn't started. Moving a span still moves its whole chain, as now.
- Two lengths that can't both hold: ask when editing, absorb when running (below).

**Steps within a dish** (owner's examples: the ham; mash stirred halfway; sprouts flipped twice):
- **Next** (take out, glaze, put back in): spans sharing an instant. Late moves everything after.
- **During** (stir, flip, remove foil): a percent of the cooking span, or a fixed-length span of its own from Put
  in. Done late moves nothing: the oven kept cooking. A longer cook moves a percent still ahead.
- **Ready by** (prep the glaze): a fixed-length span back from where it is needed.
- Steps with no time (prep butter, butter the ham, add juice) are a checklist in one span (Ham prep, 20m):
  a note today, §2's subtasks later.
- Glazing needs the ham out and the glaze ready. No logic for it: you tap ✓ once both are.

**Like a CAD sketch** (owner's comparison: Fusion 360, over- and under-defined models): a fixed length is a
driving dimension, an ordinary span a driven one, a fixed time grounds. Two differences: under-defined is
healthy (it is the slack), and being late over-defines a plan by itself. An edit can be refused; what
happened can't.

**The plan is the subgraph** (§6): the tree under dinner, dinner as its zero, one block to move. Undated, it
is a saved plan (§3); placed twice, linked or independent, as Fusion's two pastes.

**Quiet ends.** An end nobody needs is only the box's edge, until it has a name, an alarm, a note, a todo,
or another span there.

**Todo lengths become real fixed-length spans** (owner, again 2026-12-26: probably why Claude's plan had lengths on
todos and no spans) from the todo's instant, in place of `TodoRecord.durationMs` and
its stand-in (domain/blocks `TimeBlock`). `SeriesRecord.durationMs` (docs/prd_week.md, its branch) is the
same question.

**Steps, each useful alone:**
1. **Move by** (+1h, −15m) for several ticked instants, beside Emoji, Group and Delete in All Instants (0.15.1). It keeps
   the end of any span already begun, and says so. Needs nothing else here.
2. Fixed length on spans, with snooze and ✓ as moves: Take out follows Put in.
3. Todo lengths as real spans.
4. Holding back what follows an open todo.
5. Buffers and expected times: dinner pushed, and the rest following it.
6. A percent of a span.
7. Subgraphs: the plan as one block with its own timeline, and saved plans.

**Open:**
- **Dragging a flip before the sprouts are in:** by the fixed-length rule it carries Sprouts in, and the whole dish.
  Or should it change the flip's own length?
- **Entering it.** Many dishes, several instants each. Perhaps a line a dish, laid out backward from dinner:
  "ham: prep 20m, in 2h, glaze 10m, in 25m".
- **Showing it:** the links, what dinner waits for, and what just moved and why, without clutter.
- **The app closed:** Snooze on the Android notification is handled natively, so the rest of the plan would stay
  put until the app opens. The reminders branch (sets a repeat's next one natively) may be a start.
- An unscheduled todo's length has no instant yet: an estimate until it has a time, or an unplaced span.
- What goes where (which oven, which burner), and two things wanting one oven.

### How it would be built (proposal, 2026-12-26)

Checked with a throwaway prototype of `settlePlan`: it gives every time in the tables above, and on the real
Christmas export with dinner pushed an hour, Ham out stays at 9:17p and all that hadn't started moves.

**Data** (all optional; absent means as now):

```ts
SpanRecord.length?: { min?: number; max?: number }   // ms. min === max: fixed. min alone: "30m+". Absent: only reads
InstantRecord.fixed?: true                           // its time doesn't give (a flight)
InstantRecord.on?: { spanId: string; pct: number }   // a percent of a span
InstantRecord.plannedTs?: number                     // where it was before the plan first moved it: "6:40p, planned 6:00p"
```

- A span with a `length` is a **link**; one without never moves anything. So old data, laps and history don't change.
- No plan record, no root, no "expected" flag: the plan is what the links join, and anything not fixed can be pushed.

**The rule**, pure, `domain/plan.ts`: `settlePlan(instants, links, moved, now)` → new times, what is short, what
pushed what.
- *Settled* (never moved by a plan): done or started, a past instant that isn't an open todo's, `isFixedTime`, `fixed`.
- *Held* (keeps its timer): joined by fixed lengths to a settled start.
- From each moved instant outward: **what comes after moves only as far as its least or most needs**; **what comes
  before and isn't held moves the whole way**. The first is why the nearest buffer gives first, with no
  ordering or weights; the second is why dishes not started follow dinner.
- A settled instant that would have to move doesn't: that link is short, by how much.
- A percent of a fixed-length span counts as a fixed length from its start. Of any other span it is worked out
  after, and nothing can be linked to it.
- A pass limit, and over-defined lengths refused when typed.

(In the literature: a simple temporal network, repaired locally rather than solved.)

**Typing a length** picks what moves, in order: the start, if it isn't settled and nothing leads into it (owner; what
only hangs from it, a flip, comes along); else the end, buffers after it giving; and if that would push past them,
what leads into the start goes earlier while it is still ahead of Now.

**Dragging an end** of a fixed length: the other end comes along (owner), unless something else is on it; then the
length changes. Proposed: it makes a flip move alone. It also makes Take out change the cooking time on a dish
with flips.

**In the store:**
- One action, `moveInstants(moved)`, runs settlePlan, writes all times at once and re-arms alarms (`rearmAfterMove`). It
  replaces the direct writes: `setInstantTime` in actions (moves, typed times, `rescheduleTodo`, so snoozes),
  `donePlan`, `reopenTodo`. Inside `undoable`, so one step however much moved.
- `setSpanLength` stores `length` besides moving. Timer's span gets one too.
- `orderSpans` swaps a span's ends when they cross: not for links, which show as short instead.
- **Done on a todo with a length** makes a separate ✓ and leaves its `at` where it was planned (`takesPlanPlace` is only
  for those without). Potatoes in had 2m, so Take out would not have followed. On ✓, links starting at the `at`
  move to the ✓.
- While dragging, what is joined by fixed lengths rides the cursor (`MoveMode.riders`, constant offsets, as a span's
  move does); the rest glides into place on landing.

**Todo lengths:** scheduling a todo with a length makes a span from its `at` with a fixed `length` and a stored, unnamed
end; unscheduling folds it back into `durationMs`, which stays only for todos without a time and as a series'
template. Converted on load and import. `plannedBlocks`, `TimeBlock`, `planFolds` go: the dashed look comes from the
span's todo being open. Done, the span keeps its `length` as the plan and its ends as what happened: "31m · planned
20m".

**Quiet ends** are derived, never stored: an instant that only ends a link and has no name, alarm, note, todo, tag or
star gets no chip or Agenda row, and Previous/Next and landing skip it.

**Holding back:** an alarm on an instant held by an open todo past its time isn't due (AlarmScheduler,
`desiredNativeAlarms`).

**Android with the app closed:** a snooze or Done there must move the rest. Port settlePlan to Java and send the plan's
links with the alarms, tests sharing their cases, as the reminders branch does for repeats (`Repeats.java`). Needs
the app installed again.

**Typing it:** the length box takes "1h" (fixed), "30m+" (at least), "30m-1h" (between), and empty (only reads). Short
reads as such: "5m, 10m+".

**Also changes:** backup and sanitizers, docs/skills/timeline-clock-import.md (agents write links), Help, AGENTS.md.

**Open here:** snoozing an alarm is never undone (`untracked`); should what it moved be? And how to make a "0+" link
without typing it.

## 8. The cursor as a span (owner's idea, 2026-12-26)

Status: **logged, not to be built yet.** Separate from §7, and smaller.

**The owner's idea:** the cursor can have a beginning and an end, to select the instants in that range together,
then move them as a block or put them all in a group. Why: at Christmas some instants were left out of the
group, so out of the export, because assigning groups is slow.

- 0.15.1 has ticking several in All Instants (Emoji, Group, Delete). The range could be another way to tick, on
  the timeline, ending in the same bar.
- Perhaps no second cursor: the lane from the selected instant to the cursor is already a range with two ends.
  It could offer "Select what's between".
- Moving a range meets the ham again: a span that began before the range and ends in it. Same rule: its end
  stays if it has begun, and the app says so.
- Open: what else is in the range but unrelated (a medicine at 9:00p), and whether hidden groups count.
