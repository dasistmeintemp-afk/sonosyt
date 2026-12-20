package io.github.sonosyt;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class LinksTest {
    @Test
    public void serverAddressesAreCompleted() {
        assertEquals("http://192.168.1.10:8327", Links.normalizeServer("192.168.1.10"));
        assertEquals("http://192.168.1.10:8327", Links.normalizeServer("  http://192.168.1.10/ "));
        assertEquals("http://nas.local:9000", Links.normalizeServer("nas.local:9000"));
        assertEquals("https://music.example.org", Links.normalizeServer("https://music.example.org"));
        assertEquals("http://[fd00::1]:8327", Links.normalizeServer("[fd00::1]"));
    }

    @Test
    public void unusableAddressesAreRefused() {
        assertNull(Links.normalizeServer(""));
        assertNull(Links.normalizeServer("   "));
        assertNull(Links.normalizeServer(null));
        assertNull(Links.normalizeServer("nas.local/path"));
        assertNull(Links.normalizeServer("ftp://nas.local"));
        assertNull(Links.normalizeServer("nas local"));
    }

    @Test
    public void theFirstLinkOfSharedTextIsUsed() {
        assertEquals("https://youtu.be/abc123",
                Links.firstUrl("Schau mal: https://youtu.be/abc123 und https://example.org"));
        assertEquals("https://www.youtube.com/watch?v=x&list=y",
                Links.firstUrl("https://www.youtube.com/watch?v=x&list=y"));
        assertNull(Links.firstUrl("kein Link hier"));
        assertNull(Links.firstUrl(null));
    }

    @Test
    public void launcherShortcutsOpenKnownTabsOnly() {
        assertEquals("search", Links.shortcutTab("sonosyt", "open", "search"));
        assertEquals("library", Links.shortcutTab("sonosyt", "open", "library"));
        assertNull(Links.shortcutTab("sonosyt", "open", "settings"));
        assertNull(Links.shortcutTab("https", "open", "search"));
        assertNull(Links.shortcutTab("sonosyt", "settings", null));
    }

    @Test
    public void onlyThisAppsReleasesAreInstalled() {
        assertEquals(true, AppUpdater.isRelease(AppUpdater.RELEASES + "download/app-v0.1.20/sonosyt.apk"));
        assertEquals(false, AppUpdater.isRelease("https://example.org/sonosyt.apk"));
        assertEquals(false, AppUpdater.isRelease(AppUpdater.RELEASES + "download/app.zip"));
        assertEquals(false, AppUpdater.isRelease(null));
    }
}
