package com.micwalk.timelineclock;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Pure decisions for repeating todos while the page isn't running (unit tested in RepeatsTest):
 * when one rings again until done, and when the next one is once it was done on its notification.
 * The same rules as the page's (src/domain/series.ts planNext, src/domain/nativeRepeats.ts), which
 * makes the real one, at the same time, once it wakes.
 */
final class Repeats {

    /** The key (and todo id) of an alarm set here: "next:<series>:<when>". */
    static final String NEXT = "next:";

    private static final long MINUTE = 60_000L;

    private Repeats() {}

    static ZoneId zone(String id) {
        try {
            return id == null || id.isEmpty() ? ZoneId.systemDefault() : ZoneId.of(id);
        } catch (DateTimeException e) {
            return ZoneId.systemDefault();
        }
    }

    /** `ts`, or, in quiet hours ("23:00-08:00,13:00-14:00", over midnight too), when they end. */
    static long hold(long ts, String quiet, ZoneId zone) {
        if (quiet == null || quiet.isEmpty()) return ts;
        long at = ts;
        // Quiet hours that run into each other are one: held again until nothing holds it.
        for (int n = 0; n < 8; n++) {
            long end = endOfQuiet(at, quiet, zone);
            if (end <= at) return at;
            at = end;
        }
        return at;
    }

    private static long endOfQuiet(long ts, String quiet, ZoneId zone) {
        LocalDate day = Instant.ofEpochMilli(ts).atZone(zone).toLocalDate();
        long out = 0;
        for (String q : quiet.split(",")) {
            int dash = q.indexOf('-');
            if (dash < 0) continue;
            try {
                LocalTime from = LocalTime.parse(q.substring(0, dash));
                LocalTime to = LocalTime.parse(q.substring(dash + 1));
                for (int back = 1; back >= 0; back--) {
                    LocalDate d = day.minusDays(back);
                    long start = d.atTime(from).atZone(zone).toInstant().toEpochMilli();
                    long end = (to.isAfter(from) ? d : d.plusDays(1)).atTime(to).atZone(zone).toInstant().toEpochMilli();
                    if (start < ts && ts < end) out = Math.max(out, end);
                }
            } catch (DateTimeException e) {
                // Not a time: no quiet hours.
            }
        }
        return out;
    }

    /** When an unanswered alarm rings again: `nagMs` on, out of its quiet hours; 0 when it doesn't (the repeat's next one is there by then). */
    static long nagAt(AlarmSpec s, long now) {
        if (s.nagMs <= 0) return 0;
        long at = hold(now + s.nagMs, s.quiet, zone(s.zone));
        return s.nagUntil > 0 && at >= s.nagUntil ? 0 : at;
    }

    /** One that comes after one done: a new one (`todo` ""), or one put there by hand (its todo's id), `by` later than it was. */
    static final class Next {
        final long at;
        final String todo;
        /** How much later it moves, ms (0: it stays), and the slot it stands for then. */
        final long by;
        final long slot;

        Next(long at, String todo, long by, long slot) {
            this.at = at;
            this.todo = todo;
            this.by = by;
            this.slot = slot;
        }
    }

    /** One stored beside the one to do: put there by hand, or skipped (`slot`: where it was forecast; `says`: the choice picked for it). */
    private static final class Ahead {
        long at;
        long slot;
        final String todo;
        final String says;
        final boolean skipped;

        Ahead(JSONObject a) {
            at = a.optLong("at", 0);
            slot = a.optLong("slot", at);
            todo = a.optString("todo", "");
            says = a.optString("says", "");
            skipped = a.optBoolean("skipped", false);
        }
    }

