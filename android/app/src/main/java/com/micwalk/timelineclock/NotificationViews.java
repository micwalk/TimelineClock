package com.micwalk.timelineclock;

import android.Manifest;
import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.time.Instant;

/**
 * Builds and posts the app's notifications: the running timer / stopwatch ("live", silent) and
 * the ringing alarm. All of them are Live Updates (promoted ongoing notifications): pinned at
 * the top of the shade and the lock screen, expanded, and shown as a status-bar chip. Live
 * Updates can't use custom layouts, so the time comes from Android itself and keeps ticking
 * while the page is frozen:
 * - Android 17+: MetricStyle, the time as the big live value (and the chip's text).
 * - Android 16: the header's chronometer; a countdown also shows in the chip.
 */
final class NotificationViews {

    private static final String TAG = "NotificationViews";

    /** Live notifications (the running timer and stopwatch). */
    static final String TAG_LIVE = "tc-live";
    /** Chimes. A ringing alarm's has no tag: a service's notification (RingService) can't. */
    static final String TAG_RING = "tc-ring";

    /** A tap opens the app with this action, the kind and the instant (handled by LiveNotificationsPlugin). */
    static final String ACTION_OPEN = "com.micwalk.timelineclock.OPEN_LIVE";
    static final String EXTRA_INSTANT_ID = "instantId";
    static final String EXTRA_KIND = "kind";
    /** On a ringing alarm's tap: which alarm to silence. */
    static final String EXTRA_ALARM_ID = "alarmId";
    /** On a ringing alarm's or a chime's notification: the todo it is for, if any (cancelForTodo). */
    static final String EXTRA_TODO_ID = "todoId";

    /** Android 17 (MetricStyle). */
    private static final int API_METRIC_STYLE = 37;

    private NotificationViews() {}

    static boolean canPost(Context c) {
        return ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            && NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    /** Posts unless notifications aren't permitted (the user can take the permission back at any time). */
    static boolean post(Context c, String tag, int id, Notification n) {
        if (ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManagerCompat.from(c).notify(tag, id, n);
        return true;
    }

    static void cancel(Context c, String tag, int id) {
        NotificationManagerCompat.from(c).cancel(tag, id);
    }

    /** Takes down alarm `id`'s notification, ringing or chimed. (Not one RingService holds: that goes with it.) */
    static void cancelRing(Context c, int id) {
        cancel(c, TAG_RING, id);
        cancel(c, null, id);
    }

    /**
     * Takes down chimes still showing (they have sounded; Recent in the app keeps them), so a
     * ringing alarm is the app's only notification: with two, Android bundles them into one
     * collapsed group, the alarm's Dismiss and Snooze hidden in it. A todo's stays until it is
     * answered: its Done is there, and with the app closed nowhere else.
     */
    static void cancelChimes(Context c) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) {
            if (!NotificationChannels.isChime(n.getNotification().getChannelId())) continue;
            if (n.getNotification().extras.getString(EXTRA_TODO_ID, "").isEmpty()) nm.cancel(n.getTag(), n.getId());
        }
    }

