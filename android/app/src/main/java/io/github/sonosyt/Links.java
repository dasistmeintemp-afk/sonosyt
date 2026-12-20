package io.github.sonosyt;

import android.content.Intent;
import android.net.Uri;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What the app is asked to open: server addresses, shared links, launcher shortcuts. */
final class Links {
    static final int DEFAULT_PORT = 8327;
    /** Link in the web UI (gear icon) that opens the server setup screen. */
    static final String SETTINGS_URL = "sonosyt://settings";

    private static final Pattern URL_IN_TEXT = Pattern.compile("https?://\\S+");
    private static final Pattern SERVER =
            Pattern.compile("(?i)^(https?)://([^/:\\s]+|\\[[0-9a-f:]+\\])(:\\d{1,5})?$");

    private Links() {
    }

    /** "192.168.1.10" -> "http://192.168.1.10:8327"; null if unusable. */
    static String normalizeServer(String input) {
        String text = input == null ? "" : input.trim();
        while (text.endsWith("/")) {
            text = text.substring(0, text.length() - 1);
        }
        if (text.isEmpty()) {
            return null;
        }
        if (!text.matches("(?i)^https?://.*")) {
            text = "http://" + text;
        }
        Matcher m = SERVER.matcher(text);
        if (!m.matches()) {
            return null;
        }
        if (m.group(3) == null && m.group(1).equalsIgnoreCase("http")) {
            text += ":" + DEFAULT_PORT;
        }
        return text;
    }

    /** The first http(s) URL in a piece of text, or null. */
    static String firstUrl(String text) {
        if (text == null) {
            return null;
        }
        Matcher m = URL_IN_TEXT.matcher(text);
        return m.find() ? m.group() : null;
    }

    /** "search" or "library" from a launcher shortcut (sonosyt://open/search), else null. */
    static String shortcutTab(String scheme, String host, String lastPathSegment) {
        if (!"sonosyt".equals(scheme) || !"open".equals(host)) {
            return null;
        }
        return "search".equals(lastPathSegment) || "library".equals(lastPathSegment) ? lastPathSegment : null;
    }

    static String shortcutTab(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        return data == null ? null : shortcutTab(data.getScheme(), data.getHost(), data.getLastPathSegment());
    }

    /** The link in text shared to the app, e.g. from YouTube's share sheet. */
    static String sharedLink(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            return null;
        }
        return firstUrl(intent.getStringExtra(Intent.EXTRA_TEXT));
    }
}
