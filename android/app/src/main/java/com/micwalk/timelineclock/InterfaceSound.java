package com.micwalk.timelineclock;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

/**
 * The page's own small sounds (a todo's Done swoosh and ding), played as interface sounds: never
 * on the alarm stream, and never through silent, vibrate or Do Not Disturb. The page can't do this
 * itself: a WebView plays Web Audio as media, which all three let through. It renders the sound
 * (src/services/pcm.ts) and hands it over.
 */
final class InterfaceSound {

    private static final String TAG = "InterfaceSound";
    /** Longest sound taken, in bytes: 10 s of 16-bit mono at 48 kHz. */
    static final int MAX_BYTES = 960_000;

    private InterfaceSound() {}

    /** Only with the ringer on and Do Not Disturb off. */
    static boolean allowed(int ringerMode, int interruptionFilter) {
        return ringerMode == AudioManager.RINGER_MODE_NORMAL
            && (interruptionFilter == NotificationManager.INTERRUPTION_FILTER_ALL
                || interruptionFilter == NotificationManager.INTERRUPTION_FILTER_UNKNOWN);
    }

    /** Plays `pcm` (16-bit little-endian mono at `rate`) once at `volume` (0–1), over whatever else plays. */
    static void play(Context c, byte[] pcm, int rate, float volume) {
        if (pcm.length < 2 || pcm.length > MAX_BYTES) throw new IllegalArgumentException("bad length " + pcm.length);
        AudioManager audio = c.getSystemService(AudioManager.class);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (audio == null || nm == null || !allowed(audio.getRingerMode(), nm.getCurrentInterruptionFilter())) return;
        AudioTrack track = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build())
            .setAudioFormat(new AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(rate)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.length)
            .build();
        try {
            track.write(pcm, 0, pcm.length);
            track.setVolume(Math.max(0f, Math.min(1f, volume)));
            track.play();
        } catch (RuntimeException e) {
            track.release();
            throw e;
        }
        long ms = pcm.length / 2 * 1000L / rate;
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try { track.release(); } catch (RuntimeException e) { Log.w(TAG, "release failed", e); }
        }, ms + 500);
    }
}
