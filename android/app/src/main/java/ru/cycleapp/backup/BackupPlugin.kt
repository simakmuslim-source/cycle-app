package ru.cycleapp.backup

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import androidx.documentfile.provider.DocumentFile
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

/**
 * SAF-автобэкап (Sprint 9): пользователь выбирает папку через системный
 * диалог Storage Access Framework; приложение сохраняет туда зашифрованный
 * файл копии и ротирует старые (оставляет последние 3). Никаких разрешений
 * на хранилище не нужно: доступ — только к выбранной папке и только через
 * выданный системой URI с persistable-разрешением.
 *
 * Содержимое файла готовит JS (exportBackup с парольной фразой): нативно
 * сюда приходит уже зашифрованный JSON. Плагин только пишет/ротирует.
 * Интерфейс JS — src/platform/backup.ts.
 */
@CapacitorPlugin(name = "CycleBackup")
class BackupPlugin : Plugin() {

    private val prefs: SharedPreferences
        get() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Текущий URI выбранной папки или null, если папка не выбрана/отозвана. */
    private fun treeUri(): Uri? {
        val raw = prefs.getString(KEY_TREE, null) ?: return null
        return try {
            Uri.parse(raw)
        } catch (e: Exception) {
            null
        }
    }

    private fun hasAccess(uri: Uri): Boolean = try {
        context.contentResolver.persistedUriPermissions.any {
            it.uri == uri && it.isWritePermission
        }
    } catch (e: Exception) {
        false
    }

    @PluginMethod
    fun pickFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
        }
        startActivityForResult(call, intent, "onFolderPicked")
    }

    @ActivityCallback
    fun onFolderPicked(call: PluginCall, result: ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("uri", JSONObject.NULL).put("cancelled", true))
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject().put("uri", JSONObject.NULL).put("cancelled", true))
            return
        }
        try {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        } catch (e: Exception) {
            call.reject("backup: не удалось сохранить доступ к папке: ${e.message}")
            return
        }
        prefs.edit().putString(KEY_TREE, uri.toString()).apply()
        call.resolve(JSObject().put("uri", uri.toString()).put("cancelled", false))
    }

    /** Статус: выбрана ли папка и жив ли persistable-доступ к ней. */
    @PluginMethod
    fun status(call: PluginCall) {
        val uri = treeUri()
        val out = JSObject()
        out.put("configured", uri != null)
        out.put("accessible", uri != null && hasAccess(uri))
        out.put("uri", uri?.toString() ?: JSONObject.NULL)
        call.resolve(out)
    }

    /** Отвязать папку: снять persistable-разрешения и забыть URI. */
    @PluginMethod
    fun clearFolder(call: PluginCall) {
        val uri = treeUri()
        if (uri != null) {
            try {
                context.contentResolver.persistedUriPermissions
                    .filter { it.uri == uri }
                    .forEach {
                        context.contentResolver.releasePersistableUriPermission(
                            it.uri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION or
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        )
                    }
            } catch (e: Exception) {
                // Отзыв не удался — URI всё равно забываем ниже.
            }
        }
        prefs.edit().remove(KEY_TREE).apply()
        call.resolve(JSObject().put("ok", true))
    }

    /**
     * Записать копию в выбранную папку: создать/перезаписать файл с именем
     * вида cycle-backup-2026-12-28.json и оставить только последние KEEP
     * таких файлов (старые удалить). Возвращает имя записанного файла.
     */
    @PluginMethod
    fun writeBackup(call: PluginCall) {
        val content = call.getString("content")
        val name = call.getString("name")
        if (content.isNullOrBlank() || name.isNullOrBlank()) {
            call.reject("backup: нет содержимого или имени файла")
            return
        }
        val uri = treeUri()
        if (uri == null || !hasAccess(uri)) {
            call.reject("backup: папка не выбрана или доступ потерян")
            return
        }
        try {
            val tree = DocumentFile.fromTreeUri(context, uri)
            if (tree == null || !tree.canWrite()) {
                call.reject("backup: папка недоступна для записи")
                return
            }
            // Перезаписываем одноимённый файл, если уже есть.
            tree.findFile(name)?.delete()
            val file = tree.createFile("application/json", name)
                ?: run {
                    call.reject("backup: не удалось создать файл в папке")
                    return
                }
            context.contentResolver.openOutputStream(file.uri, "wt")?.use { out ->
                out.write(content.toByteArray(Charsets.UTF_8))
            } ?: run {
                call.reject("backup: не удалось открыть файл для записи")
                return
            }
            pruneOldBackups(tree, name)
            call.resolve(JSObject().put("ok", true).put("name", name))
        } catch (e: Exception) {
            call.reject("backup: ошибка записи: ${e.message}")
        }
    }

    /** Оставить последние KEEP файлов вида cycle-backup-*.json, остальные удалить. */
    private fun pruneOldBackups(tree: DocumentFile, justWritten: String) {
        try {
            val backups = tree.listFiles()
                .filter { it.isFile && it.name?.startsWith(FILE_PREFIX) == true && it.name?.endsWith(".json") == true }
                .sortedBy { it.lastModified() }
            val excess = backups.size - KEEP
            if (excess > 0) {
                // Самый старый удаляем первым; только что записанный не трогаем.
                backups.take(excess).forEach { old ->
                    if (old.name != justWritten) old.delete()
                }
            }
        } catch (e: Exception) {
            // Ротация — вспомогательная операция: не ломаем саму запись.
        }
    }

    companion object {
        private const val PREFS = "cycle_backup"
        private const val KEY_TREE = "tree_uri"
        private const val FILE_PREFIX = "cycle-backup-"
        private const val KEEP = 3
    }
}
