package com.micwalk.timelineclock;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Which todos a list widget shows, and how each reads (docs/prd_todo_import_widgets.md §4). Pure,
 * so it is tested off the device (TodoWidgetFilterTest). The page writes the snapshot
 * (src/domain/todoWidget.ts WidgetSnapshot); the widget filters it itself, so it stays right
 * across midnight and as its settings change without the page running.
 */
final class TodoWidgetFilter {

    static final int NOW = 1;
    static final int SCHEDULED = 2;
    static final int UNSCHEDULED = 4;
    static final int DONE = 8;
    static final int DEFAULT_STATUSES = NOW | SCHEDULED | UNSCHEDULED;
    /** Look ahead: today only. 0 is no limit. */
    static final int DEFAULT_DAYS = 1;
    /** A widget shows a screenful; more than this is never needed. */
    static final int MAX_ROWS = 80;

    private TodoWidgetFilter() {}

    /** One row: its todo, its name, what is under it, and whether its box is ticked. */
    static final class Row {
        final String id;
        final String name;
        final String sub;
        final boolean ticked;
        final int kind;
        final long sort;

        Row(String id, String name, String sub, boolean ticked, int kind, long sort) {
            this.id = id;
            this.name = name;
            this.sub = sub;
            this.ticked = ticked;
            this.kind = kind;
            this.sort = sort;
        }
    }

    /**
     * The page's snapshot with what was answered since, while it wasn't running: each of `dones`
     * ({ id, at, choice, next, nextAt, title, moved }: TodoWidgetStore) done, saying which choice it was, and
     * its repeat's next one, whose alarm the app set itself (Alarms.setNext), those put ahead by hand
     * where they moved; and todos snoozed on
     * their notification at their new times (`moved`, by todo). As the page will write them itself.
     */
    static JSONObject answered(JSONObject snapshot, JSONArray dones, Map<String, Long> moved, ZoneId zone) {
        JSONArray todos = snapshot == null ? null : snapshot.optJSONArray("todos");
        if (todos == null) return snapshot;
        try {
            List<JSONObject> list = new ArrayList<>();
            for (int k = 0; k < todos.length(); k++) {
                JSONObject t = todos.optJSONObject(k);
                if (t != null) list.add(new JSONObject(t.toString()));
            }
            JSONObject repeats = snapshot.optJSONObject("repeats");
            // Oldest first: the next one made by one may be done by a later one.
            for (int k = 0; k < dones.length(); k++) {
                JSONObject d = dones.optJSONObject(k);
                JSONObject t = d == null ? null : find(list, d.optString("id"));
                if (t == null) continue;
                String choice = d.optString("choice", "");
                if (!choice.isEmpty()) t.put("label", withChoice(t.optString("label", ""), choice, repeats, d.optString("id")));
                if ("open".equals(t.optString("status", "open"))) t.put("status", "done").put("closedAt", d.optLong("at", 0));
                JSONArray movedOn = d.optJSONArray("moved");
                for (int j = 0; movedOn != null && j < movedOn.length(); j++) {
                    JSONObject m = movedOn.optJSONObject(j);
                    JSONObject there = m == null ? null : find(list, m.optString("id"));
                    if (there != null) there.put("at", m.optLong("at")).put("clock", clock(m.optLong("at"), zone));
                }
                String next = d.optString("next", "");
                long at = d.optLong("nextAt", 0);
                if (next.isEmpty() || at <= 0 || find(list, next) != null) continue;
                JSONObject n = new JSONObject().put("id", next).put("label", d.optString("title", "")).put("status", "open")
                    .put("at", at).put("clock", clock(at, zone)).put("order", 0).put("repeats", true);
                if (t.has("durationMs")) n.put("durationMs", t.optLong("durationMs"));
                list.add(n);
            }
            for (JSONObject t : list) {
                Long at = moved.get(t.optString("id"));
                if (at != null && "open".equals(t.optString("status", "open"))) t.put("at", at.longValue()).put("clock", clock(at, zone));
            }
            return new JSONObject().put("todos", new JSONArray(list));
        } catch (JSONException e) {
            return snapshot;
        }
    }

    private static JSONObject find(List<JSONObject> list, String id) {
        for (JSONObject t : list) if (id.equals(t.optString("id"))) return t;
        return null;
    }

    /** A todo's name saying `choice`, instead of the one its plan said at its end (src/domain/choices.ts withChoice). */
    private static String withChoice(String label, String choice, JSONObject repeats, String id) {
        String series = Repeats.seriesOfTodo(repeats, id);
        JSONArray gaps = series.isEmpty() ? null : repeats.optJSONObject(series).optJSONArray("gaps");
        String name = label;
        for (int k = 0; gaps != null && k < gaps.length(); k++) {
            JSONObject g = gaps.optJSONObject(k);
            String said = g == null ? "" : g.optString("choice");
            if (said.isEmpty()) continue;
            if (name.equals(said)) name = "";
            else if (name.endsWith(" " + said)) name = name.substring(0, name.length() - said.length() - 1);
            if (!name.equals(label)) break;
        }
        return name.isEmpty() ? choice : name + " " + choice;
    }

    /** "4:00p", as the page writes it (src/domain/format.ts formatClockCompact). */
    static String clock(long at, ZoneId zone) {
        ZonedDateTime t = Instant.ofEpochMilli(at).atZone(zone);
        int h = t.getHour();
        return (h % 12 == 0 ? 12 : h % 12) + String.format(Locale.ROOT, ":%02d", t.getMinute()) + (h >= 12 ? "p" : "a");
    }

