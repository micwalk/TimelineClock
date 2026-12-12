package com.micwalk.timelineclock;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.util.Log;

/**
 * The app's notification channels. Android keeps a channel's sound and importance once it
 * exists (only the user can change them), so changing those here needs a new channel id.
 *
 * Alarm sounds (#18, src/domain/sounds.ts) are channels: "Alarm tone 1" to "Alarm tone 4" ring
 * over and over on the alarm stream, "Chime 1" and "Chime 2" sound once, on the alarm stream too,
 * so a phone on vibrate still chimes (channel ids: channelFor). Each starts
 * with one of the app's own tones (res/raw, rendered from src/services/tones.ts); the user can set
 * any of them to another sound, their own file included, in Android's settings for the channel.
 * While the app is on screen no ringing notification is posted: Ringer plays the channel's sound.
 */
final class NotificationChannels {

    /** The four alarm tones, by the page's sound names ("tone1"…); also their channel ids. */
    static final String[] TONES = { "tone1", "tone2", "tone3", "tone4" };
    /** Chime 1: one sound, once, for alarms set to chime. */
    static final String CHIME = "chime";
    /** Chime 2: another, to tell two chimes apart (say every 20 minutes, and on the hour). */
    static final String CHIME_2 = "chime2";
    /** The chimes, by the page's sound names; also their channel ids. */
    static final String[] CHIMES = { CHIME, CHIME_2 };
    /** The running timer and stopwatch: ongoing and silent (LiveNotificationsPlugin). */
    static final String LIVE = "live";

    /** Channels from before the tones: one sound for every alarm, twice (with the app open, without a pop-up). */
    private static final String[] OLD = { "alarms", "alarms_in_app" };

    /** Each tone's sound to start with (res/raw). */
    private static final int[] TONE_RAW = { R.raw.tone_1, R.raw.tone_2, R.raw.tone_3, R.raw.tone_4 };
    /** Each chime's sound to start with (res/raw). */
    private static final int[] CHIME_RAW = { R.raw.chime, R.raw.chime_2 };

    static final long[] VIBRATION = { 0, 600, 400, 600, 400, 600 };

    private static final String TAG = "TimelineClock";

    private NotificationChannels() {}

    /**
     * A sound's channel id: its name and its version. The first channels (ids "tone1"…, "chime")
     * held their sound as a resource number, which moves when a sound file is added (chime_2 sorted
     * before tone_1, so each tone pointed at the one before it): ".v2" holds it by name (raw()).
     * Chimes are ".v3": on the alarm stream like the tones (owner 2026-12-11), so they sound on
     * vibrate, at the alarm volume. ensure() carries what the user picked over from the older ones.
     */
    private static String versionOf(String sound) {
        for (String c : CHIMES) if (c.equals(sound)) return ".v3";
        return ".v2";
    }

    /** A sound's older channel ids, newest first. */
    private static String[] olderIds(String sound) {
        for (String c : CHIMES) if (c.equals(sound)) return new String[] { sound + ".v2", sound };
        return new String[] { sound };
    }

    /** The page's name for a sound; anything unknown is Tone 1. */
    static String forSound(String sound) {
        for (String c : CHIMES) if (c.equals(sound)) return c;
        for (String t : TONES) if (t.equals(sound)) return t;
        return TONES[0];
    }

    /** The notification channel a sound rings on. */
    static String channelFor(String sound) {
        String s = forSound(sound);
        return s + versionOf(s);
    }

    /** Whether a sound (or its channel id) is a chime: once, no answer needed. */
    static boolean isChime(String sound) {
        if (sound == null) return false;
        int dot = sound.indexOf('.');
        String name = dot < 0 ? sound : sound.substring(0, dot);
        for (String c : CHIMES) if (c.equals(name)) return true;
        return false;
    }

    /** Whether a sound is one of the app's own (res/raw), however its address was written. */
    static boolean isOwn(Context context, Uri uri) {
        return uri != null && ContentResolver.SCHEME_ANDROID_RESOURCE.equals(uri.getScheme()) && context.getPackageName().equals(uri.getAuthority());
    }

    /**
     * A sound's channel, made once: with the app's own sound, or what the user picked on its newest
     * older channel (and that channel's on/off and vibration); the older ones then go.
     */
    private static void soundChannel(NotificationManager nm, Context context, String sound, String name, String description,
                                     Uri own, int usage, long[] vibration, boolean lights) {
        String id = channelFor(sound);
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(description);
        ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        ch.enableVibration(true);
        ch.setVibrationPattern(vibration);
        ch.enableLights(lights);
        Uri uri = own;
        NotificationChannel old = null;
        for (String o : olderIds(sound)) if (old == null) old = nm.getNotificationChannel(o);
        if (nm.getNotificationChannel(id) == null && old != null) {
            Uri picked = old.getSound();
            if (!isOwn(context, picked)) uri = picked;
            if (old.getImportance() < NotificationManager.IMPORTANCE_HIGH) ch.setImportance(old.getImportance());
            ch.enableVibration(old.shouldVibrate());
            if (old.getVibrationPattern() != null) ch.setVibrationPattern(old.getVibrationPattern());
        }
        ch.setSound(uri, attributes(usage));
        nm.createNotificationChannel(ch);
        for (String o : olderIds(sound)) if (nm.getNotificationChannel(o) != null) nm.deleteNotificationChannel(o);
    }

    /** Creates the channels if they don't exist yet. Never throws: a failure here must not stop the app. */
    static void ensure(Context context) {
        try {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm == null) return;

            for (int i = 0; i < TONES.length; i++) {
                soundChannel(nm, context, TONES[i], "Alarm tone " + (i + 1),
                    "Alarms set to Tone " + (i + 1) + " ring with this sound until answered. Pick any sound for it here.",
                    raw(context, TONE_RAW[i]), AudioAttributes.USAGE_ALARM, VIBRATION, true);
            }
            for (int i = 0; i < CHIMES.length; i++) {
                soundChannel(nm, context, CHIMES[i], "Chime " + (i + 1),
                    "Alarms set to Chime " + (i + 1) + " sound once and need no answer. Pick any sound for it here.",
                    raw(context, CHIME_RAW[i]), AudioAttributes.USAGE_ALARM, new long[] { 0, 250 }, false);
            }

            NotificationChannel live = new NotificationChannel(LIVE, "Running timers and stopwatch", NotificationManager.IMPORTANCE_DEFAULT);
            live.setDescription("Counts down a running timer and counts up the stopwatch.");
            live.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            live.setSound(null, null);
            live.enableVibration(false);
            live.enableLights(false);
            live.setShowBadge(false);
            nm.createNotificationChannel(live);

            for (String id : OLD) if (nm.getNotificationChannel(id) != null) nm.deleteNotificationChannel(id);
        } catch (RuntimeException e) {
            Log.e(TAG, "Could not create notification channels", e);
        }
    }

    /** A sound file's address by its name ("…/raw/tone_1"), which stays put when files are added; its number doesn't. */
    private static Uri raw(Context context, int res) {
        android.content.res.Resources r = context.getResources();
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + r.getResourceTypeName(res) + "/" + r.getResourceEntryName(res));
    }

    private static AudioAttributes attributes(int usage) {
        return new AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }
}