    /**
     * What comes after `todoId`, one of the repeat `r` (the page's NativeRepeat), done at `done` with
     * `choice` ("" none said: the one picked for it ahead, if any): its gap from then, out of quiet hours.
     * One put there by hand that stands for it is it, moved on when it would come too soon, and so are
     * those after it in their turn; one skipped about then lets that turn go by. The next one first; none:
     * nothing to set. `dones`: what was done here since the page last ran (TodoWidgetStore), this one too.
     * The page's own rule: src/domain/series.ts planNext, store/actions.ts makeNext.
     */
    static List<Next> next(JSONObject r, String seriesId, String todoId, String choice, long done, JSONArray dones) {
        List<Next> out = new ArrayList<>();
        Map<String, JSONObject> moved = new HashMap<>();
        Set<String> closed = new HashSet<>();
        Set<String> made = new HashSet<>();
        closed.add(todoId);
        for (int k = 0; k < dones.length(); k++) {
            JSONObject d = dones.optJSONObject(k);
            if (d == null) continue;
            closed.add(d.optString("id"));
            if (seriesId.equals(seriesOf(d.optString("next")))) made.add(d.optString("next"));
            JSONArray m = d.optJSONArray("moved");
            for (int j = 0; m != null && j < m.length(); j++) {
                JSONObject o = m.optJSONObject(j);
                if (o != null) moved.put(o.optString("id"), o);
            }
        }
        // Another is still to do: the next comes once that one is done.
        if (!closed.contains(r.optString("todo")) || !closed.containsAll(made)) return out;
        List<Ahead> rest = new ArrayList<>();
        String said = choice.isEmpty() && todoId.equals(r.optString("todo")) ? r.optString("says", "") : choice;
        JSONArray ahead = r.optJSONArray("ahead");
        for (int k = 0; ahead != null && k < ahead.length(); k++) {
            JSONObject o = ahead.optJSONObject(k);
            if (o == null) continue;
            Ahead a = new Ahead(o);
            if (!a.todo.isEmpty() && a.todo.equals(todoId) && choice.isEmpty()) said = a.says;
            if (!a.todo.isEmpty() && closed.contains(a.todo)) continue;
            JSONObject m = moved.get(a.todo);
            if (m != null) {
                a.at = m.optLong("at", a.at);
                a.slot = m.optLong("slot", a.slot);
            }
            if (a.at <= done && !a.skipped) return out;
            if (a.at > done) rest.add(a);
        }
        rest.sort((a, b) -> Long.compare(a.at, b.at));

        long gap = gapOf(r, said, r.optLong("every", 0));
        long from = done;
        for (;;) {
            long first = turn(r, said, gap, from);
            int k = takesTurn(rest, first, gap, shortestGap(r));
            if (k < 0) {
                if (out.isEmpty() && first > 0 && !allMade(r, dones, seriesId)) out.add(new Next(first, "", 0, first));
                return out;
            }
            Ahead a = rest.get(k);
            rest = new ArrayList<>(rest.subList(k + 1, rest.size()));
            if (a.skipped) {
                // That turn goes by, the beat kept: as far on again from it, not from the time skipped.
                from = first;
                continue;
            }
            // Done late, it would come too soon: it moves as far as it must (put sooner on purpose, it stays that much sooner).
            long least = first <= 0 ? a.at : first + Math.min(0, a.at - a.slot);
            if (least <= a.at) {
                if (out.isEmpty()) out.add(new Next(a.at, a.todo, 0, a.slot));
                return out;
            }
            out.add(new Next(least, a.todo, least - a.at, first));
            // Those after it keep their gaps too: from it, done on time, as what was picked for it says.
            rest.removeIf(x -> x.skipped && x.at <= least);
            from = least;
            if (!a.says.isEmpty()) {
                said = a.says;
                gap = gapOf(r, said, gap);
            }
        }
    }

    private static long gapOf(JSONObject r, String choice, long usual) {
        JSONArray gaps = r.optJSONArray("gaps");
        for (int k = 0; !choice.isEmpty() && gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            if (g != null && choice.equals(g.optString("choice"))) return g.optLong("ms", usual);
        }
        return usual;
    }

    /** The shortest its gaps get: its own, or a choice's. */
    private static long shortestGap(JSONObject r) {
        long out = r.optLong("every", 0);
        JSONArray gaps = r.optJSONArray("gaps");
        for (int k = 0; gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            if (g != null) out = Math.min(out, g.optLong("ms", out));
        }
        return out;
    }

