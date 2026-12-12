# Handoff: repeats every N minutes or hours, end conditions, a second chime, distinct chime icon

Design agreed with the owner 2026-12-10. Target version 0.12.0. **Android app needs installing
again** (a new notification channel, Chime 2).

## Owner's decisions (2026-12-10)

| Question | Answer |
|---|---|
| Stored horizon for sub-daily occurrences | 2 days ahead (short bursts; won't run overnight with the app closed) |
| Shortest interval | 1 minute |
| Default sound | under 1 hour defaults to a chime (exactly hourly keeps the tone) |
| Sounds | a second chime slot (Chime 2) |
| Icons | tone and chime clearly distinct |
| Empty time box + a minutes repeat in the Alarm picker | means "starting now" (first one now + the interval) |
| Default visibility | lower for minutes series; **repeats' default visibility in general follows their frequency** |
| Settings choice of which chime frequent repeats default to | yes, add it |
| Chime icon | close to the normal alarm bell, less intense: the alarm (tone) a shaking bell, the chime plain |
| Minute/hour units for repeating todos | **todos use the same repeat module as everything else** (no units hidden) |

## Design (condensed from the agreed handoff)

- `Repeat` gains `{ kind: 'minutes', every: 1–1440, end?: 'HH:MM', days?: number[] }`.
  Windowed (`end`): slots from the series' `time` to `end` each day it runs, on the wall clock
  (`wallToEpoch`), a DST-skipped duplicate dropped; `end` after `time`, no window across midnight.
  Continuous (no `end`): elapsed time from the first occurrence (`firstTs + k·every`), jumped to
  directly, never walked. No sun anchor with `minutes`.
- `SeriesRecord.untilTs` (epoch ms, inclusive): exact end. "After N times" stores the Nth slot's
  ts; "For 4h" stores firstTs + 4h. `splitSeries` on a minutes series ends the old part with
  `untilTs = slotTs − 1`. Ends offered for every kind.
- Occurrence keys: day kinds "YYYY-MM-DD", minutes "YYYY-MM-DDTHH:MM" (wall clock in the series'
  zone), a fall-back repeat of a wall time gets "~2". Keys sort chronologically within a series.
  `OCCURRENCE_KEY` regex wherever `DATE_KEY` checked an occurrence; `occurrenceDate(key)`.
- One generator, `occurrencesBetween(s, from, to, max)`, under `nextOccurrence`,
  `virtualOccurrences`, `planOccurrences`, `occursAheadBefore`; `occursOn`/`occurrenceTs` take slot
  keys. Day kinds behave exactly as before.
- Planning: minutes series stored to min(now + 2 days, 96th slot ahead); seriesSync re-plans every
  5 minutes while one runs, and on resume/focus. Native: per-series cap of 12 natives for minutes
  series before the 64 cap; windowed local repeats send the slot's own wall date/time; continuous
  send none.
- RepeatPicker: units min and hours in front of days…; min steps 1, 2, 5, 10, 15, 20, 30, 45;
  hours 1–23; tap the number to type. Hours row (All day | start – end) for min/hours. Ends row
  (Never | After N times | For 4h (min/hours only) | On date [time]) with a "Last one …" line.
- Descriptions: "Every 20 min", "Every 2 hours, 10:00a–10:00p, weekdays", "Hourly", "…, until 2:00p".
- Sounds: `chime2` (`CHIMES`, `isChime`), "Chime 1"/"Chime 2"; `defaultSoundFor(repeat, …)`;
  Settings › Alarms "Frequent repeats sound"; web preset Ding-dong; Android channel "Chime 2"
  (res/raw/chime_2.ogg from scripts/render-tones.mjs), existing channel renamed "Chime 1".
- Icons: tone = a shaking alarm bell, chime = a plain bell (owner's pick); `MARKS.chime` for text.

## Progress

(kept up to date as work goes; see the bottom of this file)

- 2026-12-10: domain done (series.ts `minutes` repeat, slot keys, `untilTs`/`fromTs`,
  `occurrencesBetween`, ends helpers; seriesMinutes.test.ts). **Changed from the handoff:** a
  wall time's second pass (fall-back) is keyed "T01~20", not "T01:20~2": "~2" sorted the second
  1:20a before the first 1:40a; "~" in place of ":" sorts after every "01:xx" and before "02:00".
  `fromTs` added so a windowed series split at a slot doesn't remake that day's earlier slots.
- Planning (2 days / 96 slots), seriesSync every 5 min while a minutes repeat runs + resume/focus,
  occurrence-keyed actions (endAt/endBefore/rekey/minutesRule), setSeriesEnds, setSeriesTime,
  native per-series cap (12) and slot wall times, todos key regex.
- Sounds: chime2, isChime, defaultSoundFor, Settings "Repeats under an hour apart" (frequentSound),
  web preset Ding-dong, BellIcons.tsx (ToneBellIcon shaking, ChimeBellIcon plain).
- RepeatPicker: min/hours units, Hours row, Ends row; ⟳ tool and Alarm picker wired (starting now,
  ends as a length for recent alarms, sound follows the repeat until picked).
- Visibility by frequency (displayGroups `repeatPeriodMs`: Label ≈ 3 periods, Mark ≈ 300, nearest
  ladder stop); daily's default Mark went from 10 years to a year. At the phone's default zoom a
  20-minute chime series shows Marks, not chips (Label up to an hour).
- Android: Chime 2 channel (NotificationChannels CHIMES), chime_2.ogg rendered; Java compiles.
- Agenda rows and the control bar's instant button use the tone/chime bells too.
- Docs: AGENTS.md, Help, android.md, import skill (minutes examples, `untilTs`, `chime2`; checked
  against 0.12.0), CHANGELOG 0.12.0, version 0.12.0.
- Owner review (2026-12-10 afternoon): Every couldn't be unticked (fixed); the picker became three
  modes, Once | Calendar | Interval (Between and Only on are an interval's); Ends are ticks that
  combine (Occurrences / Duration / Until, whichever first), kept on the series as `endsBy` and
  counted again on rule changes. Owner kept as is: Marks at default zoom for frequent chimes, daily
  Mark 1y, starting-now's odd minutes, first ring one interval out.
- Phase 3 done: the Todos box and dictation read "every 20 min", "every 2h", "hourly", "every half
  hour", "9a-9p" / "between 9a and 9p", "for 4h" (an end when longer than the interval, else the
  todo's length), "10 times", "until 6p"; no time starts now. Tests: todoRepeatPhrases.test.ts.
