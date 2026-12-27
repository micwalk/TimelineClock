package com.micwalk.timelineclock;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.time.LocalDateTime;
import java.time.ZoneId;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

/** The page's side of the same cases: src/domain/nativeRepeats.test.ts. */
public class RepeatsTest {

    private static final String LA = "America/Los_Angeles";
    private static final ZoneId ZONE = ZoneId.of(LA);
    private static final long MIN = 60_000L;
    private static final long H = 60 * MIN;

    private static long t(String local) {
        return LocalDateTime.parse(local).atZone(ZONE).toInstant().toEpochMilli();
    }

    private static JSONObject repeat() throws JSONException {
        return new JSONObject().put("todo", "t1").put("title", "Med A").put("sound", "tone2").put("every", 3 * H)
            .put("gaps", new JSONArray().put(new JSONObject().put("choice", "4").put("ms", 3 * H)).put(new JSONObject().put("choice", "8").put("ms", 6 * H)))
            .put("quiet", "23:00-08:00").put("zone", LA).put("snoozeMs", 15 * MIN).put("nagMs", 15 * MIN);
    }

    @Test
    public void whatWasDoneSetsTheNextOne() throws JSONException {
        long done = t("2026-12-26T12:00:20");
        assertEquals(t("2026-12-26T15:00:00"), Repeats.nextAt(repeat(), "4", done));
        assertEquals(t("2026-12-26T18:00:00"), Repeats.nextAt(repeat(), "8", done));
        assertEquals(t("2026-12-26T15:00:00"), Repeats.nextAt(repeat(), "", done));
        assertEquals("the nearest minute", t("2026-12-26T15:01:00"), Repeats.nextAt(repeat(), "4", t("2026-12-26T12:00:30")));
    }

    @Test
    public void quietHoursHoldItUntilTheyEnd() throws JSONException {
        assertEquals(t("2026-12-27T08:00:00"), Repeats.nextAt(repeat(), "8", t("2026-12-26T19:00:00")));
        assertEquals(t("2026-12-27T08:00:00"), Repeats.nextAt(repeat(), "4", t("2026-12-27T01:00:00")));
        // On their edges it isn't in them.
        assertEquals(t("2026-12-26T23:00:00"), Repeats.hold(t("2026-12-26T23:00:00"), "23:00-08:00", ZONE));
        assertEquals(t("2026-12-27T08:00:00"), Repeats.hold(t("2026-12-27T08:00:00"), "23:00-08:00", ZONE));
        // Two that run into each other are one.
        assertEquals(t("2026-12-27T10:00:00"), Repeats.hold(t("2026-12-27T01:00:00"), "23:00-08:00,07:30-10:00", ZONE));
        assertEquals(5, Repeats.hold(5, "junk", ZONE));
    }

    @Test
    public void onePutAheadOrSkippedCounts() throws JSONException {
        long done = t("2026-12-26T12:00:00");
        JSONObject placed = new JSONObject().put("at", t("2026-12-26T16:00:00")).put("slot", t("2026-12-26T15:00:00"));
        assertEquals("it has its own alarm", 0, Repeats.nextAt(repeat().put("ahead", new JSONArray().put(placed)), "4", done));
        JSONObject skipped = new JSONObject().put("at", t("2026-12-26T15:00:00")).put("slot", t("2026-12-26T15:00:00")).put("skipped", true);
        assertEquals(t("2026-12-26T18:00:00"), Repeats.nextAt(repeat().put("ahead", new JSONArray().put(skipped)), "4", done));
        assertEquals("done late, the beat goes on from then", t("2026-12-26T18:20:00"), Repeats.nextAt(repeat().put("ahead", new JSONArray().put(skipped)), "4", t("2026-12-26T12:20:00")));
        assertEquals("a time let go: the bigger one's turn comes later than it", t("2026-12-26T18:00:00"), Repeats.nextAt(repeat().put("ahead", new JSONArray().put(skipped)), "8", done));
        JSONObject skipped8 = new JSONObject().put("at", t("2026-12-26T18:00:00")).put("slot", t("2026-12-26T18:00:00")).put("skipped", true);
        assertEquals("the small one's comes before it", t("2026-12-26T15:00:00"), Repeats.nextAt(repeat().put("ahead", new JSONArray().put(skipped8)), "4", done));
        assertEquals("passed on, out of quiet hours", t("2026-12-27T08:00:00"), Repeats.nextAt(repeat().put("ahead", new JSONArray().put(skipped8)), "8", done));
        JSONObject later = new JSONObject().put("at", t("2026-12-26T21:00:00")).put("slot", t("2026-12-26T21:00:00"));
        assertEquals(t("2026-12-26T15:00:00"), Repeats.nextAt(repeat().put("ahead", new JSONArray().put(later)), "4", done));
    }

