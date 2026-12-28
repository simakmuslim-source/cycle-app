package ru.cycleapp.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Мост JS → виджет: сохраняет готовые строки отображения и обновляет виджеты.
 * Строки готовит JS с учётом настроек приватности; здесь — только запись и refresh.
 */
@CapacitorPlugin(name = "CycleWidget")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void setWidgetData(PluginCall call) {
        String title = call.getString("title", "");
        String body = call.getString("body", "");
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(CycleWidgetProvider.PREFS, Context.MODE_PRIVATE);
        prefs.edit()
                .putString(CycleWidgetProvider.KEY_TITLE, title)
                .putString(CycleWidgetProvider.KEY_BODY, body)
                .apply();
        CycleWidgetProvider.refreshAll(ctx);
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }
}
