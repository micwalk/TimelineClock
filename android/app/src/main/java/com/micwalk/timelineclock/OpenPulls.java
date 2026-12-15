package com.micwalk.timelineclock;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * TC Preview: the repository's open pull requests, for the "Which preview?" chooser to list
 * (SiteChoice), most recently updated first. Read from GitHub's public API, with no account; the
 * request carries nothing about the user. Plain Java (no Android classes) so parse and label are
 * unit tested (OpenPullsTest).
 */
final class OpenPulls {

    /** Open pull requests, most recently pushed or edited first: the one being worked on leads. */
    static final String API = "https://api.github.com/repos/micwalk/TimelineClock/pulls?state=open&sort=updated&direction=desc&per_page=12";

    private static final int TIMEOUT_MS = 8000;
    private static final int TITLE_MAX = 60;

    static final class Pull {
        final int number;
        final String title;

        Pull(int number, String title) {
            this.number = number;
            this.title = title;
        }
    }

    private OpenPulls() {}

    /** The pulls in GitHub's answer (a JSON array), in its order; ones without a number are skipped. */
    static List<Pull> parse(String json) throws JSONException {
        JSONArray items = new JSONArray(json);
        List<Pull> pulls = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            int number = item.optInt("number", 0);
            if (number <= 0) continue;
            pulls.add(new Pull(number, item.optString("title", "").trim()));
        }
        return Collections.unmodifiableList(pulls);
    }

    /** A row of the list: "#56 Habits… (latest)", with "· now" on the one showing. */
    static String label(Pull pull, boolean latest, boolean current) {
        String title = pull.title.length() > TITLE_MAX ? pull.title.substring(0, TITLE_MAX - 1).trim() + "…" : pull.title;
        StringBuilder text = new StringBuilder("#").append(pull.number);
        if (!title.isEmpty()) text.append("  ").append(title);
        if (latest) text.append(" (latest)");
        if (current) text.append(" · now");
        return text.toString();
    }

    /** Asks GitHub (off the main thread). */
    static List<Pull> fetch() throws IOException, JSONException {
        HttpURLConnection conn = (HttpURLConnection) URI.create(API).toURL().openConnection();
        try {
            conn.setConnectTimeout(TIMEOUT_MS);
            conn.setReadTimeout(TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "TC-Preview");
            int status = conn.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) throw new IOException("GitHub answered " + status);
            try (InputStream in = conn.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                return parse(out.toString(StandardCharsets.UTF_8.name()));
            }
        } finally {
            conn.disconnect();
        }
    }
}
