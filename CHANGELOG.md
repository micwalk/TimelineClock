# Changelog

One version for the whole app (semver, in `package.json`), shown in Help and Settings. Each
entry says whether the **Android app** needs installing again: web changes reach it by
themselves, like PWA updates; only native changes (anything under `android/`,
`capacitor.config.ts`, or a native plugin) need the newer APK from
[Releases](https://github.com/micwalk/TimelineClock/releases). Installing a newer APK over
the old one keeps your data. See [docs/android.md](docs/android.md).

## 0.16.2 — 2026-12-27

**Android app:** install again (the alarm fix is in the app). The rest is web only. There was no 0.16.1 release: its
change is in this one.

- **Another app's notification no longer silences a ringing alarm.** Android plays one notification sound at a
  time, so with the app closed an alarm at noon went quiet for good when the calendar's notification came a second
  later. The app now plays the alarm itself: the other sound plays over it and the alarm goes on until you answer it
  or its ring time runs out.
- So opening the notification shade no longer quiets a ringing alarm either. **Nor does tapping it**: the app opens and
  it rings on until you mute, snooze or dismiss it there.
- In a call an alarm rings low, and at full volume again once the call ends.
- Android's settings list one more kind of notification, **Ringing alarms**: the alarm as it shows. Its sound and
  vibration are still its Alarm tone's. (Turn it off and alarms sound as they did before.)
- **A habit's numbers show again when you only lately began to note them.** They were hidden while fewer than half of
  all its entries had one ("Med A 4"), however many of the latest did. Now half of the latest 10 is enough, and the
  average a day starts where the numbers do.
- **Rename several instants at once** (Instants tab › select several › Rename). **Add to end** puts a word after each
  name ("Med A 4" → "Med A 4 mg"), only on names ending in a number unless you untick that, and never twice.
  **Find & replace** changes a word in them all, or takes it out; a number is only found whole (4 isn't in 40). It shows
  what will change first, and one Undo takes it back.
- **Not a todo is back on a selected chip**: tap its emoji (or ＋), and the struck-through box is first in the row, where
  ☐ Make it a todo was. The instant stays, with its alarms and its habit. Not on repeating todos, nor once you
  worked on it.
- **Zoomed in to seconds, the timeline's labels keep the hour**: 08:32:15, not 32:15. In vertical a second time zone's
  label goes under them, where there is no room beside.

## 0.16.0 — 2026-12-26

**Android app:** install again (Done on a todo's notification, Auto snooze, a chime todo's buttons). The rest is web
only.

Reminders: a better next time for repeating todos, mostly those whose **Next from** is Done.

- **Dynamic**, a new way to repeat beside Interval: what you did sets the next one. A repeating todo has
  choices, each with its own gap: "4 then 3h, 8 then 6h", "short then 4h, long then 7h", and **Otherwise**
  for anything else. It always counts from when you finish. Its ringing card has a **Done** for each, saying when the next would be,
  and so does the row over its chip. A choice is a word in the name ("Med A 4"); a number is also the
  entry's number, for its chart. Pick another on the ✓ and the next one comes sooner or later, even one
  you already gave a choice; it lands on the nearest minute (done at 8:50:10, two minutes on is 8:52).
- **Occurrences on a repeat counted from Done is a count again.** "8 times" is 8 whatever you do in between; it used
  to become an end time worked out from the usual gap, so longer gaps got fewer. Its line says "8 times", the picker
  about when the last one is, ticking it later counts from there, and raising it once they are all done goes on.
- **The Todos widget follows notifications.** With the app closed, Done there now shows which choice it was and the
  next one, and Snooze moves the todo to its new time (it showed the old one until the app was opened).
- **Done with the app closed sets the same next one as in the app** (Android app). On a notification or the
  widget it now goes by a choice you picked ahead, by those you moved or skipped, by the days it runs on, and a
  daily one by the day you did it, however many times in a row; its warnings ring too. An answer the app
  had only just read is no longer lost when it is closed right then, and one that moved on and is ringing
  as you open the app keeps ringing. An alarm that was ringing in the app as you closed it, then snoozed on its
  notification, still rings again when you open the app late (it was given up as unanswered first).
- **The next one always rings.** Move a ✓ back in time (or log one late) and the next may already be overdue:
  it rings right away, keeping its time, where it stayed silent and the repeat went quiet with it. While one is
  overdue, those after it are drawn only until the first of them would have come: they wait for you to do it.
  A todo's chime keeps its notification, with its Done, when an alarm rings after it (it was cleared away).
  One that rang and is still to do stays the only one, wherever you move the ✓ before it. A todo done
  before its time and opened again rings when it was planned (it came back silent), and so does one moved, done
  and both undone. Opened again after you changed the next one, there is still one to do, not two.
- **Any entry counts.** Give an instant the todo's emoji (or tap the habit's ＋) and it is that todo done,
  however early, with nothing to confirm; the next one counts from it. One logged after the fact counts
  from when it was; one older than the last changes nothing. Change its emoji, take it off or delete it,
  and the plan is back. With two repeats on one emoji the toast still asks.
- **Look ahead, and change it.** The ones after the next can be moved (Move to here too), or **Skipped**,
  before they come. One you changed stays put and the rest follow on from it, as you
  drag it too, and a choice picked ahead sets the times of all those after it; **↶ Reset** puts it back.
  One you had tapped goes with them, no longer left behind where nothing comes.
  Done late, one you moved gives way only if it would come too soon, and the toast says so; those you moved
  after it go on too, so two never come at once.
- **Quiet hours** in place of Between, on repeats every N minutes or hours: say when *not* to ring, over
  midnight too ("2:00a–8:00a"). One due then waits until they end, and it goes on from there. The hours
  shown first are hints: nothing changes until both are typed. Repeats that had Between keep their hours.
  They show as a shaded band while one of that repeat is selected.
- **Subcategories of an emoji:** 💊 can be Med A and Vitamin D. Add them on its habit page (it offers what you
  already wrote); after that a new 💊 offers them in one tap, and the page shows all of it or just one.
  An entry of one counts for the todo of that one, and never for another's. Under the emoji on a todo's or an
  Agenda row you can pick or add one too; a repeating todo's goes on all still to come.
- **Snooze, per repeating todo:** how long its Snooze is (5m to 1h, on its ringing card and its notification), and
  **Auto snooze**: not answered, it rings again after that long, never in its quiet hours, until you do it, ignore
  it or skip it. It keeps its time.
- **Answered on the notification** (Android app): open the app and a card says what you tapped, Done (which
  choice, when the next is, with its date on another day), Snoozed or not done yet, and lets you change it.
  No confetti or ding for those: they are for a Done you tap in the app.
- **Timed ones:** a running stopwatch given the emoji is that todo started. Stop (or its Done) finishes
  it, and the next one counts from when it ended. ⏸ stops the stopwatch too. On a todo's ringing card
  ▶ Start leads for what you time, ✓ Done for the rest.
- **Done then:** a todo whose time went by has it beside "since 9:00a" in the Todos tab: done when it was due.
  Its box is still done now. It replaces Done earlier… on the ringing card and Done at in the panel.
- **Tap a todo to open it.** A tap on its row opens its panel, and a new button on the row shows it on the
  timeline (they were the other way round, on a stopwatch button).
- **A calmer todo panel:** Repeat (all of it) and Time worked are one line each, with an arrow that opens them.
  Duration is one line too: 0, 5m, 20m or your own, always for the later ones of a repeat as well. A repeat's
  **Ends** options share a line, and open only once ticked; Until is called **Date** there.
  Its Emoji section is gone: tap the emoji on the todo's row to change it, or the dotted ＋ after its name
  while the panel is open. The pencil is there too, small, so opening the panel no longer moves the row about.
- **Numbers** in entries' names are read wherever they are: "5 mg", "5mg" and "Med A 5 mg" are 5, "10,000 steps"
  10,000. When the entries agree on a unit, the Numbers tile and chart show it. Choices can have one too ("4 mg").
- **Numbers added up:** a habit's Numbers can be a **Total** (bars: mg a day, steps a week) or an **Average**, a
  switch over their chart. Usually several a day starts on Total, else on Average (a weight); what you pick is
  remembered, and the habit's row says it too ("8 mg today · avg 12 a day").
- **Hold Zoom and slide:** hold the Zoom button and its slider opens with your finger on the handle; slide left
  or right, let go and it is gone.
- **The control bar's ＋** (and the + key) opens the new instant's name box, as the timeline's ＋ does. At Now
  too, the timeline's ＋ turns into the new chip instead of sitting on it; it comes back once Now has moved on
  from the chip, or you deselect it. Double-tap the Cursor tag to drop one without naming it.
- While something is moved, no chip further along turns into a mark for it any more, and those moving along
  say how far they are from now as they go.
- A todo's box comes before its emoji on the timeline's chips, as it does in the Agenda: ☐ 💊 Med A.
- The dotted ＋ (or emoji) on a chip you are naming keeps the name and opens the emoji strip; it did nothing
  you could see once something was typed.
- **Stats** for a repeating todo without an emoji, from its panel.
- **Android:** a todo's notification has **Done** (one for each of two choices). The next one's alarm is set
  right away, even with the app closed.
- Select several (All Instants): entries that counted for a todo give its plan back when their emoji or they
  go, and one still to come of a repeat counted from Done is skipped, not deleted.
- The Todos box takes hours past midnight: "water every 3 hours 8a-2a".

Fixes:

- Holding a todo's box opens its details again: a finger that moved a little lost it, on an Agenda row the list
  closed as you let go, and a repeat's later one had no row to go to. It works on any todo's box now, selected or not,
  and no longer highlights text in what it opens (the Agenda's labels can't be selected at all; notes can).
- Changing what was done on one done before it was due (8 back to 4) could leave the next one at its old time.
  It always moves now, and so it does when the done todo is renamed from its row in the Todos tab.
- A daily todo counted from Done came back a week later, not the next day, and so did one on weekdays, weekends
  or any few days of the week. It comes on the next of its days now.
- **A todo that chimes** can be answered like one that rings: its card has Ignore, a warning's has its Snooze
  (what you typed there did nothing), and its Android notification has Dismiss and Snooze beside Done. Dismiss
  stops Auto snooze too, and answering in the app takes the notification away. A plain chime still needs no answer.
- Android: Done on a repeating todo's notification was lost (the todo read "passed") when its next one came
  before the app was opened again.
- A selected chip, its tools and its habit bar draw over the ＋ of the Now and Cursor tags.
- Android: with the app closed, a snoozed alarm's "Rings at…" countdown stayed after it rang again.
- Editing a repeating todo from the Alarms tab took its emoji off and forgot that it counted from Done.
- An emoji couldn't be put on a repeating todo, changed or taken off (the app went round in circles).
- An entry logged late, whose next one was already due, no longer ends the repeat: that one waits to be done.
- Another interval picked on one occurrence counts from that one, never takes it away, and leaves earlier
  ones still ahead as they are. **Only on** no longer sets hours.
- A daily todo counted from done, done the day before it was due, could end up with no next one, or skip a
  day; the toast's Done on one didn't make the next at all.
- A selected chip's tools, when there are more than its width holds (a repeating todo's), no longer run off a
  phone's edge.

## 0.15.3 — 2026-12-26

**Android app:** web only, no need to install again.

- **Typing how far a move goes**: the box opened under the moving instant's chip, which hid its hours, minutes
  and seconds. It is on top now, and so is any box opened from a lane.
- While moving, **double-tap** the distance on the left ("+15:00") to type it. A single tap no longer shows an
  icon to tap first.
- **Alarms say the name you see**: an unnamed todo or instant with a habit's emoji rang as its time ("3:40p")
  while its chip said "Adderall". The alarm card says the habit's name now, and so does everything else that names
  it: notifications, the widget, lanes, the Alarms, Todos and All Spans lists, search and messages.
- **A daily todo counted from Done keeps going when done early**: due tomorrow and done today, it made no next one
  and the repeat quietly stopped. Tomorrow's is made again now.

## 0.15.2 — 2026-12-26

**Android app:** web only, no need to install again.

- **Buttons always draw over labels**: moving an instant, the span labels drew over its 🕐 ✓ ✗, so they couldn't
  be read or tapped. Now they are on top, and so is every other button on the timeline: a moving span's clocks,
  Apply to all future, a selected span's tools (over a focused chip), a lane's stop, lap and pin, and the ☰,
  rotate and time zone buttons (over the Now and Cursor tags).

## 0.15.1 — 2026-12-26

**Android app:** web only, no need to install again.

- **Search on every Agenda tab**: one box at the top of the Agenda searches the tab you are on, and only that
  one: Instants, Favorites, Todos (the far ones too), Spans, Alarms, Groups or Habits (tags and archived ones
  too). Names, notes and habits count, and how a repeat repeats ("weekly"). Change tabs and the same words
  search the next one; ✕ or Esc clears them.

- **Move an instant to the cursor**: with an instant selected and the cursor somewhere else, tap the Cursor tag
  and pick **Move (its name) to here** (or press **M**). The instant glides to the cursor and
  takes focus, even if it was off screen; a note says how far it went, with Undo. A repeat's occurrence moves
  alone, and Apply to all future is offered. Sunrises, sunsets, clock changes and forecasts stay where they are.
