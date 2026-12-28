package ru.cycleapp.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/**
 * Стабильная цель запуска из уведомлений и виджета.
 *
 * НЕЛЬЗЯ использовать PackageManager.getLaunchIntentForPackage(): он
 * резолвит текущий включённый activity-alias, а StealthPlugin при смене
 * иконки отключает остальные alias. PendingIntent на отключённый alias
 * после смены ярлыка не откроет приложение.
 *
 * MainActivity — реальная activity (targetActivity у всех трёх alias),
 * она включена всегда и не зависит от выбранного варианта ярлыка.
 */
object LaunchTarget {

    fun intent(ctx: Context): Intent =
        Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }

    fun pending(ctx: Context, requestCode: Int): PendingIntent =
        PendingIntent.getActivity(
            ctx,
            requestCode,
            intent(ctx),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
}
