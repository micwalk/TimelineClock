package com.micwalk.timelineclock;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.text.format.DateFormat;
import android.util.Log;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The native alarms: what the page wants rung (AlarmsPlugin.sync), scheduled with
 * AlarmManager.setAlarmClock (exact, wakes the phone, not delayed by Doze), rung as a
 * notification with Dismiss and Snooze (NotificationViews.ringing) that RingService keeps sounding
 * (Ringer plays it), and answered from that notification without the page. Answers are recorded for the page to replay (AlarmStore) and
 * announced to it if it is running (AlarmsPlugin).
 *
 * Every entry point catches its own errors: a failure here must not crash the app.
 */
final class Alarms {

    private static final String TAG = "Alarms";

    /**
     * The app is on screen (MainActivity resumed): no ringing notification then, the page shows
     * its ringing card and Ringer plays the alarm's sound.
     */
    static volatile boolean appOpen;

    /** Work started on the main thread (notification taps) runs here, off it. */
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    private Alarms() {}

    /** Runs `work` off the main thread, one job at a time. */
    static void run(Runnable work) {
        WORK.execute(work);
    }

    /** Silences alarm `id` off the main thread (it reads and writes storage). */
    static void silenceLater(Context c, int id) {
        Context app = c.getApplicationContext();
        WORK.execute(() -> {
            try {
                silence(app, id);
            } catch (RuntimeException e) {
                Log.e(TAG, "Could not silence " + id, e);
                Diag.log(app, "silence " + id + " failed: " + e);
            }
        });
    }

    // ---------------------------------------------------------------------------------------
    // From the page

    /** Brings the scheduled and ringing alarms in line with the page's list (see AlarmPlan.sync). */
    static void sync(Context c, List<AlarmSpec> desired, long ringMs, String unattended, int snoozeMinutes) {
        synchronized (AlarmStore.LOCK) {
            AlarmStore.saveSettings(c, ringMs, unattended, snoozeMinutes);
            Map<Integer, AlarmSpec> stored = AlarmStore.alarms(c);
            long now = System.currentTimeMillis();
            AlarmPlan.Result plan = AlarmPlan.sync(stored, desired, now, AlarmStore.ringMs(c));
            for (AlarmSpec s : plan.cancel) {
                stop(c, s);
                stored.remove(s.id);
            }
            for (AlarmSpec d : plan.schedule) {
                d.state = AlarmSpec.SCHEDULED;
                stored.put(d.id, d);
                // It chimed, and rings again at another time now: its notification from then goes.
                if (NotificationChannels.isChime(d.sound)) NotificationViews.cancelRing(c, d.id);
                schedule(c, d);
            }
            for (AlarmSpec d : plan.update) {
                AlarmSpec s = stored.get(d.id);
                if (s == null) continue;
                s.title = d.title;
                s.ringText = d.ringText;
                s.liveId = d.liveId;
                s.sound = d.sound;
                s.wallDate = d.wallDate;
                s.wallTime = d.wallTime;
                s.wallOffsetMs = d.wallOffsetMs;
                s.done = d.done;
                s.choices = d.choices;
                s.againOf = d.againOf;
                s.snoozeMs = d.snoozeMs;
                s.nagMs = d.nagMs;
                s.nagUntil = d.nagUntil;
                s.quiet = d.quiet;
                s.zone = d.zone;
            }
            AlarmStore.saveAlarms(c, stored);
            for (AlarmSpec d : plan.ringNow) ring(c, d, now);
            if (!plan.cancel.isEmpty()) sound(c);
            if (!plan.cancel.isEmpty() || !plan.schedule.isEmpty() || !plan.ringNow.isEmpty()) {
                Diag.log(c, "sync: " + desired.size() + " wanted, cancel " + plan.cancel.size() + ", schedule " + plan.schedule.size() + ", ring now " + plan.ringNow.size());
            }
        }
    }

    // ---------------------------------------------------------------------------------------
    // From AlarmReceiver