    /** Which of those ahead takes the turn that would come at `first` (0: none comes, the repeat is over); -1: none does (series.ts takesTurn). */
    private static int takesTurn(List<Ahead> rest, long first, long gap, long shortest) {
        for (int k = 0; k < rest.size(); k++) {
            Ahead a = rest.get(k);
            if (!a.skipped) return first <= 0 || first >= a.slot || first > a.at - gap ? k : -1;
            if (first > 0 && Math.abs(first - a.at) < shortest) return k;
        }
        return -1;
    }

    /** The turn after one done at `from` with `said`, `gap` on: worked out here by the minute, looked up by the day otherwise (the page's `turns`). 0: past its end. */
    private static long turn(JSONObject r, String said, long gap, long from) {
        ZoneId zone = zone(r.optString("zone", ""));
        JSONObject turns = r.optJSONObject("turns");
        long at;
        if (turns != null) {
            JSONObject by = turns.optJSONObject(said);
            if (by == null) by = turns.optJSONObject("");
            at = by == null ? 0 : turnOn(by, Instant.ofEpochMilli(from).atZone(zone).toLocalDate(), zone);
        } else {
            String quiet = r.optString("quiet", "");
            at = onDays(r, after(from, gap, quiet, zone), quiet, zone);
        }
        long until = r.optLong("until", 0);
        return until > 0 && at > until ? 0 : at;
    }

    /** When the next is, done on `day`: past the days the page worked out (the app not opened for weeks), as long after it as after the last of them. */
    private static long turnOn(JSONObject by, LocalDate day, ZoneId zone) {
        String key = day.toString();
        if (by.has(key)) return by.optLong(key, 0);
        String last = "";
        for (Iterator<String> it = by.keys(); it.hasNext(); ) {
            String k = it.next();
            if (k.compareTo(key) < 0 && k.compareTo(last) > 0) last = k;
        }
        if (last.isEmpty()) return 0;
        long days = LocalDate.parse(last).until(day, ChronoUnit.DAYS);
        return Instant.ofEpochMilli(by.optLong(last, 0)).atZone(zone).plusDays(days).toInstant().toEpochMilli();
    }

    /** Only on some days: `ts`, or the first after it on its beat (its usual gap apart) on one of them (series.ts beatDay). 0: none. */
    private static long onDays(JSONObject r, long ts, String quiet, ZoneId zone) {
        JSONArray days = r.optJSONArray("days");
        if (days == null || days.length() == 0) return ts;
        Set<Integer> on = new HashSet<>();
        for (int k = 0; k < days.length(); k++) on.add(days.optInt(k));
        // The hours after midnight before the quiet ones end belong to the evening before.
        LocalTime morning = null;
        for (String q : quiet.split(",")) {
            int dash = q.indexOf('-');
            if (dash < 0) continue;
            try {
                LocalTime to = LocalTime.parse(q.substring(dash + 1));
                if (!to.isAfter(LocalTime.NOON) && (morning == null || to.isBefore(morning))) morning = to;
            } catch (DateTimeException e) {
                // Not a time: no quiet hours.
            }
        }
        long every = Math.max(MINUTE, r.optLong("every", MINUTE));
        // A week of every minute at most.
        for (int n = 0; n <= 8 * 24 * 60; n++) {
            ZonedDateTime t = Instant.ofEpochMilli(ts).atZone(zone);
            LocalDate day = morning != null && t.toLocalTime().isBefore(morning) ? t.toLocalDate().minusDays(1) : t.toLocalDate();
            if (on.contains(day.getDayOfWeek().getValue() % 7)) return ts;
            ts = hold(ts + every, quiet, zone);
        }
        return 0;
    }

    private static long after(long from, long gap, String quiet, ZoneId zone) {
        // On the nearest minute, as the page's (series.ts restartAfterDone).
        return hold((from + gap + MINUTE / 2) / MINUTE * MINUTE, quiet, zone);
    }

    static String nextKey(String seriesId, long at) {
        return NEXT + seriesId + ":" + at;
    }