    @Test
    public void overAtItsEnd() throws JSONException {
        long done = t("2026-12-26T12:00:00");
        assertEquals(0, Repeats.nextAt(repeat().put("until", t("2026-12-26T14:00:00")), "4", done));
        assertEquals(t("2026-12-26T15:00:00"), Repeats.nextAt(repeat().put("until", t("2026-12-26T15:00:00")), "4", done));
    }

    @Test
    public void oneCountedInDaysIsWhereThePageSays() throws JSONException {
        JSONObject r = new JSONObject().put("todo", "t1").put("at", t("2026-12-29T09:00:00"))
            .put("gaps", new JSONArray().put(new JSONObject().put("choice", "deep").put("at", t("2027-01-05T09:00:00"))));
        assertEquals(t("2026-12-29T09:00:00"), Repeats.nextAt(r, "", t("2026-12-26T12:00:00")));
        assertEquals(t("2027-01-05T09:00:00"), Repeats.nextAt(r, "deep", t("2026-12-26T12:00:00")));
        assertEquals("done after it", 0, Repeats.nextAt(r, "", t("2026-12-30T12:00:00")));
    }

    @Test
    public void ringsAgainOutOfQuietHoursUntilTheNextOne() throws JSONException {
        AlarmSpec s = Repeats.nextSpec("s1", repeat(), t("2026-12-26T22:40:00"), "Due 10:40 PM");
        assertEquals(t("2026-12-26T22:55:00"), Repeats.nagAt(s, t("2026-12-26T22:40:00")));
        assertEquals(t("2026-12-27T08:00:00"), Repeats.nagAt(s, t("2026-12-26T22:55:00")));
        s.nagUntil = t("2026-12-27T07:00:00");
        assertEquals(0, Repeats.nagAt(s, t("2026-12-26T22:55:00")));
        s.nagMs = 0;
        assertEquals(0, Repeats.nagAt(s, t("2026-12-26T12:00:00")));
    }

    @Test
    public void theNextOneIsAnsweredLikeTheOneBefore() throws JSONException {
        long at = t("2026-12-26T15:00:00");
        AlarmSpec s = Repeats.nextSpec("s1", repeat(), at, "Due 3:00 PM");
        assertEquals("next:s1:" + at, s.todoId);
        assertEquals("s1", Repeats.seriesOf(s.todoId));
        assertEquals("", Repeats.seriesOf("t1"));
        assertTrue(s.id > 0);
        assertEquals("tone2", s.sound);
        assertEquals(15, s.snoozeMinutes(5));
        assertArrayEquals(new String[] { "4", "8" }, NotificationViews.doneChoices(s));
        JSONObject repeats = new JSONObject().put("s1", repeat());
        assertEquals("s1", Repeats.seriesOfTodo(repeats, "t1"));
        assertEquals("s1", Repeats.seriesOfTodo(repeats, s.todoId));
        assertEquals("", Repeats.seriesOfTodo(repeats, "t2"));
        assertEquals("", Repeats.seriesOfTodo(null, "t1"));
        // Kept through storage.
        AlarmSpec back = AlarmSpec.fromJson(s.toJson());
        assertTrue(back.samePageFields(s));
    }

    @Test
    public void noMoreThanItsOccurrences() throws JSONException {
        JSONObject made = new JSONObject().put("id", "t1").put("next", Repeats.nextKey("s1", 5));
        JSONObject other = new JSONObject().put("id", "t9").put("next", Repeats.nextKey("s2", 5));
        JSONArray dones = new JSONArray().put(made).put(other).put(new JSONObject().put("id", "t3"));
        assertEquals("no count: it runs on", false, Repeats.allMade(repeat(), dones, "s1"));
        assertEquals(false, Repeats.allMade(repeat().put("left", 2), dones, "s1"));
        assertEquals(true, Repeats.allMade(repeat().put("left", 1), dones, "s1"));
    }

    @Test
    public void doneOnlyForATodo() throws JSONException {
        AlarmSpec s = new AlarmSpec();
        assertEquals(0, NotificationViews.doneChoices(s).length);
        s.done = true;
        s.todoId = "t1";
        assertArrayEquals(new String[] { "" }, NotificationViews.doneChoices(s));
        s.choices = "1\n2\n3";
        assertArrayEquals("more don't fit", new String[] { "" }, NotificationViews.doneChoices(s));
    }
}
