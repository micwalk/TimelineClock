package com.micwalk.timelineclock;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;
import org.junit.Test;

public class AlarmPlanTest {

    private static final long NOW = 1_800_000_000_000L;
    private static final long MIN = 60_000L;
    private static final long RING = 5 * MIN;

    private static AlarmSpec spec(int id, long at) {
        AlarmSpec s = new AlarmSpec();
        s.id = id;
        s.instantId = "i" + id;
        s.at = at;
        s.title = "Alarm " + id;
        s.ringText = "Time's up";
        return s;
    }

    private static Map<Integer, AlarmSpec> stored(AlarmSpec... specs) {
        Map<Integer, AlarmSpec> m = new HashMap<>();
        for (AlarmSpec s : specs) m.put(s.id, s);
        return m;
    }

    private static List<Integer> ids(List<AlarmSpec> specs) {
        List<Integer> out = new ArrayList<>();
        for (AlarmSpec s : specs) out.add(s.id);
        return out;
    }

    @Test
    public void schedulesNewFutureAlarmsAndCancelsDroppedOnes() {
        AlarmPlan.Result r = AlarmPlan.sync(stored(spec(1, NOW + MIN)), List.of(spec(2, NOW + 2 * MIN)), NOW, RING);
        assertEquals(List.of(1), ids(r.cancel));
        assertEquals(List.of(2), ids(r.schedule));
        assertTrue(r.ringNow.isEmpty());
    }

    @Test
    public void leavesUnchangedAlarmsAlone() {
        AlarmPlan.Result r = AlarmPlan.sync(stored(spec(1, NOW + MIN)), List.of(spec(1, NOW + MIN)), NOW, RING);
        assertTrue(r.cancel.isEmpty());
        assertTrue(r.schedule.isEmpty());
    }

    @Test
    public void reschedulesAMovedOrRenamedAlarm() {
        AlarmSpec renamed = spec(1, NOW + MIN);
        renamed.title = "Tea";
        AlarmPlan.Result r = AlarmPlan.sync(stored(spec(1, NOW + MIN), spec(2, NOW + MIN)), List.of(renamed, spec(2, NOW + 3 * MIN)), NOW, RING);
        assertEquals(2, r.cancel.size());
        assertEquals(List.of(1, 2), ids(r.schedule));
    }

    @Test
    public void ringsANewAlarmThatIsAlreadyDueWithinTheRingTime() {
        AlarmPlan.Result r = AlarmPlan.sync(stored(), List.of(spec(1, NOW - MIN), spec(2, NOW - 10 * MIN)), NOW, RING);
        assertEquals(List.of(1), ids(r.ringNow));
        assertTrue(r.schedule.isEmpty());
    }

    @Test
    public void keepsRingingWhileThePageStillWantsIt() {
        AlarmSpec ringing = spec(1, NOW - MIN);
        ringing.state = AlarmSpec.RINGING;
        AlarmPlan.Result r = AlarmPlan.sync(stored(ringing), List.of(spec(1, NOW - MIN)), NOW, RING);
        assertTrue(r.cancel.isEmpty());
        assertTrue(r.ringNow.isEmpty());
    }

    @Test
    public void stopsRingingWhenThePageDropsIt() {
        AlarmSpec ringing = spec(1, NOW - MIN);
        ringing.state = AlarmSpec.RINGING;
        AlarmPlan.Result r = AlarmPlan.sync(stored(ringing), List.of(), NOW, RING);
        assertEquals(List.of(1), ids(r.cancel));
    }

    @Test
    public void leavesAlarmsAnsweredFromTheNotificationUntilThePageCatchesUp() {
        AlarmSpec dismissed = spec(1, NOW - MIN);
        dismissed.state = AlarmSpec.DISMISSED;
        dismissed.pendingAck = true;
        AlarmSpec snoozed = spec(2, NOW + 5 * MIN);
        snoozed.pendingAck = true;
        // The page hasn't replayed yet, so it still lists both at their old times.
        AlarmPlan.Result r = AlarmPlan.sync(stored(dismissed, snoozed), List.of(spec(1, NOW - MIN), spec(2, NOW - MIN)), NOW, RING);
        assertTrue(r.cancel.isEmpty());
        assertTrue(r.schedule.isEmpty());
        assertTrue(r.ringNow.isEmpty());
        // Nor are they cancelled when the page no longer lists them.
        assertTrue(AlarmPlan.sync(stored(dismissed, snoozed), List.of(), NOW, RING).cancel.isEmpty());
    }

