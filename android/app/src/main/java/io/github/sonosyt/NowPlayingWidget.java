package io.github.sonosyt;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.widget.RemoteViews;

/**
 * Home screen widget: the playing track with previous / play-pause / next. The
 * buttons send the same commands as the notification; PlaybackService keeps the
 * widget up to date (and remembers the last state for when it is added anew).
 */
public class NowPlayingWidget extends AppWidgetProvider {
    private static final String PREF_TITLE = "widget_title";
    private static final String PREF_ARTIST = "widget_artist";
    private static final String PREF_PLAYING = "widget_playing";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences prefs = context.getSharedPreferences(PlaybackService.PREFS, Context.MODE_PRIVATE);
        render(context, manager, ids, prefs.getString(PREF_TITLE, ""), prefs.getString(PREF_ARTIST, ""),
                prefs.getBoolean(PREF_PLAYING, false), null);
    }

    /** Called by PlaybackService whenever what plays changes. */
    static void show(Context context, String title, String artist, boolean playing, Bitmap art) {
        context.getSharedPreferences(PlaybackService.PREFS, Context.MODE_PRIVATE).edit()
                .putString(PREF_TITLE, title).putString(PREF_ARTIST, artist).putBoolean(PREF_PLAYING, playing)
                .apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, NowPlayingWidget.class));
        if (ids.length > 0) {
            render(context, manager, ids, title, artist, playing, art);
        }
    }

    private static void render(Context context, AppWidgetManager manager, int[] ids, String title,
                               String artist, boolean playing, Bitmap art) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_now_playing);
        views.setTextViewText(R.id.widget_title, title.isEmpty() ? context.getString(R.string.widget_nothing) : title);
        views.setTextViewText(R.id.widget_artist, artist);
        if (art != null) {
            views.setImageViewBitmap(R.id.widget_art, Bitmap.createScaledBitmap(art, 144, 144 * art.getHeight()
                    / Math.max(1, art.getWidth()), true));
        }
        views.setImageViewResource(R.id.widget_toggle, playing ? R.drawable.ic_pause : R.drawable.ic_play);
        views.setContentDescription(R.id.widget_toggle,
                context.getString(playing ? R.string.widget_pause : R.string.widget_play));
        views.setOnClickPendingIntent(R.id.widget_prev, command(context, PlaybackService.ACTION_PREVIOUS, 11));
        views.setOnClickPendingIntent(R.id.widget_toggle,
                command(context, playing ? PlaybackService.ACTION_PAUSE : PlaybackService.ACTION_PLAY, 12));
        views.setOnClickPendingIntent(R.id.widget_next, command(context, PlaybackService.ACTION_NEXT, 13));
        PendingIntent open = PendingIntent.getActivity(context, 14, new Intent(context, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        views.setOnClickPendingIntent(R.id.widget_art, open);
        views.setOnClickPendingIntent(R.id.widget_text, open);
        manager.updateAppWidget(ids, views);
    }

    /** A tap that sends a command to the PlaybackService (also used by picture-in-picture). */
    static PendingIntent command(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, PlaybackService.class).setAction(action);
        return PendingIntent.getForegroundService(context, requestCode, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
