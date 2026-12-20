package io.github.sonosyt;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.graphics.drawable.Icon;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognizerIntent;
import android.util.Rational;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * Remote control for a sonosyt server in the home network: shows the server's
 * web UI and accepts links shared from the YouTube app.
 *
 * Parts: {@link SetupView} (the server's address), {@link ServerFinder} (is a
 * server there, search the network), {@link WebBridge} (what the web UI may ask
 * of the app), {@link AppUpdater} (in-app updates), {@link Links} (what the app
 * is asked to open). This class connects them and follows the app's lifecycle.
 */
public class MainActivity extends Activity
        implements SetupView.Listener, WebBridge.Host, AppUpdater.Listener {
    private static final String NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS";
    private static final int REQUEST_VOICE = 2;
    private static final int REQUEST_FILE = 3;

    private SharedPreferences prefs;
    private WebView web;
    private SetupView setup;
    private AppUpdater updater;
    /** Link shared before a server was configured; opened once one is. */
    private String pendingQuery;
    /** Tab to open, from a launcher shortcut (sonosyt://open/search). */
    private String pendingTab;
    /** A file the page asked for (restoring a backup, a cookies.txt), waiting for the picker. */
    private ValueCallback<Uri[]> pendingFile;
    /** The page shows a playing video: leaving the app makes it picture-in-picture. */
    private boolean videoShowing;
    /** The music plays: picture-in-picture then offers pause, otherwise play. */
    private boolean videoPlaying = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PlaybackService.PREFS, MODE_PRIVATE);
        updater = new AppUpdater(this, this);

        FrameLayout root = new FrameLayout(this);
        web = buildWebView();
        setup = new SetupView(this, this);
        FrameLayout.LayoutParams full = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        root.addView(web, full);
        root.addView(setup, new FrameLayout.LayoutParams(full));
        setContentView(root);

        if (savedInstanceState == null) {
            pendingQuery = Links.sharedLink(getIntent());
            pendingTab = Links.shortcutTab(getIntent());
        }
        askForNotifications();
        if (server() == null) {
            showSetup(null);
        } else {
            openServer();
        }
    }

    /** The media notification needs this on Android 13+. Asked once. */
    private void askForNotifications() {
        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("asked_notifications", false)
                && checkSelfPermission(NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            prefs.edit().putBoolean("asked_notifications", true).apply();
            requestPermissions(new String[] {NOTIFICATIONS}, 1);
        }
    }

    // -- lifecycle -------------------------------------------------------------

    @Override
    protected void onResume() {
        super.onResume();
        updater.resume();
        web.onResume();
        startPlaybackService();
        if (reconnecting) { // back in the app: try again right away
            retry.removeCallbacks(reconnect);
            retry.post(reconnect);
        }
    }

    // Paused only once the app is out of sight (onStop), not already in onPause: in
    // picture-in-picture the app is paused but its video must keep playing.
    @Override
    protected void onStop() {
        web.onPause(); // stops the video and page activity while the app is not seen
        retry.removeCallbacks(reconnect); // no retries in the background; onResume resumes them
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        updater.close();
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String link = Links.sharedLink(intent);
        String tab = Links.shortcutTab(intent);
        if (link != null) {
            pendingQuery = link;
            if (server() != null) {
                openServer();
            }
        } else if (tab != null && server() != null && web.getUrl() != null
                && web.getVisibility() == View.VISIBLE) {
            callPage("selectTab", "'" + tab + "'");   // the page is open: switch the tab, no reload
        } else if (tab != null) {
            pendingTab = tab;
            if (server() != null) {
                openServer();
            }
        }
    }

    // -- WebBridge.Host and AppUpdater.Listener ----------------------------------

    /** Starts (or wakes) the background controls once server and room are known. */
    @Override
    public void startPlaybackService() {
        if (server() == null || prefs.getString(PlaybackService.PREF_SPEAKER, null) == null) {
            return;
        }
        try {
            startForegroundService(new Intent(this, PlaybackService.class)
                    .setAction(PlaybackService.ACTION_REFRESH));
        } catch (Exception ignored) { // not allowed right now, e.g. app not in front
        }
    }

    @Override
    public void installUpdate(String url) {
        updater.start(url);
    }

    @Override
    public void onUpdateState(String state) {
        callPage("sonosytUpdateState", "'" + state + "'");
    }

    @Override
    public void startVoiceSearch() {
        Intent ask = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "Was möchtest du hören?")
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try {
            startActivityForResult(ask, REQUEST_VOICE);
        } catch (ActivityNotFoundException e) {
            callPage("sonosytVoiceResult", "false");   // no speech recognition on this phone
        }
    }

    @Override
    public void setVideoShowing(boolean showing) {
        videoShowing = showing;
        updatePictureInPicture();
    }

    @Override
    public void setVideoPlaying(boolean playing) {
        if (playing == videoPlaying) {
            return;
        }
        videoPlaying = playing;
        updatePictureInPicture();
    }

    private void updatePictureInPicture() {
        try {
            setPictureInPictureParams(pictureInPicture().build());
        } catch (IllegalStateException | IllegalArgumentException ignored) { // not offered on this phone
        }
    }

    /** 16:9 with previous / play-pause / next; on Android 12+ entered by itself while a video shows. */
    private PictureInPictureParams.Builder pictureInPicture() {
        java.util.List<RemoteAction> actions = new java.util.ArrayList<>();
        actions.add(pipAction(R.drawable.ic_prev, "Zurück", PlaybackService.ACTION_PREVIOUS, 21));
        actions.add(videoPlaying
                ? pipAction(R.drawable.ic_pause, "Pause", PlaybackService.ACTION_PAUSE, 22)
                : pipAction(R.drawable.ic_play, "Wiedergabe", PlaybackService.ACTION_PLAY, 22));
        actions.add(pipAction(R.drawable.ic_next, "Weiter", PlaybackService.ACTION_NEXT, 23));
        PictureInPictureParams.Builder params = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(16, 9))
                .setActions(actions);
        if (Build.VERSION.SDK_INT >= 31) {
            params.setAutoEnterEnabled(videoShowing);
        }
        return params;
    }

    private RemoteAction pipAction(int icon, String label, String action, int requestCode) {
        return new RemoteAction(Icon.createWithResource(this, icon), label, label,
                NowPlayingWidget.command(this, action, requestCode));
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (videoShowing && Build.VERSION.SDK_INT < 31) {
            try {
                enterPictureInPictureMode(pictureInPicture().build());
            } catch (IllegalStateException ignored) { // not possible right now
            }
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean inPicture, android.content.res.Configuration config) {
        super.onPictureInPictureModeChanged(inPicture, config);
        callPage("sonosytPip", inPicture ? "true" : "false");   // the page then shows only the video
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_VOICE) {
            java.util.ArrayList<String> words = resultCode == RESULT_OK && data != null
                    ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
            String text = words == null || words.isEmpty() ? null : words.get(0);
            callPage("sonosytVoiceResult", text == null ? "null" : org.json.JSONObject.quote(text));
        } else if (requestCode == REQUEST_FILE && pendingFile != null) {
            pendingFile.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            pendingFile = null;
        }
    }

    // -- web view ----------------------------------------------------------------

    /** Calls a function the web UI offers on window, if it is there. Arguments are
     *  only ever values this app made itself. */
    private void callPage(String function, String arguments) {
        web.loadUrl("javascript:void(window." + function + "&&" + function + "(" + arguments + "))");
    }

    private WebView buildWebView() {
        WebView view = new WebView(this);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true); // remembers the chosen speaker
        // The muted video in the player view starts by itself, without a tap on it.
        view.getSettings().setMediaPlaybackRequiresUserGesture(false);
        // Tells the web UI it runs inside the app (settings button, update hint).
        String version = "0";
        try {
            version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {
        }
        view.getSettings().setUserAgentString(view.getSettings().getUserAgentString() + " sonosyt-app/" + version);
        view.addJavascriptInterface(new WebBridge(this, prefs, this), "SonosytApp");
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFile != null) {
                    pendingFile.onReceiveValue(null);
                }
                pendingFile = callback;
                try {
                    startActivityForResult(params.createIntent(), REQUEST_FILE);
                } catch (ActivityNotFoundException e) {
                    pendingFile = null;
                    return false;
                }
                return true;
            }
        });
        // Downloads (the library backup) go to the browser, which saves them.
        view.setDownloadListener(new android.webkit.DownloadListener() {
            @Override
            public void onDownloadStart(String url, String agent, String disposition, String mime, long length) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (ActivityNotFoundException ignored) { // no browser installed
                }
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith(Links.SETTINGS_URL)) {
                    stopReconnecting();
                    showSetup(null);
                    return true;
                }
                String base = server();
                if (base != null && url.startsWith(base)) {
                    return false;
                }
                try { // anything else belongs in the browser
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, int code, String description, String url) {
                // Usually the server is just restarting (NAS reboot, container update):
                // keep trying in the background instead of asking for the address again.
                showSetup("Verbindung zu " + server() + " wird wiederhergestellt … "
                        + "(" + description + "). Läuft sonosyt und ist das Handy im Heim-WLAN?");
                scheduleReconnect();
            }
        });
        return view;
    }

    private void openServer() {
        stopReconnecting();
        String url = server() + "/";
        if (pendingQuery != null) {
            url += "?q=" + Uri.encode(pendingQuery);
            pendingQuery = null;
            pendingTab = null;
        } else if (pendingTab != null) {
            url += "?tab=" + Uri.encode(pendingTab);
            pendingTab = null;
        }
        setup.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(url);
    }

    // -- setup screen (SetupView.Listener) -------------------------------------------

    private void showSetup(String message) {
        web.setVisibility(View.GONE);
        setup.show(message, server());
    }

    @Override
    public void onConnect(String address) {
        stopReconnecting();
        final String base = Links.normalizeServer(address);
        if (base == null) {
            setup.setStatus("Bitte eine Adresse eingeben, z. B. 192.168.1.10");
            return;
        }
        setup.setBusy(true);
        setup.setStatus("Verbinde mit " + base + " …");
        inBackground(new Runnable() {
            @Override
            public void run() {
                final boolean ok = ServerFinder.isSonosyt(base, 4000);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (ok) {
                            useServer(base);
                        } else {
                            setup.setBusy(false);
                            setup.setStatus("Unter " + base + " antwortet kein sonosyt-Server.");
                        }
                    }
                });
            }
        });
    }

    /** Looks for a sonosyt server on every address of the phone's home networks. */
    @Override
    public void onScan() {
        stopReconnecting();
        setup.setBusy(true);
        setup.setStatus("Suche im Netzwerk …");
        inBackground(new Runnable() {
            @Override
            public void run() {
                final String found = ServerFinder.scan();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (found != null) {
                            useServer(found);
                        } else {
                            setup.setBusy(false);
                            setup.setStatus("Kein sonosyt-Server gefunden. Ist das Handy im "
                                    + "Heim-WLAN? Sonst die Adresse bitte von Hand eingeben.");
                        }
                    }
                });
            }
        });
    }

    private void useServer(String base) {
        prefs.edit().putString(PlaybackService.PREF_SERVER, base).apply();
        setup.setAddress(base);
        openServer();
    }

    // -- reconnecting after the server was briefly away --------------------------------

    private final Handler retry = new Handler(Looper.getMainLooper());
    private boolean reconnecting;

    private final Runnable reconnect = new Runnable() {
        @Override
        public void run() {
            final String base = server();
            if (base == null || !setup.isShowing() || !reconnecting) {
                return;
            }
            inBackground(new Runnable() {
                @Override
                public void run() {
                    final boolean back = ServerFinder.isSonosyt(base, 3000);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (!reconnecting || !base.equals(server())) {
                                return;
                            }
                            if (back) {
                                reconnecting = false;
                                openServer();
                            } else {
                                retry.postDelayed(reconnect, 4000);
                            }
                        }
                    });
                }
            });
        }
    };

    private void scheduleReconnect() {
        reconnecting = true;
        retry.removeCallbacks(reconnect);
        retry.postDelayed(reconnect, 3000);
    }

    private void stopReconnecting() {
        reconnecting = false;
        retry.removeCallbacks(reconnect);
    }

    // -- helpers --------------------------------------------------------------------

    private String server() {
        return prefs.getString(PlaybackService.PREF_SERVER, null);
    }

    private static void inBackground(Runnable work) {
        new Thread(work).start();
    }

    // -- keys / navigation ----------------------------------------------------------

    /** While the remote is showing, the phone's volume keys set the Sonos volume. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        boolean volumeKey = code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN;
        if (volumeKey && server() != null && web.getVisibility() == View.VISIBLE) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) { // repeats while held
                callPage("sonosytVolumeKey", code == KeyEvent.KEYCODE_VOLUME_UP ? "1" : "-1");
            }
            return true; // also swallow ACTION_UP so the phone's own volume stays put
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        if (setup.isShowing() && server() != null && web.getUrl() != null) {
            setup.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
        } else if (web.getVisibility() == View.VISIBLE && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