    @Test
    public void namesSnoozesLikeThePage() {
        assertEquals("Snooze 1: 5m timer", AlarmPlan.snoozeTitle("5m timer", AlarmPlan.nextSnoozeNumber("5m timer")));
        assertEquals("Snooze 3: Wake up", AlarmPlan.snoozeTitle("Snooze 2: Wake up", AlarmPlan.nextSnoozeNumber("Snooze 2: Wake up")));
        assertEquals("Snooze 1: Alarm", AlarmPlan.snoozeTitle("", 1));
    }

    @Test
    public void specRoundTripsThroughJson() throws Exception {
        AlarmSpec s = spec(7, NOW);
        s.liveId = 99;
        s.state = AlarmSpec.RINGING;
        s.ringingSince = NOW + 1;
        s.pendingAck = true;
        s.againOf = "i3";
        AlarmSpec back = AlarmSpec.fromJson(new JSONObject(s.toJson().toString()));
        assertNotNull(back);
        assertTrue(s.samePageFields(back));
        assertEquals(AlarmSpec.RINGING, back.state);
        assertEquals(NOW + 1, back.ringingSince);
        assertTrue(back.pendingAck);
        assertEquals("i3", back.againOf);
    }

    @Test
    public void answeringAChimeLetsGoOfTheOneThatRingsAgainForIt() {
        AlarmSpec again = spec(2, NOW + MIN);
        again.againOf = "i1";
        AlarmSpec other = spec(3, NOW + MIN);
        other.againOf = "i9";
        AlarmSpec later = spec(4, NOW + 30 * MIN);
        assertEquals(List.of(2), ids(AlarmPlan.again(stored(again, other, later).values(), spec(1, NOW))));
        // Answered on the second one's own notification: the third goes, not itself.
        AlarmSpec third = spec(5, NOW + 2 * MIN);
        third.againOf = "i1";
        assertEquals(List.of(5), ids(AlarmPlan.again(stored(again, third).values(), again)));
        // One ringing now is answered by itself.
        again.state = AlarmSpec.RINGING;
        assertTrue(AlarmPlan.again(stored(again).values(), spec(1, NOW)).isEmpty());
    }

    @Test
    public void rejectsUnusableSpecs() throws Exception {
        assertNull(AlarmSpec.fromJson(null));
        assertNull(AlarmSpec.fromJson(new JSONObject().put("id", 1)));
        assertNull(AlarmSpec.fromJson(new JSONObject().put("id", 1).put("at", NOW)));
    }

    private static AlarmSpec ringing(int id, long since, boolean silenced) {
        AlarmSpec s = spec(id, since);
        s.state = AlarmSpec.RINGING;
        s.ringingSince = since;
        s.silenced = silenced;
        return s;
    }

    @Test
    public void theLatestRingingAlarmSoundsUnlessSilenced() {
        assertNull(AlarmPlan.sounding(stored(spec(1, NOW)).values()));
        assertEquals(2, AlarmPlan.sounding(stored(ringing(1, NOW, false), ringing(2, NOW + 1, false), spec(3, NOW + 2)).values()).id);
        assertEquals(1, AlarmPlan.sounding(stored(ringing(1, NOW, false), ringing(2, NOW + 1, true)).values()).id);
        assertNull(AlarmPlan.sounding(stored(ringing(1, NOW, true)).values()));
    }

    @Test
    public void theServiceHoldsOneNotificationForAsLongAsItsAlarmRings() {
        // The first one's, though a later one sounds, and even once it is silenced itself.
        assertEquals(1, AlarmPlan.held(stored(ringing(1, NOW, false)).values(), 0).id);
        assertEquals(1, AlarmPlan.held(stored(ringing(1, NOW, false), ringing(2, NOW + 1, false)).values(), 1).id);
        assertEquals(1, AlarmPlan.held(stored(ringing(1, NOW, true), ringing(2, NOW + 1, false)).values(), 1).id);
        // Answered (gone, or snoozed): the other's.
        assertEquals(2, AlarmPlan.held(stored(ringing(2, NOW + 1, false)).values(), 1).id);
        assertEquals(2, AlarmPlan.held(stored(spec(1, NOW + MIN), ringing(2, NOW + 1, false)).values(), 1).id);
        // Nothing sounds: nothing to hold.
        assertNull(AlarmPlan.held(stored(ringing(1, NOW, true)).values(), 1));
        assertNull(AlarmPlan.held(stored(spec(1, NOW)).values(), 1));
    }
}
