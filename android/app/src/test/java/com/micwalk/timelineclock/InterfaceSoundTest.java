package com.micwalk.timelineclock;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.NotificationManager;
import android.media.AudioManager;
import org.junit.Test;

public class InterfaceSoundTest {

    @Test
    public void playsWithTheRingerOnAndNoDoNotDisturb() {
        assertTrue(InterfaceSound.allowed(AudioManager.RINGER_MODE_NORMAL, NotificationManager.INTERRUPTION_FILTER_ALL));
        assertTrue(InterfaceSound.allowed(AudioManager.RINGER_MODE_NORMAL, NotificationManager.INTERRUPTION_FILTER_UNKNOWN));
    }

    @Test
    public void quietOnSilentAndVibrate() {
        assertFalse(InterfaceSound.allowed(AudioManager.RINGER_MODE_SILENT, NotificationManager.INTERRUPTION_FILTER_ALL));
        assertFalse(InterfaceSound.allowed(AudioManager.RINGER_MODE_VIBRATE, NotificationManager.INTERRUPTION_FILTER_ALL));
    }

    @Test
    public void quietInEveryDoNotDisturb() {
        for (int filter : new int[] { NotificationManager.INTERRUPTION_FILTER_PRIORITY,
            NotificationManager.INTERRUPTION_FILTER_ALARMS, NotificationManager.INTERRUPTION_FILTER_NONE }) {
            assertFalse(InterfaceSound.allowed(AudioManager.RINGER_MODE_NORMAL, filter));
        }
    }
}
