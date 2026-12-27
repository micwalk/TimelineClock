package com.micwalk.timelineclock;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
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

    private static List<Repeats.Next> all(JSONObject r, String todo, String choice, long done, JSONArray dones) {
        return Repeats.next(r, "s1", todo, choice, done, dones);
    }

    /** When the next one rings, its one to do (t1) done with nothing done here before (0: none is set). */
    private static long next(JSONObject r, String choice, long done) {
        List<Repeats.Next> n = all(r, "t1", choice, done, new JSONArray());
        return n.isEmpty() ? 0 : n.get(0).at;
    }

    private static JSONObject placed(String todo, long at, long slot) throws JSONException {
        return new JSONObject().put("todo", todo).put("at", at).put("slot", slot);
    }

    private static JSONObject with(JSONObject... ahead) throws JSONException {
        JSONArray list = new JSONArray();
        for (JSONObject a : ahead) list.put(a);
        return repeat().put("ahead", list);
    }

    private static void moves(List<Repeats.Next> n, Object... todoAt) {
        StringBuilder want = new StringBuilder();
        StringBuilder have = new StringBuilder();
        for (int k = 0; k < todoAt.length; k += 2) want.append(todoAt[k]).append(' ').append(LocalDateTime.ofInstant(Instant.ofEpochMilli((long) todoAt[k + 1]), ZONE)).append('\n');
        for (Repeats.Next x : n) have.append(x.todo).append(' ').append(LocalDateTime.ofInstant(Instant.ofEpochMilli(x.at), ZONE)).append('\n');
        assertEquals(want.toString(), have.toString());
    }

    @Test
    public void whatWasDoneSetsTheNextOne() throws JSONException {
        long done = t("2026-12-26T12:00:20");
        assertEquals(t("2026-12-26T15:00:00"), next(repeat(), "4", done));
        assertEquals(t("2026-12-26T18:00:00"), next(repeat(), "8", done));
        assertEquals(t("2026-12-26T15:00:00"), next(repeat(), "", done));
        assertEquals("the nearest minute", t("2026-12-26T15:01:00"), next(repeat(), "4", t("2026-12-26T12:00:30")));
    }

    @Test
    public void quietHoursHoldItUntilTheyEnd() throws JSONException {
        assertEquals(t("2026-12-27T08:00:00"), next(repeat(), "8", t("2026-12-26T19:00:00")));
        assertEquals(t("2026-12-27T08:00:00"), next(repeat(), "4", t("2026-12-27T01:00:00")));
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
        assertEquals("it is the next one", t("2026-12-26T16:00:00"), next(repeat().put("ahead", new JSONArray().put(placed)), "4", done));
        JSONObject skipped = new JSONObject().put("at", t("2026-12-26T15:00:00")).put("slot", t("2026-12-26T15:00:00")).put("skipped", true);
        assertEquals(t("2026-12-26T18:00:00"), next(repeat().put("ahead", new JSONArray().put(skipped)), "4", done));
        assertEquals("done late, the beat goes on from then", t("2026-12-26T18:20:00"), next(repeat().put("ahead", new JSONArray().put(skipped)), "4", t("2026-12-26T12:20:00")));
        assertEquals("a time let go: the bigger one's turn comes later than it", t("2026-12-26T18:00:00"), next(repeat().put("ahead", new JSONArray().put(skipped)), "8", done));
        JSONObject skipped8 = new JSONObject().put("at", t("2026-12-26T18:00:00")).put("slot", t("2026-12-26T18:00:00")).put("skipped", true);
        assertEquals("the small one's comes before it", t("2026-12-26T15:00:00"), next(repeat().put("ahead", new JSONArray().put(skipped8)), "4", done));
        assertEquals("passed on, out of quiet hours", t("2026-12-27T08:00:00"), next(repeat().put("ahead", new JSONArray().put(skipped8)), "8", done));
        JSONObject later = new JSONObject().put("at", t("2026-12-26T21:00:00")).put("slot", t("2026-12-26T21:00:00"));
        assertEquals(t("2026-12-26T15:00:00"), next(repeat().put("ahead", new JSONArray().put(later)), "4", done));
    }

    @Test
    public void overAtItsEnd() throws JSONException {
        long done = t("2026-12-26T12:00:00");
        assertEquals(0, next(repeat().put("until", t("2026-12-26T14:00:00")), "4", done));
        assertEquals(t("2026-12-26T15:00:00"), next(repeat().put("until", t("2026-12-26T15:00:00")), "4", done));
    }

    @Test
    public void onePutAheadIsMovedOnWhenItWouldComeTooSoon() throws JSONException {
        JSONArray none = new JSONArray();
        JSONObject a = placed("t2", t("2026-12-26T16:00:00"), t("2026-12-26T15:00:00"));
        List<Repeats.Next> n = all(with(a), "t1", "4", t("2026-12-26T12:00:00"), none);
        moves(n, "t2", t("2026-12-26T16:00:00"));
        assertEquals("it stays", 0, n.get(0).by);
        n = all(with(a), "t1", "4", t("2026-12-26T14:00:00"), none);
        moves(n, "t2", t("2026-12-26T17:00:00"));
        assertEquals(H, n.get(0).by);
        assertEquals("its slot is that turn's now", t("2026-12-26T17:00:00"), n.get(0).slot);
        // Put sooner than its gap on purpose, it stays that much sooner.
        moves(all(with(placed("t2", t("2026-12-26T14:00:00"), t("2026-12-26T15:00:00"))), "t1", "4", t("2026-12-26T13:00:00"), none), "t2", t("2026-12-26T15:00:00"));
        // The one after it would be on top of it: it goes on too, as far as what was picked for the first asks.
        moves(all(with(a, placed("t3", t("2026-12-26T18:00:00"), t("2026-12-26T19:00:00"))), "t1", "4", t("2026-12-26T15:00:00"), none),
            "t2", t("2026-12-26T18:00:00"), "t3", t("2026-12-26T20:00:00"));
        moves(all(with(placed("t2", t("2026-12-26T12:00:00"), t("2026-12-26T13:00:00")).put("says", "4"), placed("t3", t("2026-12-26T14:00:00"), t("2026-12-26T16:00:00"))), "t1", "8", t("2026-12-26T10:00:00"), none),
            "t2", t("2026-12-26T15:00:00"), "t3", t("2026-12-26T16:00:00"));
        // Far enough off, it isn't its turn.
        moves(all(with(placed("t2", t("2026-12-26T21:00:00"), t("2026-12-26T21:00:00"))), "t1", "4", t("2026-12-26T12:00:00"), none), "", t("2026-12-26T15:00:00"));
    }

    @Test
    public void thenItIsDoneItself() throws JSONException {
        JSONObject r = with(placed("t2", t("2026-12-26T16:00:00"), t("2026-12-26T15:00:00")).put("says", "8"));
        JSONArray dones = new JSONArray().put(new JSONObject().put("id", "t1").put("next", "t2"));
        assertEquals("s1", Repeats.seriesOfTodo(new JSONObject().put("s1", r), "t2"));
        moves(all(r, "t2", "4", t("2026-12-26T16:00:00"), dones), "", t("2026-12-26T19:00:00"));
        moves(all(r, "t2", "", t("2026-12-26T16:00:00"), dones), "", t("2026-12-26T22:00:00"));
        // The one to do is still open: the next comes once it is done.
        moves(all(r, "t2", "4", t("2026-12-26T11:00:00"), new JSONArray()));
        // Moved here before: where it is now counts, not where the page last had it.
        JSONObject two = with(placed("t2", t("2026-12-26T16:00:00"), t("2026-12-26T15:00:00")), placed("t3", t("2026-12-26T19:30:00"), t("2026-12-26T19:00:00")));
        JSONArray moved = new JSONArray().put(new JSONObject().put("id", "t1").put("next", "t2").put("moved", new JSONArray()
            .put(placed("t2", t("2026-12-26T18:00:00"), t("2026-12-26T18:00:00")).put("id", "t2")).put(placed("t3", t("2026-12-26T21:00:00"), t("2026-12-26T21:00:00")).put("id", "t3"))));
        moves(all(two, "t2", "4", t("2026-12-26T18:00:00"), moved), "t3", t("2026-12-26T21:00:00"));
    }

    @Test
    public void whatWasPickedAheadCounts() throws JSONException {
        long done = t("2026-12-26T12:00:00");
        assertEquals("a plain Done", t("2026-12-26T18:00:00"), next(repeat().put("says", "8"), "", done));
        assertEquals("said, it is what was done", t("2026-12-26T15:00:00"), next(repeat().put("says", "8"), "4", done));
    }

    @Test
    public void onlyOnItsDays() throws JSONException {
        JSONObject r = repeat().put("days", new JSONArray().put(1));
        assertEquals(t("2026-12-28T08:00:00"), next(r, "4", t("2026-12-26T12:00:00")));
        assertEquals(t("2027-01-04T08:00:00"), next(r, "4", t("2026-12-28T21:00:00")));
        // Before the quiet hours end it is still the evening before's.
        assertEquals(t("2026-12-29T01:00:00"), next(r.put("quiet", "02:00-08:00"), "4", t("2026-12-28T22:00:00")));
    }

    @Test
    public void oneCountedInDaysIsWhereThePageSays() throws JSONException {
        JSONObject usual = new JSONObject().put("2026-12-25", t("2026-12-28T09:00:00")).put("2026-12-26", t("2026-12-29T09:00:00")).put("2026-12-27", t("2026-12-30T09:00:00"));
        JSONObject r = new JSONObject().put("todo", "t1").put("at", t("2026-12-26T09:00:00")).put("every", 72 * H).put("zone", LA)
            .put("gaps", new JSONArray().put(new JSONObject().put("choice", "deep").put("ms", 240 * H)))
            .put("turns", new JSONObject().put("", usual).put("deep", new JSONObject().put("2026-12-26", t("2027-01-05T09:00:00"))));
        assertEquals(t("2026-12-29T09:00:00"), next(r, "", t("2026-12-26T23:59:00")));
        assertEquals("done the day before", t("2026-12-28T09:00:00"), next(r, "", t("2026-12-25T20:00:00")));
        assertEquals(t("2027-01-05T09:00:00"), next(r, "deep", t("2026-12-26T12:00:00")));
        assertEquals("the app not opened for weeks", t("2027-01-20T09:00:00"), next(r, "", t("2027-01-17T10:00:00")));
        assertEquals("over", 0, next(r.put("until", t("2027-01-01T09:00:00")), "deep", t("2026-12-26T12:00:00")));
    }

    @Test
    public void ringsAgainOutOfQuietHoursUntilTheNextOne() throws JSONException {
        AlarmSpec s = Repeats.nextSpecs("s1", repeat(), t("2026-12-26T22:40:00"), "10:40 PM", 0).get(0);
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
        AlarmSpec s = Repeats.nextSpecs("s1", repeat(), at, "3:00 PM", 0).get(0);
        assertEquals("Due 3:00 PM", s.ringText);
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
    public void itsWarningsRingToo() throws JSONException {
        long at = t("2026-12-26T15:00:00");
        JSONArray alarms = new JSONArray().put(new JSONObject().put("ms", 0)).put(new JSONObject().put("ms", 5 * MIN).put("title", "Med A in 5m").put("text", "5m to go"))
            .put(new JSONObject().put("ms", 4 * H).put("title", "Med A in 4h").put("text", "4h to go"));
        List<AlarmSpec> all = Repeats.nextSpecs("s1", repeat().put("alarms", alarms), at, "3:00 PM", t("2026-12-26T12:00:00"));
        assertEquals("the one gone by is left out", 2, all.size());
        AlarmSpec w = all.get(1);
        assertEquals(at - 5 * MIN, w.at);
        assertEquals("Med A in 5m", w.title);
        assertEquals("5m to go · 3:00 PM", w.ringText);
        assertEquals("the todo it is for", all.get(0).todoId, w.todoId);
        assertEquals("next:s1:" + at + "#300000", w.instantId);
        assertEquals(0, NotificationViews.doneChoices(w).length);
        assertEquals("it doesn't ring again", 0, Repeats.nagAt(w, w.at));
        assertEquals("silent", 0, Repeats.nextSpecs("s1", repeat().put("alarms", new JSONArray()), at, "3:00 PM", 0).size());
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
