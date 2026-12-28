package ru.cycleapp.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import ru.cycleapp.app.MainActivity;
import ru.cycleapp.app.R;

/**
 * Домашний виджет цикла. Отображает только готовые строки из SharedPreferences:
 * их готовит JS-слой с учётом нейтрального режима (без утечки темы на локскрин).
 * Сам провайдер базу данных не читает и ничего не знает о данных приложения.
 */
public class CycleWidgetProvider extends AppWidgetProvider {

    public static final String PREFS = "cycle_widget";
    public static final String KEY_TITLE = "title";
    public static final String KEY_BODY = "body";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, CycleWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(cn);
        for (int id : ids) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    private static RemoteViews buildViews(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String title = prefs.getString(KEY_TITLE, "");
        String body = prefs.getString(KEY_BODY, "");
        if (title.isEmpty() && body.isEmpty()) {
            title = context.getString(R.string.widget_placeholder_title);
            body = context.getString(R.string.widget_placeholder_body);
        }
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_cycle);
        views.setTextViewText(R.id.widget_title, title);
        views.setTextViewText(R.id.widget_body, body);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        PendingIntent pi = PendingIntent.getActivity(
                context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pi);
        return views;
    }
}