    /** Takes down a todo's alarm notifications, ringing or chimed (its todo is done), or its chimes alone (answered in the app). */
    static void cancelForTodo(Context c, String todoId, boolean chimesOnly) {
        if (todoId == null || todoId.isEmpty()) return;
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) {
            if (chimesOnly && !NotificationChannels.isChime(n.getNotification().getChannelId())) continue;
            if (!TAG_LIVE.equals(n.getTag()) && todoId.equals(n.getNotification().extras.getString(EXTRA_TODO_ID))) nm.cancel(n.getTag(), n.getId());
        }
    }

    /** Opens the app at the instant; `kind` ("countdown", "stopwatch", "alarm") decides what it shows. */
    static PendingIntent openApp(Context c, String kind, String instantId, int requestCode, int alarmId) {
        Intent open = new Intent(c, MainActivity.class);
        open.setAction(ACTION_OPEN);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra(EXTRA_KIND, kind);
        if (instantId != null && !instantId.isEmpty()) open.putExtra(EXTRA_INSTANT_ID, instantId);
        if (alarmId != 0) open.putExtra(EXTRA_ALARM_ID, alarmId);
        return PendingIntent.getActivity(c, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** A broadcast to AlarmReceiver for alarm `id` (fire, ring end, dismiss, snooze). */
    static PendingIntent alarmBroadcast(Context c, String action, int id) {
        Intent i = new Intent(c, AlarmReceiver.class);
        i.setAction(action);
        // The data makes each alarm's intents distinct, whatever the request code.
        i.setData(Uri.parse("timelineclock://alarm/" + id));
        i.putExtra(AlarmReceiver.EXTRA_ID, id);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Dismiss or Snooze on a todo's chime: carries the alarm, which is over (answered as it chimed) when tapped. */
    private static PendingIntent chimeBroadcast(Context c, String action, AlarmSpec s) {
        Intent i = new Intent(c, AlarmReceiver.class);
        i.setAction(action);
        i.setData(Uri.parse("timelineclock://chimed/" + s.id));
        i.putExtra(AlarmReceiver.EXTRA_ID, s.id);
        try {
            i.putExtra(AlarmReceiver.EXTRA_CHIMED, s.toJson().toString());
        } catch (org.json.JSONException e) {
            Log.w(TAG, "Could not carry the chime", e);
        }
        return PendingIntent.getBroadcast(c, s.id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * What a notification answers: a todo's Done (one a choice), Dismiss, Snooze. Three at most: a
     * Done for each of two choices leaves Dismiss to a swipe.
     */
    private static void addAnswers(NotificationCompat.Builder b, Context c, AlarmSpec s, int snoozeMinutes, PendingIntent dismiss, PendingIntent snooze) {
        String[] dones = doneChoices(s);
        for (String choice : dones) b.addAction(0, doneLabel(choice), todoDoneBroadcast(c, s, choice));
        if (dones.length < 2) b.addAction(0, "Dismiss", dismiss);
        b.addAction(0, "Snooze " + snoozeMinutes + " min", snooze);
        b.setDeleteIntent(dismiss);
    }

    /** Shared by every kind: title, text, the chronometer to or from `whenMs`, and the Live Update request. */
    private static NotificationCompat.Builder base(Context c, String channel, long whenMs, boolean countDown, String title, String text) {
        return new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_timeline)
            .setColor(ContextCompat.getColor(c, R.color.now_red))
            .setContentTitle(title)
            .setContentText(text)
            .setShowWhen(true)
            .setWhen(whenMs)
            .setUsesChronometer(true)
            .setChronometerCountDown(countDown)
            .setOngoing(true)
            .setLocalOnly(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            // Live Update: pinned, expanded, and a chip. Android decides; if it says no, this
            // stays a plain ongoing notification.
            .setRequestPromotedOngoing(true);
    }

    /** A running timer (countdown to `whenMs`) or the stopwatch (up from `whenMs`): ongoing and silent. */
    static Notification live(Context c, int id, boolean countDown, String title, String text, long whenMs, String instantId) {
        Notification n = base(c, NotificationChannels.LIVE, whenMs, countDown, title, text)
            .setContentIntent(openApp(c, countDown ? "countdown" : "stopwatch", instantId, id, 0))
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(countDown ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_STOPWATCH)
            .build();
        return withBigTime(c, n, whenMs, countDown, countDown ? "left" : "elapsed");
    }

    /**
     * A ringing alarm: its name, the time since it came due counting up (Android shows a
     * chronometer in the status-bar chip only while it is positive; Android 17 also shows it
     * big, as "over"), a todo's Done (one a choice), Dismiss and Snooze. Swiping it away dismisses it. (Not posted while
     * the app is on screen: Alarms.sound.) Quiet itself, on a channel of its own: Ringer sounds it,
     * unless it was silenced (a tap on it, or Silence in the app). `insistent`: the app can't, so it
     * sounds over and over itself (FLAG_INSISTENT) on its tone's channel, until another notification does.
     */
    static Notification ringing(Context c, AlarmSpec s, int snoozeMinutes, boolean insistent) {
        String channel = !insistent && NotificationChannels.canSoundItself(c, s.sound) ? NotificationChannels.RINGING : NotificationChannels.channelFor(c, s.sound);
        NotificationCompat.Builder b = base(c, channel, s.at, false, s.title, s.ringText)
            // Its own request code range, so it never shares a PendingIntent with a live notification.
            .setContentIntent(openApp(c, "alarm", s.instantId, s.id ^ 0x40000000, s.id))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            // A group of its own: Android groups an app's ungrouped notifications once there are
            // two (a chime still showing, a running timer) and posts them silently.
            .setGroup("tc-ring-" + s.id)
            .addExtras(todoExtras(s))
            .setAutoCancel(false);
        addAnswers(b, c, s, snoozeMinutes, alarmBroadcast(c, AlarmReceiver.ACTION_DISMISS, s.id), alarmBroadcast(c, AlarmReceiver.ACTION_SNOOZE, s.id));
        // Pops up once; RingService and Alarms.silence post it over.
        if (!insistent) b.setOnlyAlertOnce(true).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (s.silenced) b.setSilent(true);
        Notification n = withBigTime(c, b.build(), s.at, false, "over");
        if (insistent) n.flags |= Notification.FLAG_INSISTENT;
        return n;
    }

    /**
     * A chime: its name and line, sounding once on its chime's channel (`silent`: Ringer plays it,
     * the app being open, or an alarm rings); nothing to answer, a tap opens the app. A todo's is
     * answered as its ringing alarm is (owner 2026-12-27): Done, Dismiss (a swipe too) and Snooze. A group of
     * its own, so it never bundles a ringing alarm's Dismiss and Snooze away.
     */
    static Notification chime(Context c, AlarmSpec s, int snoozeMinutes, boolean silent) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, NotificationChannels.channelFor(c, s.sound))
            .setSilent(silent)
            .setGroup("tc-chime-" + s.id)
            .addExtras(todoExtras(s))
            .setSmallIcon(R.drawable.ic_stat_timeline)
            .setColor(ContextCompat.getColor(c, R.color.now_red))
            .setContentTitle(s.title)
            .setContentText(s.ringText)
            .setShowWhen(true)
            .setWhen(s.at)
            .setLocalOnly(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openApp(c, "alarm", s.instantId, s.id ^ 0x40000000, 0))
            // An alarm's category: Android plays a channel's alarm-stream sound only for those (else
            // the notification stream, silent on vibrate; owner 2026-12-11: chimes sound on vibrate).
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true);
        if (s.forTodo()) addAnswers(b, c, s, snoozeMinutes, chimeBroadcast(c, AlarmReceiver.ACTION_DISMISS, s), chimeBroadcast(c, AlarmReceiver.ACTION_SNOOZE, s));
        return b.build();
    }

    /** What each Done on a todo's notification says was done: none (not a todo's), "" (just Done), or two choices (more don't fit: the app asks). */
    static String[] doneChoices(AlarmSpec s) {
        if (!s.done || s.todoId.isEmpty()) return new String[0];
        String[] words = s.choices.isEmpty() ? new String[0] : s.choices.split("\n");
        return words.length == 1 || words.length == 2 ? words : new String[] { "" };
    }

    private static String doneLabel(String choice) {
        return choice.isEmpty() ? "Done" : "Done " + choice;
    }

    private static PendingIntent todoDoneBroadcast(Context c, AlarmSpec s, String choice) {
        Intent i = new Intent(c, AlarmReceiver.class);
        i.setAction(AlarmReceiver.ACTION_DONE);
        // The data makes each button's intent distinct.
        i.setData(new Uri.Builder().scheme("timelineclock").authority("done").appendPath(s.todoId).appendPath(choice).build());
        i.putExtra(AlarmReceiver.EXTRA_ID, s.id);
        i.putExtra(AlarmReceiver.EXTRA_TODO, s.todoId);
        i.putExtra(AlarmReceiver.EXTRA_CHOICE, choice);
        return PendingIntent.getBroadcast(c, s.id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static android.os.Bundle todoExtras(AlarmSpec s) {
        android.os.Bundle b = new android.os.Bundle();
        if (!s.todoId.isEmpty()) b.putString(EXTRA_TODO_ID, s.todoId);
        return b;
    }

    /**
     * Android 17+: the time as MetricStyle's big live value, also the chip's text (the critical
     * metric). `countDown`: a timer to `whenMs`; otherwise a stopwatch from it. Anything that
     * goes wrong leaves the plain notification.
     */
    private static Notification withBigTime(Context c, Notification n, long whenMs, boolean countDown, String label) {
        if (Build.VERSION.SDK_INT < API_METRIC_STYLE) return n;
        try {
            Instant at = Instant.ofEpochMilli(whenMs);
            Notification.Metric.MetricValue value = countDown
                ? Notification.Metric.TimeDifference.forTimer(at, Notification.Metric.TimeDifference.FORMAT_CHRONOMETER)
                : Notification.Metric.TimeDifference.forStopwatch(at, Notification.Metric.TimeDifference.FORMAT_CHRONOMETER);
            Notification.Builder rb = Notification.Builder.recoverBuilder(c, n);
            rb.setStyle(new Notification.MetricStyle().addMetric(new Notification.Metric(value, label)).setCriticalMetric(0));
            Notification out = rb.build();
            out.flags |= n.flags;
            return out;
        } catch (RuntimeException e) {
            Log.w(TAG, "MetricStyle failed; plain notification", e);
            return n;
        }
    }
}
