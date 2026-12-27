package com.micwalk.timelineclock;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;
import java.util.ArrayList;
import java.util.List;

/**
 * The app's notification channels. Android keeps a channel's sound and importance once it
 * exists (only the user can change them), so changing those here needs a new channel id.
 *
 * Alarm sounds (#18, src/domain/sounds.ts) are channels: "Alarm tone 1" to "Alarm tone 4" ring
 * over and over on the alarm stream, "Chime 1" and "Chime 2" sound once, on the alarm stream too,
 * so a phone on vibrate still chimes (channel ids: channelFor). Each starts
 * with one of the app's own tones (res/raw, rendered from src/services/tones.ts); the user can set
 * any of them to another sound, their own file included: a tone in Android's settings for the
 * channel, a chime in Android's sound picker (pickSound), which can offer the notification sounds
 * (the channel's own settings offer the alarm sounds for any channel on the alarm stream).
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
    /** A ringing alarm's notification while the app sounds it (RingService): it pops up, and is quiet itself. */
    static final String RINGING = "ringing";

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

    /** The first id of a sound's channel; a sound picked for a chime makes later ones (ChannelIds). */
    private static String baseId(String sound) {
        String s = forSound(sound);
        return s + versionOf(s);
    }

    /** The notification channel a sound rings on now. */
    static String channelFor(Context context, String sound) {
        String base = baseId(sound);
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        return nm == null ? base : ChannelIds.current(base, ids(nm));
    }

    private static List<String> ids(NotificationManager nm) {
        List<String> out = new ArrayList<>();
        for (NotificationChannel ch : nm.getNotificationChannels()) out.add(ch.getId());
        return out;
    }

    /**
     * Whether the app may sound a tone itself with the app closed (RingService): only where its
     * notification would show, with its Dismiss, and the user hasn't made the tone's channel silent
     * or turned it off.
     */
    static boolean canSoundItself(Context context, String sound) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null || !NotificationViews.canPost(context)) return false;
        NotificationChannel shown = nm.getNotificationChannel(RINGING);
        NotificationChannel tone = nm.getNotificationChannel(channelFor(context, sound));
        return shown != null && shown.getImportance() != NotificationManager.IMPORTANCE_NONE
            && tone != null && tone.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT;
    }

    /** A chime's own sound to start with (res/raw). */
    static Uri ownChime(Context context, String sound) {
        return raw(context, CHIME_RAW[CHIME_2.equals(sound) ? 1 : 0]);
    }

    /**
     * Sets a chime's sound (null: none), still on the alarm stream: a new channel like the one in
     * use but for its sound, which then goes. False when Android won't let the app use that sound
     * (it quietly puts the default notification sound, on the notification stream, in its place):
     * the chime then stays as it was.
     */
    static boolean pickSound(Context context, String sound, Uri uri) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null || !isChime(sound)) return false;
        String base = baseId(sound);
        NotificationChannel old = nm.getNotificationChannel(channelFor(context, sound));
        if (old == null) return false;
        if (java.util.Objects.equals(old.getSound(), uri)) return true;
        String id = ChannelIds.next(base, old.getId());
        NotificationChannel ch = new NotificationChannel(id, old.getName(), old.getImportance());
        ch.setDescription(old.getDescription());
        ch.setLockscreenVisibility(old.getLockscreenVisibility());
        // The pattern first: setting one also turns vibration on.
        ch.setVibrationPattern(old.getVibrationPattern());
        ch.enableVibration(old.shouldVibrate());
        ch.enableLights(old.shouldShowLights());
        ch.setShowBadge(old.canShowBadge());
        ch.setSound(uri, attributes(AudioAttributes.USAGE_ALARM));
        nm.createNotificationChannel(ch);
        NotificationChannel made = nm.getNotificationChannel(id);
        if (made == null || !tookSound(made, uri)) {
            if (made != null) nm.deleteNotificationChannel(id);
            return false;
        }
        for (String o : ids(nm)) if (!o.equals(id) && ChannelIds.isOf(base, o)) nm.deleteNotificationChannel(o);
        return true;
    }

    /** Whether a channel just made got the sound asked for, on the alarm stream. */
    private static boolean tookSound(NotificationChannel ch, Uri uri) {
        if (uri == null) return ch.getSound() == null;
        if (ch.getSound() == null) return false;
        if (Settings.System.DEFAULT_NOTIFICATION_URI.equals(ch.getSound()) && !Settings.System.DEFAULT_NOTIFICATION_URI.equals(uri)) return false;
        return ch.getAudioAttributes() != null && ch.getAudioAttributes().getUsage() == AudioAttributes.USAGE_ALARM;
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
        String id = channelFor(context, sound);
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

            NotificationChannel ringing = new NotificationChannel(RINGING, "Ringing alarms", NotificationManager.IMPORTANCE_HIGH);
            ringing.setDescription("Shows a ringing alarm with its buttons. Its sound and vibration are its Alarm tone's.");
            ringing.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            ringing.setSound(null, null);
            ringing.enableVibration(false);
            nm.createNotificationChannel(ringing);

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