    /** The series of a key made by nextKey; "" for any other. */
    static String seriesOf(String key) {
        int end = key == null ? -1 : key.lastIndexOf(':');
        return key != null && key.startsWith(NEXT) && end > NEXT.length() ? key.substring(NEXT.length(), end) : "";
    }

    /** The series a todo is of, in the page's snapshot (its `repeats`): its one to do, one put ahead, or one made here; "" when none. */
    static String seriesOfTodo(JSONObject repeats, String todoId) {
        if (repeats == null || todoId == null || todoId.isEmpty()) return "";
        String own = seriesOf(todoId);
        if (!own.isEmpty()) return repeats.optJSONObject(own) != null ? own : "";
        for (Iterator<String> it = repeats.keys(); it.hasNext(); ) {
            String id = it.next();
            JSONObject r = repeats.optJSONObject(id);
            if (r == null) continue;
            if (todoId.equals(r.optString("todo"))) return id;
            JSONArray ahead = r.optJSONArray("ahead");
            for (int k = 0; ahead != null && k < ahead.length(); k++) {
                JSONObject a = ahead.optJSONObject(k);
                if (a != null && todoId.equals(a.optString("todo"))) return id;
            }
        }
        return "";
    }

    /** Whether `r` has had as many as its Occurrences allow (its `left`), with the next ones set here since the page last ran (`dones`). */
    static boolean allMade(JSONObject r, JSONArray dones, String seriesId) {
        if (!r.has("left")) return false;
        int made = 0;
        for (int k = 0; k < dones.length(); k++) {
            JSONObject d = dones.optJSONObject(k);
            if (d != null && seriesId.equals(seriesOf(d.optString("next")))) made++;
        }
        return made >= r.optInt("left");
    }

    /** The alarms of the next one, at `at` ("3:00 PM": `clock`): its repeat's (`alarms`; absent: one, at its time), those still ahead of `now`. */
    static List<AlarmSpec> nextSpecs(String seriesId, JSONObject r, long at, String clock, long now) {
        List<AlarmSpec> out = new ArrayList<>();
        JSONArray alarms = r.optJSONArray("alarms");
        if (alarms == null) {
            out.add(nextSpec(seriesId, r, at, null, clock));
            return out;
        }
        for (int k = 0; k < alarms.length(); k++) {
            JSONObject a = alarms.optJSONObject(k);
            if (a != null && at - a.optLong("ms", 0) > now) out.add(nextSpec(seriesId, r, at, a, clock));
        }
        return out;
    }

    /** One of them, answered and ringing again like the one before it: `alarm` from the page ({ ms, title, text }), null for the one at its time. */
    private static AlarmSpec nextSpec(String seriesId, JSONObject r, long at, JSONObject alarm, String clock) {
        long before = alarm == null ? 0 : alarm.optLong("ms", 0);
        AlarmSpec s = new AlarmSpec();
        s.todoId = nextKey(seriesId, at);
        s.instantId = before == 0 ? s.todoId : s.todoId + "#" + before;
        s.id = Math.max(1, s.instantId.hashCode() & 0x7fffffff);
        s.at = at - before;
        s.title = r.optString("title", "Alarm");
        s.ringText = "Due " + clock;
        if (before != 0) {
            s.title = alarm.optString("title", s.title);
            s.ringText = alarm.optString("text", "") + " · " + clock;
        }
        s.sound = NotificationChannels.forSound(r.optString("sound", "tone1"));
        s.snoozeMs = r.optLong("snoozeMs", 0);
        // A warning only says it is coming: no Done on it, and it doesn't ring again.
        if (before > 0) return s;
        s.done = true;
        StringBuilder words = new StringBuilder();
        JSONArray gaps = r.optJSONArray("gaps");
        for (int k = 0; gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            if (g != null) words.append(words.length() > 0 ? "\n" : "").append(g.optString("choice"));
        }
        s.choices = words.toString();
        s.nagMs = r.optLong("nagMs", 0);
        s.quiet = r.optString("quiet", "");
        s.zone = r.optString("zone", "");
        return s;
    }
}
