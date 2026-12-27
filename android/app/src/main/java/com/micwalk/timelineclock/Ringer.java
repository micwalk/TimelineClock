package com.micwalk.timelineclock;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

/**
 * Plays an alarm's sound in the app itself: on screen no notification is posted (the page shows
 * its ringing card), and closed (RingService keeps the app running) another app's notification
 * would silence one that sounds by itself. It is the sound
 * of the alarm's channel (NotificationChannels), whatever the user picked for it in Android's
 * settings, so it sounds the same as the notification would. A tone loops on the alarm stream
 * until stopped; the chime plays once, on the alarm stream too (heard on vibrate). Also plays previews (Settings).
 */
final class Ringer {

    private static final String TAG = "Ringer";
    /** A preview stops by itself after this long. */
    private static final long PREVIEW_MS = 6000;

    private static final Object LOCK = new Object();
    private static Ringtone ringing;
    /** The alarm whose tone is ringing (0: none). */
    private static int ringingId;
    private static Ringtone once;
    /** The Vibrator that started the vibration going now (the one that can cancel it), or null. */
    private static Vibrator vibrating;
    /** How loud a tone is in a call, of the alarm volume. */
    private static final float IN_CALL_VOLUME = 0.1f;
    /** Turns the tone down and up as a call starts and ends; set the first time one rings. */
    private static AudioManager.OnModeChangedListener callWatch;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private Ringer() {}

    /**
     * Loops alarm `id`'s tone and vibration (replacing whatever rang before). A channel turned off
     * or set to no sound stays quiet, but it is still alarm `id` ringing (it may vibrate), so
     * stop(c, id) stops it and Alarms.sound doesn't ring it again. In a call it plays low, as Android
     * does for a notification, and up again after it.
     */
    static void ring(Context c, int id, String sound) {
        synchronized (LOCK) {
            stop(c, 0);
            watchCalls(c);
            ringing = play(c, sound, true);
            ringingId = id;
            vibrate(c, sound, true);
        }
    }

    /** Stops the looping tone and its vibration if it is alarm `id`'s (0: whichever). */
    static void stop(Context c, int id) {
        synchronized (LOCK) {
            if (id != 0 && id != ringingId) return;
            stopRinging();
            stopVibrating(c);
        }
    }

    /**
     * A vibration is cancelled only through the Vibrator that started it: Android keeps one caller
     * token per Context, and a ring starts from the alarm's receiver while Silence or a dismiss
     * comes through the plugin (the activity). So it vibrates through the application's Context,
     * and the Vibrator that started it is the one cancelled.
     */
    private static Vibrator vibrator(Context c) {
        return c.getApplicationContext().getSystemService(Vibrator.class);
    }

    private static void stopVibrating(Context c) {
        if (vibrating != null) vibrating.cancel();
        vibrating = null;
        Vibrator v = vibrator(c);
        if (v != null) v.cancel();
    }

    /** The alarm ringing (its tone, or only its vibration), 0 for none. */
    static int ringingId() {
        synchronized (LOCK) {
            return ringingId;
        }
    }

    /** Plays `sound` once: a chime with the app open, or a preview (which stops itself). */
    static void once(Context c, String sound, boolean preview) {
        synchronized (LOCK) {
            stopOnce();
            Ringtone r = play(c, sound, false);
            once = r;
            if (!preview) vibrate(c, sound, false);
            if (r != null && preview) MAIN.postDelayed(() -> { synchronized (LOCK) { if (once == r) stopOnce(); } }, PREVIEW_MS);
        }
    }

    static void stopPreview() {
        synchronized (LOCK) {
            stopOnce();
        }
    }

    private static void stopRinging() {
        if (ringing != null) {
            try { ringing.stop(); } catch (RuntimeException e) { Log.w(TAG, "stop failed", e); }
        }
        ringing = null;
        ringingId = 0;
    }

    private static void stopOnce() {
        if (once != null) {
            try { once.stop(); } catch (RuntimeException e) { Log.w(TAG, "stop failed", e); }
        }
        once = null;
    }

    private static float volumeIn(int mode) {
        return mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION ? IN_CALL_VOLUME : 1f;
    }

    private static void watchCalls(Context c) {
        if (callWatch != null) return;
        callWatch = mode -> { synchronized (LOCK) { if (ringing != null) ringing.setVolume(volumeIn(mode)); } };
        c.getApplicationContext().getSystemService(AudioManager.class).addOnModeChangedListener(MAIN::post, callWatch);
    }

    /** The channel's sound, playing (looping for a tone); null when it has none or is off. */
    private static Ringtone play(Context c, String sound, boolean loop) {
        try {
            NotificationChannel ch = channel(c, sound);
            if (ch == null || ch.getImportance() == NotificationManager.IMPORTANCE_NONE) return null;
            Uri uri = ch.getSound();
            if (uri == null) return null;
            Ringtone r = RingtoneManager.getRingtone(c, uri);
            if (r == null) return null;
            // Chimes too: the alarm stream, heard on vibrate (owner 2026-12-11).
            r.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            r.setLooping(loop);
            if (loop) r.setVolume(volumeIn(c.getSystemService(AudioManager.class).getMode()));
            r.play();
            return r;
        } catch (RuntimeException e) {
            Log.e(TAG, "Could not play " + sound, e);
            Diag.log(c, "in-app sound failed: " + e);
            return null;
        }
    }

    /** The channel's vibration, as the notification would have it (looping for a tone). */
    private static void vibrate(Context c, String sound, boolean loop) {
        try {
            NotificationChannel ch = channel(c, sound);
            Vibrator v = vibrator(c);
            if (ch == null || v == null || !ch.shouldVibrate() || ch.getImportance() == NotificationManager.IMPORTANCE_NONE) return;
            long[] pattern = ch.getVibrationPattern();
            if (pattern == null || pattern.length == 0) pattern = NotificationChannels.VIBRATION;
            v.vibrate(VibrationEffect.createWaveform(pattern, loop ? 0 : -1),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
            vibrating = v;
        } catch (RuntimeException e) {
            Log.w(TAG, "Could not vibrate", e);
        }
    }

    private static NotificationChannel channel(Context c, String sound) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        return nm != null ? nm.getNotificationChannel(NotificationChannels.channelFor(c, sound)) : null;
    }
}
