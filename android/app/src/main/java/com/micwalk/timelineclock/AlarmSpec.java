package com.micwalk.timelineclock;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * One alarm the app wants rung (from the page's alarmed instants), plus what the native side
 * has done with it. Stored as JSON by AlarmStore.
 */
final class AlarmSpec {

    static final String SCHEDULED = "scheduled";
    static final String RINGING = "ringing";
    /** Dismissed from the notification; kept until the page has heard about it. */
    static final String DISMISSED = "dismissed";

    /** Notification id (a hash of the instant id, from the page). */
    int id;
    String instantId = "";
    /** When it rings, epoch ms. */
    long at;
    /** "5m timer", "Wake up". */
    String title = "";
    /** The line under the time while it rings: "Time's up · 11:41:02a". */
    String ringText = "";
    /** The countdown notification to replace when it rings (0: none). */
    int liveId;
    /** What it sounds like: "tone1"…"tone4" ring until answered, "chime" and "chime2" sound once (NotificationChannels). */
    String sound = "tone1";
    /**
     * A repeat on local time (#9, "wherever I am"): its occurrence's date ("YYYY-MM-DD") and time
     * of day ("HH:MM"), and how long before that it rings. When the phone changes zone with the
     * app closed, Alarms.zoneChanged moves it to the same wall-clock time there. Empty: a fixed
     * moment (one-off alarms, repeats fixed to a zone, snoozes).
     */
    String wallDate = "";
    String wallTime = "";
    long wallOffsetMs;
    /** The todo it is for ("" none): ticked done on a widget, it stops and doesn't ring (Alarms.todoDone). */
    String todoId = "";
    /** An open todo's alarm at its time: its notification has Done… */
    boolean done;
    /** …one for each of these (one a line), when what was done sets the next one. */
    String choices = "";
    /** Rings again by itself for one not answered (auto snooze): that one's ring key; "" it doesn't. */
    String againOf = "";
    /** How long its Snooze is (0: the usual, AlarmStore.snoozeMinutes). */
    long snoozeMs;
    /** A repeating todo that snoozes itself: not answered, it rings again this much later (0: it doesn't)… */
    long nagMs;
    /** …until this moment (0: no end), and out of these quiet hours ("23:00-08:00,…"), read in `zone` ("": the phone's). */
    long nagUntil;
    String quiet = "";
    String zone = "";

    String state = SCHEDULED;
    long ringingSince;
    /** Changed here (dismissed or snoozed from the notification); the page hasn't caught up yet. */
    boolean pendingAck;
    /** Snoozes from the notification since the page last caught up. */
    int snoozes;
    /** Ringing without sound: its notification was tapped, or Silence in the app. */
    boolean silenced;

    /** Snoozed from its notification, the page not having heard yet: its todo is at `at` now (a todo's Snooze moves it; a warning's doesn't). */
    boolean movedTodo() {
        return done && snoozes > 0 && !todoId.isEmpty() && !DISMISSED.equals(state);
    }

    /**
     * When an alarm on local time rings in `zone`: its wall-clock date and time there, less its
     * offset (a time the clocks skip lands an hour later, as on the page). 0 for a fixed moment.
     */
    long wallAt(ZoneId zone) {
        if (wallDate.isEmpty() || wallTime.isEmpty()) return 0;
        try {
            return LocalDate.parse(wallDate).atTime(LocalTime.parse(wallTime)).atZone(zone).toInstant().toEpochMilli() - wallOffsetMs;
        } catch (DateTimeException e) {
            return 0;
        }
    }

    /** How long its Snooze is, minutes: its own, else `usual`. */
    int snoozeMinutes(int usual) {
        return snoozeMs > 0 ? (int) Math.max(1, Math.round(snoozeMs / 60_000d)) : usual;
    }

    /** The alarm it is, or rings again for (its ring key). */
    String root() {
        return againOf.isEmpty() ? instantId : againOf;
    }

    /** Whether it is a todo's: one that chimes still asks for an answer (NotificationViews.chime). */
    boolean forTodo() {
        return !todoId.isEmpty();
    }

    /** Same alarm as far as the page is concerned (it doesn't know about native state). */
    boolean samePageFields(AlarmSpec o) {
        return id == o.id && at == o.at && instantId.equals(o.instantId) && title.equals(o.title) && ringText.equals(o.ringText) && liveId == o.liveId && sound.equals(o.sound)
            && wallDate.equals(o.wallDate) && wallTime.equals(o.wallTime) && wallOffsetMs == o.wallOffsetMs && todoId.equals(o.todoId)
            && done == o.done && choices.equals(o.choices) && snoozeMs == o.snoozeMs && nagMs == o.nagMs && nagUntil == o.nagUntil && quiet.equals(o.quiet) && zone.equals(o.zone)
            && againOf.equals(o.againOf);
    }

    JSONObject toJson() throws JSONException {
        return new JSONObject()
            .put("id", id)
            .put("instantId", instantId)
            .put("at", at)
            .put("title", title)
            .put("ringText", ringText)
            .put("liveId", liveId)
            .put("sound", sound)
            .put("wallDate", wallDate)
            .put("wallTime", wallTime)
            .put("wallOffsetMs", wallOffsetMs)
            .put("todoId", todoId)
            .put("done", done)
            .put("choices", choices)
            .put("againOf", againOf)
            .put("snoozeMs", snoozeMs)
            .put("nagMs", nagMs)
            .put("nagUntil", nagUntil)
            .put("quiet", quiet)
            .put("zone", zone)
            .put("state", state)
            .put("ringingSince", ringingSince)
            .put("pendingAck", pendingAck)
            .put("snoozes", snoozes)
            .put("silenced", silenced);
    }

    /** From the page's sync call or from storage; null if it isn't a usable alarm. */
    static AlarmSpec fromJson(JSONObject o) {
        if (o == null || !o.has("id") || !o.has("at")) return null;
        AlarmSpec s = new AlarmSpec();
        s.id = o.optInt("id");
        s.instantId = o.optString("instantId", "");
        s.at = o.optLong("at");
        s.title = o.optString("title", "");
        s.ringText = o.optString("ringText", "");
        s.liveId = o.optInt("liveId", 0);
        s.sound = NotificationChannels.forSound(o.optString("sound", "tone1"));
        s.wallDate = o.optString("wallDate", "");
        s.wallTime = o.optString("wallTime", "");
        s.wallOffsetMs = o.optLong("wallOffsetMs", 0);
        s.todoId = o.optString("todoId", "");
        s.done = o.optBoolean("done", false);
        s.choices = o.optString("choices", "");
        s.againOf = o.optString("againOf", "");
        s.snoozeMs = o.optLong("snoozeMs", 0);
        s.nagMs = o.optLong("nagMs", 0);
        s.nagUntil = o.optLong("nagUntil", 0);
        s.quiet = o.optString("quiet", "");
        s.zone = o.optString("zone", "");
        s.state = o.optString("state", SCHEDULED);
        s.ringingSince = o.optLong("ringingSince", 0);
        s.pendingAck = o.optBoolean("pendingAck", false);
        s.snoozes = o.optInt("snoozes", 0);
        s.silenced = o.optBoolean("silenced", false);
        if (s.at <= 0 || s.instantId.isEmpty()) return null;
        return s;
    }
}
