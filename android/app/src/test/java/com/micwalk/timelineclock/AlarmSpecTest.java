package com.micwalk.timelineclock;

import static org.junit.Assert.assertEquals;

import java.time.ZoneId;
import org.junit.Test;

/** Alarms on local time (#9) move to the same wall-clock time when the phone changes zone. */
public class AlarmSpecTest {

    private static AlarmSpec wall(String date, String time, long offsetMs) {
        AlarmSpec s = new AlarmSpec();
        s.wallDate = date;
        s.wallTime = time;
        s.wallOffsetMs = offsetMs;
        return s;
    }

    @Test
    public void sameWallClockTimeInTheNewZone() {
        AlarmSpec s = wall("2026-12-07", "07:00", 0);
        // 7:00 PST is 15:00 UTC; 7:00 EST is 12:00 UTC.
        assertEquals(1796655600000L, s.wallAt(ZoneId.of("America/Los_Angeles")));
        assertEquals(1796644800000L, s.wallAt(ZoneId.of("America/New_York")));
    }

    @Test
    public void warningsKeepTheirOffset() {
        assertEquals(1796644800000L - 15 * 60_000L, wall("2026-12-07", "07:00", 15 * 60_000L).wallAt(ZoneId.of("America/New_York")));
    }

    @Test
    public void fixedMomentsHaveNoWallTime() {
        assertEquals(0, new AlarmSpec().wallAt(ZoneId.of("America/New_York")));
        assertEquals(0, wall("junk", "07:00", 0).wallAt(ZoneId.of("America/New_York")));
    }

    @Test
    public void aRepeatingTodoHasItsOwnSnooze() {
        AlarmSpec s = new AlarmSpec();
        assertEquals(5, s.snoozeMinutes(5));
        s.snoozeMs = 15 * 60_000L;
        assertEquals(15, s.snoozeMinutes(5));
    }
}