- **Change several instants at once** (All Instants): the checklist button beside Now, or a long-press on a
  row, turns on tick boxes. Search a word, tick everything found, a day or single rows (Shift-click for a run;
  a new search keeps what you ticked), then:
  - **Emoji**: put one on them all, or take theirs off. A new habit can be named right there, the searched
    word filled in. Instants with another emoji keep it unless you say to replace it; a session's end is left
    out when its start gets it, so nothing counts twice; a repeat or a todo gets it as a whole.
  - **Group**: move them all.
  - **Delete**: asks first, and says how many spans and alarms go too.

  Each is one Undo.
- The filter's **Clear filters** button is gone: the search box's ✕ and the chips themselves do it.

## 0.15.0 — 2026-12-23

**Android app:** install again (picking a chime's sound, the Done sound). The rest is web only.

- **Weeks**: a favorite or a span can count its time in weeks and days ("12w 3d", "40w") instead of
  days, then months, then years: a pregnancy, a baby's age, a training plan. Each has its own
  setting, **Count in: Auto | Weeks**, in a favorite's lane eye and its Agenda row, and in the eye
  of a span of a week or more. A favorite's applies wherever its time to Now reads: its lane, its
  chip, the Cursor tag, the Favorites list.
- **Remain and elapsed**, as on a CDJ: a running span's label reads its time or its percent, each
  either way. What remains has a small lit **REMAIN** beside it; elapsed is plain ("12w 3d /40w",
  "31% /40w"). Tap the time on a selected span to flip it, or use its eye: **Read as** Time | Percent,
  **Time mode** Remain | Elapsed. The two percents always add up to 100.
- **Make it a todo** is now the first thing in the strip over a selected chip (☐, then your recent
  habits), instead of in a bell's tools, so it needs no alarm first: ＋, ☐. The strip stays open, as a
  todo can be a habit too: ☐, then 💊. A named instant's strip opens from its dotted ＋.
- **Tags apart from habits**: an emoji's page (tap it in the Habits tab, or hold the emoji anywhere) has
  **Section grouping**: Habits or Tags. Habits are things you do regularly; Tags are anything else you
  mark (❤️ on baby things, 🎄 on Christmas), folded below the habits until you tap them. It's only where
  it's listed: the quick strip, the picker and its page work the same. The overview, now **All activity**,
  has habits and tags, tags last in its key.
- **Habit averages** go by how it is now: after a long break (two weeks or more, and 5 times the usual
  gap) they start again, so one entry from 3 months ago no longer skews the average gap, time of day,
  length, number or average a period. A session far longer or shorter than usual (a stopwatch left
  running overnight) counts as a typical one in the averages. Totals, longest, low and high and the charts
  keep everything, and a line under the tiles says what the averages leave out. Averages a period go by
  whole periods, not the one still going, and one stray time of day is no longer a "usual" one.
- The emoji picker lists your emoji in two columns.
- Fix: an instant with a habit's emoji made a todo kept the emoji to itself, so the habit counted it
  before it was done and the todo had none. The todo has it now (todos already made are put right).
- Fix: a repeat moved with all its later ones onto another date kept its old dates: daily at 11:58p moved
  30 minutes later landed at 12:28a the same day, 23½ hours early, and "every 3 days" moved a day
  snapped back. The whole repeat now goes along (its days, cadence, skips and end), as does an
  occurrence moved alone and then applied to all future.
- The emoji on a planned todo's chip has no dashed ring any more, as on any other instant (it stays dimmer until
  done). Only the dotted ＋ on a selected chip with no emoji has an outline, now purple.
- The strip of recent emoji opens by itself only on a new instant, or when you first name one. Select the chip
  again later and it stays folded until you tap the dotted ＋.
- Fix: a chip under the cursor no longer grows over the bell beside it. The strip over a selected chip
  draws over a span's label, which covered its ☐, emoji and ⋯.
- Fix: typing days in an offset or a length replaces the 0 (or the days) there, as the hh:mm:ss box does:
  3 is 3 days, not 30. So does typing a repeat's number (Every, Occurrences): 3 over 2 is 3, not 23.
- Fix (Android): **Change…** on Chime 1 or 2 (Settings › Alarms › Sounds) offers Android's
  notification sounds, not its alarm sounds. The chime still plays on the alarm volume, heard on
  vibrate. "Default" in the picker is the app's own chime. (Android's own settings page for the
  chime still offers alarm sounds: it goes by the volume it plays on.)
- Fix (Android): a todo's **Done** sound no longer plays through silent, vibrate or Do Not Disturb.
  It played as media, which all three let through; now it is an interface sound, on the system
  volume.
- For agents: `scripts/cloud-setup.sh` sets up a cloud session (npm packages, the Android SDK, Gradle).

## 0.14.2 — 2026-12-20

**Android app:** web only.

- **Add another alarm** (the bell with a plus in a bell's tools) puts the new alarm at the first
  free 5 minutes before the instant (5m, then 10m…), or after it once none before is still ahead,
  never on top of one already set. Drag it or type its time from there as before.
- Fix: a span saved from the selection lane with its later end picked first was stored backwards
  (running from the later instant to the earlier), so a habit on its start didn't count its time.
  Spans now always run from the earlier instant, and habits count one already saved backwards (or
  turned round by a move) from its earlier end.
- Fix: a span whose end was moved past its start (or its start past its end) stayed backwards.
  Spans now swap their ends whenever that happens (a move, a typed time, a repeat's rule change,
  undo, an import), and spans saved backwards are put right on load. So everything that reads "the
  span an instant starts" works for them too: the length folding into its start's chip ("Tea 4:46p
  ⌛2m" showed on the end), an unnamed start borrowing its name, typing a moving span's end time
  (it read as 0), a typed span length moving the later end.
- Fix: a todo's ✓ moved before where its time worked started drew the checked box of a todo done
  with nothing worked. A ✓ now counts as ending its stretch at either end of the span.
- Fix: NOW pressed while moving an instant showed it at Now, but saving the move put it back
  where the move began. Saving now lands it where the view is (at Now when following Now), and a
  moving span's typed end time counts from there too.
- Move mode: Cancel (✗) stands apart from Confirm (✓), a gap and a faint rule between them, so a
  tap meant for ✓ doesn't throw the move away (the instant's tools and a moving span's bar).
- The habit picker grows out of the strip of recent emoji when its ⋯ is tapped (the chip's strip
  and a panel's habit row), instead of popping up. On a phone the search box takes the keyboard
  once it has opened: the keyboard resizing the screen as it opened was what made it slow.
- **Where the Agenda sits**: at the bottom, or on the left, pinned open or sliding out. On the left
  its header has a pin (lit while pinned; unpinned, it slides out with the ☰), in both layouts.
  With the timeline across the screen, a layout button before it (a screen with the panel drawn
  in) moves it under the timeline or onto the left, so horizontal can now pin it at the side too.
  The header's buttons are all round, like Help and Settings. Settings › Agenda: Auto, Bottom,
  Left pinned, Left sliding out (Docked before reads as Auto).
- Agenda docked at the side: its header no longer shows left and right edges (its line's glow now
  stays below the line), and the day headers ("Today", "Tomorrow"…) are see-through with a blur
  instead of black bands over the dock's gradient; rows scrolling under them still blur away.
- Habits: a habit's page opens on the chart you last picked for that habit (Frequency, Time of day,
  Time spent…), each habit its own, kept across visits and app restarts.
- Fix: a todo's alarm could ring twice, with two cards, after a snooze. A Snooze from the Android
  notification that the app replayed after its time had passed added a second alarm beside the one
  still due, and every snooze or move after that carried both along. A snooze now keeps the alarm
  that is there, and a move never re-arms a second alarm at the same time.
- Fix: a warning snoozed after its instant's time had passed (its card still ringing, or a Snooze
  from the Android notification handled late) added a second alarm at the instant. It now joins the
  alarm already there.

## 0.14.1 — 2026-12-16

**Android app:** web only.

- Habits: **All habits** at the top of the Habits tab stacks every habit in one bar a day, week or
  month, scrolling back like a habit's own chart: **Time** (the time spent, for habits with timed
  spans) or **Count** (how many times, any habit, spans or not). Tap a period: the key under it gives
  each habit's time or count and share of it; tap a habit there for its page. Each habit keeps its
  colour in both (by when it was made, timed habits first; past eight they share Other).
- **＋ New habit** at the end of the Habits tab: pick an emoji (or type one, "🧘 Yoga" names it too),
  then its name box is open.
- Tap the emoji on a habit's page to change it: everything with it (its instants, todos, repeats,
  its zoom setting) takes the new one. Picking another habit's emoji asks first, then merges them.
- Drag a habit by its grip (≡) to put the Habits tab in your own order (the Time overview stacks in
  it too); **Sort by last used** goes back. New habits start at the top.
- A habit's grip takes the row's whole height and its left edge, and an unscheduled todo's its
  right edge, so they are easy to catch with a finger. Dragging by a grip (Habits, unscheduled Todos) also survives a press held before moving
  (on Android it started a text selection, which cancelled the drag).
- A habit's ＋ (log it now) closes the drawer and opens the new instant's name box at Now on the
  timeline, as the Now tag's ＋ does (it used to say "logged" with a Name it button).
- On phones the emoji picker (a chip's ⋯, a todo's or Agenda row's Habit) is a sheet at the top of
  the screen, clear of the keyboard. It used to open inside the chip, which moved, or went away, as
  the keyboard resized the screen, closing the keyboard while you typed an emoji in its search box.
- Sunrise and sunset chips lead with 🌄 and 🌅, as a habit's chip leads with its emoji (they aren't
  habits: no picker, nothing in the Habits tab). Zoomed out they step down in three tiers: the chip,
  then the icon alone as a pin on its line (past 3 days on screen), then a short mark (past a week),
  gone past about 3 weeks (Settings › Advanced › Labels, "…a Mark this many times further").
- Zoomed out, sunrises, sunsets and a repeat's occurrences step down all alike: the ones close to
  Now no longer keep their chips while the rest are icons or marks (that stays for instants you
  drop yourself).
- In an Agenda row, a habit is set as on the timeline: tap the open row's emoji to change it, or, with
  none, the dotted ＋ second in its tools (there is no separate habit button any more).
- A habit's page ends in **Delete habit** (was "Take 🏋 off everything"); it asks first and says what
  happens: the instants you logged stay on the timeline, with the emoji taken off. Undo puts it back.
- Dragging an alarm's bell moves it only while its instant (or the bell itself) is selected; on a
  chip you haven't selected, a drag over its bell pans the timeline as anywhere else.

## 0.14.0 — 2026-12-14

**Android app:** web only. **TC Preview:** install again for the list of open pull requests.

- Android: the back button closes what you opened last, one thing a press: a menu or popover,
  Settings, Help, a habit's page (back to the Habits tab), an open Agenda row, the Agenda drawer,
  then the timeline's own menus, naming, a move and the selection. With nothing open it puts the
  app in the background (it used to close it).
- A habit's page: drag its chart sideways (a finger or the mouse; a trackpad's sideways swipe,
  Shift+wheel, or ← → too) to go back through earlier days, weeks or months; **Latest ›** comes back.
  Double-tap a day, week or month to see that stretch on the timeline.
- TC Preview: *Which preview?* lists the open pull requests, the most recently updated marked
  "(latest)", the one showing "· now"; a tap opens one.
- Settings › Data › **Start over**: Reset settings, Delete all alarms, Delete all data (every
  group too; Default stays, emptied and named Default again) or Reset everything, each only once you
  type "reset". Deleted alarms and data are one step Undo takes back; settings aren't.

- Habits: tag an instant with an emoji (💊, 🏋️, ⚖️) and it counts. Selecting a new instant shows
  your recent emoji over its chip (⋯ for any other, and to name it); or type the emoji first in a
  name ("⚖️ 182.4"). An unnamed tagged instant reads as its habit's name.
- Todos take a tag too (typed in the name, or the panel's Habit section). The plan shows the
  emoji hollow; only the ✓ counts.
- A repeat has one emoji: tagging any of its occurrences (or a repeating todo) tags them all, past
  and ahead, and the ones still to come, with nothing to confirm. A new habit takes the repeat's
  name.
- Hold any emoji (on a chip, zoomed out, in the strip, a todo's row, the Zoom dialog) to open its
  habit's page.
- A habit's page: tap a tile to chart it. Frequency (counts against plans) is first; Time of day
  shows a dot for each time it happened, period by period (drift and a second dose show); As a
  todo shows how many were done of those planned (never how late: a ✓ is often only recorded
  late); Snoozes shows snoozes against times it rang; Numbers shows the numbers in names.
- A todo with no length, done, keeps only what happened: its ✓ takes the place of its plan (one
  chip, not two). Its alarms stay where they rang. Done well after its time, a toast offers "It was
  at 9:00a" to put the ✓ there; Open again puts the plan back. A todo with a length keeps its plan
  and its stretches as before.
- A todo done with no time worked (ticked off, or done before it was started) is one instant with
  the todo's own name and its checked box, like its plan, no longer a second "✓ name" chip. A ✓
  that ends a stretch of work reads "✅ Laundry" (it was "✓ Laundry"; old names keep theirs).
- A habit's page: "Show only this on the timeline" has a funnel icon (its ⏷ didn't draw on Android).
- A habit's page folds its zoom setting away under **Visibility** 👁 ›; tap it to open.
- A repeat counted from Done: moving a ✓ moves the next one with it, and the timeline shows the
  ones after the next (as if each is done on time), so you can see whether the dose after next
  lands at night. They aren't in the Todos tab, and have no tools (they're a forecast): selected, one
  has ‹ › and Next due, which goes to the next one, where its tools are.
