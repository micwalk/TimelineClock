package com.micwalk.timelineclock;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the todo widgets and the page share (docs/prd_todo_import_widgets.md §3–4): the page's
 * snapshot of its todos, and an inbox of what the widgets asked for while the page wasn't
 * looking (text from quick add, todos ticked done, a todo to open), which the page drains
 * (TodoWidgetPlugin). Also each list widget's settings.
 */
final class TodoWidgetStore {

    private static final String PREFS = "todo_widgets";
    private static final String SNAPSHOT = "snapshot";
    private static final String ADDS = "adds";
    private static final String DONES = "dones";
    private static final String HANDED = "handed";
    private static final String OPEN = "open";
    private static final Object LOCK = new Object();

    private TodoWidgetStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray array(SharedPreferences p, String key) {
        try {
            return new JSONArray(p.getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    // --- The page's snapshot

    static void setSnapshot(Context c, String json) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            // Ticks the page has now taken in (done, or gone) need no marking any more.
            JSONArray dones = array(p, DONES);
            Set<String> open = new HashSet<>();
            try {
                JSONArray todos = new JSONObject(json).optJSONArray("todos");
                for (int k = 0; todos != null && k < todos.length(); k++) {
                    JSONObject t = todos.optJSONObject(k);
                    if (t != null && "open".equals(t.optString("status"))) open.add(t.optString("id"));
                }
            } catch (JSONException e) {
                return;
            }
            p.edit().putString(SNAPSHOT, json).putString(DONES, keepDones(dones, open).toString()).apply();
        }
    }

    /**
     * The ticks to keep once the page says which todos are `open`: those it hasn't taken yet, open or
     * not (waking up, it may pass a repeat's todo before it reads that it was done), and those it
     * took but still shows open.
     */
    static JSONArray keepDones(JSONArray dones, Set<String> open) {
        JSONArray keep = new JSONArray();
        for (int k = 0; k < dones.length(); k++) {
            JSONObject d = dones.optJSONObject(k);
            if (d != null && (!d.optBoolean("taken", false) || open.contains(d.optString("id")))) keep.put(d);
        }
        return keep;
    }

    static JSONObject snapshot(Context c) {
        try {
            return new JSONObject(prefs(c).getString(SNAPSHOT, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** What was done on a widget or a notification that the page hasn't shown done yet. */
    static JSONArray dones(Context c) {
        return array(prefs(c), DONES);
    }

    /** The snapshot as the list widgets show it: with what was answered on them or on notifications since (TodoWidgetFilter.answered). */
    static JSONObject shown(Context c) {
        Map<String, Long> moved = new HashMap<>();
        synchronized (AlarmStore.LOCK) {
            for (AlarmSpec s : AlarmStore.alarms(c).values()) if (s.movedTodo()) moved.put(s.todoId, s.at);
        }
        return TodoWidgetFilter.answered(snapshot(c), array(prefs(c), DONES), moved, ZoneId.systemDefault());
    }

    // --- The inbox

    /** Text from quick add (dictated or typed), for the page to read and show. */
    static void addText(Context c, String text) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            JSONArray adds = array(p, ADDS);
            try {
                adds.put(new JSONObject().put("text", text).put("at", System.currentTimeMillis()));
            } catch (JSONException e) {
                return;
            }
            p.edit().putString(ADDS, adds.toString()).apply();
        }
    }

    /**
     * A todo done at `at`, on a list widget or its alarm's notification (`choice`: what was done, "" not
     * said; `series`: the repeat counted from done it is of, "" none). False when it was already.
     */
    static boolean addDone(Context c, String id, long at, String choice, String series) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            JSONArray dones = array(p, DONES);
            for (int k = 0; k < dones.length(); k++) {
                JSONObject d = dones.optJSONObject(k);
                if (d != null && id.equals(d.optString("id"))) return false;
            }
            try {
                dones.put(new JSONObject().put("id", id).put("at", at).put("choice", choice).put("series", series));
            } catch (JSONException e) {
                return false;
            }
            p.edit().putString(DONES, dones.toString()).apply();
            return true;
        }
    }

    /**
     * What `id`, done, brought, for the widgets to show and the next Done to count from: its repeat's next
     * one (`all`'s first), whose alarm the app set (`key`: Repeats.nextKey, or the todo of one put ahead by
     * hand), and those put ahead by hand that moved (`moved`: { id, at, slot }).
     */
    static void setNext(Context c, String id, String key, String title, List<Repeats.Next> all) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            JSONArray dones = array(p, DONES);
            try {
                JSONArray moved = new JSONArray();
                for (Repeats.Next n : all) if (n.by != 0) moved.put(new JSONObject().put("id", n.todo).put("at", n.at).put("slot", n.slot));
                for (int k = 0; k < dones.length(); k++) {
                    JSONObject d = dones.optJSONObject(k);
                    if (d == null || !id.equals(d.optString("id"))) continue;
                    d.put("next", key).put("nextAt", all.get(0).at).put("title", title);
                    if (moved.length() > 0) d.put("moved", moved);
                }
            } catch (JSONException e) {
                return;
            }
            p.edit().putString(DONES, dones.toString()).apply();
        }
    }

    /** A todo to open ("" for the Todos tab), from a tap on a widget. */
    static void setOpen(Context c, String id) {
        prefs(c).edit().putString(OPEN, id == null ? "" : id).apply();
    }

    /** Todos done on a widget or a notification that the page hasn't shown done yet: their alarms stay quiet. */
    static Set<String> pendingDone(Context c) {
        Set<String> out = new HashSet<>();
        JSONArray dones = array(prefs(c), DONES);
        for (int k = 0; k < dones.length(); k++) {
            JSONObject d = dones.optJSONObject(k);
            if (d != null) out.add(d.optString("id"));
        }
        return out;
    }

    /**
     * What the widgets asked for, for the page; then forgotten (ticks stay marked as taken, so
     * the widget keeps them ticked until the page's next snapshot says they are done). A Done it was
     * given before but lost comes again (Handed; `have`: the keys it has, null when it doesn't say).
     */
    static JSONObject drain(Context c, Set<String> have) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            JSONObject out = new JSONObject();
            JSONArray dones = array(p, DONES);
            JSONArray fresh = new JSONArray();
            JSONArray marked = new JSONArray();
            JSONArray keep;
            try {
                for (int k = 0; k < dones.length(); k++) {
                    JSONObject d = dones.optJSONObject(k);
                    if (d == null) continue;
                    if (!d.optBoolean("taken", false)) {
                        fresh.put(new JSONObject().put("id", d.optString("id")).put("at", d.optLong("at")).put("choice", d.optString("choice", ""))
                            .put("series", d.optString("series", "")).put("key", d.optString("id") + "@" + d.optLong("at")));
                    }
                    marked.put(d.put("taken", true));
                }
                out.put("adds", array(p, ADDS));
                Handed h = new Handed(array(p, HANDED), fresh, have, Handed.RUN);
                keep = h.keep;
                if (h.give.length() > fresh.length()) Diag.log(c, "the page had lost " + (h.give.length() - fresh.length()) + " done: given again");
                out.put("dones", h.give);
                if (p.contains(OPEN)) out.put("open", p.getString(OPEN, ""));
            } catch (JSONException e) {
                return out;
            }
            p.edit().remove(ADDS).remove(OPEN).putString(DONES, marked.toString()).putString(HANDED, keep.toString()).apply();
            return out;
        }
    }

    // --- A list widget's settings

    static int statuses(Context c, int widgetId) {
        return prefs(c).getInt("statuses_" + widgetId, TodoWidgetFilter.DEFAULT_STATUSES);
    }

    static int days(Context c, int widgetId) {
        return prefs(c).getInt("days_" + widgetId, TodoWidgetFilter.DEFAULT_DAYS);
    }

    static void setFilter(Context c, int widgetId, int statuses, int days) {
        prefs(c).edit().putInt("statuses_" + widgetId, statuses).putInt("days_" + widgetId, days).apply();
    }

    static void forget(Context c, int widgetId) {
        prefs(c).edit().remove("statuses_" + widgetId).remove("days_" + widgetId).apply();
    }
}
