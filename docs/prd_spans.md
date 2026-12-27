# Spans: boxes, borrowed names, and spans that become instants (#12)

Status: **proposed**. The draw style was decided with the owner on 2026-12-01 from mockups (the
"Span Blocks" artifact): **Box (B1) becomes the default for saved spans, Line the alternative.**
Phase 1 (box and borrowed names), phase 4 (todo plans as boxes) and Chain from phase 5 (moving a span moves everything chained to it; owner 2026-12-01) are built in 0.10.0; the rest is still proposed. Draws on #12 (Better Span UI/UX, its parked plan for blocks and fills),
#24 (anonymous instants as ticks) and #20 (chart data view). Todo dependencies, plans and external
sources that build on this are parked in docs/ideas_todos_and_sync.md.

## The problem

Most spans are made by the app, which names a span after one of its ends. So the same name shows
two or three times, the ends read as bare times, and nothing ties an end's chip to its span's bar:

| What you made | What the timeline shows today |
|---|---|
| A todo you worked on | chip **▶ Laundry**, chip **✓ Laundry**, lane chip **Laundry 25m** |
| A stopwatch with 4 laps | five chips reading only times; lane labels **Lap 1**…**Lap 4** and **Stopwatch** |
| A timer, after it rang | chip **4:02p**, chip **13m timer**, lane chip **13m timer 13m** |
| A favorite you stopped (■) | chip **Coffee**, chip **4:27p**, lane chip **25m** |

Zoomed out, a 25-minute stretch at a month's zoom still draws its two end lines, its lane and
whatever chips survive the crowding.

## Decided (2026-12-01)

- **Box (B1) is the default draw style for saved spans** (between two saved instants). Line, today's
  bar, is the alternative. A calendar column (C: filled blocks by the axis, maybe with instant chips
  allowed to overlap them) may come later as a third style. A box padded around its chips (B2) is
  out: it misstates the time and spans that touch overlap.
- **Instants stay first-class.** A box changes no chip's place: the chip layout, slides, Marks and
  reach are untouched.
- **An unnamed start borrows its span's name; an unnamed end shows its time** (no borrowed "end").
- **The span's label box stays flush with its bar**, as today.
- **The bar is thicker**, and where an end's line meets it there is **half a 4-point star** (the
  shape of a four-pointed sparkle, cut in half by the instant's line). The instant's line shows
  through between the halves.
- **Overlapping spans are offset, never split** into columns as calendars do.
- **An instant that starts several spans borrows all their names**, longest first: "Stopwatch,
  Lap 1".
- **Colour comes in three steps:** one box colour, then group colours, then custom colours.
- **Borrowed names are for references:** what points at an unnamed end reads "end of Drive to
  airport", not "7:00p".
- **Taps on the bar or the label select the span. The body does not**: it passes taps and pans through.
- **Zooming out goes box → shorter box with the end as a Mark → one instant chip** (below).

## 1. The box

**What it is:** the rectangle between the axis, the span's two end lines and its own bar. Vertical:
from just right of the axis to the bar at the right edge, from the start's line to the end's line.
Horizontal: from just under the axis down to the bar below the chips, from start to end.

- **Its edges are its instants' lines,** so it covers exactly its time, and the end chips sit on its
  edges like tabs. Everything that happened during it sits inside it (Mac in and the temperature
  check inside Turkey reheat).
- **Drawn as a wash and an outline in the lines layer** (ARCHITECTURE: lines never over text or
  boxes), under every chip, like the sky and lane bars. The fill is faint (a theme token such as
  `--span-box-fill`, scaled for the future style editor), the outline in the span's colour.
- **The bar** is the box's far edge, thicker than today's lane (about 4px), glowing like it.
- **Half stars:** at each end the bar carries half a 4-point star: its two side points run along the
  instant's line, its long point runs into the span. Each half and the bar stop a hair short of the
  instant's line, which runs through across the bar. Where two spans touch, the earlier span's half
  points back into it, then comes the line, then the next span's half points into the next span.
- **End chips take the span's colour** on their outline, tying chip to box. An instant that ends one
  span and starts another takes the colour of the span it starts.
- **Taps:** the bar (today's `.tl-lane__hit`) and the label box select the span. The body passes
  taps and drags through to the timeline.
- **Its ends' lines stop at its bar** in vertical (the outermost bar, for an instant that bounds
  several), as in the mockups, instead of running to the screen's edge (owner 2026-12-01).
