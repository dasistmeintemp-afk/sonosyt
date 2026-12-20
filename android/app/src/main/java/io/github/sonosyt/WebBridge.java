package io.github.sonosyt;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

/**
 * What the web UI may ask of the app (window.SonosytApp). Every call arrives on a
 * background thread and is checked before anything happens; anything touching
 * the screen runs on the main thread.
 */
final class WebBridge {
    /** What the bridge needs from the activity. */
    interface Host {
        /** Starts (or wakes) the lock-screen and notification controls. */
        void startPlaybackService();

        /** Downloads and installs an app update. */
        void installUpdate(String url);

        /** Asks Android's speech recognition; the words go to the page. */
        void startVoiceSearch();

        /** Whether a video shows: leaving the app then turns it into picture-in-picture. */
        void setVideoShowing(boolean showing);

        /** Whether the music plays: the play/pause button of picture-in-picture follows it. */
        void setVideoPlaying(boolean playing);
    }

    private final Activity activity;
    private final SharedPreferences prefs;
    private final Host host;

    WebBridge(Activity activity, SharedPreferences prefs, Host host) {
        this.activity = activity;
        this.prefs = prefs;
        this.host = host;
    }

    private void onMain(Runnable action) {
        activity.runOnUiThread(action);
    }

    /** The room the web UI controls: the notification and volume keys follow it. */
    @JavascriptInterface
    public void setSpeaker(final String name) {
        if (name == null || name.isEmpty() || name.length() > 200) {
            return;
        }
        prefs.edit().putString(PlaybackService.PREF_SPEAKER, name).apply();
        onMain(new Runnable() {
            @Override
            public void run() {
                host.startPlaybackService();
            }
        });
    }

    /** While the video is showing, the screen should not switch itself off. */
    @JavascriptInterface
    public void keepScreenOn(final boolean on) {
        onMain(new Runnable() {
            @Override
            public void run() {
                Window window = activity.getWindow();
                if (on) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
        });
    }

    /** Downloads a new release of this app and opens Android's installer for it. */
    @JavascriptInterface
    public void installUpdate(final String url) {
        if (!AppUpdater.isRelease(url)) {
            return;
        }
        onMain(new Runnable() {
            @Override
            public void run() {
                host.installUpdate(url);
            }
        });
    }

    /** Opens Android's share sheet for a link. */
    @JavascriptInterface
    public void share(final String title, final String url) {
        if (url == null || !url.startsWith("https://")) {
            return;
        }
        onMain(new Runnable() {
            @Override
            public void run() {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, title)
                        .putExtra(Intent.EXTRA_TEXT, url);
                try {
                    activity.startActivity(Intent.createChooser(send, "Link teilen"));
                } catch (Exception ignored) {
                }
            }
        });
    }

    /** Search by voice (Android's speech recognition); the result arrives as sonosytVoiceResult. */
    @JavascriptInterface
    public void startVoiceSearch() {
        onMain(new Runnable() {
            @Override
            public void run() {
                host.startVoiceSearch();
            }
        });
    }

    /** The page shows a playing video (or not): picture-in-picture when leaving the app. */
    @JavascriptInterface
    public void setVideoShowing(final boolean showing) {
        onMain(new Runnable() {
            @Override
            public void run() {
                host.setVideoShowing(showing);
            }
        });
    }

    /** The music plays (or not), for the buttons of the picture-in-picture window. */
    @JavascriptInterface
    public void setVideoPlaying(final boolean playing) {
        onMain(new Runnable() {
            @Override
            public void run() {
                host.setVideoPlaying(playing);
            }
        });
    }

    /** Step of the volume keys, also used by the lock-screen controls. */
    @JavascriptInterface
    public void setVolumeStep(int step) {
        prefs.edit().putInt(PlaybackService.PREF_VOLUME_STEP, Math.max(1, Math.min(10, step))).apply();
    }

    /** Video full screen: landscape, without status and navigation bar (a swipe from
     *  the edge shows them for a moment). */
    @JavascriptInterface
    public void setFullscreen(final boolean on) {
        onMain(new Runnable() {
            @Override
            public void run() {
                Window window = activity.getWindow();
                if (Build.VERSION.SDK_INT >= 30) {
                    WindowInsetsController bars = window.getInsetsController();
                    if (bars != null) {
                        if (on) {
                            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                            bars.hide(WindowInsets.Type.systemBars());
                        } else {
                            bars.show(WindowInsets.Type.systemBars());
                        }
                    }
                } else {
                    View decor = window.getDecorView();
                    int full = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
                    int flags = decor.getSystemUiVisibility();
                    decor.setSystemUiVisibility(on ? flags | full : flags & ~full);
                }
                activity.setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            }
        });
    }

    /** The web UI's theme can differ from the system's: match the system bars. */
    @JavascriptInterface
    public void setDark(final boolean dark) {
        onMain(new Runnable() {
            @Override
            public void run() {
                Window window = activity.getWindow();
                window.setStatusBarColor(dark ? 0xFF09090B : 0xFFFAFAFA);
                window.setNavigationBarColor(dark ? 0xFF09090B : 0xFFFAFAFA);
                View decor = window.getDecorView();
                int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                int flags = decor.getSystemUiVisibility();
                decor.setSystemUiVisibility(dark ? flags & ~light : flags | light);
            }
        });
    }
}