    /** It's time: ring (replacing the countdown, if any) until answered or the ring time runs out. */
    static void fire(Context c, int id) {
        synchronized (AlarmStore.LOCK) {
            AlarmSpec s = AlarmStore.get(c, id);
            if (s == null || !AlarmSpec.SCHEDULED.equals(s.state)) return;
            long now = System.currentTimeMillis();
            // A stale wake-up for an alarm that has since moved later: wait for the real one.
            if (s.at > now + 1000) {
                schedule(c, s);
                return;
            }
            s.silenced = false;
            ring(c, s, now);
        }
    }

    /**
     * Stops the sound of alarm `id` (or of every ringing alarm, for 0) but keeps it ringing:
     * still on the lock screen with Dismiss and Snooze, ending as usual when the ring time runs
     * out. From a tap on its notification, or Silence in the app.
     */
    static void silence(Context c, int id) {
        synchronized (AlarmStore.LOCK) {
            for (AlarmSpec s : AlarmStore.alarms(c).values()) {
                if ((id != 0 && s.id != id) || !AlarmSpec.RINGING.equals(s.state) || s.silenced) continue;
                s.silenced = true;
                AlarmStore.put(c, s);
                Diag.log(c, "silence " + s.id);
                Ringer.stop(c, s.id);
                // Cancelling is what stops an insistent sound for sure; the quiet copy replaces it
                // (one RingService holds can't be cancelled: the copy goes over it).
                NotificationViews.cancelRing(c, s.id);
                if (!appOpen) post(c, s);
            }
            sound(c);
        }
    }

    /** The app came on screen: its ringing card takes over from the notifications, and Ringer plays. */
    static void appOpened(Context c) {
        synchronized (AlarmStore.LOCK) {
            for (AlarmSpec s : AlarmStore.alarms(c).values()) {
                if (AlarmSpec.RINGING.equals(s.state)) NotificationViews.cancelRing(c, s.id);
            }
            sound(c);
        }
    }

    /** The app left the screen: the ringing alarms go back to their notifications, sounding on (silenced ones quiet). */
    static void appLeft(Context c) {
        synchronized (AlarmStore.LOCK) {
            for (AlarmSpec s : AlarmStore.alarms(c).values()) {
                if (AlarmSpec.RINGING.equals(s.state)) post(c, s);
            }
            sound(c);
        }
    }

    /** Nobody answered within the ring time: a todo on auto snooze rings again later (nag); else dismiss or snooze, per Settings › Alarms › If unanswered. */
    static void ringEnd(Context c, int id) {
        synchronized (AlarmStore.LOCK) {
            AlarmSpec s = AlarmStore.get(c, id);
            if (s == null || !AlarmSpec.RINGING.equals(s.state)) return;
            long again = Repeats.nagAt(s, System.currentTimeMillis());
            if (again > 0) nag(c, s, again);
            else if (AlarmStore.snoozeWhenUnanswered(c)) snooze(c, id, null);
            else dismiss(c, id, null);
        }
    }

    /** Not answered: quiet for now, and rings again at `at`, still due when it was. The page adds the same alarm (nagElsewhere). */
    private static void nag(Context c, AlarmSpec s, long at) {
        synchronized (AlarmStore.LOCK) {
            // A chime keeps its notification until it sounds again; a ringing one stops.
            if (!NotificationChannels.isChime(s.sound)) NotificationViews.cancelRing(c, s.id);
            cancelAlarm(c, AlarmReceiver.ACTION_RING_END, s.id);
            Ringer.stop(c, s.id);
            s.at = at;
            s.state = AlarmSpec.SCHEDULED;
            s.silenced = false;
            s.pendingAck = true;
            AlarmStore.put(c, s);
            schedule(c, s);
            record(c, "nag", s, at);
            Diag.log(c, "not done, " + s.id + " rings again at " + clock(c, at));
            sound(c);
        }
        AlarmsPlugin.announceActions();
    }

