// Help / About: the "?" button (beside the Settings gear) and the dialog it opens.
// The dialog lives at the app root so the ? key opens it even while the Agenda drawer is closed.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { QuestionMarkCircleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { ui, useUi } from '../../store/ui.ts'
import { AppVersion } from './AppVersion.tsx'

const AUTHOR_URL = 'https://github.com/micwalk'
const REPO_URL = 'https://github.com/micwalk/TimelineClock'
const ANDROID_URL = `${REPO_URL}/blob/main/docs/android.md`

const KEYS: [string[], string][] = [
  [['+', '='], 'Drop an instant and name it (at Now, or at the cursor)'],
  [['Ctrl+Z', 'U'], 'Undo'],
  [['Ctrl+Shift+Z', 'Ctrl+Y', 'Shift+U'], 'Redo'],
  [['R'], 'Jump back to Now'],
  [['F'], 'Zoom out until Now shows'],
  [['G'], 'Go to a time (type it, or an offset from Now)'],
  [['A', 'D', '←', '→', '↑', '↓'], 'Previous / next instant'],
  [['Z', 'X'], 'Step the cursor back / forward'],
  [['I', 'W'], 'Zoom in'],
  [['O', 'S'], 'Zoom out'],
  [['Q', 'E'], 'Back / forward through where you have been'],
  [['V'], 'Rotate the timeline'],
  [['H'], 'Hide or show the cursor'],
  [['M'], 'Move the selected instant to the cursor'],
  [['T'], 'Start a timer (pick a length)'],
  [['L'], 'Set an alarm (time, repeat, warnings)'],
  [['N'], 'Add a todo (from anywhere)'],
  [['[', ']'], 'The selected instant’s habit or repeat: previous, next'],
  [['Esc'], 'Deselect, or cancel a move'],
  [['Enter'], 'Confirm a move'],
  [['?'], 'This help'],
]

const FOCUSABLE = 'button, [href]'

export function HelpButton() {
  const open = useUi(s => s.helpOpen)
  return (
    <button
      type="button"
      className={`settings__gear help__btn glow-box${open ? ' is-open' : ''}`}
      aria-label="Help and about"
      aria-haspopup="dialog"
      title="Help (?)"
      onClick={ui.openHelp}
    >
      <QuestionMarkCircleIcon aria-hidden />
    </button>
  )
}

export function HelpDialog() {
  const open = useUi(s => s.helpOpen)
  return open ? <HelpContent /> : null
}

