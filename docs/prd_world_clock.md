# World clock: places, two-zone labels, and repeats that follow you or stay put (#9)

Status: **phases 0–1 built in 0.10.1** (2026-12-02), with §4's "Time in" and the native move from
phase 2; **0.10.2** built the swap and a chosen timeline zone (§3.4, as built below). Still to
build: typed zones (§5), the selected chip's second time, the world-clock list in the Groups tab,
and the secondary sky strip.
Decided with the owner 2026-12-02 (below); also: **repeats default to the zone they were made in**
(fixed, "absolute"), not "wherever I am". The motivating case is the owner's trip: **lives in Los Angeles, in New York City this
weekend (Sat Dec 5 – Sun Dec 6, 2026).** In December, PST is UTC−8 and EST is UTC−5: NY is 3 hours
ahead.

## Decided (owner, 2026-12-02)

- **The app follows the phone's zone.** Android changes the phone's zone on arrival. The app then
  switches its primary zone to the new one by itself, and **the zone it was in becomes the
  secondary**, shown as the second labels.
- **On arrival in a zone with no saved place, a small modal asks where you are**, for the sky and
  sunrise/sunset. It can be dismissed. The place can be set later in Settings.
- **Vertical order, left to right: secondary | primary | ticks | chips.** Horizontal: **the secondary
  row sits above the primary row.** The secondary is always on the side away from the timeline.
- **The secondary is the same size as the primary, in a slightly different, dimmer colour.**
- **Ticks are always the primary's.** Secondary labels sit on the primary's ticks and say the
  secondary's time there. For a zone a half hour off (IST), they read "9:30p".
- **The swap pill** sits at the far top (vertical) or far left (horizontal) of the timeline,
  between the two zones' labels: `LA ⇅ NY`.
- **The second time on the Now and Cursor tags is an option.**
- **Typed times get a zone picker.**
- **Relative labels** (distance to Now, #9's other half) are in, as a kind of secondary.
- **Trips** (a planned instant that changes the primary) **are out**: too much UI for the benefit.
  The secondary labels and the Cursor tag's second time cover nearly all planning ahead.

## 0. What happens today when the phone changes zone (bugs found)

The app works only in the device's local time (`new Date(...)` local methods, and
`Intl.DateTimeFormat` with no zone):

| Thing | What happens | Severity |
|---|---|---|
| **Repeats' occurrences made 14 days ahead** (`planOccurrences`) | Stored as fixed moments and never planned again on a zone change. A daily 7:00 wake-up made in LA rings at **10:00 ET**. (`series.ts` claims "07:00 stays 7:00 local across timezone changes", but nothing does it.) | **P0 for the trip** |
| **Android alarms with the app closed** | AlarmManager holds the same fixed moments, so it rings at the same 10:00 ET. Only `TodoListWidget` listens for `ACTION_TIMEZONE_CHANGED`. | **P0** |
| Cached formatters (`ticks.ts` `monthFmt`/`weekdayFmt`, `tickContext` `fmt` keyed `''`) | Each keeps the zone it was made in, so labels mix PT and ET until a reload. | P1 |
| Ticks and sky | Laid out once per zoom; no repaint on a zone change. | P1 |
| Sky and sunrise/sunset | Always from `skyLocation` (LA), so NY shows LA's sunsets. | P1 |

## 1. Places

```ts
interface Place {
  id: string
  name: string               // "New York", default from the IANA zone's city
  short: string              // "NY": what the pill and labels say; default from the name's
                             // initials ("Los Angeles" → LA, "New York" → NY), else its first 3 letters
  zone: string               // IANA, "America/New_York"
  lat?: number; lon?: number // for sky and sun times
}
// settings
places: Place[]
zones: {
  primary: string                     // IANA; follows the phone (§2)
  secondary: string | 'relative' | null
  swapped?: boolean                   // the pill's view swap (§3.4)
}
tagsShowSecondary: boolean            // the option for the Now and Cursor tags (§3.3)
```

- A zone's place is the saved place with that zone (the latest used, if there are several). A zone
  with no place shows its abbreviation ("ET") and has no sun times.
- **Migration:** today's `skyLocation` becomes a place with the device's zone, and `primary` starts
  as the device's zone. `secondary` starts `null`.