    /**
     * A todo done while the page may not be running: Done on its alarm's notification (`choice`:
     * which one, "" none said) or its box on a widget. Kept for the page, dated now; what rings for
     * it stops, and with a repeat counted from done the next one's alarm is set here, until the page
     * wakes and makes the real one.
     */
    static void doneOutside(Context c, String todoId, String choice) {
        if (todoId == null || todoId.isEmpty()) return;
        long now = System.currentTimeMillis();
        JSONObject repeats = TodoWidgetStore.snapshot(c).optJSONObject("repeats");
        String series = Repeats.seriesOfTodo(repeats, todoId);
        boolean first = TodoWidgetStore.addDone(c, todoId, now, choice, series);
        todoDone(c, todoId);
        if (first && !series.isEmpty()) setNext(c, todoId, choice, now, series, repeats.optJSONObject(series));
        TodoListWidget.refreshAll(c);
        AlarmsPlugin.announceActions();
    }

    /**
     * Sets the next one's alarm, for one done of a repeat counted from done (Repeats.next): a new one's.
     * One put ahead by hand has its own; it moves when it must, and so do those after it.
     */
    private static void setNext(Context c, String todoId, String choice, long done, String series, JSONObject r) {
        List<Repeats.Next> all = Repeats.next(r, series, todoId, choice, done, TodoWidgetStore.dones(c));
        if (all.isEmpty()) {
            Diag.log(c, "done outside: no next one to set");
            return;
        }
        Repeats.Next next = all.get(0);
        synchronized (AlarmStore.LOCK) {
            for (Repeats.Next n : all) {
                if (n.todo.isEmpty()) {
                    for (AlarmSpec s : Repeats.nextSpecs(series, r, n.at, clock(c, n.at), done)) {
                        AlarmStore.put(c, s);
                        schedule(c, s);
                    }
                } else if (n.by != 0) {
                    moveTodo(c, n);
                }
            }
        }
        TodoWidgetStore.setNext(c, todoId, next.todo.isEmpty() ? Repeats.nextKey(series, next.at) : next.todo, r.optString("title", ""), all);
        Diag.log(c, "done outside: the next one at " + clock(c, next.at) + (next.todo.isEmpty() ? "" : next.by == 0 ? " (put there by hand)" : " (moved on)"));
    }

    /** The alarms still to ring of a todo put ahead by hand, as much later as it is now: a warning keeps its distance. */
    private static void moveTodo(Context c, Repeats.Next n) {
        Map<Integer, AlarmSpec> stored = AlarmStore.alarms(c);
        for (AlarmSpec s : stored.values()) {
            if (!n.todo.equals(s.todoId) || !AlarmSpec.SCHEDULED.equals(s.state)) continue;
            s.at += n.by;
            // Its words end in when its todo is: "Due 3:00p", "15m to go · 3:00p".
            int dot = s.ringText.lastIndexOf(" · ");
            s.ringText = (dot < 0 ? "Due " : s.ringText.substring(0, dot + 3)) + clock(c, n.at);
            schedule(c, s);
        }
        AlarmStore.saveAlarms(c, stored);
    }

    /** A chime of a todo's, answered from its notification: what rings again only because it wasn't goes. */
    private static void dropAgain(Context c, AlarmSpec s) {
        for (AlarmSpec o : AlarmPlan.again(AlarmStore.alarms(c).values(), s)) {
            cancelAlarm(c, AlarmReceiver.ACTION_FIRE, o.id);
            AlarmStore.remove(c, o.id);
        }
    }

    /**
     * Dismiss from the notification (or swiping it away): stop ringing; the page turns the alarm off.
     * `chimed`: on a todo's chime, the alarm as it chimed (over already, so maybe not stored any more).
     */
    static void dismiss(Context c, int id, AlarmSpec chimed) {
        synchronized (AlarmStore.LOCK) {
            AlarmSpec s = AlarmStore.get(c, id);
            NotificationViews.cancelRing(c, id);
            cancelAlarm(c, AlarmReceiver.ACTION_RING_END, id);
            Ringer.stop(c, id);
            if (chimed != null) dropAgain(c, chimed);
            if (s == null || AlarmSpec.DISMISSED.equals(s.state)) {
                if (chimed == null) return;
                // Only for the page: it may be about to ring it again.
                record(c, "dismiss", chimed, 0);
                Diag.log(c, "chime dismissed " + id);
                AlarmsPlugin.announceActions();
                return;
            }
            cancelAlarm(c, AlarmReceiver.ACTION_FIRE, id);
            s.state = AlarmSpec.DISMISSED;
            s.pendingAck = true;
            AlarmStore.put(c, s);
            record(c, "dismiss", s, 0);
            Diag.log(c, "dismissed " + s.id);
            sound(c);
        }
        AlarmsPlugin.announceActions();
    }

