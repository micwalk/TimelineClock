package com.micwalk.timelineclock;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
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

    /**
     * When the next one of `r` (the page's NativeRepeat) is, done at `done` with `choice` (""
     * none said): its gap from then, out of quiet hours. 0: none to set (one put there by hand is
     * next and has its alarm, or the repeat is over).
     */
    static long nextAt(JSONObject r, String choice, long done) {
        JSONObject gap = null;
        JSONArray gaps = r.optJSONArray("gaps");
        for (int k = 0; gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            if (g != null && !choice.isEmpty() && choice.equals(g.optString("choice"))) gap = g;
        }
        long until = r.optLong("until", 0);
        long every = r.optLong("every", 0);
        if (every <= 0) {
            long at = gap != null ? gap.optLong("at", 0) : r.optLong("at", 0);
            return at > done && (until <= 0 || at <= until) ? at : 0;
        }
        String quiet = r.optString("quiet", "");
        ZoneId zone = zone(r.optString("zone", ""));
        long usual = gap != null ? gap.optLong("ms", every) : every;
        long shortest = every;
        for (int k = 0; gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            if (g != null) shortest = Math.min(shortest, g.optLong("ms", every));
        }
        long from = done;
        long first = after(from, usual, quiet, zone);
        JSONArray ahead = r.optJSONArray("ahead");
        for (int k = 0; ahead != null && k < ahead.length(); k++) {
            JSONObject a = ahead.optJSONObject(k);
            if (a == null) continue;
            long at = a.optLong("at", 0);
            boolean skipped = a.optBoolean("skipped", false);
            if (skipped && at <= done) continue;
            if (skipped) {
                // A time let go: it only takes a turn that comes about then (series.ts takesTurn).
                if (Math.abs(first - at) >= shortest) continue;
                // That turn goes by, the beat kept: as far on again from it, not from the time skipped.
                from = first;
                first = after(from, usual, quiet, zone);
                continue;
            }
            // It stands for this one: put there in its place, or less than a step after it.
            if (first < a.optLong("slot", at) && first <= at - usual) break;
            return 0;
        }
        return until > 0 && first > until ? 0 : first;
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

    /** The series a todo is the one to do of, in the page's snapshot (its `repeats`); "" when none. */
    static String seriesOfTodo(JSONObject repeats, String todoId) {
        if (repeats == null || todoId == null || todoId.isEmpty()) return "";
        String own = seriesOf(todoId);
        if (!own.isEmpty()) return repeats.optJSONObject(own) != null ? own : "";
        for (java.util.Iterator<String> it = repeats.keys(); it.hasNext(); ) {
            String id = it.next();
            JSONObject r = repeats.optJSONObject(id);
            if (r != null && todoId.equals(r.optString("todo"))) return id;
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

    /** The next one's alarm at `at`, answered and ringing again like the one before it. */
    static AlarmSpec nextSpec(String seriesId, JSONObject r, long at, String ringText) {
        AlarmSpec s = new AlarmSpec();
        s.instantId = nextKey(seriesId, at);
        s.id = Math.max(1, s.instantId.hashCode() & 0x7fffffff);
        s.at = at;
        s.title = r.optString("title", "Alarm");
        s.ringText = ringText;
        s.sound = NotificationChannels.forSound(r.optString("sound", "tone1"));
        s.todoId = s.instantId;
        s.done = true;
        StringBuilder words = new StringBuilder();
        JSONArray gaps = r.optJSONArray("gaps");
        for (int k = 0; gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            if (g != null) words.append(words.length() > 0 ? "\n" : "").append(g.optString("choice"));
        }
        s.choices = words.toString();
        s.snoozeMs = r.optLong("snoozeMs", 0);
        s.nagMs = r.optLong("nagMs", 0);
        s.quiet = r.optString("quiet", "");
        s.zone = r.optString("zone", "");
        return s;
    }
}
