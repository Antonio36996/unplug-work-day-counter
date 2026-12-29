// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
package io.github.antonio36996.unplug;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.util.AtomicFile;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;

/** The home screen widgets. They never touch the network: they show what the app left ready for each day. */
public abstract class Widget extends AppWidgetProvider {
    private static final String NEW_DAY = "io.github.antonio36996.unplug.NEW_DAY";

    public static final class Bar extends Widget {
        public Bar() { super(WidgetArt.BAR, 320, 90); }
    }

    public static final class Week extends Widget {
        public Week() { super(WidgetArt.WEEK, 320, 180); }
    }

    public static final class Port extends Widget {
        public Port() { super(WidgetArt.PORT, 160, 180); }
    }

    private final int kind;
    private final int width; // in dp, for launchers that do not say how large it is
    private final int height;

    private Widget(int kind, int width, int height) {
        this.kind = kind;
        this.width = width;
        this.height = height;
    }

    /** Keeps what the page worked out and shows it. */
    static void save(Context context, String json) throws IOException {
        AtomicFile file = file(context);
        FileOutputStream out = file.startWrite();
        try {
            out.write(json.getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            file.failWrite(out);
            throw e;
        }
        refresh(context);
    }

    static void refresh(Context context) {
        for (Widget widget : new Widget[] {new Bar(), new Week(), new Port()}) widget.drawAll(context);
    }

    /** Settings of the app that the widgets need too. */
    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("app", Context.MODE_PRIVATE);
    }

    static boolean isNight(Context context) {
        return (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getFilesDir(), "widgets.json"));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = String.valueOf(intent.getAction());
        if (action.equals(NEW_DAY) || action.equals(Intent.ACTION_TIME_CHANGED) || action.equals(Intent.ACTION_TIMEZONE_CHANGED)) drawAll(context);
        else super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        drawAll(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        drawAll(context);
    }

    @Override
    public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(newDay(context));
    }

    private PendingIntent newDay(Context context) {
        return PendingIntent.getBroadcast(context, 0, new Intent(context, getClass()).setAction(NEW_DAY),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void drawAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return; // a device without widgets
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, getClass()));
        if (ids.length == 0) return;
        LocalDate today = LocalDate.now();
        WidgetArt art = null;
        try {
            String look = preferences(context).getString("look", "auto");
            if (look.equals("auto")) look = isNight(context) ? "dark" : "light";
            String json = new String(file(context).readFully(), StandardCharsets.UTF_8);
            art = new WidgetArt(new JSONObject(json), look, today, Typeface.createFromAsset(context.getAssets(), "fonts/B612-Bold.ttf"));
        } catch (IOException | JSONException e) { /* the app was never opened, or not for a year */ }
        for (int id : ids) manager.updateAppWidget(id, view(context, art, manager.getAppWidgetOptions(id)));
        // Not exact, and it does not wake the phone: it is enough to be right when somebody looks at it
        long midnight = today.plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, midnight + 1000, newDay(context));
    }

    private RemoteViews view(Context context, WidgetArt art, Bundle options) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget);
        view.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(context, 0,
                new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        try {
            if (art == null) throw new JSONException("nothing to show");
            int w = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0); // upright, it is as narrow and tall as it gets
            int h = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
            if (w <= 0 || h <= 0) {
                w = width;
                h = height;
            }
            float density = context.getResources().getDisplayMetrics().density;
            float radius = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? context.getResources().getDimension(android.R.dimen.system_app_widget_background_radius) / density : 14;
            float scale = Math.min(density, 1200f / Math.max(w, h)); // a widget may only carry a picture of about the size of the screen
            Bitmap bitmap = Bitmap.createBitmap(Math.round(w * scale), Math.round(h * scale), Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            canvas.scale(scale, scale);
            art.draw(canvas, kind, w, h, radius);
            view.setImageViewBitmap(R.id.picture, bitmap);
            view.setContentDescription(R.id.picture, art.spoken());
            view.setViewVisibility(R.id.empty, View.GONE);
        } catch (JSONException e) {
            view.setViewVisibility(R.id.empty, View.VISIBLE);
        }
        return view;
    }
}
