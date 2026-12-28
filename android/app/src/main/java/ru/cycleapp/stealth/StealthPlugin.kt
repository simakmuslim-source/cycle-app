package ru.cycleapp.stealth

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Стелс-иконка (Sprint 9): переключение ярлыка приложения на рабочем столе
 * через activity-alias (см. AndroidManifest: .MainActivityDefault,
 * .MainActivityCalc, .MainActivityNotes). В каждый момент включён ровно
 * один alias с MAIN/LAUNCHER, остальные отключены — иначе на рабочем столе
 * появятся дубликаты. Данные приложения при смене иконки не затрагиваются.
 *
 * Состояния задаются ТОЛЬКО явно: ENABLED целевому alias и DISABLED
 * остальным. COMPONENT_ENABLED_STATE_DEFAULT возвращал бы значение
 * android:enabled из манифеста и на части лаунчеров после обновления
 * даёт 0 или 2 активных alias. Перепланирование напоминаний не нужно:
 * LaunchTarget всегда указывает на реальную MainActivity.
 *
 * Интерфейс JS — src/platform/stealth.ts. Имена alias здесь и в манифесте
 * должны совпадать буквально.
 */
@CapacitorPlugin(name = "CycleStealth")
class StealthPlugin : Plugin() {

    private val aliases = mapOf(
        "default" to ".MainActivityDefault",
        "calc" to ".MainActivityCalc",
        "notes" to ".MainActivityNotes",
    )

    @PluginMethod
    fun setIcon(call: PluginCall) {
        val mode = call.getString("mode") ?: ""
        val target = aliases[mode]
        if (target == null) {
            call.reject("stealth: неизвестный режим иконки: $mode")
            return
        }
        try {
            val pm = context.packageManager
            val pkg = context.packageName
            // Сначала включаем целевой, затем явно выключаем остальные:
            // между операциями всегда есть хотя бы один включённый
            // LAUNCHER-alias, а в конце — ровно один.
            pm.setComponentEnabledSetting(
                ComponentName(pkg, pkg + target),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            )
            for ((name, alias) in aliases) {
                if (name == mode) continue
                pm.setComponentEnabledSetting(
                    ComponentName(pkg, pkg + alias),
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP
                )
            }
            call.resolve(JSObject().put("ok", true).put("mode", mode))
        } catch (e: Exception) {
            call.reject("stealth: не удалось сменить иконку: ${e.message}")
        }
    }

    @PluginMethod
    fun getIcon(call: PluginCall) {
        try {
            val pm = context.packageManager
            val pkg = context.packageName
            val current = aliases.entries.firstOrNull { (_, alias) ->
                pm.getComponentEnabledSetting(ComponentName(pkg, pkg + alias)) ==
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            }?.key ?: "default"
            call.resolve(JSObject().put("mode", current))
        } catch (e: Exception) {
            call.reject("stealth: не удалось прочитать иконку: ${e.message}")
        }
    }
}
