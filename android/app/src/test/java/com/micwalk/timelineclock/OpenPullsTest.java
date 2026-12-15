package com.micwalk.timelineclock;

import static org.junit.Assert.assertEquals;

import java.util.List;
import org.junit.Test;

public class OpenPullsTest {

    @Test
    public void readsNumbersAndTitlesInOrder() throws Exception {
        List<OpenPulls.Pull> pulls = OpenPulls.parse(
            "[{\"number\":56,\"title\":\" Habits \",\"state\":\"open\"},{\"title\":\"no number\"},{\"number\":12}]"
        );
        assertEquals(2, pulls.size());
        assertEquals(56, pulls.get(0).number);
        assertEquals("Habits", pulls.get(0).title);
        assertEquals(12, pulls.get(1).number);
        assertEquals("", pulls.get(1).title);
    }

    @Test
    public void labelsTheLatestAndTheOneShowing() {
        assertEquals("#56  Habits (latest)", OpenPulls.label(new OpenPulls.Pull(56, "Habits"), true, false));
        assertEquals("#12  Fix · now", OpenPulls.label(new OpenPulls.Pull(12, "Fix"), false, true));
        assertEquals("#12", OpenPulls.label(new OpenPulls.Pull(12, ""), false, false));
        String longTitle = "x".repeat(80);
        String label = OpenPulls.label(new OpenPulls.Pull(1, longTitle), false, false);
        assertEquals("#1  " + "x".repeat(59) + "…", label);
    }
}
