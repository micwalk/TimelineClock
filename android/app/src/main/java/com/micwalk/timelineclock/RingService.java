package com.micwalk.timelineclock;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Keeps the app running while an alarm rings with the app closed, so Ringer can play its sound.
 * Android plays one notification sound at a time: an alarm sounding as its notification
 * (FLAG_INSISTENT) was cut off for good by the next one from any app, say the calendar's a second
 * after an alarm at noon. A sound the app plays itself goes on under it. A foreground service of
 * the type Android has for alarms that go on in the background (systemExempted, for apps with exact
 * alarms); its notification is a ringing alarm's own, held here from when it rings until it is
 * answered, silenced, or the app comes on screen.
 *
 * When Android won't start it, the alarm sounds as its notification, as before (Alarms.post).
 * What it holds is read and changed under AlarmStore.LOCK.
 */
public class RingService extends Service {

    private static final String TAG = "RingService";
    private static final String EXTRA_ALARM = "alarm";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    /** Started, or about to be: Ringer plays what rings, app closed or not. */
    private static boolean holding;
    /** Android refused it its notification once: not tried again while the app runs. */
    private static boolean refused;
    /** The service, once it has shown its notification. */
    private static RingService running;

    /** The alarm whose notification it holds (0: none). */
    private int heldId;
    private int lastStartId;

    /** Whether the app itself sounds the alarms while it is closed. */
    static boolean holding() {
        synchronized (AlarmStore.LOCK) {
            return holding;
        }
    }

    /** `s` rings with the app closed: whether the app can sound it itself; if not, its notification has to. */
    static boolean hold(Context c, AlarmSpec s) {
        synchronized (AlarmStore.LOCK) {
            if (holding) return true;
            if (refused || !NotificationChannels.canSoundItself(c, s.sound)) return false;
            try {
                c.startForegroundService(new Intent(c, RingService.class).putExtra(EXTRA_ALARM, s.toJson().toString()));
                holding = true;
            } catch (JSONException | RuntimeException e) {
                Log.w(TAG, "Not started", e);
                Diag.log(c, "ring service not started: " + e);
            }
            return holding;
        }
    }

    /** What rings changed (call it with the store up to date): holds another alarm's notification, or stops. */
    static void update() {
        MAIN.post(() -> {
            synchronized (AlarmStore.LOCK) {
                if (running != null) running.follow();
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        synchronized (AlarmStore.LOCK) {
            lastStartId = startId;
            // Android wants a notification from every start, even if the alarm was answered meanwhile.
            AlarmSpec s = toHold();
            if (s == null) s = fromIntent(intent);
            if (s == null || !show(s)) {
                holding = false;
                stopSelf(startId);
                if (s != null) {
                    refused = true;
                    Context app = getApplicationContext();
                    // Their notifications sound them after all.
                    if (!Alarms.appOpen) Alarms.run(() -> Alarms.appLeft(app));
                }
                return START_NOT_STICKY;
            }
            running = this;
            follow();
            // Started again by Android after the app was killed as it rang: it was the app sounding it.
            if (intent == null && running != null) {
                holding = true;
                Diag.log(this, "ring service back");
                Alarms.sound(this);
            }
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        synchronized (AlarmStore.LOCK) {
            if (running == this) running = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private AlarmSpec toHold() {
        return Alarms.appOpen ? null : AlarmPlan.held(AlarmStore.alarms(this).values(), heldId);
    }

    private void follow() {
        AlarmSpec s = toHold();
        if (s != null) {
            if (s.id != heldId) show(s);
            return;
        }
        // Silenced, its notification stays (Alarms.silence posted it quiet); else it goes with the service.
        AlarmSpec held = AlarmStore.get(this, heldId);
        boolean stays = !Alarms.appOpen && held != null && AlarmSpec.RINGING.equals(held.state);
        stopForeground(stays ? STOP_FOREGROUND_DETACH : STOP_FOREGROUND_REMOVE);
        heldId = 0;
        running = null;
        // A start still on its way (another alarm just rang) keeps it: onStartCommand shows that one.
        if (stopSelfResult(lastStartId)) holding = false;
    }

    /** Holds `s`'s notification, in place of the one it held (which goes). */
    private boolean show(AlarmSpec s) {
        try {
            startForeground(s.id, Alarms.notificationFor(this, s, false), ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED);
            heldId = s.id;
            return true;
        } catch (RuntimeException e) {
            Log.e(TAG, "Could not go to the foreground", e);
            Diag.log(this, "ring service failed: " + e);
            return false;
        }
    }

    private static AlarmSpec fromIntent(Intent intent) {
        String json = intent == null ? null : intent.getStringExtra(EXTRA_ALARM);
        try {
            return json == null ? null : AlarmSpec.fromJson(new JSONObject(json));
        } catch (JSONException e) {
            return null;
        }
    }
}