    /** The rows a widget shows: `statuses` (NOW | SCHEDULED | …), scheduled ones within `days` (0: all). */
    static List<Row> rows(JSONObject snapshot, int statuses, int days, long now, ZoneId zone) {
        List<Row> out = new ArrayList<>();
        JSONArray todos = snapshot == null ? null : snapshot.optJSONArray("todos");
        if (todos == null) return out;
        ZonedDateTime today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate().atStartOfDay(zone);
        long dayStart = today.toInstant().toEpochMilli();
        long horizon = days <= 0 ? Long.MAX_VALUE : today.plusDays(days).toInstant().toEpochMilli();
        for (int k = 0; k < todos.length(); k++) {
            JSONObject t = todos.optJSONObject(k);
            if (t == null) continue;
            String id = t.optString("id", "");
            if (id.isEmpty()) continue;
            String name = t.optString("label", "");
            String status = t.optString("status", "open");
            long dur = t.optLong("durationMs", 0);
            String len = dur > 0 ? " · " + length(dur) : "";
            if (!"open".equals(status)) {
                long closed = t.optLong("closedAt", 0);
                if ((statuses & DONE) == 0 || closed < dayStart) continue;
                String word = "done".equals(status) ? "✓ done" : "dropped".equals(status) ? "won't do" : "passed";
                out.add(new Row(id, name, word, true, DONE, -closed));
                continue;
            }
            boolean counting = t.optBoolean("counting", false);
            boolean hasAt = t.has("at");
            long at = t.optLong("at", 0);
            String clock = t.optString("clock", "");
            if (counting || (hasAt && at <= now)) {
                if ((statuses & NOW) == 0) continue;
                String sub = counting ? "▶ counting" : "since " + (clock.isEmpty() ? "" : clock);
                out.add(new Row(id, name, sub + len, false, NOW, counting ? Long.MIN_VALUE + at : at));
            } else if (hasAt) {
                if ((statuses & SCHEDULED) == 0 || at >= horizon) continue;
                String sub = dayWord(at, now, zone) + clock + (t.optBoolean("repeats", false) ? " ⟳" : "");
                out.add(new Row(id, name, sub + len, false, SCHEDULED, at));
            } else {
                if ((statuses & UNSCHEDULED) == 0) continue;
                String sub = t.optBoolean("paused", false) ? "⏸ paused" + len : dur > 0 ? length(dur) : "";
                out.add(new Row(id, name, sub, false, UNSCHEDULED, t.optLong("order", 0)));
            }
        }
        // Now, then scheduled by time, then unscheduled in their order, then done (latest first).
        Collections.sort(out, (a, b) -> a.kind != b.kind ? Integer.compare(a.kind, b.kind) : Long.compare(a.sort, b.sort));
        return out.size() > MAX_ROWS ? new ArrayList<>(out.subList(0, MAX_ROWS)) : out;
    }

    /**
     * When the rows next change by themselves, with no new snapshot: the soonest time ahead of an
     * open todo (it moves from Scheduled to Now), else the next midnight (today's look-ahead and
     * "Done today" move on). The widget redraws then (TodoListWidget.scheduleNext).
     */
    static long nextChange(JSONObject snapshot, long now, ZoneId zone) {
        long next = Instant.ofEpochMilli(now).atZone(zone).toLocalDate().plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
        JSONArray todos = snapshot == null ? null : snapshot.optJSONArray("todos");
        if (todos == null) return next;
        for (int k = 0; k < todos.length(); k++) {
            JSONObject t = todos.optJSONObject(k);
            if (t == null || !"open".equals(t.optString("status", "open")) || t.optBoolean("counting", false) || !t.has("at")) continue;
            long at = t.optLong("at", 0);
            if (at > now && at < next) next = at;
        }
        return next;
    }

    /** "", "Tomorrow ", "Fri ", "Nov 28 ": the day before a time, as the Todos tab says it. */
    static String dayWord(long at, long now, ZoneId zone) {
        LocalDate day = Instant.ofEpochMilli(at).atZone(zone).toLocalDate();
        LocalDate today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        if (day.equals(today)) return "";
        if (day.equals(today.plusDays(1))) return "Tomorrow ";
        if (day.isAfter(today) && day.isBefore(today.plusDays(7))) return day.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.getDefault()) + " ";
        return day.getMonth().getDisplayName(TextStyle.SHORT, Locale.getDefault()) + " " + day.getDayOfMonth() + " ";
    }

    /** "20m", "1h", "1h 30m". */
    static String length(long ms) {
        long min = Math.round(ms / 60_000.0);
        if (min < 60) return min + "m";
        long h = min / 60;
        long m = min % 60;
        return m == 0 ? h + "h" : h + "h " + m + "m";
    }

    /** A widget's settings in words, for its header ("Today · Now, Scheduled"). */
    static String summary(int statuses, int days) {
        List<String> parts = new ArrayList<>();
        if ((statuses & NOW) != 0) parts.add("Now");
        if ((statuses & SCHEDULED) != 0) parts.add("Scheduled");
        if ((statuses & UNSCHEDULED) != 0) parts.add("Unscheduled");
        if ((statuses & DONE) != 0) parts.add("Done");
        String ahead = (statuses & SCHEDULED) == 0 ? "" : days <= 0 ? "All days · " : days == 1 ? "Today · " : days + " days · ";
        return ahead + String.join(", ", parts);
    }
}
