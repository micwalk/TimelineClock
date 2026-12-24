package com.micwalk.timelineclock;

import java.util.Collection;

/**
 * Which of an alarm sound's notification channels is the one in use. Pure, unit-tested.
 *
 * Android never lets an app change a channel's sound once it exists, so picking another sound for
 * a chime (AlarmsPlugin.openSoundSettings) makes a new channel and deletes the one before it. Its
 * id is the first one's ("chime.v3") and a count: "chime.v3.1", "chime.v3.2"… The highest one there
 * is in use; nothing is stored beside the channels themselves. An id is never used twice: Android
 * brings a deleted channel back as it was, sound included.
 */
final class ChannelIds {

    private ChannelIds() {}

    /** The count of `id` among `base`'s channels: 0 for `base` itself, -1 when it isn't one of them. */
    private static int countOf(String base, String id) {
        if (id.equals(base)) return 0;
        if (!id.startsWith(base + ".")) return -1;
        try {
            int n = Integer.parseInt(id.substring(base.length() + 1));
            return n > 0 ? n : -1;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    /** Whether `id` is `base` or one made after it. */
    static boolean isOf(String base, String id) {
        return countOf(base, id) >= 0;
    }

    /** The channel in use among the existing `ids`: the latest of `base`'s, or `base` when there is none yet. */
    static String current(String base, Collection<String> ids) {
        String best = base;
        int count = 0;
        for (String id : ids) {
            int n = countOf(base, id);
            if (n > count) { best = id; count = n; }
        }
        return best;
    }

    /** The id for the channel that takes over from `current`. */
    static String next(String base, String current) {
        return base + "." + (Math.max(0, countOf(base, current)) + 1);
    }
}
