package com.micwalk.timelineclock;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

/** The page's side: src/services/native/handled.ts, todoWidgetSync.test.ts. */
public class HandedTest {

    private static final JSONArray NONE = new JSONArray();

    private static JSONArray list(String... keys) throws JSONException {
        JSONArray out = new JSONArray();
        for (String k : keys) out.put(new JSONObject().put("key", k));
        return out;
    }

    private static Set<String> have(String... keys) {
        return new HashSet<>(Arrays.asList(keys));
    }

    private static String keys(JSONArray a) throws JSONException {
        StringBuilder out = new StringBuilder();
        for (int k = 0; k < a.length(); k++) out.append(k > 0 ? "," : "").append(a.getJSONObject(k).getString("key"));
        return out.toString();
    }

    @Test
    public void whatThePageLostComesAgain() throws JSONException {
        Handed first = new Handed(NONE, list("a", "b"), have(), "run1");
        assertEquals("a,b", keys(first.give));
        // Killed before the page's data was on the disk: it comes back with a, not b.
        Handed again = new Handed(first.keep, list("c"), have("a"), "run2");
        assertEquals("the lost one first", "b,c", keys(again.give));
        assertEquals("a is safe", "b,c", keys(again.keep));
    }

    @Test
    public void keptUntilTheAppHasStartedAnew() throws JSONException {
        Handed first = new Handed(NONE, list("a"), have(), "run1");
        // The page has it, but maybe not on the disk yet.
        Handed same = new Handed(first.keep, NONE, have("a"), "run1");
        assertEquals("", keys(same.give));
        assertEquals("a", keys(same.keep));
        // Killed then: it comes again.
        assertEquals("a", keys(new Handed(same.keep, NONE, have(), "run2").give));
        assertEquals("", keys(new Handed(same.keep, NONE, have("a"), "run2").keep));
    }

    @Test
    public void aPageFromBeforeGetsEachOnce() throws JSONException {
        assertNull(Handed.have(null));
        Handed h = new Handed(list("a"), list("b"), null, "run1");
        assertEquals("b", keys(h.give));
        assertEquals("", keys(h.keep));
    }

    @Test
    public void noMoreThanItsMost() throws JSONException {
        JSONArray many = new JSONArray();
        for (int k = 0; k < Handed.MOST + 5; k++) many.put(new JSONObject().put("key", "k" + k));
        Handed h = new Handed(NONE, many, have(), "run1");
        assertEquals(Handed.MOST + 5, h.give.length());
        assertEquals(Handed.MOST, h.keep.length());
        assertEquals("k5", h.keep.getJSONObject(0).getString("key"));
    }
}