- A repeating todo's emoji reaches every one it makes: a tagged todo made to repeat, and a repeat
  tagged before it was made a todo (both repaired on open). Its ones past what is stored show
  their ☐ and hollow emoji, and ‹ › walk on into them.
- An unnamed habit's "Name this…" names it right there. Type a space to leave it without a name
  on purpose: it is then just its emoji, and nothing asks for one.
- Tag an instant near a due todo of that habit and a toast offers to make it the todo's Done.
  Done late on a schedule, it offers to move just the next one, or to count from done from now on.
- Done earlier: the ringing card's "Done earlier…" and the Todos panel's Done at put the ✓ at its
  time, 15m, 30m or 1h ago, or a typed time ("8:30a", "40m ago").
- ‹ › on a selected tagged instant (or a repeat's occurrence) walk its habit (its series); keys
  `[` `]`.
- Zoomed out, a tagged instant shows just its emoji where others become Marks: a month reads like
  a habit calendar. It shows its number too ("⚖️ 182.7"), a ☐ on a todo's plan and a 🔔 while an
  alarm is to ring; every occurrence of a repeat collapses the same way, the computed ones too. A
  todo's plan with no emoji becomes a Mark in the todo colour.
- A habit shows by one setting: tagged instants have no visibility of their own, and a tagged
  repeat follows its habit, not its series. Set it from any of its chips' eye or its page's
  "Zoomed out"; until then each shows as it would by itself.
- Close to Now stays in detail: whatever shows by itself keeps its Label within a quarter screen
  ahead of Now and an eighth behind, however far out you zoom (Settings › Advanced › Labels).
- Spans by how they fit: one too short on screen to read says its length in its start's chip
  ("Tea 4:46p ⌛2m") and its bar goes bare; a box longer than 20 screens draws as a line (pick Box
  under its eye to keep it a box).
- A favorite's lane is Auto by default: it shows while where it starts is within 4 screens of Now,
  and always while it runs (a stopwatch, a todo counting, a countdown whose alarm is still to
  ring). Its lane box offers Auto and Any zoom; a range picked before stays.
- Zoomed out, an emoji on its line is a pin: a teardrop whose point the line runs into (turned
  toward it when the emoji slides), with the chips' own border and glow.
- Habits that start spans count how long they last: a gym visit timed with the stopwatch, or a
  todo's time worked. The habit's row says "58m a time · last 40m", and each entry lists its length.
  Its page has a Duration section: this period, the average a period, the average and median
  session, last, longest, shortest, sessions, in all and the trend, with a chart of the time spent
  each period (bars), the average session (dots) and the average a period (a dashed line).
- A stopwatch tagged as a habit drops its "Stopwatch" name: its start reads as the habit ("🏋️
  Gym"), and so does its run's label. A name you typed stays.
- Agenda rows show a tagged instant's emoji (an unnamed one reads as its habit, not "unnamed"),
  search finds them by habit, and an open row's habit tool (after the star) sets or changes the
  tag, as on the timeline.
- Deleting the focused span (a stopwatch's run after Stop) no longer throws the view somewhere
  else: it stays where it is.
- The Agenda's new Habits tab: each habit's last 7 days, how often and when, numbers in its names
  and how its todo is kept, with ＋ to log one now. A habit's page charts it by day, week or month
  against what was planned, with its numbers on a chart of their own, and lists every entry.
- The Zoom dialog's Show picks which habits the timeline shows (it stays until you pick All); while
  it's on, the Zoom button wears their emoji and the Agenda's list says so.
- Names written with an emoji before tags: Review… in the Habits tab (or Settings › Data) lists
  them to tag at once, a leading emoji ticked for you; one undo step.
- Backups carry tags (`data.tags`, `tag` on instants and todos); the import skill describes them.
- Settings › Timeline › "Tools on a dark backing": a selected chip's tools get the same dark box in
  vertical as in horizontal (on by default).

## 0.13.0 — 2026-12-12

**Android app:** web only.

- The Agenda's instant list reads by day: a header for each day stays at the top while you scroll
  ("Yesterday · Fri, Dec 11", "Thu, Dec 3 · 9 days ago"). Rows show the time, the whole name
  (no longer cut to a few letters on a phone) and badges; only rows near now say "3h ago". Now is
  a line between the rows.
- Edit an instant from its Agenda row: a tap opens it, with the same tools as its chip on the
  timeline: its name, Move (the time box NOW's long-press opens: type a new date and time, or
  Move by to go forward or back), favorite, alarms, repeat, note, visibility and delete (Undo in a
  toast), and a button to show it on the timeline.
- Several alarms on an instant in a few taps from its row: On time, −5m, −15m, −30m, −1h (or type
  another) each switch one on or off, and each alarm reads when it rings, with its sound. A row's
  bell says its offsets ("−15m, −1h").
- A todo's box leads its row and is its Done, as on the timeline (long-press it for the Todos
  tab), and ⌛ sets how long it takes.
- A long list no longer jumps away from a row opened tall.
- A filter over the Instants and Favorites tabs: search names and notes, or show only named
  instants, ones with alarms or ones with notes.
- Favorites read as countdowns and count-ups (Ahead and Since).
- A favorite's lane on the timeline is its own choice again: at any zoom, only at some zooms (a
  Christmas countdown zoomed out to a week or more, so it doesn't cross a day's view), or List
  only. Set it from the lane's eye or the favorite's Agenda row. Hiding a favorite's lane no
  longer unfavorites it.
- The arrow keys on a zoom strip's handle move the handle, not the timeline.

## 0.12.1 — 2026-12-12

**Android app:** web only.

- Double-tapping works on an iPhone: on a chip (focus it, then again to rename it), the Now and
  Cursor tags, a span's chip or bar, and a moving or planned lane's chip. iOS Safari sends no
  double-click for taps on the timeline, so two taps close together now count as one
  (Settings › Advanced: "Double-tap: second tap within", touch ms and px).

## 0.12.0 — 2026-12-10

**Android app:** install again (a new notification channel, Chime 2; chimes are now "Chime 1"
and "Chime 2"). The sound channels move to new ids that hold their sound file by name: adding
Chime 2's file renumbered the others, so the app's own tones showed as numbers and each played
the one before it. A sound you picked in Android, a channel you turned off and its vibration
carry over. Chimes now sound on the alarm stream like the tones, at the alarm volume, so a phone
on vibrate still chimes.

Repeats every N minutes or hours, ways to end them, a second chime, and bells that say which
sound they make.

- **Every N minutes or hours**: the repeat picker (the ⟳ tool, the Alarm picker, a todo's
  Repeat) adds **min** and **hours** to days, weeks, months and years; the stepper goes 1, 2, 5,
  10, 15, 20, 30, 45 minutes, then whole hours. **All day** runs around the clock from the first
  one (every 20 minutes from 2:03p, across midnight and clock changes); or set **Hours**, say
  9:00a–9:00p, and pick the days with the presets or the day letters. Monthly and yearly don't
  go with minutes.
- The repeat picker has three modes: **Once**, **Calendar** (daily, weekdays, weekends, chosen
  days, monthly, yearly, and Every 2 weeks, months or years) and **Interval** (every N minutes,
  hours or days; minutes and hours run All day or **Between** two times, **Only on** the days
  you tick). **Every** can be turned off again.
- **Once | Calendar | Interval, Once picked by default**: the ⟳ tool on something that doesn't
  repeat shows **Once** too, picked. A todo's panel shows the picker right under its Repeat
  line, with no **Edit** to open it first.
- **Ends**, for every repeat, tick any together: **Occurrences** (how many), **Duration** ("4h",
  "3d", "2w") and **Until** a date, with a time if you like; whichever comes first ends it, none
  ticked never ends. The picker says when the last one is and how many times it rings ("Last
  one 4:03p · 17 times"). Occurrences and Duration are counted again when you change the repeat.
- Type them in the Todos box: "stretch every 2 hours 9a-9p", "packing every 20 min for 4h",
  "drink water every 30 min until 6p", "hourly", "10 times". With no time, every N minutes or
  hours starts now. Said aloud too: "check the roast every twenty minutes for two hours".
- In the Alarm picker, a minutes or hours repeat with the time box empty starts now: the first
  one is now plus the interval. Recent alarms remember Occurrences and Duration, not a clock time.
- Repeats under an hour apart start as a **chime** (one sound, nothing to answer) unless you
  pick a tone; Settings › Alarms › Sounds says which chime ("Repeats under an hour apart").
  Hourly and slower keep your default tone.
- A second chime, **Clock strike**: one warm, ringing note, like a grandfather clock's hour gong,
  to mark time passing. Glass is Chime 1.
- **Bells**: an alarm that rings until answered is the ringing bell (with waves); a chime is a
  bell with a music note. Everywhere: on the timeline, in the sound lists, the Agenda, the
  control bar and the ringing card.
- **Visibility follows how often a repeat comes**: a series keeps its Labels out to about three
  of its occurrences on screen and its Marks out to about 300. Every 20 minutes: Labels up to an
  hour, Marks up to 3 days; daily: 3 days and a year (it was 10 years); yearly: a year and a
  century. A repeat's own setting (the Groups tab) still wins.
- **A repeat takes effect on the past too**: repeat an instant from 3 hours ago every 20
  minutes and the 20-minute marks since it fill in, up to now, as history (no alarms: they would
  have rung unheard). Changing the repeat while picking it (15 min, then 20) leaves only the last
  one's; filled-in ones you named, noted or otherwise touched stay. A repeating todo doesn't
  fill in its past.
- **A repeating todo's next one: from Due or from Done** (its panel, under Repeat: Next from
  Due | Done). From Due, as before, the next comes on its day whether or not you did the last
  (taking the bins out every Tuesday). From Done, the next comes one repeat after you finish the
  last, or tap Won't do (replace the air filter every 3 months: done a week late, the next is 3
  months from then), and only one is open at a time.
- **A todo's Repeat in its panel** is the same picker as a chip's ⟳, in the todo's purple, its
  choices as separate buttons like Duration's (Once, Calendar, Interval).
- **Moving a repeat's occurrence**: a ⟳ toggle leads the move tools. Lit, the later ones move
  with it, live, and land as the repeat's new time from there on; off, only this one moves (and
  offers Apply to all future, as before). An interval repeat (every N minutes, hours or days)
  starts lit; a calendar one (daily, weekly, monthly, yearly) starts off.
- **Shorter tool rows**: a chip's bell sets its first alarm; another is added from a bell's tools,
  a bell with a plus. A todo chip's Not a todo is gone from its tools (it is in the todo's panel);
  Settings › Advanced › Todos brings it back.
- Minutes and hours repeats keep the next 2 days (at most 96) ahead; the Android app gets the
  next 12 of each, so with the app closed for long they go quiet until it runs again.
