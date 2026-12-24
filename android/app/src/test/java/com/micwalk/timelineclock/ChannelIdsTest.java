package com.micwalk.timelineclock;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class ChannelIdsTest {

    @Test
    public void startsAsTheBaseChannel() {
        assertEquals("chime.v3", ChannelIds.current("chime.v3", Collections.emptyList()));
        assertEquals("chime.v3", ChannelIds.current("chime.v3", Arrays.asList("live", "tone1.v2", "chime.v3")));
    }

    @Test
    public void usesTheLatestOne() {
        assertEquals("chime.v3.2", ChannelIds.current("chime.v3", Arrays.asList("chime.v3.2", "chime.v3")));
        assertEquals("chime.v3.10", ChannelIds.current("chime.v3", Arrays.asList("chime.v3.9", "chime.v3.10", "chime.v3.2")));
    }

    @Test
    public void neverMixesUpTheTwoChimesOrOlderVersions() {
        assertEquals("chime.v3", ChannelIds.current("chime.v3", Arrays.asList("chime2.v3.4", "chime.v2", "chime.v30.1")));
        assertFalse(ChannelIds.isOf("chime.v3", "chime2.v3"));
        assertFalse(ChannelIds.isOf("chime.v3", "chime.v3.x"));
        assertTrue(ChannelIds.isOf("chime.v3", "chime.v3.7"));
    }

    @Test
    public void everyPickGetsANewId() {
        assertEquals("chime.v3.1", ChannelIds.next("chime.v3", "chime.v3"));
        assertEquals("chime.v3.2", ChannelIds.next("chime.v3", "chime.v3.1"));
        assertEquals("chime.v3.10", ChannelIds.next("chime.v3", "chime.v3.9"));
    }
}