    /**
     * A todo is done (ticked on a widget, maybe with the app closed, or done in the app): its
     * ringing alarms are dismissed as from their notification (the page replays that, or already
     * did), its notifications go, chimes too, and ring() keeps its others quiet until the page,
     * hearing of it, drops them.
     */
    static void todoDone(Context c, String todoId) {
        if (todoId == null || todoId.isEmpty()) return;
        List<Integer> ringing = new ArrayList<>();
        synchronized (AlarmStore.LOCK) {
            for (AlarmSpec s : AlarmStore.alarms(c).values()) {
                if (todoId.equals(s.todoId) && AlarmSpec.RINGING.equals(s.state)) ringing.add(s.id);
            }
        }
        for (int id : ringing) dismiss(c, id, null);
        NotificationViews.cancelForTodo(c, todoId, false);
        Diag.log(c, "todo done: " + ringing.size() + " ringing stopped");
    }

    /**
     * Snooze from the notification: stop ringing, ring again in its snooze time (a repeating todo's own, else 5 minutes), and show
     * that as a countdown. The page later makes the snooze (a todo moves). `chimed`: as for dismiss.
     */
    static void snooze(Context c, int id, AlarmSpec chimed) {
        synchronized (AlarmStore.LOCK) {
            AlarmSpec s = AlarmStore.get(c, id);
            NotificationViews.cancelRing(c, id);
            cancelAlarm(c, AlarmReceiver.ACTION_RING_END, id);
            Ringer.stop(c, id);
            if (chimed != null) dropAgain(c, chimed);
            if (s == null || AlarmSpec.DISMISSED.equals(s.state)) s = chimed;
            if (s == null) return;
            long now = System.currentTimeMillis();
            long at = now + s.snoozeMinutes(AlarmStore.snoozeMinutes(c)) * 60_000L;
            s.title = AlarmPlan.snoozeTitle(s.title, AlarmPlan.nextSnoozeNumber(s.title));
            s.at = at;
            s.ringText = "Snoozed until " + clock(c, at);
            s.state = AlarmSpec.SCHEDULED;
            s.silenced = false;
            s.pendingAck = true;
            s.snoozes++;
            AlarmStore.put(c, s);
            schedule(c, s);
            record(c, "snooze", s, at);
            Diag.log(c, "snoozed " + s.id + " to " + clock(c, at));
            sound(c);
            int liveId = liveIdOf(s);
            NotificationViews.post(c, NotificationViews.TAG_LIVE, liveId,
                NotificationViews.live(c, liveId, true, s.title, "Rings at " + clock(c, at), at, s.instantId));
        }
        TodoListWidget.refreshAll(c);
        AlarmsPlugin.announceActions();
    }

    /** After a restart or an app update: set the alarms again, and catch up on what came due meanwhile. */
    /**
     * The phone changed time zone (#9; Android does on arrival): alarms of repeats on local time
     * ("wherever I am") move to the same wall-clock time in the new zone, so 7:00 stays 7:00 with
     * the app closed. Repeats fixed to a zone and one-off alarms keep their moments. The page plans
     * the same when it next runs (store/actions refreshLocalSeries) and syncs what it finds.
     */
    static void zoneChanged(Context c) {
        synchronized (AlarmStore.LOCK) {
            long now = System.currentTimeMillis();
            Map<Integer, AlarmSpec> stored = AlarmStore.alarms(c);
            int moved = 0;
            for (AlarmSpec s : stored.values()) {
                if (!AlarmSpec.SCHEDULED.equals(s.state) || s.wallDate.isEmpty() || s.wallTime.isEmpty()) continue;
                long at = s.wallAt(ZoneId.systemDefault());
                if (at <= 0 || at == s.at) continue;
                s.at = at;
                moved++;
                // Passed in the new zone: the page drops it when it next syncs; don't ring it now.
                if (at > now) schedule(c, s);
                else cancelWakeUp(c, s);
            }
            AlarmStore.saveAlarms(c, stored);
            Diag.log(c, "zone changed to " + ZoneId.systemDefault() + ": moved " + moved);
        }
    }