function HelpContent() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const el = ref.current
    el?.querySelector<HTMLElement>('.help__close')?.focus()
    // Esc is handled by the global hotkeys; here, keep Tab inside the dialog.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE))
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  return createPortal(
    <>
      <div className="help__scrim" onClick={ui.closeHelp} />
      <div ref={ref} className="help glow-box" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <header className="help__header">
          <h2 id="help-title" className="settings__title glow-text">Timeline Clock</h2>
          <button type="button" className="help__close" aria-label="Close help" onClick={ui.closeHelp}>
            <XMarkIcon aria-hidden />
          </button>
        </header>

        <p className="help__lede">
          A clock where everything lives on one timeline. Capture a moment with one tap, then relate
          to it later: name it, set an alarm from it, or look back at how long ago it was.
        </p>

        <section className="settings__group">
          <h3>Concepts</h3>
          <dl className="help__terms">
            <dt className="help__now">Now</dt>
            <dd>The red line. It follows the clock.</dd>
            <dt className="help__cursor">Cursor</dt>
            <dd>The centre of the timeline when you move away from Now. Its tag shows the time there and how far it is from Now. Its eye badge folds it into a small arrowhead (and hides its line and lane) while you just look around: hidden, it passes over instants and Now without catching or landing on them. Tap the arrowhead to bring it back.</dd>
            <dt>Instant</dt>
            <dd>A saved point in time, shown as a chip. Drop one with no name; later, tap it and then its “name…” hint. Star it as a favorite to keep its time to Now in view (its lane), or give a future one an alarm.</dd>
            <dt>Span</dt>
            <dd>The time between two instants (or an instant and Now or the cursor), drawn as a lane with its length. Lanes appear on their own as you select things; tap the pin on its chip to keep one (a double-tap on the chip of the lane to the cursor types how far the cursor is from the selected instant). Spans that follow each other share a lane (a stopwatch’s laps). A span between two instants is drawn as a box from the axis to its bar, so whatever happened during it sits inside; a span inside another sits inside its box. An instant you didn’t name at the start of a named span says the span’s name (in italics: tap name… to name it yourself). A span’s chip always sits on its span; where they crowd, a chip shows just its length, then only its bar (one too short on screen to read says its length in its start’s chip, “Tea 4:46p ⌛2m”; a box many screens long draws as a line unless you pick Box): tap a bar or its chip to select its span (the box itself lets taps through). A selected span’s eye picks how it is drawn (a box or a line), what its label says while it runs (<b>Time</b> or <b>Percent</b>, with more decimals as you zoom in, for a long span such as a lifetime; <b>Remain</b>, with a small lit REMAIN beside it, or <b>Elapsed</b>, plain; a tap on the time of a selected span flips the two), whether one of a week or more counts in <b>Weeks</b> (“12w 3d”, for a pregnancy, say) rather than days, months and years, or hides it, and its arrows move it: both ends together, along with every span chained to them, so no length changes. While it moves it turns the cursor colour, with one bar to type its length (⌛; the move goes on), confirm (✓, Enter) or cancel (✗, Esc); the clock beside its start or end types when it starts or ends; double-tap the “+20m” lane to type how far it moves. A selected span and its two ends turn blue; a focused one, a brighter green. When a span’s start is off screen, its label says its name (or its start’s, or where it started).</dd>
            <dt>Sky and header</dt>
            <dd>The background follows the sun: dark at night, purple and orange through dawn and dusk, blue by day, so a.m. and p.m. never look alike. Set where you are in Settings › Sky (until then day is 6a–6p); its Colors can be Rainbow road. Along the top (the left edge when vertical) a header says what the ticks don’t: the day, and the hour when zoomed in to minutes. With a location, <b>Sunrise</b> and <b>Sunset</b> chips show too, led by 🌄 and 🌅 (zoomed out they become those icons, then short marks that fade away; the <b>Groups</b> tab switches each on or off): tap one to select it (it is kept, and listed, only once you change it), give it an alarm (−30m rings half an hour before sunset) or repeat it at every sunset with ⟳; its <b>📌</b> keeps it as it is, and once kept its red <b>↶</b> takes it back to the computed one, forgetting what you changed. The Alarm button takes “sunset” or “sunrise” as a time as well. Clock changes (daylight saving) and the solstices and equinoxes show as instants too (the <b>Groups</b> tab switches them on or off and says when the next one is; its Sunrise and Sunset rows say how long since the one that began the day or night and until the one that ends it), and around a clock change the header names the zone (“1 AM PDT”, then “1 AM PST”).</dd>
            <dt>Time zones and places</dt>
            <dd>The timeline reads in your phone’s time zone. When the phone changes zone (it does by itself when you land somewhere), the timeline follows, and the zone you left shows as <b>second labels</b>: its time beside each tick, in lavender, left of the times (above them when horizontal). The Now and Cursor tags add that zone’s time too (“4:50p LA”), and the Now tag says whose Now it is (“NOW (NY)”). Typing a time (G, or a chip’s clock), pick the zone it is in from the row of zones: “= 4:00p LA” says where it lands. The pill at the top (<b>NY ⇄ LA</b>, or just <b>LA</b>) heads the columns: its <b>⇄</b> swaps which zone the timeline reads in, and a tap on the names picks the zone the timeline reads in (the phone’s, which follows it, or a place) and the second labels: a place, <b>Relative to Now</b> (each tick’s distance to Now), or none. A repeat keeps the zone it was made in: a 7:00 wake-up made in Los Angeles rings at 7:00 there, 10:00 in New York. Its <b>Time in</b> row (⟳ tool, Alarm picker) can make it <b>Wherever I am</b> instead: it rings on the clock of the zone the timeline reads in, which is the app’s current zone everywhere (today, typed times, sunrise and sunset); the phone’s zone only sets it when you first open the app and when the phone changes zone. Places (Settings › Places and zones; each row’s <b>Primary</b> picks the zone the timeline reads in) give each zone a short name and a location (its pin) for the sky and sunrise and sunset, which follow the zone the timeline reads in (a zone with no place uses its city’s; of several places in one zone, the one you used last, and arriving there asks which); in a new zone the app asks where you are.</dd>
            <dt>Relative to Now</dt>
            <dd>The zone pill can read the timeline <b>Relative to Now</b> too (a choice under “Timeline reads”): the ticks are offsets from Now (“+30m”, “−2h”, “+3d”, “+6mo”; from a day on, calendar days, months and years from today), so Now stays put and your instants and the clock times flow past it. The second labels (any zone, or none) show the clock beside the offsets, and the Now and Cursor tags show the offset first and the clock under it. Everything else (today, typed times, repeats, the sun) still reads the zone the timeline read before; ⇄ swaps the two like any pair.</dd>
            <dt>Agenda</dt>
            <dd>The list of every instant, your favorites, your todos, your saved spans, your alarms, your groups and your habits. The box at the top searches the tab you are on (names, notes, habits; how a repeat repeats), and only that one; change tabs and the words search the next. Instants read by day, with a header for each; show only named ones, ones with alarms or with notes. Tap an instant's row to edit it right there, with the same tools as its chip: its name, <b>Move</b> (type a new date and time, or switch to <b>Move by</b> and type how far forward or back, as NOW's long-press does), favorite, alarms (tap <b>On time</b>, <b>−15m</b>, <b>−1h</b> or type another to set several at once; each reads when it rings, with its sound), a todo's box (its Done, as on the timeline; ⌛ how long it takes), repeat, note, visibility, and delete with Undo; its target button shows it on the timeline. To change several at once, tap the checklist beside Now (or long-press a row): tick rows, whole days or everything found (a new search keeps what you ticked; Shift-click takes a run of rows), then put an <b>Emoji</b> on them all, <b>Rename</b> them (add a word to the end, “4” to “4 mg”, or find and replace one), move them to a <b>Group</b>, or <b>Delete</b> them. Each says what it will change first, and is one Undo. On the left, the <b>pin</b> in its header keeps it open beside the timeline; unpinned, it slides out with the ☰ button. With the timeline across the screen, the button before the pin (a screen with its panel drawn in) moves it under the timeline or onto the left. Settings › Agenda picks where it starts: Auto, Bottom, Left pinned or Left sliding out.</dd>
            <dt>Habits</dt>
            <dd>Tag an instant with an emoji and it counts as a habit: 💊 meds, 🏋️ the gym, ⚖️ your weight. The first time you select or name a new instant, your recent emoji show over its chip (later, its dotted ＋ opens them), after a box that makes it a todo (tap an emoji; ⋯ picks any other and names it, “🧘 Yoga”), or type the emoji first in its name (“⚖️ 182.4”: the emoji becomes its tag, the rest its name). An unnamed tagged instant reads as its habit’s name. A todo takes a tag too (type it in its name, or tap the emoji on its row, or the dotted ＋ there while its panel is open): its plan shows the emoji dimmed, and its ✓ counts. When a repeating todo counts its next one from Done, any instant you give its emoji is that todo done, however early, and the next counts from it; a running stopwatch given the emoji is it started, and Stop finishes it. Change the emoji or delete the instant and the plan is back. For other todos of the habit due about then, a toast offers to make it their Done. A todo done with no time worked is one checked box with its name (a ✓ that ends a stretch of work reads “✅ Laundry”). A todo with no length keeps only its ✓ once done: it takes its plan’s place, and done well after its time a toast offers <b>It was at…</b> to put it there. A repeat counted from Done moves its next one when you move a ✓, and the timeline shows the ones after the next (if each is done on time), so you can see where they land. Move one that falls at a bad time, or <b>Skip</b> it: it stays as you left it, the rest follow on from it, and <b>↶ Reset</b> puts it back. <b>Next due</b> goes to the next one. Did it on time and never tapped it? Its box in the Todos tab is done now; <b>Done then</b>, beside “since 9:00a”, puts the ✓ at its time. On a selected tagged instant, ‹ › walk that habit’s instants (a repeat’s occurrences for a repeating one; keys <b>[</b> <b>]</b>). Zoomed out, a tagged instant shows just its emoji where others are Marks, so a month reads like a habit calendar. A habit that starts a span (time the gym with the stopwatch, then tag its start: its “Stopwatch” name goes) counts how long each one lasted: on its row, and in its page’s <b>Duration</b> (time spent each day, week or month, the average and median session, the longest and the trend). In the Agenda, tap an open row’s emoji to change its habit; one without a habit has the dotted ＋ second in its tools. Tagging one of a repeat’s occurrences tags them all, before and after, and a new habit takes the repeat’s name. Hold any emoji to open its habit’s page. One emoji can have <b>subcategories</b> (💊 Med A, Vitamin D): add them with the ＋ on its page, then tap one over a new chip; the page shows all of them or just one, and a todo with a name only counts entries of that name. Name a habit from its row (“Name this…”); type a space to leave it nameless on purpose. The <b>Habits</b> tab lists each habit with its last 7 days, how often and when (“2 a day · usually 8:21a and 8:21p”), the numbers in its names (“avg 183.4”) and, as a todo, how it’s kept (“40 of 41 done”); ＋ logs one now and opens its name box on the timeline. <b>＋ New habit</b> picks an emoji, then its name. Drag a row by its grip (≡) to put them in your own order; <b>Sort by last used</b> goes back. Not something you do regularly (🎄 on anything Christmas)? On its page, <b>Section grouping</b> moves it to <b>Tags</b>, folded below the habits. That’s only where it’s listed: it’s offered, counted and charted the same. <b>All activity</b> on top stacks every habit and tag by day, week or month: <b>Time</b> (the time spent, for those with timed spans) or <b>Count</b> (how often, any of them); tap a period for each one’s share. Averages go by how it is lately: after a long break (two weeks or more, and five times the usual gap) they start again, and a session far longer or shorter than usual counts as a typical one; a line under the tiles says so when they do. Tap the emoji on a habit’s page to change it (to another habit’s emoji: the two merge, asked first); <b>Delete habit</b> at its foot lets it go, its instants staying on the timeline without the emoji. Tap one for its page: by day, week or month, a chart of whichever tile you tap (how often against what was planned, the time of day it happened, the numbers in its names, how many of its todos were done, snoozes), and every entry. Drag the chart sideways (or swipe sideways on a trackpad, Shift+wheel, ← →) for earlier periods; <b>Latest ›</b> comes back. Double-tap a day, week or month on it to see that stretch on the timeline. To see only some habits on the timeline, open <b>Zoom</b>: under the slider, <b>Show</b> picks them (<b>All</b> shows everything again); while it’s on, the Zoom button wears their emoji and the Agenda says so. Names you wrote with an emoji before tags existed: <b>Review…</b> in the Habits tab (or Settings › Data) lists them to tag at once.</dd>
            <dt>Todos</dt>
            <dd>A thing to do: a name, maybe a time and how long it takes. Type one in the <b>Todos</b> tab (or press <b>N</b> anywhere): “book appt”, “laundry 4p 20m”, “feed cats 7a daily”, “pay rent 9a monthly”, “bins 7p every other week”, “stretch every 2 hours 9a-9p”, “packing every 20 min for 4h” (every N minutes or hours with no time starts now; “10 times” and “until 6p” end it too). Paste a list (Markdown checklists too: <b>- [x]</b> comes in done, a “Tomorrow” heading dates what’s under it) or dictate several at once (“buy milk tomorrow at three then call mom for twenty minutes”): it shows each todo it read, to fix or untick, until you tap <b>Add N todos</b>. In the Android app, the <b>Add todo</b> and <b>Todos</b> home-screen widgets add todos (with the keyboard’s mic) and list them by status and days ahead. One with a time rings then; one with a length shows its plan on the timeline: a dashed box from its time, its length on it (“20m”), or, close to its chip (and always in vertical), in the chip itself (“4:00p ⌛20m”). To change how long it takes, double-tap that length or use the ⌛ in its selected chip’s tools. A warning before it says “get ready”: <b>Start now</b>, or <b>OK</b> to be told again at its time; its Snooze box reminds you again before its time, or, typed to its time or later, moves the todo there. When it rings (or chimes), <b>▶ Start</b>: it counts on the timeline from its time (“Laundry · 3:12”) until you tap its <b>✓</b>, which saves the time it took (<b>⏸</b> saves the time so far and puts it back at the top of the list; <b>▶</b> goes on later; a tap on its row lists each stretch); or <b>Done</b> if you already did it (done, Won’t do or deleted, a todo stops whatever rings for it and clears its notifications; ticked on the widget too). <b>Snooze</b> <b>5m</b> moves it 5 minutes on, and the box after it moves it as far as you type (“20m”, “4p”, “tomorrow”); <b>Unschedule</b> puts it back on the list; <b>Ignore</b> stops it without starting (it waits under Now, where its row’s green <b>▶</b> counts from then on); <b>Won’t do</b> lets it go. Each ✓ gets a little celebration: its box charges up, then pops into a ✓ with confetti and a ding (the sound: Settings › Alarms › Todos). The tab (the <b>Todo</b> button goes there) lists what rang and isn’t done (also a badge on the tab, on ☰ and on Todo), today’s, upcoming, unscheduled (drag to reorder; tap one to give it a time; the green <b>▶</b> starts one now) and the last day’s done, with how long each took (“31m · planned 20m”). A row’s box is its Done; tap a checked box to open it again. Tap a row to open everything else (the button at its right end shows it on the timeline): Schedule (or Move) on top (a quick time, or type one: “3p”, “1h30”, “tomorrow”), then its duration (⌛ 20m), <b>Time worked</b> (add time you worked without saying when, “+15m” or “Worked 25m”, done or not; it counts in how long it took, and <b>Ending at cursor</b> or a typed start, “2p” or “until 3p”, puts it on the timeline as a stretch), <b>⟳ Repeat</b> (one with a time: its line says how it repeats, and the picker under it, <b>Once</b>, <b>Calendar</b>, <b>Interval</b> or <b>Dynamic</b>, picks daily, weekdays, chosen days, monthly, yearly, every N days, weeks, months or years), its stretches, Won’t do and Delete; while it is open a small pencil after its name renames it. Tap its emoji (or the dotted ＋ after the pencil) to change it and to pick or add its subcategory. Any instant can become a todo: select it and tap the box over its chip, before your habits’ emoji (a named one shows them from its dotted ＋), then a habit too if it is one (or set one with the Alarm button’s <b>Todo</b> switch). A selected todo’s box is its Done (long-press any todo’s box for its details in the Todos tab); the struck-through box in its panel makes it a plain instant again (also in its selected chip’s tools, with Settings › Advanced › Todos). The trash on a scheduled todo’s chip only takes its time away (it goes back to the list) and then offers to delete the todo too. A repeating one shows once in the tab (the next to come); setting its duration, in its panel or on the timeline, sets the later ones too, and one still open when the next comes is simply passed. Its panel’s <b>Next from</b> picks <b>Due</b> (from when it was due, done late or not: the bins every Tuesday) or <b>Done</b> (from when you finish it: an air filter every 3 months; only one is open at a time). <b>Dynamic</b>, beside Interval, is for when what you did sets how long until the next: “4 then 3h, 8 then 6h”, and <b>Otherwise</b> for anything else. It always counts from when you finish, and its ringing card has a Done for each. <b>Snooze</b> is how long its Snooze is; with <b>Auto snooze</b>, one you don’t answer rings again after that long until you do it, ignore it or skip it, never in its quiet hours, and it keeps its time. <b>Stats</b> shows how often you do it (its emoji’s habit page, or its own). The Alarm picker has a <b>Todo</b> switch too.</dd>
            <dt>Label, Mark, Hidden</dt>
            <dd>As you zoom out, an instant goes from its <b>Label</b> (its chip) to a <b>Mark</b> (a short line on the axis), then <b>Hidden</b>; zooming back in brings it back. How far out depends on it: something set days ahead, a favorite counting down or the end of a long span stays longer. Close to Now (a quarter screen ahead, an eighth behind) things keep their Label however far out you zoom. A tagged instant follows its habit: one setting for all of them, from any of their eyes or the habit’s page. Where chips would crowd, the less important ones (unnamed instants first) are Marks too, rather than chips pushed away from their lines. Tap a Mark to select it (its Label comes back). Its eye opens <b>Visibility</b> to set it yourself (drag “Label up to” and “Mark up to”; Auto goes back), or Hide everywhere; on a repeat or a sunrise it sets the whole series. Each repeat, and sunrise and sunset, has one setting for all of its days in the <b>Groups</b> tab (the sliders button on a row); a repeat starts with one that fits how often it comes (every 20 minutes keeps its Label only zoomed in to an hour, a yearly one out to a year). Unnamed instants keep their Label out to a day (Settings › Advanced).</dd>
            <dt>Groups</dt>
            <dd>Every instant is in one group: <b>Default</b> until you pick another from the Group box at the top of its Visibility (or make a <b>New group…</b> there). A repeat's group is its whole series'. In the <b>Groups</b> tab, a group's switch hides or shows everything in it (an alarm still to ring always shows); rename it with the pencil, or delete it, moving what's in it to Default or deleting that too (a second tap confirms). Settings › Data exports only the groups you tick (untick Settings to share them), and an import puts each of the file's groups into a new group, one of yours, or leaves it out.</dd>
          </dl>
        </section>

        <section className="settings__group">
          <h3>Touch and mouse</h3>
          <ul className="help__list">
            <li><b>Drag</b> to move through time; <b>flick</b> to glide.</li>
            <li>The <b>wheel</b>, <b>pinch</b> or <b>Ctrl + wheel</b> zooms; <b>Shift + wheel</b> moves through time.</li>
            <li><b>Tap</b> a chip to select it and show its tools; <b>double-tap</b> it to focus it, and again to rename it. The same goes for a span’s chip; once a span is focused, double-tap its length (or its clock tool) to type a new length.</li>
            <li>Tap the <b>Now</b> tag (or its clock) to type a time to go to; tap the <b>Cursor</b> tag for more tools: type a time, offset (+13m), save a span. Double-tap the Now tag to go to Now, and again to add an instant there and name it.</li>
            <li>The round <b>＋</b> across the axis from the Cursor tag (or from the Now tag, while following Now) drops an instant there, selected with its tools and its name open: type one, or just tap elsewhere, move on or use a tool to leave it unnamed. Double-tap the Cursor tag to drop one without naming it.</li>
            <li>Drag slowly over an instant (or Now) and the cursor catches it: it glides onto its line and shows its time, so you can see where it will land when you let go, and the ＋ tucks into the instant’s chip (over Now, the Cursor tag merges into the Now tag). Other chips step out of the ＋’s way.</li>
            <li><b>NOW</b> brings you back to Now; long-press it to zoom out until Now shows. Once you are there, long-press it to go to a time (type one, with a date, or an offset From Now). Under it, <b>＋</b> (or the <b>+</b> key) drops an instant at Now (red) or at the cursor (blue), its name open; with the cursor on an instant it shows that instant's name: tap to rename it, long-press to find it in the Agenda.</li>
            <li>The other buttons step the cursor (the arrow beside a step picks its size, up to a week, a month or a year) and jump to the previous or next instant. <b>Zoom</b> (the magnifier) opens a slider of how much time is on screen, from a minute to a century: slide it, tap a length, or use the arrow keys. Or hold the button, slide left or right, and let go.</li>
            <li><b>Move to here</b>: with an instant selected and the cursor elsewhere, tap the <b>Cursor</b> tag and pick <b>Move … to here</b> (or press <b>M</b>), and the instant comes to the cursor, on screen or not. To take the view to the instant and move it from there, use the arrows among its chip’s tools.</li>
            <li><b>Undo</b> and <b>Redo</b> (the curved arrows) take back or do again the last change to your instants, spans, todos and alarms: making, deleting, renaming, moving, favoriting, setting or cancelling an alarm, a todo done or made a plain instant again, and the rest, up to 100 steps back. Dragging a bell or a slider counts as one step. Dismissing or snoozing an alarm isn’t undone (an alarm that has rung never rings again), and neither is where you are looking. A note at the bottom says what was undone, with a button to redo it.</li>
            <li>Zoomed out to days and beyond, the Now and Cursor tags show the date (and the year far out), and chips their dates. <b>Type a time…</b> has a date as well, and offsets take days, so the cursor can go months or years away. The Cursor tag only says what the zoom can tell: zoomed out it drops seconds, then minutes (“4:00p · Now -1h”), then the clock, and counts days by the calendar from today (“Today +3d”: Monday night to Thursday morning is 3 days), then months and years.</li>
            <li><b>Stopwatch</b> drops an instant and counts up from it; then <b>Lap</b>, <b>Stop</b> and <b>Reset</b>. <b>Timer</b> picks a length and sets an alarm at the end. <b>Alarm</b> (or L) sets one at a time you type (long-press it for every alarm, the Agenda’s Alarms tab) (7, 730, 1730, 7p: it shows which day and AM or PM it took), once (on today or tomorrow, or on a <b>Date</b> you pick, months away if you like) or repeating (daily, weekdays, chosen days, monthly or yearly on its first date, or every N minutes, hours, days, weeks, months or years: every 2 weeks for alternating weeks; every 20 minutes with the time box empty starts now), on time and/or with warnings before it (pick 5m to 1h, or type any length in <i>other</i>); tap a recent one to fill the picker in from it. Settings &gt; Alarms sets which warnings it offers and what a new alarm starts with. They just make instants, spans and series, kept as history. <b>Todo</b> (left of ＋; under Alarm when vertical) goes to the Todos tab.</li>
            <li><b>Repeat</b>: the ⟳ tool on a selected chip makes it repeat. Pick <b>Calendar</b> (daily, weekdays, weekends, chosen days, monthly or yearly, and <b>Every</b> 2 weeks, months or years if you like) or <b>Interval</b> (every N minutes, hours or days: minutes and hours run around the clock from the first one, but in <b>Quiet hours</b> if you type both of their times, over midnight too: one due in them waits until they end; <b>Only on</b> the days you tick). <b>Ends</b>: tick any of <b>Occurrences</b> (how many), <b>Duration</b> (“4h”, “3d”, “2w”) and <b>Date</b> (the last day, and a time if you like); whichever comes first ends it, and none ticked never ends. Beside them it says when the last one is. Repeats more often than hourly are chimes unless you pick a tone (Settings › Alarms › Sounds says which chime). Made on an instant gone by, a repeat fills in the ones since it, as history (no alarms). Repeats show ⟳ on their chips; the next two weeks are kept (two days for minutes and hours; the Android app gets the next 12 of those), and further ahead they’re shown as you look. Moving one, the ⟳ among its move tools, lit, moves the later ones with it (they become the repeat’s new time); off, only that one moves (an interval repeat starts lit, a calendar one off). Change one on its own and it offers <b>Apply to all future</b> (that one and later ones; earlier ones keep the old rule); delete one, or it and all later ones; pick <b>Once</b> in the ⟳ tool to stop it repeating after that one; pause, resume or end the series from the ⟳ tool, the <b>Groups</b> tab (every repeat, alarms or not) or the <b>Alarms</b> tab, which lists every alarm (repeating, upcoming and recent), sets new ones, and edits a repeat’s time, days, warnings and name (the pencil). Zoomed out, a repeat whose occurrences crowd becomes a row of amber lines fading out from the axis and one chip for the series (“⟳ Wake Up · Daily 9:00a · in 3d”); tap it to zoom in.</li>
            <li>The <b>■ stop</b> on a favorite’s lane ends it here: an instant drops at Now and the time between is saved as a span (the lane moves over to the saved spans). The <b>pin</b> before the time is a lap: the same, and tracking goes on from the new instant (on a running stopwatch, its Lap). To stop tracking it without saving, tap the lane and use its <b>star</b>. Its <b>eye</b> sets when the lane shows: <b>Auto</b> (the default: while it starts within a few screens of Now, and always while it runs, a stopwatch, a todo or a countdown with its alarm to ring), at any zoom, only at some zooms (a Christmas countdown zoomed out to a week or more), or <b>List only</b> (in Favorites, not on the timeline); a favorite's Agenda row sets the same. <b>Count in</b> there reads its time to Now in <b>Weeks</b> (“12w 3d”), however long. Dismissing a timer’s alarm unfavorites its end.</li>
            <li><b>Alarms</b>: the bell tool on a selected chip adds an alarm, a bell beside the chip, selected with its tools under it (when it rings, sound). With its instant selected, <b>drag the bell earlier</b> to ring before the instant (say 15 minutes before a meeting), or later to ring after it (10 minutes after the rice goes on); typed, − is before and + after; for more warnings, the bell with a plus in a bell’s tools adds another, at the first free 5 minutes before (or after) the instant, never on top of one already set. Each one stays tied to its instant and moves with it. Tap a bell to type how long before, pick its <b>sound</b>, or delete it; a bell dragged off its instant (a past one too) has a 📌 that makes it an instant of its own where it rings, with the alarm. A bell with waves is an alarm (rings until answered); a bell with a music note is a chime (one sound, a notification). The same bells mark sounds in the pickers, the Agenda and the control bar. Zoomed out, bells close to their instant fold into its chip, one bell before it for warnings and one after for snoozes, each listing its offsets (🔔1m, 15m). An instant with an alarm still to ring can’t be hidden; answered alarms show as hollow bells when you select their instant.</li>
            <li><b>Snooze</b> adds another bell to the same instant (⟲): 5 minutes (a repeating todo can have its own length), until the instant starts (for a warning), or type a length or a time in the box beside it (“20m”, “4p”); or drag a ringing bell later to snooze until there. A warning before an instant never snoozes past it: it lands on the instant. <b>Cancel</b> is the opposite: the bell-slash tool on a selected chip cancels all its alarms, and a ringing alarm offers <b>Dismiss all</b>. Cancelled alarms that hadn’t rung are simply gone. Move an instant so an alarm it already answered is ahead again and that alarm rings again.</li>
            <li><b>Sounds</b>: an alarm rings with one of four tones (Classic, Beacon, Marimba, Klaxon) until you answer it, or it is one of two <b>chimes</b> (Glass, Clock strike): one sound, once, nothing to answer unless it is a todo’s, which has a ringing one’s buttons (it still shows a notification, and a card in the app). Pick the sound in the Alarm picker or a bell's tools, with ▶ to hear each and the gear for sound settings; Settings › Alarms › Sounds plays each one and sets what new alarms use. In the Android app each tone and chime is a notification category: <b>Change…</b> picks any sound for it, a file of your own too.</li>
            <li>In a browser, alarms ring while the app is open. The <a href={ANDROID_URL} target="_blank" rel="noreferrer">Android app</a> also rings them when it’s closed, and shows a running timer or stopwatch in the notifications. Its back button closes what you opened last, one thing a press (a menu, Settings, a habit’s page, an open Agenda row, the Agenda drawer, then the selection); with nothing open it puts the app in the background.</li>
            <li>Typing a time: digits fill from the right, so <b>930</b> is 9:30 and <b>13</b> is 13 minutes. A clock time starts with the hour: <b>9</b> is 9:00.</li>
            <li>Moving an instant (the arrows in a selected chip’s tools): drag the timeline, or tap the moving chip to type the time or an offset from Now. A lane in the cursor’s colour runs from where it was to where it is going, with how far (“+20m”); double-tap its chip to type how far to move it (it moves there; ✓ or Enter lands it).</li>
            <li>The page (<b>Add a note</b>) just past a selected or focused chip adds free text to an instant: details, what you did last time, links. A chip with a note ends in a page (tap it to see the note), and an unnamed one shows the note's first words. Selected or focused, the note sits under the chip's tools, one card with the chip; tap the page and chevron on the chip to fold it away or back, and tap the note to edit it there. Enter starts a new line; ✓ or a tap elsewhere saves (Ctrl+Enter too), Escape leaves it as it was, Undo takes a saved change back, and an empty note is removed. Notes show on Agenda rows too (a span's row shows its start's).</li>
            <li>The <b>eye</b> on a selected chip or an Agenda row opens its <b>Visibility</b>: Label, Mark and Hidden by zoom, Auto, or Hide everywhere (its spans stay).</li>
          </ul>
        </section>

        <section className="settings__group">
          <h3>Keyboard</h3>
          <table className="help__keys">
            <tbody>
              {KEYS.map(([keys, what]) => (
                <tr key={what}>
                  <th scope="row">{keys.map(k => <kbd key={k}>{k}</kbd>)}</th>
                  <td>{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="settings__group">
          <h3>Your data</h3>
          <p>
            Everything you save is stored only in this browser, on this device. Nothing is sent to a
            server or synced to a database, so it won’t appear on your other devices, and clearing
            this site’s data deletes it. To keep a copy or move it, use Settings › Data to export a backup. To start from a blank slate, Settings › Data › <b>Start over</b> resets the settings, deletes every alarm, deletes all the data, or all of it, once you type “reset” (Undo brings back deleted data and alarms, not settings).
            The Android app keeps its own copy, separate from the browser’s: move data between them the same way.
            The one exception is a zip code or city typed in Settings › Sky, which is looked up once at open-meteo.com.
          </p>
        </section>

        <section className="settings__group help__credit">
          <p>
            Made by <a href={AUTHOR_URL} target="_blank" rel="noreferrer">Michael Walker</a> ·{' '}
            <a href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a>
          </p>
          <AppVersion className="help__version mono" />
        </section>
      </div>
    </>,
    document.body,
  )
}
