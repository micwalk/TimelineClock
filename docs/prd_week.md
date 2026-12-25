# The week: work drains the sky

Status: phase 1 **built** in 0.16.0 (2026-12-25); the rest is a draft. Mockup: the "Week sky mockup" artifact (interactive: zoom,
schedules, tap a day to delete its work). Takes over the "repeating blocks", "overrides" and "bridging"
parts of #12's parked plan, starting with the background.

## Decided with the owner (2026-12-24)

- **Work is what gets coloured.** Weekends and holidays keep the sky as it is; work takes the fun out of it.
- **One style** (2026-12-25): the sky's own colours change. (A second one, a wash over the sky, looked the same.)
- **Sunset before to sunset after** (2026-12-25): it starts the evening before (Sunday scaries) and ends at
  Friday's sunset. Neighbouring work days connect, weekday evenings drained too.
- **Rust** by default, and the colour is configurable (2026-12-25).
- **Configurable**, for the owner (9–5) and for other schedules.
- **Holidays: delete that day's work**, with undo. A repeating span, perhaps tagged as a habit.

## Why

The day bands work because colour says day or night up close, bands can be counted from afar, and sunset is a
real boundary. Today that stops at about 3 weeks (a barcode), and the sky fades out between 30 and 10px a day
(SkyLayer). Nothing marks a week, and week ticks fall on Sunday, in the middle of the weekend.

## 1. The block: a repeat with a length

Spans can't repeat today; series make instants. A series already has the rules needed: weekly days, every N
weeks, first and last dates, skipped dates (`skips`), splitting from a date on, a zone, undo.

- `SeriesRecord.durationMs`: each occurrence is a block from its time for that long. May run past midnight.
- **Computed, not stored.** Blocks come from the rule for any range, past and ahead. No daily "9:00a" chips, and
  no rows in the Agenda's All Instants. The 14-day stored horizon is only for series with alarms.
- **Changing one day** (its hours; not built: take the day off and add a 💼 span) makes it real: two instants and a span, tagged alike, and its date is skipped.
- **Changing the rule** applies to all of it, or from today on (`splitSeries`), so past weeks keep the hours they had.
- **Making one:** ⟳ on a saved span, with the RepeatPicker it shares with instants; later a preset in Settings.
- **Drawn** as a thin bar by the axis with its tag and name once there is room. That bar is what a tap selects.

## 2. The colour belongs to the tag

Put on 💼 once rather than on each series, so a one-off Saturday shift (an ordinary span whose start is tagged
💼) and a changed day join in. `entryDurations` already reads a tagged instant's longest span as its length.

`TagRecord.sky?: string`, the colour ("#rrggbb"); absent, the emoji leaves the sky alone.

- 💼 made this way is a tag, not a habit (`kind: 'tag'`). Computed blocks are plans and never count as entries.
- Several emoji may have a colour; where two overlap, the one made first shows.

## 3. From blocks to colour

Pure, in domain, with unit tests:

1. All blocks of the tag, in time order.
2. **Lead-in:** each block reaches back to the last sunset before it. For 9a that is the evening before; for a
   10p shift, the same day. Without a location, the fixed sky's 6p.
3. **End:** the sunset of the day it ends on, never before it ends; a night shift ends when it ends.
4. **Join:** those that then meet are one run. Mon–Fri is one.
5. **Edges:** it creeps in over about 4h and lifts within half an hour.
6. **Zooming out:** a gap closes as it goes from 8px to 3.6px, so nights go, then weekends, and at a year the
   longer breaks remain. As the sky fades (30 to 10px a day), flat colours take over: bright for free, the
   work colour for work.

Free stretches are the gaps between runs. They are named for their holiday or time off and their count of
whole days: "Christmas · 3 days", "Weekend".

**Drawing:** SkyLayer's stops gain the runs' edges, mixed toward tones of the work colour; the flat colours are a
second gradient on the same camera. Both are laid out once per zoom, and a pan only translates them.

## 4. Days off

- **Delete a day:** select its block, trash: this one, or this and all later. Undo as today.
- **Bring it back later** (built): a skipped day keeps a dashed outline where its block was; a tap offers to
  restore it, and Settings lists the days off ahead.
- **Skip holidays:** a switch on the series with an editable list (US federal first), worked out offline with
  observed days. A holiday worked anyway is kept in `works: string[]`.
- **Time off:** a first and last day, and a name; one undo step.
- Order when they disagree: a real span, then restored days, then days off, then holidays, then the rule.

## Phases

1. **Built:** `durationMs` on series, ⟳ on spans, computed blocks and their bar, the tag's colour, lead-in,
   joining, deleting a day and putting it back, Settings › Work week.
2. Holidays, time off over several days, names on free stretches.
3. Settings: schedule presets (Mon–Fri 9–5, every other Friday off, Mon–Thu, evenings, nights).
4. Week ticks on the week's first day (Monday, a setting), a "Weekend starts" computed instant to count down
   to, lengths in work days, "this weekend" as a typed time.

New fields go in backups, so docs/skills/timeline-clock-import.md changes with phase 1. Web only, unless a
block has alarms, which go through the series' existing ones.