    static void restore(Context c) {
        synchronized (AlarmStore.LOCK) {
            long now = System.currentTimeMillis();
            long ringMs = AlarmStore.ringMs(c);
            List<Integer> overdue = new ArrayList<>();
            for (AlarmSpec s : AlarmStore.alarms(c).values()) {
                if (AlarmSpec.SCHEDULED.equals(s.state)) {
                    if (s.at > now) schedule(c, s);
                    else if (now - s.at < ringMs) ring(c, s, now);
                    else overdue.add(s.id);
                } else if (AlarmSpec.RINGING.equals(s.state)) {
                    if (now - s.ringingSince < ringMs) ring(c, s, s.ringingSince);
                    else overdue.add(s.id);
                }
            }
            for (int id : overdue) {
                AlarmSpec s = AlarmStore.get(c, id);
                if (s == null) continue;
                s.state = AlarmSpec.RINGING; // so ringEnd answers it as unanswered
                AlarmStore.put(c, s);
                ringEnd(c, id);
            }
        }
    }

    // ---------------------------------------------------------------------------------------

    /**
     * Rings `s` from `since`: ringing notification (not with the app open), its sound,
     * countdown gone, and the unanswered timeout. A chime only sounds once (chime).
     */
    private static void ring(Context c, AlarmSpec s, long since) {
        // Its todo was ticked done on a widget and the page hasn't heard yet: it would ring for nothing.
        if (!s.todoId.isEmpty() && TodoWidgetStore.pendingDone(c).contains(s.todoId)) {
            Diag.log(c, "not ringing " + s.id + ": its todo is done");
            return;
        }
        if (NotificationChannels.isChime(s.sound)) {
            chime(c, s);
            return;
        }
        Diag.log(c, "ring " + s.id + " " + s.sound + (appOpen ? " (app open)" : "") + (s.silenced ? " silenced" : ""));
        s.state = AlarmSpec.RINGING;
        s.ringingSince = since;
        AlarmStore.put(c, s);
        NotificationViews.cancel(c, NotificationViews.TAG_LIVE, liveIdOf(s));
        if (!appOpen) post(c, s);
        sound(c);
        setWhileIdle(c, AlarmReceiver.ACTION_RING_END, s.id, since + AlarmStore.ringMs(c));
    }

    /**
     * A chime: one sound and a notification, and it is over, answered as it sounds; the page
     * hears about it like a dismiss (and shows a card for it). With the app open, or while an
     * alarm rings, Ringer plays the sound and the notification is posted silently.
     */
    private static void chime(Context c, AlarmSpec s) {
        Diag.log(c, "chime " + s.id + (appOpen ? " (app open)" : ""));
        NotificationViews.cancel(c, NotificationViews.TAG_LIVE, liveIdOf(s));
        boolean quiet = appOpen || anyRinging(c);
        if (quiet) Ringer.once(c, s.sound, false);
        try {
            NotificationViews.post(c, NotificationViews.TAG_RING, s.id, NotificationViews.chime(c, s, s.snoozeMinutes(AlarmStore.snoozeMinutes(c)), quiet));
        } catch (RuntimeException e) {
            Log.e(TAG, "Could not post the chime", e);
            Diag.log(c, "chime notification failed: " + e);
        }
        long again = Repeats.nagAt(s, System.currentTimeMillis());
        if (again > 0) {
            nag(c, s, again);
            return;
        }
        s.state = AlarmSpec.DISMISSED;
        s.pendingAck = true;
        AlarmStore.put(c, s);
        record(c, "chime", s, 0);
        AlarmsPlugin.announceActions();
    }

    /**
     * The latest ringing alarm that isn't silenced plays (Ringer), with the app open or RingService
     * holding; none, quiet. Call it after the store has the change (it reads what is ringing there).
     */
    static void sound(Context c) {
        AlarmSpec s = AlarmPlan.sounding(AlarmStore.alarms(c).values());
        if (s == null) Ringer.stop(c, 0);
        else if ((appOpen || RingService.holding()) && Ringer.ringingId() != s.id) Ringer.ring(c, s.id, s.sound);
        RingService.update();
    }