- **Settings › Places** (Settings › Sky's Location section moves there; colours stay in Sky): the
  list of places, each with its zone, current time and coordinates. A row offers Edit, Delete and
  "Use as secondary". "+ Add place" works as the location lookup does today: zip, city, coordinates
  or position. Open-Meteo's geocoder already returns `timezone`; `parseGeocodeResults` starts
  reading it.
- **World-clock list:** a Places section at the top of the Agenda's Groups tab. Each row has the
  place's short name, its current time (LiveText), its day if it differs from here, the offset
  ("+3h") and the next ☀ sunrise or sunset. A tap gives the same choices as in Settings.

## 2. Arriving in a new zone

`services/zoneWatch.ts` compares the resolved zone (`Intl.DateTimeFormat().resolvedOptions()
.timeZone`) on start, on resume and `visibilitychange`, on focus and once a minute (`zoneWatchMs`).
When it differs from `zones.primary`:

1. **secondary ← the old primary; primary ← the new zone; `swapped` cleared.** (If the secondary was
   `'relative'` or a pinned place the owner picked, it is still replaced: arriving means "show
   where I was". This is one of the calls below.)
2. Clear the formatter caches (from now on they all key on the zone) and bump `useUi.zoneEpoch`;
   TickLayer, SkyLayer and ContextHeader repaint, and LiveText recomputes.
3. Re-plan the local repeats (§4), then sync the AlarmScheduler and the Android app as usual.
4. **The new zone has a saved place:** a toast, *"Clocks now read New York time. LA beside it."*
   **It has none:** the **place modal** (small, one card):

   ```
   ┌──────────────────────────────────────┐
   │ You're on Eastern Time now           │
   │ Where are you, for sunrise and sunset?│
   │ [ 📍 Use my position ]               │
   │ [ Zip or city…            ] [Find]   │
   │                     Later (Settings) │
   └──────────────────────────────────────┘
   ```

   Its name defaults to the zone's city ("New York"). **Later** leaves the new zone without a
   place: the sky falls back to the fixed 6a–6p day and no sun chips show, rather than LA's sun in
   New York. Settings › Places names a place for it later. The modal doesn't come back for the same
   zone.
5. Coming home works the same way: primary becomes LA, secondary NY, LA's place is already saved,
   so there's only the toast. To drop NY, use the secondary's "None" (§3.4).

**Android, app closed at landing:** each scheduled alarm of a local repeat also stores its wall
time (`{date, time}`). A `TimeZoneReceiver` (`ACTION_TIMEZONE_CHANGED`) moves those alarms to the
same wall time in the new zone and sets them again. Fixed-zone and one-off alarms stay as they are.
**This is native: the app has to be installed again.** Without it, opening the app once after
landing fixes the alarms (step 3).

## 3. Two-zone labels

### 3.1 Vertical (390 px)

The label column becomes **secondary | primary | ticks | chips**. The context spine stays at the
very left edge. The secondary is the same size as the primary, in `--c-zone2` (the label colour
shifted a little in hue and dimmer, glowing like the rest; a theme token for the style editor):

```
 spine  sec    prim   axis  chips
 ┌───┬──────────────┬──┬─────────────────────────┐
 │   │   LA ⇅ NY    │  │                         │ ← the swap pill: far top, between the columns
 │ F │  3PM    6PM ─┼──  ● Coffee 6:12p           │
 │ r │             │                             │
 │ i │  4PM    7PM ─┼──                           │
 │   │ ◀ NOW 7:12p ─┤      (option: 2nd line "4:12p LA")
 │   │  5PM    8PM ─┼──  ☀ Sunset 4:29p ... (NY's)│
 │   │  6PM    9PM ─┼──                           │
 │ S │  Sat   12AM ─┼──   ← each column names its own new day
 │ a │  10PM   1AM ─┼──                           │
 └───┴──────────────┴──┴─────────────────────────┘
```

- **Ticks are the primary's.** Each primary label gets a secondary label beside it: the secondary's
  time at that tick, formatted with the same tier rules. Whole-hour offsets read "4PM". Others read
  with minutes: IST "9:30PM". A minutes-tier tick reads "10:45" / "1:45".
- **Days:** where a zone's day starts at or just after a tick, that column's label there reads the
  day ("Sat") instead of the hour, as the day tier does now. The context spine stays the primary's.
- **Width:** a second column needs about 40 px more. The axis moves from 140 px to about 180 px only
  while a secondary is shown (`zone2ColumnPx`; the chips give up that width). The Now and Cursor
  tags keep their place on the axis and draw over both columns, as they draw over the labels today.
- **The swap pill** sits at the top of the label column, between the two columns' headings: it is
  the headings, `LA ⇅ NY`, each short name over its own column. It sits clear of the ☰ (the ☰ moves
  below it if they would touch; to check in the 390 px screenshot).

### 3.2 Horizontal
The secondary row sits **above** the primary row (away from the axis), on the same ticks, in
`--c-zone2`. The swap pill sits at the **far left**, between the two rows: `LA` over `NY`, with
the ⇅ beside them.

### 3.3 Tags, chips, header
- **Now and Cursor tags:** a second line in the secondary ("4:12p LA") when **Settings ›
  Timeline › Second time on Now and Cursor** is on. **Default: on** (the Cursor's second time is
  most of what planning ahead needs).
- **Chips** stay compact, primary only. A **selected** chip's time line adds the secondary:
  "7:00p · 4:00p LA".
- **Context header:** the primary only. The secondary column says its own day changes (above).

### 3.4 Swapping and choosing

**As built (0.10.2, owner 2026-12-02: "let the user change primary axis too with default = system
time but also let them choose"):** `zones.view` is the zone the timeline reads in when picked
(absent: the phone's, following it). Every display reads through domain/zones `displayZone()`
(`dispParts`/`dispTime`: ticks, labels, chips, the cursor, typed times, the Agenda; Date's own
methods when it is the phone's zone). The pill is always shown: the timeline's zone alone ("LA")
with no second labels, else "NY ⇄ LA"; its ⇄ swaps (`swapZones`: the second labels' zone becomes
`view`, the timeline's the second labels; back on the phone's zone `view` is cleared), a tap on
the names opens a menu: Timeline reads (the phone's zone, marked, then places), Second labels
(places, Relative to Now, None), Places…. A picked zone shows a pin by its name. A phone zone
change lets it go (`arrive`, below). The sky follows the timeline zone's place (below). Repeats made while a zone is picked are on that zone. No cross-fade (the app remounts on the new zone, as on arrival) and no Z key yet.

**One current zone (0.10.2, owner 2026-12-02):** "Primary label should replace in all instances
app wide what is considered now or current timezone ... The only use of system time is to default
changing primary axis on moving tz and first open." The timeline's zone is the app's current zone:
"Wherever I am" repeats ring on its clock (re-planned on a swap or a pick, not only on arrival),
"today", typed times and the sun follow it. Arrival lets a picked zone go (the phone's new zone is
read in, the one read in goes beside it), which keeps the Android side's closed-app move of
local alarms (to the system zone) right.

**Sky and places (0.10.2, owner 2026-12-02):** the sky and sun times follow the timeline's zone
(swap to NY: NY's sunset). A zone without a place takes its city's coordinates (tzdb, offline) and,
on arrival, the "where are you?" box says so ("Using Chicago for now"; closing keeps it). Places
may share a zone (Seattle and Los Angeles): the one used last, else added last, is the zone's;
arriving there asks which, that one picked by default.

**Second labels (0.10.2):** always the tick's grain ("Fri Dec 4" beside "Sat Dec 5" at day
ticks, the month at month ticks), shown even when the same as the primary's, so the column never
has holes; in vertical a date that doesn't fit beside its label (shorter forms "Fri 4", "Fri"
first) goes under it.

The original plan:
- **Tap the pill:** primary and secondary swap for viewing (`swapped`). The labels cross-fade over
  250 ms, and the sky and sun times re-colour for the new primary's place. Typed times default to
  the shown primary. The swap never moves an alarm: local repeats follow the phone, not the view.
  Key: **Z**.
- **Long-press the pill:** a small menu of the secondary choices: each place, **Relative to Now**
  and **None**.
- The next zone change clears `swapped`.

### 3.5 Relative labels (#9)
`secondary: 'relative'`: each tick's secondary label is its distance from Now ("+30m", "−2h", "+3d";
the cursor-offset rules for long times). The pill reads `±Now`. The text changes as Now moves, so
the label column is repainted whenever a label's text would change (once a minute at hour zoom,
once a second at minute zoom), never every frame. The Now and Cursor tags' second line then shows
the Cursor's offset ("+2h 15m"), which the tag already shows, so for relative there's no second
line.

## 4. Repeats: local time or one zone's time

```ts
interface SeriesRecord { …; zone?: string }   // IANA (fixed) or 'local' (follows you)
```

- **Fixed (the default, owner 2026-12-02): the zone it was made in.** 7:00 made in LA stays 7:00
  PT and reads 10:00a in NY. Existing series are stamped with the phone's zone when 0.10.1 first
  loads them (and saved at once, so a later trip doesn't restamp them).
- **Local (`'local'`): "wherever I am".** 7:00 on the phone's clock wherever you are, planned again
  when the phone changes zone (and moved natively with the app closed).
- **Picked** in the ⟳ tool (once it repeats) and the Alarm picker, on a row under the days:
  **Time in: `Wherever I am` · `LA` · `NY`** (the timeline's zone, the second labels' and each
  place's; the zone it is made in is picked). The row shows once there are two zones to offer.
- **The math:** `occurrenceTs(s, date)` reads `s.time` on `date` in `s.zone ?? phoneZone()`, using
  wall time → moment via `Intl` offsets (a time skipped by DST lands an hour later, as now). Dates
  and weekdays are that zone's.
- **Local series re-plan on a zone change** (§2 step 3): `refreshSeries` for each one without a
  zone, as a rule change does: same ids, alarms kept. An occurrence whose new time has passed is
  dropped.
- **Chips:** a fixed-zone occurrence seen from another zone says its own time: "Standup ⟳ 12:00p
  (9a LA)".
- **Sun repeats:** **Sunset: `wherever I am` · `at LA`**. "Wherever I am" uses the primary's place
  (`SunAnchor.here?: true`; its lat/lon kept as a fallback). Existing sun series stay at the place
  they were made.
- "Apply to all future" keeps the zone. ⟳ on a chip (`seriesFromInstant`) is local, unless the
  instant was typed in another zone (§5), which fixes the series to that zone. Repeating todos
  follow their series.

## 5. Typing times in a zone

**Built (0.10.2):** the time entry's zone row (every zone about, not only the secondary; the date is
the picked zone's; "= 4:00p LA" under it). Not yet: the Alarm picker, the Todos Add box, typed
suffixes, `InstantRecord.zone`.

- The time entry (TimeEntryPopover), the Alarm picker's time box and the Todos Add box get a **zone
  toggle** while a secondary place is shown: `[NY] LA`, the primary first and picked. Typed text can
  say it instead: "7p la", "7p PT", "7p pacific" (place short names, abbreviations;
  `parseWhen`/`readWhen` take the suffix).
- The instant keeps it as a display hint, `InstantRecord.zone?: string` (`tsEpochMs` stays the
  truth). Its chip reads its time in that zone when that isn't the primary: "Dinner 7:00p NY".
- Use case, from LA on Thursday: move the cursor to Saturday and read NY's time off its second line
  and the secondary column. Or type "Dinner Sat 7p ny", with an alarm −30m.

## 6. Sky and sun times follow the primary

Sky, sunrise/sunset chips, the Groups tab's sun rows and season names use **the primary's place**
(the shown primary, so a swap re-colours). A primary with no place gets the fixed 6a–6p day and no
sun chips. Sun instants already stored stay where they happened (history). Virtual ones are
recomputed.

## Phases

| Phase | What | Ships |
|---|---|---|
| **0** (before the trip) | §2 zone watch, formatter caches keyed by zone, repaint, local repeats re-planned; native `TimeZoneReceiver` | web + **reinstall** |
| **1** (before the trip if it fits) | Places (§1) and the place modal (§2), secondary ← old primary, secondary column/row (§3.1–3.2), pill + Z, tags' second time option (§3.3), sky/sun follow primary (§6) | web |
| **2** | `SeriesRecord.zone` and "Time in" (§4), zone toggle and typed zones (§5), relative labels (§3.5), selected chip's second time, world-clock list in Groups | web |

Each phase updates Help, AGENTS.md and CHANGELOG. `places`, `SeriesRecord.zone` and
`InstantRecord.zone` change what a backup holds, so docs/skills/timeline-clock-import.md and its
tests change in the same phase.

## Calls made by Claude (override any)

| Call | Why |
|---|---|
| Arrival replaces any secondary with the old primary, even a pinned one or Relative | "Show where I was" is the point of arriving. A long-press on the pill puts it back. |
| **Later** on the place modal means no sun times (a fixed day), not the old place's sun | Showing LA's sunset in New York would be wrong. A plain fixed day is honest. |
| The modal asks once per zone | Small and dismissable. Settings › Places is where to come back to it. |
| The axis widens to ~180 px only while a secondary shows | Two columns don't fit 140 px. The width comes back when there's no secondary. |
| The context spine stays the primary's; each label column names its own day change | Two headers would crowd the edge; the day sits where it changes. |
| The tags' second time defaults **on** | The Cursor's second time is the main planning tool (owner). |
| `SeriesRecord.zone` and typed zones in phase 2, not 1 | Phase 1 is what the trip needs on the timeline. Repeats already behave locally once phase 0 re-plans them. |
| Short names from initials ("NY", "LA"), editable | Matches how the owner says them. |
| Tunables: `zoneWatchMs` (60 000), `zone2ColumnPx` (40), swap fade 250 ms | The configurable-numbers rule. |

## Answered (owner, 2026-12-02)

1. The native fix ships before the trip (0.10.1: install the APK again).
2. New repeats keep the zone they were made in ("absolute"); Wherever I am is a choice.

Built differently from the plan: the second column fits the 140 px label column (no widening; the
labels are narrow enough), `zone2ColumnPx` is not needed; the pill's tap opens its menu until the
swap is built.