- **Notes on instants** (#36): a page just past a selected or focused chip's end adds free text:
  details, what you did last time, links (http and https links can be tapped). A chip with a
  note ends in a page; an unnamed one shows the note's first words in its name's place ("*Pasta
  water salted…*"). Selected or focused (focused alone too, with no tools), the chip, its tools and its note are one card,
  one frame and one width with the chip its header: the
  tools stay right under the chip, the note under them (a few lines, 10 focused, cut where the
  timeline ends; it slides down as it opens), drawn over the chips below. Folded away, the card
  goes but its tools stay exactly where they were;
  a bell at its end sits inside the frame; on a phone the card keeps to the screen, a long
  name gives way so the page stays on screen, a selected chip short of room puts its time and how far
  from Now on a second line, and then folded bells read as a count ("2🔔"); in vertical, bells after the instant fold in under the
  chip (where later is), not beside it; a todo's many tools
  draw closer to stay on one line.
  "Apply to all future" sits under a selected occurrence's chip and tools. The page on the chip, with a chevron while selected or focused, folds the note away and back;
  on a plain chip one tap on it selects the chip with its note shown.
  Tap the note to edit it right there, in a lit field: Enter starts a new line, ✓ or a tap
  elsewhere saves (Ctrl+Enter too), Escape leaves it as it was (Undo takes a saved change back), and the trash (or emptying
  it) removes it. Notes show
  on Agenda rows too (a span's row shows its start's) and are kept in backups.
- **A span's reading as % left** (#27): a selected span's eye has **Read as** Length or **% left**
  ("62% left", with more decimals as you zoom in), for long spans such as a lifetime. Kept in
  backups.
- A selected span's ends in view have half stars where its bar meets their lines, as a box's
  do; its arrows show only for an end off screen, at the screen's edge, so none sits over a
  selected chip.
- **Relative to Now** (#50): the zone pill's "Timeline reads" can be Relative to Now. The ticks
  are offsets from Now ("+30m", "−2h", "+3d", "+6mo"; from a day on, calendar days, months and
  years), the Now and Cursor tags show the offset first and the clock under it, and the second
  labels show the clock beside the offsets. Everything else (today, typed times, repeats, the
  sun) keeps the zone it read before; ⇄ swaps the two.
- Fixed: a repeat ended by deleting its occurrences (an interval repeat ends at a moment) stayed
  in the Alarms tab until the end of the day, with nothing to go to and a switch that still
  turned. Ended repeats now leave the list at once, and one deleted from its first occurrence is
  removed altogether.
- **Done stops what rings for it**: finishing a todo (or Won't do, or deleting it), in the app or
  ticked on the Todos widget (app closed too), stops its ringing alarm and takes down its notifications, chimes included. A
  widget tick also keeps its other alarms from ringing until the app catches up. In a browser,
  answering an alarm in the app now closes its notification as well.
- The Alarm picker's time box opens a phone's number pad ("730", "1730"; AM/PM and
  Sunrise/Sunset are buttons beside it).
- **Control bar**: on a phone, Stopwatch, Timer, Alarm, Todo and Zoom show an icon over their
  label. Timer's icon is an hourglass, and Alarm's the ringing bell. A long-press on Alarm opens
  the Agenda's Alarms tab (a tap still opens the picker).
- **TC Preview**: Settings has **Refresh** beside Change preview. It loads the PR's latest deploy
  now, rather than at the next hourly check.
- Backups: a minutes repeat is `{ "kind": "minutes", "every": N }`, with `"end"` and `"days"`
  for hours in the day, and a series may end at a moment (`untilTs`). Older versions leave
  minutes repeats out when they import such a file. The import skill documents both.

## 0.11.0 — 2026-12-03

**Android app:** web only.

Undo and redo, and one Zoom button.

- **Undo** and **Redo** sit side by side in the control bar as curved arrows (left of Previous;
  in vertical, side by side at the left, under Zoom). They take back, or do again, the last change to your
  instants, spans, todos and alarms: dropping, naming, deleting, moving, favoriting, hiding,
  a span's length or look, an alarm added, dragged, given a sound or cancelled, a repeat set or
  changed, a todo added, scheduled, started, paused, done, made from an instant or made a plain
  instant again, groups, the stopwatch, a repeat's zone, a sunrise or sunset taken back to
  computed (↶), and the rest. Up to 100 steps back. One tap is one step,
  however much it made (a Timer's start, end, span and alarm), and dragging a bell or a
  Visibility handle is one step too. Their names say what they would undo ("Undo Rename").
- Keys: **Ctrl+Z** (or **U**) undoes; **Ctrl+Shift+Z**, **Ctrl+Y** (or **Shift+U**) redo.
- After an undo, a note at the bottom says what was undone ("Undone: Delete instant"), with a
  button to redo it (and the other way round).
- Dismissing or snoozing an alarm is not undone, and an alarm that has rung never rings again
  because of an undo. Where you are looking (pan, zoom, focus) is not part of it either. The
  history lasts until the page reloads; importing a backup clears it.
- **Zoom** replaces Zoom out and Zoom in: one magnifier button that opens a slider of how much
  time is on screen, from a minute to a century. Slide it and the timeline zooms as you go; tap a
  length (1h, 1d, 1w…) or use the arrow keys to ease to it. Pinch, the wheel and I / O still zoom,
  and the slider follows them.
- **Fixed: a bell's offset box closed as soon as it opened on a phone** when the bell stood
  apart from its chip: the keyboard shrank the screen, the bell folded into its chip, and the
  box went with it. It stays open now.
- **Fixed: a repeating todo's length typed on the timeline** (its chip's ⌛, or its plan's chip)
  changed only that day's. It sets the later ones too now, as the Todos panel does; untick
  **⟳ Later ones too** there to change one alone.
- **A todo's panel has a Repeat section** under Duration: a line that says how it repeats
  ("Daily at 7:00a", or "Doesn't repeat"), and **Edit** opens the repeat picker under it (with
  Pause and End series). It was a button among Not a todo and Won't do.
- **Primary (Settings › Places and zones) no longer replays the side panel opening:** the Agenda
  drawer and Settings stay where they are, scrolled where they were, while the times change.
- **A todo's plan, focused, no longer draws over its chip:** its bar goes under the focused chip
  and its tools. The bar is as thick as a span box's in both orientations and stops short of its
  ends, as a span box's does.
- **The page no longer pinch-zooms** (the control bar, the Agenda, the whole app in the iPhone
  home-screen app): only the timeline zooms, by its own pinch. Double-tap zoom is off too.
- **Fixed: the Zoom slider's popup had a scrollbar on desktop** (it came out 2px too short). The
  other control-bar menus had the same 2px cut.
- **Typing a time or an offset, ± and AM/PM (and a zone) keep the keyboard up**: before, a tap
  on them took the focus from the field and a phone's keyboard closed.
- A bell's offset box starts on **−** (before), the usual kind, for an alarm at its instant;
  tap it for + (after).

## 0.10.3 — 2026-12-03

**Android app:** web only.

- Naming an instant no longer swaps its chip for a bare text box with the time underneath: the
  chip looks as it does selected or focused (its time, its glow, its tools), and only its name is
  editable, with a caret in it.
- A repeating todo shows once in the Todos tab (and the Android list widget): the one in Now, else
  the next to come, not one row per day for two weeks ahead.
- A repeating todo's Duration (in its Todos panel) sets the later ones too, and the ones its
  series makes from now on; untick **⟳ Later ones too** to change only this one. Typed on its chip
  (⌛), it sets this one and offers **Apply to all future**, which now carries the length as well.
- A scheduled todo's panel in the Todos tab has a **⟳ Repeat** button (it reads "Daily" etc. once
  it repeats): the same picker as a chip's ⟳ tool, with Pause and End series.
- Repeats can now be **Monthly** (on that day of the month; the 31st falls on a shorter month's
  last day), **Yearly** (on that date), and **every N days, weeks, months or years**: every 2
  weeks for alternating weeks, on the days you tick. They take their day from the instant you
  repeat (or, in the Alarm picker, from when it first rings, or a **First** date you pick), and a
  cadence changed on one occurrence keeps that occurrence. Typed todos read them too: "pay rent
  9a monthly", "bins 7p every other week", "biweekly", "every 3 months", "yearly", "annually".

## 0.10.2 — 2026-12-02

**Android app:** web only.

World clock, continued (#9).

- **Settings › Places and zones, simpler.** Each place has a **Primary** button that picks the
  zone the timeline reads in (no more drop-down), and Settings stays open when you use it. The
  Sky section comes first; both sections keep their long explanations behind a **(?)** (hover
  or tap).
- **Fixed: deleting the place the timeline reads in.** The timeline goes back to your phone's
  zone (and second labels that would then repeat it go too); before, it kept reading in the
  deleted place's zone.
- **The zone the timeline reads in is the app's current zone.** "Today", **Wherever I am**
  repeats, sunrise and sunset, and typed times all go by it. Swap to New York and a 7:00
  Wherever-I-am alarm rings at 7:00 New York time; repeats fixed to a zone don't move. The
  phone's zone sets it only on first open and when the phone changes zone. Moving lets go of a
  zone you picked: the timeline reads in the new zone and the one it read in goes beside it.
- **Pick the zone the timeline reads in.** It is the phone's by default and follows the phone.
  The zone pill is always at the top now ("LA" alone with no second labels). Its **⇄** swaps the
  timeline's zone and the second labels' zone. Tap the names for a menu: **Timeline reads** (the
  phone's zone or a place), **Second labels** (a place, Relative to Now, None) and Places….
  Ticks, chips, the cursor, typed times and the Agenda all read in the picked zone.
- **Second labels match the ticks.** At day zoom they say that zone's date ("Fri Dec 4"), not
  an hour, and at month zoom its month. They show even when they say the same as the primary,
  so the column has no gaps. A date too wide to sit beside its label goes under it. In
  horizontal, the pill sits above both label rows.
- **One place for a location.** Settings › Places and zones lists your phone's zone first, even
  before it is a saved place. Each row's pin sets where that place is (zip, city, coordinates
  or your position). The sky and sunrise and sunset take the location of your zone's place, so
  adding Los Angeles by zip sets the sun too. Settings › Sky shows that location and links to
  it. The place list is tidier: a short-name pill, the name with its zone, offset and
  coordinates, then the pin and the trash.
- **The sun follows the zone the timeline reads in.** Switch to New York and you get New York's
  sunrise and sunset, from its place, or from its city if you haven't saved one.
- **Sunrise and sunset chips say whose sun they are:** "Sunset 4:43p (LA)". Sunsets of
  more than one place can be on the timeline at once: one you tapped or set an alarm on before
  switching zones, or a sun repeat made somewhere else. Each keeps the place it was for. A
  repeat at sunrise or sunset finds its day on its own zone's clock. Before, it read the date on
  the phone's clock, which happened to give the right day but no longer had to. A computed
  sunset left over from a place you've since switched from can no longer be saved with the new
  place's coordinates.
- **Type a time in another zone.** The time entry (G, the NOW button's long-press, a moving
  chip's clock) has a row of zones at its bottom when there is more than one: the timeline's first and picked,
  then the second labels' and your places'. Pick NY and type 7 PM: the date is New York's and a
  line under it says where that lands here ("= 4:00p LA").
- **The Now tag's menu matches the Cursor tag's**, both in the cursor's colour (their tools move
  the cursor): Type a time… and Offset from Now…. Save as favorite is gone from both menus (never
  used). A double-tap on the Now tag still goes to Now. Their icons sit beside their words again
  (they had dropped above them).
- **A new icon for offsets**, a bar with an arrow away from it (↦): a distance from something,
  before or after it. Not the hourglass, which is a length. It marks typing when a bell rings,
  the cursor's Offset from Now and how far a move goes.
- **Alarms can ring after their instant.** Drag a bell later than its chip, or type its offset
  with + (after) or − (before). In the Alarm picker's Rings row, type "+10" for an alarm 10
  minutes after the time ("+10m" chip); warnings stay "−15m". A notification for one says
  "Rice, 10m ago".
- **The Now tag says whose Now it is** while a second zone's labels show: "NOW (LA)". Not with
  one zone or with Relative labels.
- **Pin a computed instant to keep it.** A computed sunrise or sunset (or a repeat's far
  occurrence) has a **📌** in its tools: it stays, saved and listed, as any change would make it.
- **A saved sunrise or sunset can go back to computed.** One you pinned or changed (an alarm, a
  name, a favorite, hidden) has a red **↶** in its tools. It forgets the changes and the computed one
  shows again in its place; another place's sun just goes. If alarms still to ring or spans to
  it would go too, it asks first.
- **Delete tools on chips are plain red icons**, like everywhere else, no longer in a glowing box.
- **The cursor's second time rounds as its own clock does**: the same moment, to the same step
  (it read the minute down while the cursor's clock read the nearest 5 minutes). And the cursor
  says more at each zoom: a step shows once it spans 2 pixels, not 4.
- **A zone with no place uses its city.** Its sunrise and sunset come from the city the zone is
  named for, offline, so they show at once. Arriving there, the "where are you?" box says
  "Using Chicago for now". Closing it keeps that.
- **Several places in one zone** (Seattle and Los Angeles). The one you used last is in use,
  else the one you added last; a row's **Use** picks another. Arriving in that zone, the box
  asks which place you're in, with that one picked if you just close it. Adding a place no
  longer replaces another place in the same zone.

## 0.10.1 — 2026-12-02

**Android app:** install again. Alarms of repeats set to **Wherever I am** move to the same
clock time when the phone changes time zone, even with the app closed. Everything else is web
only.

World clock, part 1 (#9, docs/prd_world_clock.md).

- **Repeats keep the time zone they were made in.** A 7:00 wake-up made in Los Angeles rings at
  7:00 Los Angeles time (10:00 in New York). Repeats you already have are given the phone's zone
  now, the first time this version opens, so open it once before you travel. A repeat can instead
  follow you: its **Time in** row (the ⟳ tool, the Alarm picker) has **Wherever I am** (7:00 on
  the phone's clock wherever it is) and a choice for each zone. The Alarms tab says when a repeat
  is on another zone's clock ("7:00a LA").
- **The app follows the phone's time zone.** When Android changes it on arrival, the timeline
  reads in the new zone, and the zone you left becomes the **second labels**. Without a reload,
  every label, chip and list reads in the new zone. Before, labels could mix the two zones until
  a reload.
- **Second labels:** another zone's time beside each tick label, on the same ticks, in a dimmer
  lavender. In vertical it is the column left of the times; in horizontal, the row above them.
  A zone a half hour off reads "9:30PM". Where that zone's day begins, its label says the day
  ("Sat"). Or **Relative to Now**: each tick's distance to Now ("+2h 47m").
- The **Now and Cursor tags** add the second zone's time ("4:50p LA", "2:00a Sun NY"). Turn this
  off in Settings › Places and zones.
- **The zone pill** (`LA ⇄ NY`, at the top of the label column; far left in horizontal) heads the
  two columns. A tap picks the second labels: a place, Relative to Now, or none.
- **Places:** Settings › Places and zones lists them: each has a short name for labels, its zone
  and its location. Add one by zip or city (its zone comes with it). Your sky location becomes
  the place for your zone. Arriving in a zone with no place, a small box asks where you are, for
  the sky and sunrise and sunset. **Later** leaves the sun off there rather than showing the old
  place's sunsets.

## 0.10.0 — 2026-12-01

**Android app:** web only.

Spans are drawn as boxes (docs/prd_spans.md, phase 1).

- A span between two instants is now a box: a soft wash from the axis to its bar, between its two
  ends' lines. Whatever happened during it sits inside, and a span inside another (a stopwatch's
  laps inside the whole run) sits inside its box. Spans that overlap are offset, never split.
- The bar is thicker, with half a four-pointed star at each end. Where two spans meet, the two
  halves make a whole star with the instant's line through it.
- An instant you didn't name at the start of a named span says the span's name, in italics:
  "Turkey reheat", or "Stopwatch, Lap 1" where several spans start. Tap **name…** to name it
  yourself. An unnamed end still shows its time. The span's label then shows only its length,
  so the name isn't said twice. A box's end chips take the span's colour.
- In vertical, a box's end instants' lines stop at its bar instead of running to the screen's
  edge (the outermost bar, for an instant that bounds several).
- When a span's start is off screen, its label says the name again: the span's own, or for a span
  with no name of its own, its start's (in italics).
- Elsewhere (the Agenda, the Alarms tab, the Cursor tag, alarms) those instants read "start of
  Turkey reheat" and "end of Turkey reheat" instead of a bare time.
- A todo's plan (its length) is a box too: dashed and hatched in the todo colour, so the time you
  actually worked, a solid box, sits beside it, inside the plan where they overlap.
- A selected span's eye opens how it shows: **Draw as** Box or Line (the old look), and Hide span.
  Spans to Now stay lines.
- In horizontal, a span that holds others now sits further from the chips, so its box holds
  theirs (it used to sit nearer).
- Moving an instant: a lane in the cursor colour runs from where it was to where it is going,
  saying how far ("+20m"). Double-tap its chip to type how far to move it.
- Move a span (the arrows in a selected span's tools): both ends move together, and so does
  everything chained to them through other spans (a stopwatch's laps move as one), so no length
  changes. Not when the chain holds a sunrise, sunset, clock change or season. While it moves, the
  span turns the cursor colour and its tools give way to one bar: its clock types the span's
  length (the move goes on, its end at the new distance), ✓ and ✗ (Enter and Esc too); how far it
  has moved is typed on the move lane's chip ("+20m"). Its start chip just rides along like the
  rest; a clock right of its start's and end's chips types when it starts (the span goes there)
  or ends (its length).
- Lengths have an hourglass icon everywhere (a span's or todo's length, how long before a bell
  rings, how far a move goes, "⌛ 15m" on a todo); the clock is for a time of day, and the
  Stopwatch button now shows a stopwatch.
- Typing how far to move an instant (double-tap the lane's "+20m") moves the cursor there and
  keeps moving too; ✓ or Enter lands it.
- A selected span turns the selection blue, and so do its two ends' chips and lines. A focused
  span keeps its green, in a brighter shade, its ends too.
- Tapping an instant takes the selection off a selected span, so the span's tools go. Spans that
  only start or end at the selected instant turn blue but keep their plain label: they no longer
  each show a full set of tools.
- Tools no longer take room in vertical: a span's chip stays at its spot instead of stepping
  aside for the selected instant's tools (or making room for its own); tools draw over what is
  under them, as the instants' do.
- A span with no name whose unnamed start is off screen says where it started ("from 8:15p").
- A selected chip no longer has the faint box before its name for making it a todo: a bell's
  box tool (or the Alarm button's Todo switch) does that.
- Horizontal: the Now and Cursor tags sit higher, clear of the minor ticks and their labels; their
  arrowheads stay on the axis, the tag's line running between.
- Horizontal: a live lane (a favorite's count, a timer) no longer pushes the whole timeline down,
  leaving a gap under it: the first one fits above the Now and Cursor tags, and only each lane
  past that makes room for itself. The Cursor tag arcing over Now may pass over the top lane.
- Vertical: a moving chip's Moving badge and its ⏱ ✓ ✗ now sit in one row from the chip's left
  edge; with a wide chip, ✗ (cancel) used to end up off the screen.
- A todo's length can be set from the timeline: ⏱ in its selected chip's tools, or a double-tap
  on its plan's length ("15m"), opens the length box (0 clears it).
- Every implied lane (between the two selected instants, to the cursor, to Now) shows its pin
  (save it) on its chip without a tap first, ringed like a stopwatch's stop, on the chip's
  inside (facing the axis): the right end of a lane to the cursor or Now, the start of the lane
  between the selected instants. The chip keeps its height.
- Move is in a selected instant's tools; it used to wait until the instant was focused (a
  double-tap). The view glides to the instant first, the instant staying where it is on the
  timeline, and the move starts as it arrives. No tool waits for focus now. A
  double-tap on the cursor lane's chip types how far from the selected instant the cursor goes.
- A chip with a box open (typing a time or a length) draws over a focused todo's plan bar.
- Moving a todo takes its plan with it.
- A span's length box (double-tap its length, or its clock tool) opened off the screen's edge in
  vertical; it is nudged back on screen, as the chip's other boxes are.
- Backups keep a span's look (`look: "line"`); the import skill says so.

## 0.9.12 — 2026-11-26

**Android app:** web only.

- A todo's warning (an alarm before its time): typing in its card's Snooze box a time or a
  length that reaches the todo's time now moves the todo there, as the card at its time does.
  It used to add a snooze after the todo, leaving the todo where it was. Typed to land before the
  todo's time it is still a reminder.
- The Snooze box takes a time on every card ("4p", "15:30", "tomorrow"), as its hint says; a
  warning's and a plain alarm's box took only lengths, and "9:45" there meant 9 minutes 45
  seconds. "15:30" now reads "Snooze until", not "Snooze for".

## 0.9.11 — 2026-11-26

**Android app:** web only.

- A todo's plan (the dashed bar of a todo with a length) says only its length: "15m", never the
  todo's name again (the todo's chip names it).
- Close to its todo, the length becomes part of the todo's chip: "Sprouts prep 8:45p ⏱15m", and
  the plan draws its bar alone. In vertical this is always so; in horizontal once the plan is
  shorter on screen than Settings › Advanced › Todos "A todo’s plan folds…" (56px).
- A plan follows its todo's chip: while that chip is a Mark (zoomed out or crowded) the plan
  isn't drawn, so no dashed bar floats among other chips with nothing naming it.
- A focused todo's plan bar draws over the other chips (only focused, not selected).
- In vertical, a plan's own chip (its todo off screen) stays on its span, as span label boxes do;
  several plans close together no longer push each other half an hour or more off their times.
- In vertical, a crowded span label box (its length alone) stays at its span's middle instead of
  the end nearest Now.

## 0.9.10 — 2026-11-26

**Android app:** web only.

- Snooze on a todo's alarm notification (Android) moves the todo, as Snooze on its card in the
  app does, instead of adding another bell to it. So does an unanswered todo alarm when Settings ›
  Alarms says to snooze those. A warning before a todo's time still snoozes as a reminder.
- For other AI assistants: [docs/skills/timeline-clock-import.md](docs/skills/timeline-clock-import.md)
  is a skill in one Markdown file that explains how to write a file this app imports (Settings ›
  Data › Import…): moments, spans, alarms, countdowns, repeating alarms, todos and groups. Hand it
  to a chat and ask it to plan something into Timeline Clock.

## 0.9.9 — 2026-11-26

**Android app: install again** (the export fix is native).

- Android app: exporting a backup works again with a lot of data. The app closed as soon as the
  "Save to…" picker opened and left an empty file there: the backup (twice) was more than
  Android lets an app keep while another screen is in front (about 1 MB). The backup now waits in
  a file of the app's while you pick where it goes, and is written there even if Android restarted
  the app meanwhile.

## 0.9.8 — 2026-11-26

**Android app:** web only.

Zoomed out after a lot of timers and todos, the timeline reads again:

- A chip always sits on its own line. Chips that collide still slide aside a little, but only
  while their line runs into them; past that, the less important one becomes a **Mark** (the
  short line from the axis) instead of being pushed far away or swallowed by a "+N". Unnamed
  instants (a timer's start, a quick drop) and a todo's ▶, ⏸ and ✓ give way first, then the
  one further from Now. Tap a Mark to select it; zoom in and its chip comes back. There are no
  "+N" chips any more.
- A span's chip always sits on its span (inside it, or covering a short one). Where span chips
  crowd, one shows just its length ("13:00"), then only its bar; there are no "N spans" chips
  any more. Tap a span's bar to select it. Longer spans get their chips first. In vertical, a
  span's label box hugs its bar the same way, shrinking to its length beside wide chips.
- Settings › Advanced: chips slide at most 40px (was 80) and keep their line 12px inside
  ("A sliding chip keeps its line this far inside it").

## 0.9.7 — 2026-11-26

**Android app:** web only.

- A bell dragged off its instant (a warning or a snooze) has a 📌 in its tools: it becomes an
  instant of its own where it rings, with the alarm (and its sound), in the same group, selected
  with its name box open. The old instant keeps its other alarms. Past (hollow) bells pin too,
  their alarm moving over as history.
- Bells tell an alarm from a notification: an alarm (a tone that rings until answered) is a bell
  with ringing waves, a chime (one sound, once) a plain bell; hollow ones likewise.
- The Todos Add box drops instructions said or typed before a todo: "set an alarm to take out
  the trash at 7pm" is "take out the trash" at 7pm ("timer for", "add a todo to", "set a
  reminder about", "Reminder:"…). With nothing else said, it is named after them ("Alarm").

## 0.9.6 — 2026-11-25

**Android app:** web only.

- Todos widget: tapping a todo's name opens the app on the timeline at it when it has a time
  there (scheduled, worked on or done); an unscheduled one still opens its row in the Todos tab.

## 0.9.5 — 2026-11-25

**Android app: install again** (the widgets and TC Preview).

- **"sun" next to a time is Sunday**: "vet sun 9a" (or "sun at 9", "9a sun") is Sunday at 9:00a.
  Short day names ("fri", "wed", "sat") count the same way. Without a time beside them they
  stay words, so "enjoy the sun" is still a todo named that.
- **Android: the Todos widget moves a todo to Now when its time comes**, and moves on at
  midnight. Before, it waited for the next half-hourly update. It also redraws when the clock
  or the time zone changes.
- **Android: the widgets' dialogs follow the system theme** (Add todos, Widget settings): light
  by day, dark at night. They were always dark.
- **TC Preview: "Can't reach the site" retries the preview**. If the first load failed (no
  network yet), its retry went to the live site, which opened in Chrome instead of the app.

## 0.9.4 — 2026-11-25

**Android app: web only** (nothing to install).

- **The cursor names the month or year it is in**: zoomed out to months or years its date line
  read the nearest one, so a cursor in September 2027 said "2028". It now says "2027" (and
  "Nov 2026" anywhere in November).

## 0.9.3 — 2026-11-25

**Android app: install again** (for the widgets).

- **The cursor's hours read "4:00p"**, not "4p", when zoomed out to hours.
- **Days are counted from today**: zoomed out to days or more, the cursor's offset reads
  "Today +3d" (not "Now +3d"), and on today itself just "Today".
- **Quick add always asks first**: text from the Android quick-add box is shown for approval
  ("1 todo", **Add 1 todo**) even when it is a single todo, whether the app was closed or
  already open.
- **Android: the Add todo widget comes 1×1** (just a ＋); stretched wider it reads "＋ Add todo".
- **Android: the Todos widget** has a rule between its header and its list (which scrolls).

## 0.9.2 — 2026-11-25

**Android app: web only** (nothing to install).

- **A pasted or dictated list** says just "3 todos" over its rows, and its Add and Cancel sit at
  the left.

## 0.9.1 — 2026-11-25

**Android app: web only** (nothing to install).

- **The cursor says no more than the zoom can tell**: its time and its offsets ("Now …", from the
  selected instant) round to the finest step that spans a few pixels (Settings › Advanced,
  "The cursor shows seconds, minutes, hours… once one spans", 4 px): 1s, 5s, 15s, 1m, 5m, 15m,
  1h, then days, months and years. Zoomed out, "3:41:27p · Now -01:05:30" reads "3:40p · Now
  -1h 5m", then "4p · Now -1h"; past hours the clock goes (the date line says the day), then
  the date reads "Nov 2026" and "2026".
- **Days are counted as people count them**: once hours aren't told apart, offsets count
  midnights from one end to the other, so Monday 10p to Thursday's first minutes reads "+3d", not
  "+2d 2h"; months and years are calendar months ("+2y 5mo", "+3mo", "+12y"). Too close to tell
  reads "≈ Now"; exactly on it, "at Now". An instant the cursor is about to land on keeps its exact
  time.

## 0.9.0 — 2026-11-25

**Android app: install again** (for the new widgets; the rest is web).

- **Paste a list of todos**: paste text or a Markdown checklist into the Todos tab's Add box and
  it shows each todo it read (its time, length or repeat) before adding: untick one to leave it
  out, edit one's text, then **Add N todos**. `- [x]` items come in done; a heading that names
  a day ("## Tomorrow", "Friday:") dates the items under it; other headings are skipped, and
  nested items are added as todos of their own for now.
- **Dictate several todos**: speech from the keyboard's mic is read as said, all on the device:
  "buy milk tomorrow at three pm then call mom for twenty minutes and laundry tonight" is three
  todos. It splits at "then", "also", "after that", and at "and" or a comma before a verb ("salt
  and pepper" stays one); it reads number words, "half past four", "noon", "in 20 minutes",
  "this evening", "tomorrow morning", weekdays, dates and "every morning", and drops "um" and
  "remind me to".
- **Android: Add todo widget**: a tap opens a box over the home screen (type, or tap the
  keyboard's mic); Add opens the app with what it read, ready to add.
- **Android: Todos widget**: your todos on the home screen, filtered per widget by status (Now,
  Scheduled, Unscheduled, Done today) and how far ahead (Today, 3 or 7 days, All). Tick a box to
  mark a todo done (recorded at that time when the app next opens); tap a row to open it; ＋ adds.

## 0.8.2 — 2026-11-25

**Android app: web only** (nothing to install).

- **Time worked, without saying when**: a todo's panel (its row's stopwatch button, done or not,
  with stretches or none) has **Time worked**: +5m, +15m, +30m, +1h or "Worked [25m]" add time
  you spent on it that isn't on the timeline. It counts in how long it took ("40m · planned
  30m"); "⏱ 25m not on the timeline" shows it, × clears it.
- **…and put it on the timeline later**: **Ending at cursor** (its range under it, "5:18a –
  5:43a") or a typed start ("2p", the latest before now; "until 3p" to say where it ended), or
  the clock button's time and date, turn it into a stretch: a ▶ and a ⏸ instant and the span
  between them, shown on the timeline.

## 0.8.1 — 2026-11-22

**Android app: install again** (only for its offline page, below; the rest is web).

- **No false "Can't reach the site"** (Android app): the app's first load at startup could fail
  offline even with a copy saved, which Retry then opened. The page now retries once by itself
  at once, and says it can't reach the site only when that fails too (a retry within 15
  seconds that brings it back), so it never loops.

- **A done todo's panel shows when it was done**: "✓ Done 3:42p" after its stretches (listed
  oldest first now), or alone when it has none; a tap goes to it on the timeline.
- **A snooze shows where it lands**: snoozing from a ringing card (an alarm, or a todo's Snooze 5m
  or box) zooms out, if need be, until the new ring time and Now both show.
- **Done ahead of time travels to Now**: ✓ on a todo still ahead and not started sends its chip
  along the timeline to Now (it winds up, then swooshes onto the Now line) before it pops there.
- **A favorite's lane chip** has its two buttons apart: the lap (or a todo's ⏸) left of the time,
  the stop (or ✓) at the right end ("★ Rice on 📍 12:03 ■").
- **A selected chip's tools draw over the chips under them** instead of pushing them aside.
- **The Snooze row is one control** on a ringing card, one box that reads as one sentence:
  "[Snooze 5m] or 20m, 4p… [→ 11:30p]". Snooze 5m is one key inside it with where it lands under
  it; type a length or a time after it ("until" shows before a time), and a matching key at the
  end says where it lands.
- **Opening offline, more reliably** (in the Android app and as an installed web app): the app
  opens without the internet from a copy its service worker saves. If saving that copy failed
  once (the network dropped, or the app went to the background mid-download), the worker was
  gone, and an app that is resumed rather than reloaded never tried again, so it showed "Can't
  reach the site" offline. Now each update check (coming back to the app, and every hour)
  registers it again when it is missing, and the app asks the browser to keep its storage.
  Settings says under the version whether this copy opens offline; the diagnostics log says so
  too.

- **Long names in the Todos tab** wrap (up to three lines) instead of being cut off. A name too
  long to sit beside its buttons takes the whole row and the buttons go on a line under it, so on
  a phone it never squeezes into a narrow column; short ones stay on one line.
- **Renaming a todo**: the name box fills the row and grows taller as the name wraps, instead of
  a one-line field running off the side.
- **A focused instant shows its whole name**: a long one wraps into a taller chip (up to six
  lines) instead of ending in "…"; the chips around it, and its tools, keep clear of it.
  Renaming an instant's chip wraps the same way. Under its time it shows how far it is from Now
  ("20m ago", "in 1h 5m").
- **One button for a todo's time and the rest**: a Todos row's **Schedule** (or **Move**) and its
  **⋯** are now one stopwatch button. Its panel has Schedule (or Move) on top, titled as Duration is: the quick times on
  one line (each with its time under it) and, under them, the time entry's button and a box that says what it does, like the
  ringing card's snooze box ("Schedule [3p]", reading "at"/"in" as you type, its submit where it
  lands). Then the duration: lengths on one line and a "Takes [25m]" box. Then its stretches, and
  Unschedule, with Won't do and the trash (in a red box) at the right. While it is open, a ✎ Rename
  unfolds beside the green ▶, a vertical line widening to the left into the button. Open, one purple border runs round the row and its options,
  and the row takes a slight purple tint.

## 0.8.0 — 2026-11-22

**Android app: install again** (the vibration fix below is native; the rest is web. A todo's
notification still offers Dismiss / Snooze: Dismiss there leaves it waiting, and Start / Done
there is Phase 1b).

- **Todos** (docs/prd_todos.md, Phase 1). A todo is a thing to do: a name, maybe a time and how
  long it takes. A new **Todos** tab (after Favorites) has an Add box that reads "book appt",
  "laundry 4p 20m" or "feed cats 7a daily", and lists what rang and isn't done (Now), today's,
  upcoming, unscheduled (drag to reorder; **Schedule**: In 15m, In 1h, Tonight, Tomorrow, a typed
  time or the time entry) and the last day's done, with how long each took ("31m · planned 20m").
  A row's box is its Done (a checked one opens it again); a tap on an unscheduled row opens
  Schedule (the drawer stays). Its ⋯ sets a **Duration** from one row ("—" for none, 5m, 15m,
  30m, 1h) or typed; a duration shows as a stopwatch and its length. **N** adds one from anywhere without
  moving anything else, and the new **Todo** button (left of ＋; under Alarm in vertical) goes to
  the tab.
- **When a todo rings**: **▶ Start** (green, first) or **✓ Done** (already did it). Started, it
  counts on the timeline from its time until you tap the lane's **✓** (the stop, on a todo), which
  saves the time it took. **Snooze 5m** moves the todo itself 5 minutes on; the box beside it moves it
  further (In 1h, Tonight, Tomorrow, Unschedule, or a typed time). **Hide** stops it without
  starting: it waits under Now, where its row's green **▶** counts from then on (a "▶ Laundry"
  instant; the plan stays where it was). **Won't do** lets it go. Only Start starts a todo. A todo's
  chime shows the same card, without Hide. A warning before it reads "in 10m · get ready" and
  asks **▶ Start now** (it moves to Now and counts) or **OK** (it rings again at its time).
- **Any instant can become a todo**: a selected chip shows a faint ☐ before its name (tap it), and
  a bell's tools have **☐** (make it a todo, before it rings); a repeating one makes
  its series a repeating todo.
- **Todos rows**: Schedule (or **Move**) then a green **▶** to start it, on every open row that
  isn't counting. A counting row has **⏸ Pause** and **Done** instead (Done is sucked into the
  row's box, which charges and pops as a tap on it does).
- **Pause and stretches**: ⏸ (on a counting row, and on its lane beside ✓) saves the stretch so
  far ("⏸ Laundry", a mark) and puts the todo back at the top of Unscheduled, paused ("12m so
  far"); ▶ counts a new stretch. A tap on a row with stretches goes to the latest; its ⋯ lists them all (newest
  first, the one counting live), and a tap goes to one.
- Taking a counting todo's star off only hides its lane: it still counts, and ✓ or ⏸ saves the
  stretch. Opening a done todo again (its box) makes its instant its todo again, where it was,
  rather than sending it back to the list.
- **Snooze row** on every ringing card: **Snooze 5m** (where it lands under it) and beside it a box
  that says what it does ("Snooze for 20m"; "until" once a time is typed), its submit where it
  lands ("→ 1:56p"), in place of the Other… row. On a todo it takes a length, a time or
  "tomorrow", so Delay is gone from the card (snoozing and moving a todo are one thing);
  **Unschedule** sits with **Ignore** (was Hide) and Won't do. Delay is now **Move** in the Todos tab.
- **Not a todo** is gone once a todo has a stretch saved (or counts): that time is the todo's.
- **Make it a todo** moved from the ringing card (too late there) to a bell's tools (☐).
- The todo and alarm-card words are in `src/config/labels.ts` (`TODO_UI`, `ALARM_UI`).
- Fixed: a todo started this minute showed as scheduled ("Today") in the Todos tab, without its
  Pause and Done.
- **On the timeline**: a todo's chip leads with its box (checked once done, an arrow when
  passed), its contents centered; selected, its box is its Done (a long-press opens the Todos tab
  at its row), and its tools start with **Not a todo** (a struck-through box: it stays a plain
  instant, alarms and all; also in a row's ⋯; not while it counts). Its trash deletes only the
  schedule: the todo goes back to the list, and a toast offers **Delete todo** too. A todo with a
  length draws its **plan** as a dashed block ("Laundry · 20m"), computed, never saved; it goes
  once the todo is done. A ✓ close to its todo folds into its chip ("✓ Feed cats · +12m") until
  you zoom in.
- **Done is celebrated**: tapping a todo's box (its row, its selected chip, or the lane's ✓)
  charges it: glowing motes rush in onto its border, it glows harder, fills, shrinks a little and
  turns green, over a sci-fi swoosh of air sucked in. Then it pops, and the todo is done (dated at
  the tap): its fill becomes a green ✓ that springs out past the box and back, green confetti
  flies out and falls, and it dings. The ✓ chip and the row flare too. Settings › Alarms › Todos:
  the Done sound on/off and its volume, with Tonight and Tomorrow's times. With reduced motion it
  is done at once, with the flare and the ding; the charge's length (0: pop at once), the motes and
  the confetti are in Advanced.
- **Repeating todos**: the Alarm picker's **Todo** switch (with an optional duration), or
  "daily" in the Add box: each occurrence is a todo of its own, and one still open when the next
  arrives is simply passed.
- Badges: the Todos tab, the ☰ and the Todo button count what rang and isn't done. Todos are in
  backups (`data.todos`) and follow their group, as instants do.
- **Favorites' lanes** to Now always show: the "Lanes for favorites" setting (When selected /
  Always) is gone, until showing them by zoom, as instants are.
- **Mute** is a small 🔇 by the alarm panel's title (it lights once muted, and the bell stops
  shaking), in place of the big Silence button under the cards.
- **Sound previews** have a ■ to stop them while they play, and picking a sound (or closing the
  picker) stops the preview.
- Fixed (Android app): Silence, dismissing or moving a ringing alarm stopped its sound but not its
  vibration. Android only lets a vibration be cancelled through the Context that started it, and
  the ring started from the alarm's receiver while the stop came through the app's screen; the
  vibration now starts and stops through the application's Context, and an alarm with no sound
  (only vibration) stops too.
- Fixed: a selected bell's background was see-through (an invalid colour mix), so the instant's
  line showed through it.

## 0.7.2 — 2026-11-21

**Android app: install again** (chime notifications are native).

- **Sound picker** (the Alarm picker's Sound, a bell's ♪): one sound a row, a ▶ beside each to
  hear it, and a gear that opens Settings at Alarms › Sounds.
- **Chimes show a notification**: in the Android app also with the app open (silently: the app
  plays the sound) or while another alarm rings, and in the app a quiet "Chime" card with an OK,
  gone by itself after the Ring for time.
- **Lap on a favorite's lane** (#28): a pin beside the ■ stop saves the span up to Now and goes
  on tracking from a new instant there (on a running stopwatch, it is the Lap).
- **No text selection on buttons**: a long press on any button (NOW's clock included, in the
  Android app) no longer starts selecting its text. NOW's clock reads a little larger.
- **Control bar**: Stopwatch, Timer and Alarm stay on the ＋ row, to its right, at every width;
  when there isn't room for their labels they show just their icons.

## 0.7.1 — 2026-11-19

**Android app: install again** (the Classic tone's sound file changed). Released together with
0.7.0's alarm sounds, which were never published on their own: what 0.7.0 lists below ships here.

- **Faster on phones.** The Agenda (the ☰ drawer, or docked) mounts only the rows near what is on
  screen, so opening it no longer stalls with a long history: about 0.1 s however many instants you
  have, where 2,000 took about 2 s (CPU slowed 4× to stand in for a phone), and a docked Agenda no
  longer updates thousands of rows while you pan. The axis ticks are painted on a canvas instead of
  an element each (they look the same), halving the browser's style work while zooming. The Cursor
  tag moves out of Now's way without restyling all of itself every frame, and live times change
  their text in place: pans do about a fifth less style work.
- **Bells folded into a chip** (zoomed out): one bell a side listing their offsets, nearest
  first, warnings before the chip and snoozes after it.
- **A selected bell**, and a chip's open popover, draw over the Now and Cursor tags.
- **NOW while following Now**: a long-press opens the go-to-a-time box; a tap does nothing. A
  long press on NOW or ＋ no longer selects the button's text on phones.
- **Control bar in two rows**: Stopwatch, Timer and Alarm sit right of ＋, level with it.
- **Move mode** snaps to a tick when you let go almost at rest, as the cursor does; OK takes the
  snapped time.
- **Popovers** open where they stay: the entrance scales rather than slides, so it no longer
  fights the on-screen nudge.
- A favorite's span to Now shows its name once renamed, and keeps it when favorited again.

## 0.7.0 — 2026-10-31

**Android app: install again** (new notification channels, and the app plays alarm sounds itself
while it is open).

- **Alarm sounds** (#18): four tones, **Classic**, **Beacon**, **Marimba** and **Klaxon**, ring
  until you answer, or a **chime**: one sound, once, nothing to answer (it shows as "Chimed" in
  Recent). Pick it in the Alarm picker's new **Sound** row or a bell's ♪ tool; Settings ›
  Alarms › **Sounds** plays each one (▶) and sets what new alarms use (Classic to start with). A
  repeat's alarms share one sound; a snooze keeps the sound it snoozed. Classic, the sound
  alarms had until now, no longer distorts: pitched up where phone speakers play cleanly, pure
  tones that stay in tune with each other through the vibrato, no clicks, and well under full
  scale.
- **Android app**: each sound is a notification category, **Alarm tone 1** to **Alarm tone 4**
  and **Chime**. Settings › Alarms › Sounds › **Change…** opens Android's settings for it, where
  you can pick any ringtone or a file of your own; the app shows what you picked. The old "Alarms
  and timers" categories are gone, the "(app open)" one too: while the app is open there is no
  ringing notification over it, the app plays the alarm's sound itself (and vibrates: the app
  asks for the vibrate permission). A ringing alarm is the app's only notification: chimes still
  showing go, and a chime due while it rings just sounds, since Android bundles two of an app's
  notifications into one collapsed group and posts them silently.
- **A chip's bell**: a new one (the chip's bell tool) is selected, its tools (how long before,
  sound, delete) one tap away; a selected bell lights up, its tools under the bell, in vertical
  too, as they do under a bell of its own. Zoomed out, bells too close to their instant to stand
  apart no longer vanish into a count: one bell before the chip lists the warnings' offsets
  ("🔔1m, 15m"), one after it the snoozes'; a lone one is tapped for its tools like any bell.
- **Renaming a favorite's span to Now** shows the new name on its lane chip (it always showed
  the instant's), and favoriting again keeps it.
- **Phones**: holding NOW (zoom to Now) or ＋ (show in the Agenda) no longer starts selecting
  the button's text.
- **NOW, on Now**: a long-press opens the box to go to a time (G still does); a tap there does
  nothing, so a stray tap no longer pops it up. Away from Now, a tap still goes to Now and a
  long-press still zooms out until Now shows.
- **The control bar is two rows**: Stopwatch, Timer and Alarm sit right of ＋, under the
  forward buttons, rather than on a row of their own (they still get one when the window is
  narrow).
- **Moving an instant** snaps to a tick when you let go, as the cursor does (let go almost at
  rest, within 8px of one; a fling never snaps).
- **A chip's popovers** (sound, repeat, cancel, delete, typing a time) open where they stay,
  rather than opening off to one side and jumping into place, and draw over the Now and Cursor
  tags, as does a selected bell with its tools.

## 0.6.2 — 2026-10-24

**Android app: web only** (nothing to install; it updates itself).

- **NOW over ＋** (#15): two buttons of the same size. **NOW** (with the clock) goes to Now;
  once you are there, a tap goes to a time instead: type one, with a date, or an offset From Now
  (or press G). **＋** drops an instant at Now (red) or at the cursor (blue); with the cursor on
  an instant it shows that instant's name (and a bell if an alarm is to ring): tap to rename it,
  long-press to find it in the Agenda.
- **Zoom to Now** (#23): long-press **NOW** (or press F) to zoom out until Now shows, the cursor
  staying where it is. With the cursor hidden and an instant selected, it fits Now and that
  instant instead.

## 0.6.1 — 2026-10-24

**Android app: web only** (nothing to install; it updates itself).

- The **Groups** tab has three sections: **System**, **Your groups**, then **Repeating**. System
  has Sunrise and Sunset, which follow the part of the day (by day: since sunrise, until sunset;
  by night: since sunset, until sunrise), **Daylight Savings Time** (the next change) and
  **Solstices and equinoxes** (the next one), each with a switch that shows or hides them on the
  timeline.
- **Solstices and equinoxes** are on the timeline as instants ("Summer Solstice", "Vernal
  Equinox"; named for your hemisphere from Settings › Sky, the north without a location), like
  clock changes: tap one to keep it, set an alarm on it; they never move. Settings › Timeline has
  the switch too.
- Narrow Agenda: a repeat's row puts "in 17h" under its name, which no longer squeezes to a
  letter.

## 0.6.0 — 2026-10-21

**Android app: web only** (nothing to install; it updates itself).

- **Groups** (TLC-9): every instant is in one group, **Default** until you pick another from the
  new Group box at the top of its Visibility (or make a **New group…** right there). A repeat's
  group is its whole series'. The Agenda's **Groups** tab lists your groups first: a switch hides
  or shows everything in one (an alarm still to ring always shows), the pencil renames it, and
  the trash deletes it, moving what's in it to Default or deleting that too (a second tap
  confirms).
- **Share a group**: Settings › Data › Export lets you tick groups (and untick Settings), and an
  import puts each of the file's groups into a new group, one of yours, or leaves it out. Import
  someone's export again into the same group and their instants update in place.
- **One-off alarms on any day**: the Alarm picker has a **Date** for Once (empty is today or
  tomorrow, as before), so an alarm can be months away; where it lands shows the date beyond a
  week.
## 0.5.0 — 2026-10-21

**Android app: web only** (nothing to install; it updates itself).

- **Label, Mark, Hidden** (#10): as you zoom out, every instant goes from its Label (its chip)
  to a Mark (a short line on the axis) to Hidden, and comes back as you zoom in. One rule and one
  animation for all of them: named ones, unnamed ones, a repeat's days, sunrises and sunsets (the
  chip shrinks away, the line shrinks to a stub, and a Mark fades before it's Hidden). How far out
  an instant stays by itself: 4x how far ahead you made it, at least 3 days; longer for a favorite
  or an alarm counting down and for the ends of a long span. Selected, focused and ringing ones
  keep their Labels.
- **Visibility**: the eye on a chip or an Agenda row sets it for that instant (drag "Label up to"
  and "Mark up to"; Auto goes back; Hide everywhere is the old hide). Each repeat, and sunrise and
  sunset, has one setting in the Agenda's **Groups** tab (was Repeats). Unnamed instants go by the
  same rule as the rest, with a Label out to a day (Settings › Advanced). The strips
  span 1h to 100y; untick **Snap** to slide freely between the stops.
- A repeat zoomed out is its Marks now, with no summary chip ("⟳ Wake up · Daily…"). A
  repeat's (or a sunrise's) Visibility always sets the whole series.
- Marks are tappable: a tap selects the instant, so it's a Label again; a double tap focuses it.
- Marks last out to 10 years on screen by default (sunrise and sunset to a week).
- Day ticks say the day of the week ("Thu Oct 15").
- **Zoom out to 150 years** (it was 30 days), enough for a lifetime as one span: ticks go
  months, quarters ("Q4 2026"), years, then 5, 10, 50 and 100 years. Group strips reach 3mo, 1y,
  10y and 100y; set the sun's to 3 months or a year to see
  a season of sunrises and sunsets. The sky's colours fade out once days are only a few pixels
  wide, and sunrises, sunsets and clock changes aren't computed past 2 years on screen.
- **Long zooms read right**: from 2 days on screen the Now tag (always with its time) and the
  Cursor tag show the date, with the year from half a year out; chips show their date ("Oct 24
  7:20a", then just "Oct 24, 2027"). Lengths and "in …" read in months and years ("in 6mo
  17d", "1y 2mo", the Cursor tag's "Now +4mo 18d") instead of hundreds of days.
- **Typing a time takes a date** (the phone's own date picker), and offsets and lengths take
  days, so the cursor or a moved instant can go months or years away (offsets were capped at
  99 hours). The ± steps go to a week, a month and a year (months and years by the calendar).
- In horizontal, the NOW button sits right under the timeline's center, so while following Now
  the red Now line runs straight down into it; Stopwatch, Timer and Alarm are a centered row
  below.
- The control bar never wraps a side onto two lines: once its labels don't fit, Zoom and
  Previous/Next go to icons, then the step reads "−30m".
- The cursor no longer lands on (or glides onto) an instant that isn't drawn at this zoom.
- A favorite's lane has no trash any more: the star stops tracking it, the ■ stop ends it and
  keeps it. Deleting a span to Now (from the Agenda) unfavorites its instant, where it used to
  leave the star on with no lane until the next reload brought the lane back.
- Removed the toast that slipped into 0.4.4 by mistake (#26).

## 0.4.3 — 2026-10-17

**Android app: web only** (nothing to install; it updates itself).

- Removed a mood prompt that slipped into 0.4.2 by mistake.

## 0.4.2 — 2026-10-17

**Android app: install the new version** (for Export; everything else updates itself).

- **Export works in the Android app**: it opens Android's "Save to…" picker so you choose where
  the backup goes. (The app ignored the page's download before, so Export did nothing.) An
  older app says to update instead of doing nothing.
- **Clock changes** (daylight saving): around a change the header names the zone, "Sun, Nov 1 ·
  1 AM PDT" and then "· 1 AM PST", so the hour that happens twice reads as two. Each change is
  an instant on the timeline, "DST ends (🕰️back)" or "DST begins (🕰️fwd)", computed like sunsets (Settings ›
  Timeline can turn them off); it can't be moved or deleted, only hidden.
- **Rainbow road** (Settings › Sky › Colors): the sky's bands through the rainbow, violet at
  night through blue and green twilights, yellow at sunrise and sunset, orange by day and red
  at noon, over stars, with the axis as a shimmering rainbow road.
- A day's step (± with a 24h step) keeps the clock time across a clock change.
- Settings no longer has the developer's test-alarm button.
- TC Preview (the test app for pull requests) shows which PR it is in Settings, with a
  **Change preview** button, so switching doesn't need the launcher shortcut.

## 0.4.1 — 2026-10-17

**Android app: web only** (nothing to install; it updates itself).

- Sunrise and sunset are found by the sun's own day, not the device's calendar date. Where the
  two differ (a location in another timezone, or a sunset after midnight UTC), a kept sunset
  stopped counting as one, the next sunset could be skipped, and sunset alarms could skip a day.
  (It also failed the 0.4.0 build, whose tests run in UTC.)

## 0.4.0 — 2026-10-15

**Android app: web only** (nothing to install; it updates itself).

- **The sky** (#11): the timeline's background follows the sun. Night is dark, the twilights
  run strongly through indigo, violet and orange, and day is blue, shading only slightly
  toward noon and midnight, so a.m. and p.m. never look alike. Sunrise, sunset and the civil,
  nautical and astronomical twilights are worked out on the device, offline, including polar
  day and night.
- **Settings › Sky**: shading Sun / Fixed 6a–6p / Off, and a location from a zip or city
  (looked up once at open-meteo.com, the app's only network call for your data), typed
  coordinates, or Use my location. It's stored rounded to about a kilometre. Until one is set,
  day is 6a–6p.
- **Context header** (#22): the corner date becomes a header that says what the ticks don't.
  Zoomed in to 15-minute ticks or closer it reads "Thu, Oct 15 · 8 PM"; at half hours and
  hours, the day; at days, the month. The current label sticks at the start of the timeline until the next one pushes
  it off. In vertical it runs down the left edge, reading the way time runs.
- **Every hour labeled**: hour labels are short, so each hour keeps its label until they're
  about 45px apart (22px in vertical) instead of dropping to 6AM / 12PM / 6PM much sooner.
- Where ticks meet, the coarser one names it: an hour among half hours reads "8PM" (not
  "08:00"), and midnight among hours reads "Oct 16".
- **Sunrise and sunset** (#11): with a location set, the timeline shows ☀ Sunrise and ☀ Sunset
  chips. Zoomed out, they collapse like repeats: short orange lines from the axis and one
  summary chip ("☀ Sunrise 7:19a · in 8h", a tap zooms in); further out they fade away (the sky
  still shows the days; Settings › Advanced sets where). Tap one to select it; it is kept as an
  instant (in the Agenda) only once you change it (name, alarm, star, hide, a span to it). It
  stays tied to the sun, so its alarms ring relative to it (−30m: half an hour before sunset),
  and its ⟳ tool repeats that alarm at each day's sunset, which moves with the seasons (⟳ shows
  on a sunset only once it has an alarm: the chips already show every sunset).
- **Virtual instants stay virtual**: tapping or focusing a sunrise, sunset or a repeat's far-off
  occurrence no longer saves it or lists it in the Agenda; changing it does.
- Sunrises and sunsets can't be deleted (the sun sets there again) or moved; hide one with the eye.
- **Sunrise and sunset in the Repeats tab**: two rows at the top (next time, "Daily · your place",
  how long until it) whose switches show or hide each on the timeline; a tap goes to the next one.
  (This replaces the Settings › Sky checkbox.)
- **Alarms at sunrise or sunset**: the Alarm button's time box takes "sunset" or "sunrise" (or
  tap the Sunrise / Sunset chips under it): once, or repeating at each day's sunset, with
  warnings before it. Days the sun doesn't rise or set (polar) are skipped.
- Settings no longer closes when a text box brings up the phone's keyboard; it fits to the
  space left instead (it still closes on rotation).

## 0.3.2 — 2026-10-14

**Android app: web only** (nothing to install; it updates itself).

- In vertical, the mouse wheel zooms, as it does in horizontal; **Shift + wheel** moves through
  time in both (#16).
- A hidden cursor passes over instants and Now: it no longer glides onto them, lands on them or
  selects them, so you can look around without changing what is focused (#17).
- **Stop a favorite’s lane** (#13): a favorite counting up ends its live lane chip in a ■ stop.
  One tap drops an instant at Now and saves the time since the favorite as a span; the lane
  slides over to the saved spans and the instant stops being a favorite. On a running
  stopwatch’s lane it stops the stopwatch, whose lap and run lanes now slide over the same way.
- The ★ on a favorite’s lane is now a badge, not a button, so the stop is the chip’s only
  button and a near miss can’t unfavorite it. To stop tracking without saving, tap the lane
  and use the star tool, as on the instant’s chip (it replaces the eye there).
- **The ＋ opens the new chip selected, with its tools** (#14): the name box, its time and the
  tool row (favorite, bell, repeat, hide, delete) at once, the same as renaming any selected
  chip. Tapping a tool keeps what you typed and does its thing.
- **A ＋ on the Now tag** while following Now: drops an instant at Now, selected with its name
  open, so there is a ＋ on the timeline in the most common state too.

## 0.3.1 — 2026-10-14

**Android app: web only** (nothing to install; it updates itself).

- **Snoozing adds a bell, not an instant** (TLC-2): a snoozed alarm rings again as another
  bell (⟲) on the same instant, so no more "Snooze 1: Wake up" instants and spans (old ones
  stay as history). Snoozing the alarm at an instant puts its bell after it.
- A warning before an instant never snoozes past it: snoozed that far, or to within a minute
  before it, it rings with the instant itself (a 3-minute warning snoozed for 5 minutes rings
  at the instant, not 2 minutes late, and never as a second alarm at the same moment).
- A cleaner ringing alarm: Dismiss and Snooze 5m (saying when it will ring again), then Until
  start for a warning, Other… to type any length right there (the keyboard comes up, it shows
  when it will ring as you type, and it rings exactly then, even after the start), and Dismiss all when the instant has more alarms. Or drag
  a ringing bell later on the timeline to snooze until there.
- **Cancel alarms** before they ring, the opposite of a snooze: a selected chip's bell-slash tool
  cancels all of them in one tap (adding one back is a tap too). Alarms that hadn't rung yet are
  simply gone; only alarms that rang stay as history.
- Moving an instant so an alarm it already answered is ahead again makes that alarm ring again.
- An alarm bell's line to its instant still shows when the bell itself is off screen.
- A timer finishes when the last of its snoozes is dismissed, not when it is first snoozed.
- **Repeating alarms** (TLC-2): the ⟳ tool on any instant makes it repeat: daily, on weekdays,
  weekends, chosen days, or every few days. Repeats show ⟳ on their chips. The next two weeks
  are kept (and set on the Android app), further ahead they are shown as you look, and they stay
  as history once they pass. Changing the repeat updates the ones ahead. Change one on its own
  (move it, rename it, change or cancel its bells) and it offers **Apply to all future**, which
  changes that one and the ones after it, never earlier ones still to come. Delete
  one, or it and all later ones; pause, resume or end a series from its ⟳ tool, or pick Once
  there to stop it repeating after that one.
- **Repeats tab** in the Agenda: every repeat, with or without alarms.
- The Agenda docked beside a vertical timeline sits on the left, where its drawer slides out
  from, and its tabs no longer run under its buttons when it is narrow.
- **Alarm button** (TLC-3, or L): type a time ("7", "730", "1730", "7p"), pick once or a repeat,
  pick when it rings (on time, and warnings 5m, 15m, 30m, 1h before or any length typed in
  "other"; or only the warnings) and a name. A time that could be AM or PM takes the sooner
  one and says plainly which day and time it set ("Tue 7:00a · in 7h"), with AM/PM buttons to
  switch. Recent alarms are one tap away: a tap fills the picker in from one, to change before
  setting it. Settings > Alarms picks which warnings it offers and what a new alarm starts with.
- **Alarms tab** in the Agenda: every alarm, like a clock app: repeating ones with a switch to
  pause them and a pencil to edit them (time, days, warnings, name; occurrences you changed on
  their own keep their changes), upcoming ones with a button to cancel them, and what rang in
  the last day. Set a new alarm from there too.
- Backups include repeating series.
- **Zoomed out, repeats stay calm**: a repeat whose occurrences crowd turns into amber lines
  that start at the axis and fade to a point on the chips' side (amber when it has alarms). Zooming
  out animates it: the chips shrink away, the lines draw in to the axis and turn amber from it and one chip for the series ("⟳ Wake Up · Daily 9:00a · in 3d 8h"); tap it to zoom in.
  Occurrences changed on their own keep their own chips. Zoomed out past hours, chips also drop
  their "in 3d 8h".
- The Alarm picker is a sheet at the top of the screen on phones, clear of the keyboard, with a
  cleaner layout; popovers on chips near an edge stay on screen.

## 0.3.0 — 2026-10-12

**Android app: web only** (nothing to install; it updates itself).

- **Alarms before an instant** (TLC-1): an alarm is now a bell beside its instant's chip. Drag
  the bell earlier and it rings that long before the instant ("Wake up in 15m"), at the time it
  sits on the timeline, with a short line down to the axis and a dashed line back to its
  instant. Add more bells for more warnings (the bell tool on a selected chip adds one each
  time). Bells move with their instant. Tap a bell to type how long before, or delete it.
- Zoomed out, a bell too close to its instant to stand apart folds into the instant's chip,
  whose bell then counts its alarms (one is just a bell; more read "3🔔"); tapping that zooms
  in to show them all.
- An alarm still to ring is never hidden: an instant with one can't be hidden, and adding an
  alarm to a hidden instant shows it again.
- Answered alarms are kept as history: select their instant to see them as hollow bells.
- Several bells on one instant share one line: dashed beyond the nearest bells, solid where
  more than one bell's line runs. The instant's chip ties in with a yellow line from the axis.
- A chip with an active alarm (still to ring, or ringing) has a yellow left edge.
- **Lengths show the detail that matters**, everywhere: on spans, live lanes, the Stopwatch and
  Timer buttons and alarm bells. Zoomed in shows seconds, then tenths, then milliseconds; a
  length under a minute always shows milliseconds (a stopwatch's first lap: "0:04.215") and
  one under an hour seconds ("26:13", where it used to say "26m" zoomed out). An alarm's offset
  always shows what it was set to: 1m 30s reads "1:30", never "1m".
- The Android app rings each bell on its own, shows it as the next alarm, and lets you dismiss
  or snooze it from the notification. Alarms set before this update keep ringing as they were.

## 0.2.0 — 2026-10-06

**Android app: web only** (nothing to install; it updates itself).

- Smoother on phones, zooming especially: about 50% more frames per second when zooming and
  10–25% more when panning on a slowed-down CPU, and more with many instants and spans. The
  saved instants' lines now pan as one layer, chips no longer make the whole timeline redraw
  while zooming, and nothing measures the page in the middle of a frame.
- The Cursor tag's round **＋** now sits across the axis from the tag in horizontal too (below
  it, where new chips appear), as it already did in vertical. Tapping it drops an instant and
  opens its name: the ＋ stretches into the new chip. Type a name, or just tap elsewhere or move
  on to leave it unnamed; named in place, the cursor lands on it. (Double-tap the Cursor tag, or
  +, to drop one without naming it.)
- Dragging slowly over an instant shows where you'll land before you let go: the cursor glides
  onto its line and shows its time, and its chip lights up. While the cursor is on an instant,
  the ＋ flows into that instant's chip like a drop of liquid, and is pulled back out when you
  move on (the ＋ itself never moves).
- Chips glide out of each other's way instead of jumping, and slide quickly when they have to
  pop to another row; new chips fade in. Colours ease as things are selected, and tools pop in.
- **Hide the cursor**: the eye badge on the Cursor tag (or H) folds the tag into its arrowhead
  and hides its line, to look around without it; tap the arrowhead (or H) to bring it back.
- Spans that follow each other share a lane: a stopwatch's laps run along one track instead of
  one lane each. Names that would crowd a lane fold into **N spans**, which zooms in when tapped.
- While naming a chip, the time shown under it no longer covers the chip below.
- One rule for what the cursor is on: the cursor gliding onto an instant's line, the ＋ flowing
  into its chip and where a release lands all follow it, start on the same frame and move
  together. Chips the cursor isn't on glide out of the ＋'s way, so it never sits on one.
- The Cursor tag keeps clear of the Now tag as the pan moves, never in steps: in horizontal it
  arcs over it; in vertical it is pushed along, and as the cursor crosses Now it merges into the
  Now tag (and a release there lands on Now) instead of hopping over.
- Span chips read like the label boxes beside the lanes in vertical, in both orientations: the
  name, then while the span contains Now the time left (big, in the lane's colour) and its
  length small ("3m timer 01:58 /3m"), otherwise its length. Selecting a span no longer adds a
  second chip spelling out its ends: its label box turns into the chip, with its tools, in the
  same spot (at Now while it contains Now).
- A selected span's end arrows stay whole on screen; in vertical the lanes sit a little further
  in from the edge.
- Hiding the cursor hides its lane too (from the selected instant to the cursor).
- In horizontal, a selected chip's tools sit in a row under it, as in vertical.
- The name box of a new instant no longer sits on a dark box after the ＋ turns into it.
- Unnamed instants are named by their time wherever a name is shown (lane chips, the Agenda,
  menus), never "?".
- A favorite now means its span to Now is tracked: unfavoriting deletes that span (it used to
  stay, hidden), and hiding a span to Now unfavorites its instant. Setting an alarm no longer
  makes the instant a favorite (a timer's end still is: its span to Now is the countdown).
  Saved data is brought into line when it loads.
- CI builds the Android app only when a push changes what goes into the APK (the native
  project, the offline page, the Capacitor config or packages, the version), so web-only
  pushes no longer rebuild it, and branches build only through their pull request.
- TC Preview (the test app) is updated in place on each build instead of deleted and made
  again, which failed when the old release was still there. It can also be published as
  another release (`preview_tag` in Run workflow, or the `TC_PREVIEW_TAG` repository variable;
  docs/android.md).

## 0.1.0 — 2026-10-04

**Android app: new.** Install it from this release (docs/android.md).

- The Android app: the live site in an Android shell (Android 16+), so web updates still
  arrive by themselves.
- Timers and alarms ring with the app closed or the phone asleep, on the lock screen too:
  the alarm's name and how long it has been ringing ("0:42", also in the status-bar chip),
  ringing on the alarm volume until **Dismiss** or **Snooze 5 min** on the notification (or
  the ring time runs out). A timer's countdown turns into its ringing alarm at zero. With the
  app open, the alarm rings without popping up over the app's own ringing panel.
- A running timer counts down, and a running stopwatch counts up, in a notification on the
  lock screen and in the shade.
- The timer, stopwatch and ringing alarm notifications are Live Updates: pinned at the top of
  the lock screen and the shade, and a chip in the status bar. On Android 17 the time is the
  notification's big main value; on Android 16 it is the timer in its header.
- Tapping a notification opens the app at the stopwatch's run, a running timer's span, or an
  alarm's overtime (at least two minutes of it). Tapping a ringing alarm also silences it (it
  stays until answered), and Silence in the app silences the notification too.
- Snooze goes to the snooze: its span from the alarm is focused and selected, and it now
  stays on the timeline like any saved span (it used to be hidden).
- Double-tap a chip to focus it, and again to rename it (spans already worked this way).
  Double-tap the Now tag to go to Now, and again to add an instant there and name it.
- A focused span's length can be typed (its clock tool, or a double-tap on the length): its
  end moves, so a timer's length changes with it.
- Typing a clock time starts with the hour: **9** is 9:00 (it was 9 minutes past midnight).
- An unnamed chip shows just its time; its "name…" hint appears once it's selected.
- Settings in the Android app can copy a diagnostics log (alarm events, notification taps,
  stalls and page errors) to report a problem. Answers from a notification are handled off
  the app's main thread, and a crashed page reloads instead of staying dead.
- Chips no longer hide under the selected chip or its tools, and live chips keep clear of the
  Now and Cursor tags.
- Dismissing a timer's alarm unfavorites its end; the star on a favorite's lane chip
  unfavorites it.
- TC Preview: a separate test app, published for pull requests, that loads a PR's Netlify
  deploy preview (picked by PR number in the app), to try changes on the phone before merging.
- The installed app is called **TimelineClock** under its icon (web app and Android app;
  it was "Timeline" for the web app).
- Version numbers: Help and Settings show the version ("Web 0.1.0 · Android app 0.1.0"
  inside the Android app). Settings in the Android app also shows the Android version and
  lists what Android allows (notifications, alarm sound, exact alarms, Live Updates).
