package com.micwalk.timelineclock;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Answers handed to the page (Done, Snooze, Dismiss), kept until they are safe with it. What the page
 * saves reaches the disk a little later, so with the app killed just then the page would come back
 * without them. Each has a `key`; the page keeps the keys of those it took in with its data, and says
 * which it has (`have`) whenever it asks. One it doesn't have is given again; one it has is let go once
 * the app has been started anew since, as what the page has then came from the disk. Pure (HandedTest).
 */
final class Handed {

    /** This run of the app. */
    static final String RUN = UUID.randomUUID().toString();

    /** The most kept (the page keeps more keys: src/services/native/handled.ts). */
    static final int MOST = 200;

    /** For the page now, oldest first. */
    final JSONArray give = new JSONArray();
    /** To keep. */
    final JSONArray keep = new JSONArray();

    /** `handed`: those given before; `fresh`: new ones, each with its `key`; `have`: null from a page that doesn't say. */
    Handed(JSONArray handed, JSONArray fresh, Set<String> have, String run) throws JSONException {
        if (have == null) {
            for (int k = 0; k < fresh.length(); k++) give.put(fresh.get(k));
            return;
        }
        JSONArray all = new JSONArray();
        for (int k = 0; k < handed.length(); k++) {
            JSONObject o = handed.optJSONObject(k);
            if (o == null) continue;
            if (!have.contains(o.optString("key"))) give.put(o);
            else if (!run.equals(o.optString("run"))) continue;
            all.put(new JSONObject(o.toString()).put("run", run));
        }
        for (int k = 0; k < fresh.length(); k++) {
            JSONObject o = fresh.getJSONObject(k);
            give.put(o);
            all.put(new JSONObject(o.toString()).put("run", run));
        }
        for (int k = Math.max(0, all.length() - MOST); k < all.length(); k++) keep.put(all.get(k));
    }

    /** The page's `have` (a list of keys); null when it didn't say. */
    static Set<String> have(JSONArray keys) {
        if (keys == null) return null;
        Set<String> out = new HashSet<>();
        for (int k = 0; k < keys.length(); k++) out.add(keys.optString(k));
        return out;
    }
}