    /** Its countdown notification: its timer's, else the one its Snooze shows. */
    private static int liveIdOf(AlarmSpec s) {
        return s.liveId != 0 ? s.liveId : s.id;
    }

    private static boolean anyRinging(Context c) {
        for (AlarmSpec s : AlarmStore.alarms(c).values()) if (AlarmSpec.RINGING.equals(s.state)) return true;
        return false;
    }

    /**
     * Posts the ringing notification for `s`. Unless it was silenced it sounds: played by the app
     * (RingService, then sound()), or by the notification itself where Android won't have that.
     */
    private static void post(Context c, AlarmSpec s) {
        try {
            NotificationViews.cancelChimes(c);
            boolean insistent = !s.silenced && !RingService.hold(c, s);
            if (insistent) Ringer.stop(c, s.id);
            NotificationViews.post(c, null, s.id, notificationFor(c, s, insistent));
        } catch (RuntimeException e) {
            Log.e(TAG, "Could not post the ringing notification", e);
            Diag.log(c, "ringing notification failed: " + e);
        }
    }

    /** The ringing notification for `s`; `insistent`: it sounds by itself. */
    static Notification notificationFor(Context c, AlarmSpec s, boolean insistent) {
        return NotificationViews.ringing(c, s, s.snoozeMinutes(AlarmStore.snoozeMinutes(c)), insistent);
    }

    /**
     * Stops everything about `s`: its wake-ups, its ringing notification and its sound in the app.
     * A chime that sounded keeps its notification (the page drops it once it heard; a tap clears it);
     * a todo's until it is answered (the page set the one that rings again: this one goes, not its notification).
     */
    private static void stop(Context c, AlarmSpec s) {
        cancelAlarm(c, AlarmReceiver.ACTION_FIRE, s.id);
        cancelAlarm(c, AlarmReceiver.ACTION_RING_END, s.id);
        boolean chimed = NotificationChannels.isChime(s.sound) && (s.forTodo() || AlarmSpec.DISMISSED.equals(s.state));
        if (!chimed) NotificationViews.cancelRing(c, s.id);
        Ringer.stop(c, s.id);
    }

    /** setAlarmClock: exact, wakes the phone, not delayed by Doze, shown as the next alarm. */
    /** Takes back an alarm's wake-up (zoneChanged: it passed in the new zone). */
    private static void cancelWakeUp(Context c, AlarmSpec s) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) am.cancel(NotificationViews.alarmBroadcast(c, AlarmReceiver.ACTION_FIRE, s.id));
    }

    private static void schedule(Context c, AlarmSpec s) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent fire = NotificationViews.alarmBroadcast(c, AlarmReceiver.ACTION_FIRE, s.id);
        try {
            if (am.canScheduleExactAlarms()) {
                PendingIntent show = NotificationViews.openApp(c, "alarm", s.instantId, s.id ^ 0x20000000, 0);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(s.at, show), fire);
                return;
            }
        } catch (SecurityException e) {
            Log.w(TAG, "Exact alarms not allowed; falling back", e);
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, s.at, fire);
    }

    private static void setWhileIdle(Context c, String action, int id, long at) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = NotificationViews.alarmBroadcast(c, action, id);
        try {
            if (am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                return;
            }
        } catch (SecurityException e) {
            Log.w(TAG, "Exact alarms not allowed; falling back", e);
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }

    private static void cancelAlarm(Context c, String action, int id) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) am.cancel(NotificationViews.alarmBroadcast(c, action, id));
    }

    /** An answer for the page to replay: { type, instantId, at (snooze: when it rings again), t }. */
    private static void record(Context c, String type, AlarmSpec s, long at) {
        try {
            JSONObject a = new JSONObject().put("type", type).put("instantId", s.instantId).put("t", System.currentTimeMillis());
            if (at > 0) a.put("at", at);
            AlarmStore.addAction(c, a);
        } catch (JSONException e) {
            Log.e(TAG, "Could not record " + type, e);
        }
    }

    private static String clock(Context c, long t) {
        return DateFormat.getTimeFormat(c).format(new Date(t));
    }
}
