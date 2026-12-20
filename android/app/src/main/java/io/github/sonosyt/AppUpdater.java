package io.github.sonosyt;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import java.io.File;

/**
 * In-app update: downloads a new APK from this app's GitHub releases and opens
 * Android's installer for it. Progress goes to a listener (the web UI shows it).
 */
final class AppUpdater {
    /** Where new APKs are offered; nothing else is downloaded or installed. */
    static final String RELEASES = "https://github.com/dasistmeintemp-afk/sonosyt/releases/";
    private static final String APK_TYPE = "application/vnd.android.package-archive";
    private static final String FILE = "sonosyt-update.apk";

    /** "downloading", "permission" or "failed". */
    interface Listener {
        void onUpdateState(String state);
    }

    private final Activity activity;
    private final Listener listener;
    private final BroadcastReceiver downloadDone;
    private long download = -1;
    private Uri pendingInstall;

    AppUpdater(Activity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        downloadDone = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                onDownloadComplete(intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1));
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(downloadDone, filter, Context.RECEIVER_EXPORTED); // sent by the system
        } else {
            activity.registerReceiver(downloadDone, filter);
        }
    }

    /** Only APKs of this app's releases. */
    static boolean isRelease(String url) {
        return url != null && url.startsWith(RELEASES) && url.endsWith(".apk");
    }

    void start(String url) {
        DownloadManager manager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
        File folder = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (manager == null || folder == null) {
            listener.onUpdateState("failed");
            return;
        }
        new File(folder, FILE).delete(); // an older download would get a new name
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url))
                .setTitle("sonosyt-Update")
                .setDescription("Neue App-Version wird geladen")
                .setMimeType(APK_TYPE)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, FILE);
        download = manager.enqueue(request);
        listener.onUpdateState("downloading");
    }

    /** Back in the app after allowing installs from it: continue. */
    void resume() {
        if (pendingInstall != null && activity.getPackageManager().canRequestPackageInstalls()) {
            install(pendingInstall);
        }
    }

    void close() {
        activity.unregisterReceiver(downloadDone);
    }

    private void onDownloadComplete(long id) {
        if (id != download) {
            return;
        }
        download = -1;
        DownloadManager manager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
        boolean ok = false;
        Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(id));
        if (cursor != null) {
            if (cursor.moveToFirst()) {
                int column = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
                ok = column >= 0 && cursor.getInt(column) == DownloadManager.STATUS_SUCCESSFUL;
            }
            cursor.close();
        }
        Uri apk = ok ? manager.getUriForDownloadedFile(id) : null;
        if (apk == null) {
            listener.onUpdateState("failed");
            return;
        }
        install(apk);
    }

    private void install(Uri apk) {
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            // Android asks once whether this app may install updates; resume() continues.
            pendingInstall = apk;
            listener.onUpdateState("permission");
            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
            return;
        }
        pendingInstall = null;
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(apk, APK_TYPE)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) {
            listener.onUpdateState("failed");
        }
    }
}
