package com.micwalk.timelineclock;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class TodoWidgetFilterTest {

    private static final ZoneId ZONE = ZoneId.of("America/Los_Angeles");
    private static final long MIN = 60_000L;

    /** Wed Nov 25 2026 at h:m, local. */
    private static long at(int day, int h, int m) {
        return LocalDateTime.of(2026, 11, day, h, m).atZone(ZONE).toInstant().toEpochMilli();
    }

    private static final long NOW = at(25, 12, 0);

    private static JSONObject todo(String id, String status) throws Exception {
        return new JSONObject().put("id", id).put("label", id).put("status", status).put("order", 0);
    }

    private static JSONObject snapshot(JSONObject... todos) throws Exception {
        JSONArray a = new JSONArray();
        for (JSONObject t : todos) a.put(t);
        return new JSONObject().put("v", 1).put("todos", a);
    }

    private static List<String> lines(List<TodoWidgetFilter.Row> rows) {
        List<String> out = new ArrayList<>();
        for (TodoWidgetFilter.Row r : rows) out.add((r.ticked ? "[x] " : "[ ] ") + r.name + (r.sub.isEmpty() ? "" : " | " + r.sub));
        return out;
    }

    private JSONObject sample() throws Exception {
        return snapshot(
            todo("waiting", "open").put("at", at(25, 7, 0)).put("clock", "7:00a"),
            todo("counting", "open").put("at", at(25, 11, 0)).put("clock", "11:00a").put("counting", true),
            todo("later today", "open").put("at", at(25, 16, 0)).put("clock", "4:00p").put("durationMs", 20 * MIN),
            todo("tomorrow", "open").put("at", at(26, 9, 0)).put("clock", "9:00a").put("repeats", true),
            todo("next week", "open").put("at", at(30, 9, 0)).put("clock", "9:00a"),
            todo("list", "open").put("order", 2),
            todo("paused", "open").put("order", 1).put("paused", true).put("durationMs", 90 * MIN),
            todo("done today", "done").put("closedAt", at(25, 10, 0)),
            todo("done yesterday", "done").put("closedAt", at(24, 10, 0)),
            todo("dropped", "dropped").put("closedAt", at(25, 11, 0)));
    }

    @Test
    public void defaultShowsNowTodayAndTheList() throws Exception {
        List<TodoWidgetFilter.Row> rows = TodoWidgetFilter.rows(sample(), TodoWidgetFilter.DEFAULT_STATUSES, 1, NOW, ZONE);
        assertEquals(List.of(
            "[ ] counting | ▶ counting",
            "[ ] waiting | since 7:00a",
            "[ ] later today | 4:00p · 20m",
            "[ ] paused | ⏸ paused · 1h 30m",
            "[ ] list"), lines(rows));
    }

    @Test
    public void lookAheadAndDone() throws Exception {
        int scheduledAndDone = TodoWidgetFilter.SCHEDULED | TodoWidgetFilter.DONE;
        assertEquals(List.of(
            "[ ] later today | 4:00p · 20m",
            "[ ] tomorrow | Tomorrow 9:00a ⟳",
            "[x] dropped | won't do",
            "[x] done today | ✓ done"), lines(TodoWidgetFilter.rows(sample(), scheduledAndDone, 3, NOW, ZONE)));
        assertEquals(3, TodoWidgetFilter.rows(sample(), TodoWidgetFilter.SCHEDULED, 0, NOW, ZONE).size());
    }

    @Test
    public void aTickedTodoShowsDoneUntilThePageSaysSo() throws Exception {
        JSONObject shown = TodoWidgetFilter.answered(sample(), new JSONArray().put(done("list", NOW, "")), Map.of(), ZONE);
        assertEquals(List.of("[ ] paused | ⏸ paused · 1h 30m"), lines(TodoWidgetFilter.rows(shown, TodoWidgetFilter.UNSCHEDULED, 1, NOW, ZONE)));
        assertEquals("[x] list | ✓ done", lines(TodoWidgetFilter.rows(shown, TodoWidgetFilter.DONE, 1, NOW, ZONE)).get(0));
    }

    private static JSONObject done(String id, long at, String choice) throws Exception {
        return new JSONObject().put("id", id).put("at", at).put("choice", choice);
    }

    /** One with two choices, due at 11:55, its plan saying `label`. */
    private static JSONObject dynamic(String label) throws Exception {
        JSONArray gaps = new JSONArray().put(new JSONObject().put("choice", "Short")).put(new JSONObject().put("choice", "Long"));
        return snapshot(todo("t1", "open").put("label", label).put("at", at(25, 11, 55)).put("clock", "11:55a").put("repeats", true))
            .put("repeats", new JSONObject().put("s1", new JSONObject().put("todo", "t1").put("title", "Water").put("gaps", gaps)));
    }

    @Test
    public void doneOnItsNotificationSaysWhichAndShowsTheNextOne() throws Exception {
        int all = TodoWidgetFilter.DEFAULT_STATUSES | TodoWidgetFilter.DONE;
        String next = Repeats.nextKey("s1", at(25, 12, 4));
        JSONArray dones = new JSONArray().put(done("t1", NOW, "Long").put("next", next).put("nextAt", at(25, 12, 4)).put("title", "Water"));
        for (String label : List.of("Water", "Water Short")) {
            JSONObject shown = TodoWidgetFilter.answered(dynamic(label), dones, Map.of(), ZONE);
            assertEquals(List.of("[ ] Water | 12:04p ⟳", "[x] Water Long | ✓ done"), lines(TodoWidgetFilter.rows(shown, all, 1, NOW, ZONE)));
            // It moves to Now when it comes.
            assertEquals(at(25, 12, 4), TodoWidgetFilter.nextChange(shown, NOW, ZONE));
        }
        // That one done too, the app still closed.
        long later = at(25, 12, 5);
        dones.put(done(next, later, "Short").put("next", Repeats.nextKey("s1", at(25, 12, 7))).put("nextAt", at(25, 12, 7)).put("title", "Water"));
        assertEquals(List.of("[ ] Water | 12:07p ⟳", "[x] Water Short | ✓ done", "[x] Water Long | ✓ done"),
            lines(TodoWidgetFilter.rows(TodoWidgetFilter.answered(dynamic("Water"), dones, Map.of(), ZONE), all, 1, later, ZONE)));
    }

    @Test
    public void snoozedOnItsNotificationItIsAtItsNewTime() throws Exception {
        AlarmSpec s = new AlarmSpec();
        s.todoId = "t1";
        s.done = true;
        assertFalse(s.movedTodo());
        s.snoozes = 1;
        assertTrue(s.movedTodo());
        // A warning's snooze is only a reminder.
        s.done = false;
        assertFalse(s.movedTodo());
        JSONObject shown = TodoWidgetFilter.answered(dynamic("Water"), new JSONArray(), Map.of("t1", at(25, 12, 5)), ZONE);
        assertEquals(List.of("[ ] Water | 12:05p ⟳"), lines(TodoWidgetFilter.rows(shown, TodoWidgetFilter.DEFAULT_STATUSES, 1, NOW, ZONE)));
    }

    @Test
    public void clockReadsAsThePageWritesIt() {
        assertEquals("12:05a", TodoWidgetFilter.clock(at(25, 0, 5), ZONE));
        assertEquals("12:00p", TodoWidgetFilter.clock(at(25, 12, 0), ZONE));
        assertEquals("10:39p", TodoWidgetFilter.clock(at(25, 22, 39), ZONE));
    }

    @Test
    public void wordsForLengthsAndSettings() {
        assertEquals("20m", TodoWidgetFilter.length(20 * MIN));
        assertEquals("1h", TodoWidgetFilter.length(60 * MIN));
        assertEquals("Today · Now, Scheduled", TodoWidgetFilter.summary(TodoWidgetFilter.NOW | TodoWidgetFilter.SCHEDULED, 1));
        assertEquals("Unscheduled", TodoWidgetFilter.summary(TodoWidgetFilter.UNSCHEDULED, 7));
    }

    @Test
    public void nextChangeIsTheSoonestTimeAheadOrMidnight() throws Exception {
        // "later today" at 4:00p is the soonest open todo ahead (done and passed times don't count).
        assertEquals(at(25, 16, 0), TodoWidgetFilter.nextChange(sample(), NOW, ZONE));
        // Past it, tomorrow's 9:00a is after midnight: midnight comes first.
        assertEquals(at(26, 0, 0), TodoWidgetFilter.nextChange(sample(), at(25, 16, 0), ZONE));
        assertEquals(at(26, 0, 0), TodoWidgetFilter.nextChange(null, NOW, ZONE));
    }

    @Test
    public void aDoneThePageHasNotReadYetIsKeptWhateverItSaysIsOpen() throws Exception {
        JSONArray dones = new JSONArray()
            .put(new JSONObject().put("id", "passed").put("at", NOW))
            .put(new JSONObject().put("id", "taken").put("at", NOW).put("taken", true))
            .put(new JSONObject().put("id", "stillOpen").put("at", NOW).put("taken", true));
        JSONArray keep = TodoWidgetStore.keepDones(dones, Collections.singleton("stillOpen"));
        List<String> ids = new ArrayList<>();
        for (int k = 0; k < keep.length(); k++) ids.add(keep.getJSONObject(k).getString("id"));
        assertEquals(List.of("passed", "stillOpen"), ids);
    }
}