- **The label box** shows the span's length, flush with the bar as today. It shows the name too
  when no chip carries it: a named span whose start has its own, different name ("Roast chicken"
  from "Oven on" to "Chicken out"), or a span whose shared start borrowed another span's name.

### Touching, overlapping, nesting

These come from the lane order the app already has (domain/laneSlots: spans that don't overlap
share a slot; a span that holds another sits further out), plus one addition: **each box is inset
from the axis by its depth** (about 6px a level), so two boxes' edges never coincide.

- **Touching end to end** (a chain, a stopwatch's laps): same slot, same width; they stack, the
  shared end's chip sits once on the shared edge, and the bar shows a whole star there.
- **Overlapping:** different slots, so the later box is inset on both sides; fills add up where they
  overlap. (Splitting the width, as calendars do, would cut through the chips.)
- **Nested** (a stopwatch run and its laps, the owner's test case): the run is the outer box and the
  laps stack inside it. The shared start borrows both names, "Stopwatch, Lap 1"; each lap boundary
  borrows the lap it starts; the stop shows its time. The inner bar carries the four lap lengths
  and the outer bar the total.

## 2. Borrowed names

One pure rule, `impliedName(instant, spans)` in domain, with tests, used by chips and wherever an
instant's name is shown (then `endpointName`, now domain/names):

| Span | Start | End | Start chip | End chip | Label box |
|---|---|---|---|---|---|
| Turkey reheat | — | — | *Turkey reheat* 7:20p | 8:50p | 1h 30m |
| Turkey reheat | — | Turkey out | *Turkey reheat* 7:20p | Turkey out 8:50p | 1h 30m |
| — | Oven on | — | Oven on 7:20p | 8:50p | 1h 30m |
| Roast chicken | Oven on | Chicken out | Oven on | Chicken out | Roast chicken 1h 30m |
| Laundry | ▶ Laundry | ✓ Laundry | ▶ *Laundry* | ✓ | 25m |
| — | — | — | 7:20p | 8:50p | 1h 30m |

- **Borrowed names look borrowed:** italic, in the span's colour, so they never read as typed names.
  A tap still offers "name…" to name the instant for real.
- **An instant that starts several spans** borrows all their names, longest first, joined by commas
  ("Stopwatch, Lap 1"). A comma, not "›", because spans that share a start aren't always nested.
  Spans that start at two different instants have two chips, each borrowing its own span's name.
  Only one instant shared by several spans joins names. On its chip, an end shows its time.
- **A borrowed name counts as a name in a crowd:** the chip keeps its place as a named instant's
  does (`isMinorInstant` is false for it), so "Lap 2" doesn't yield like an unnamed instant.
- **A name that only repeats the span's** (▶/⏸/✓ before it; Lap n, Stop, Stopwatch, Nm timer; the
  span's own label, ignoring case) counts as unnamed for this rule; its glyph stays.
- **A span with no name of its own** reads as its start's name wherever a span name is shown
  ("Coffee 25m").
- **Said once, while it shows** (owner 2026-12-01): the label leaves out a name only while the
  chip that says it (its start's) is on screen and not a Mark. Once the start is off screen, the
  label says the span's name again, or, for an unnamed span with a named start, the start's name
  in italics.
- **In references** (the Agenda, the Cursor tag, Previous/Next, lane chips, and anything relative to
  an end, such as an alarm or, later, a dependency) both ends get a borrowed name: "start of Drive to
  airport", "end of Drive to airport". So "Check in · after end of Drive to airport" says something
  that "Check in · after 7:00p" doesn't.
- The rule holds in both draw styles; only the box is particular to Box.

## 3. Draw styles

A span's style (`look`) is how it is drawn and nothing else: its instants, tools, selection and
moving stay the same.

| Style | Drawn as | Status |
|---|---|---|
| **Box** | §1 | default for saved spans |
| **Line** | today's thin bar and label box | the alternative, chosen per span in its tools |
| **Calendar** | filled blocks in a column by the axis, name and times inside (C in the mockups) | later |
| **Shade** | a translucent wash across the whole timeline, no chip ("Workday 9–5") | later, with repeating spans |
| **Chart** | data plotted between its ends (#20) | later |

- **Live and implied lanes** (to Now or the cursor) are always Line.
- **A todo's plan** (the dashed `block` lane kind, look `planned`) becomes a dashed Box whose end is
  computed (its `at` plus its length); the stretch you actually worked is a solid Box beside it.
- **Picking a style:** a small row of shapes in the span's tools, like the Visibility box.

## 4. Zooming out

A box needs room for its two end chips. As it shrinks it steps down like an instant; zooming in
brings it all back (principle 7), and every step animates (principle 11).

| On screen | Drawn as |
|---|---|
| Room for both end chips | the box, both chips, the length in the label box |
| Shorter than two chips | the box; an unnamed end becomes a Mark; the length moves onto the start chip ("*Turkey reheat* · 1h 30m") |
| Shorter than `spanInstantPx` (16px, a tunable) | one instant chip at its start, "Turkey reheat · 1h 30m", in the overlap layout like any instant |
| Further | that chip follows the Label → Mark → Hidden ladder (reach) |

- **As an instant** it joins savedLayout as one item: it slides, crowds into a Mark and follows reach.
  Its priority and badges come from its ends (a bell for an alarm to come, ★, ⟳); its reach is its
  ends' (which already counts 8× its length).
- **Nesting:** spans inside one that has become an instant go into it with a count ("Stopwatch 3:10
  · 4 laps"). Inner spans are shorter, so they collapse first.
- **A tap** on the instant form selects the span; a double tap focuses it, and span focus zooms in
  until it is a box again.
- **Never an instant:** live and implied lanes; Shade (it fades instead); a selected or focused span.
- **Animation:** the box shrinks onto its start line while its chip glides there and becomes the
  instant chip; reversed on zooming in. Reuses the Label → Mark morph and the chip springs.

## 5. Visibility by zoom for spans

Instants hide as you zoom out. Some spans want the opposite: a 25-day Christmas countdown (a
favorite's span to Now) is clutter at an hour's zoom and useful at a week's.

- **Proposed automatic rule for spans to Now:** show while the far end is within N screens (a
  tunable; N = 4 shows the Christmas countdown from about 6 days on screen).
- **Override:** the Visibility box's zoom strip gains a lower handle for spans: "show from … to …".
- Saved spans follow §4 and their ends' reach unless overridden the same way.

## 6. Moving boxes (from #12)

Select a span and move it: both ends move together. Where an end is shared with another span:
**Detach** (a new instant takes this span's end; the other span stays) or **Chain** (every span
touching it moves too: drive, park, check-in move as one). This is where todo dependencies
(docs/ideas_todos_and_sync.md §1) will pick up.

## What builds on this

- **Imported meetings** (docs/ideas_todos_and_sync.md §4): a meeting is a span between two read-only
  instants, so it draws as a box: start chip "Standup 9:00a", end chip "9:15a", its group's colour.
- **Todo plans and stretches** (§3).
- **Dependencies and saved plans:** links between items draw over these boxes.

## Data

- `SpanRecord.look?: 'box' | 'line' | 'calendar' | 'shade'`. Absent means the default for its kind
  (Box for a saved span, Line for live ones), so old data reads unchanged, and old spans become boxes.
- Span visibility (§5) is stored like an instant's `visibility`.
- The backup format gains these fields, so docs/skills/timeline-clock-import.md and its tests
  change in the same release (AGENTS.md).
- Tunables: `spanInstantPx`, the depth inset, bar thickness, star size, the box fill (a theme
  token), N screens for spans to Now.

## Phases

1. **Box and borrowed names:** the box layer, half stars, thicker bar, end chips in the span's
   colour, `impliedName`, taps on bar and label only, Box as default with Line in the span's tools.
   Both orientations, vertical checked first.
2. **Zooming out:** the shorter-box step and spans as instants (§4).
3. **Visibility by zoom for spans** (§5), including spans to Now.
4. **Todo plans as boxes** (dashed plan, solid stretch).
5. **Moving boxes:** detach and chain (§6).
6. Later: Calendar, Shade (with repeating spans and bridging, #12's Work at 9–6 with PTO over it),
   Chart (#20).

## Open questions

1. **Vertical room:** a box spans the whole saved side; does a phone's 260px leave the box readable
   once chips fill it? [Check on the phone with the Thanksgiving file.]
2. **Fill strength where boxes overlap:** fills add up; cap them at what? [A tunable; tune with real
   data.]
