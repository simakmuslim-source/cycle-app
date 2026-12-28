package ru.cycleapp.backup

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * SAF-автобэкап: пользователь выбирает папку через системный диалог
 * Storage Access Framework; приложение сохраняет туда зашифрованный
 * файл копии и ротирует старые (оставляет последние 3 валидные).
 *
 * Безопасность ротации (P0):
 * - имя файла нейтральное и уникальное (journal-<date>-<nonce>.dat),
 *   не раскрывает назначение и не перезаписывает копию того же дня;
 * - запись всегда в НОВЫЙ документ: openOutputStream("w") не усекает
 *   существующую хорошую копию;
 * - после записи копия перечитывается и проверяется по содержимому
 *   (формат конверта BackupFile) ДО прунинга; при провале временный
 *   файл удаляется, старые копии не трогаются;
 * - прунинг удаляет только файлы, чьё СОДЕРЖИМОЕ прошло проверку
 *   конверта, и только среди кандидатов с нейтральным новым именем
 *   или legacy-префиксом cycle-backup-*.json. Чужие файлы в папке
 *   пользователя не удаляются никогда.
 *
 * Содержимое готовит JS (exportBackup с парольной фразой): нативно
 * сюда приходит уже зашифрованный JSON. Интерфейс JS — src/platform/backup.ts.
 */
@CapacitorPlugin(name = "CycleBackup")
class BackupPlugin : Plugin() {

    private val secureRandom = SecureRandom()

    private val prefs: SharedPreferences
        get() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Текущий URI выбранной папки или null, если папка не выбрана. */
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
            it.uri == uri && it.isReadPermission && it.isWritePermission
        }
    } catch (e: Exception) {
        false
    }

    /**
     * Дерево папки с ЖИВЫМ persistable-доступом (чтение+запись).
     * Если доступ потерян (пользователь отозвал, система очистила) —
     * честно забываем URI и возвращаем null: UI покажет «доступ потерян».
     */
    private fun persistedTree(): Uri? {
        val uri = treeUri() ?: return null
        if (!hasAccess(uri)) {
            prefs.edit().remove(KEY_TREE).apply()
            return null
        }
        return uri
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
        // configured — папка когда-то выбрана (URI сохранён), accessible —
        // persistable-доступ жив прямо сейчас. Различение важно для UI:
        // потеря доступа должна честно показать «доступ потерян», а не
        // «папка не выбрана». URI здесь не стираем — это сделает запись.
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
     * Записать копию в выбранную папку в НОВЫЙ документ с нейтральным
     * именем, проверить содержимое чтением обратно и только потом
     * выполнить прунинг. Параметр name от JS игнорируется: имя строит
     * нативная сторона (дата — локальная, суффикс — случайный nonce),
     * чтобы повторная запись в тот же день не усекала прежнюю копию.
     * Возвращает имя записанного файла.
     */
    @PluginMethod
    fun writeBackup(call: PluginCall) {
        val content = call.getString("content")
        if (content.isNullOrBlank()) {
            call.reject("backup: нет содержимого копии")
            return
        }
        val treeUri = persistedTree()
        if (treeUri == null) {
            call.reject("SAF_PERMISSION_LOST")
            return
        }
        val resolver = context.contentResolver
        val parent = DocumentsContract.buildChildDocumentsUriUsingTree(
            treeUri, DocumentsContract.getTreeDocumentId(treeUri)
        )
        val name = neutralName()
        val doc = DocumentsContract.createDocument(
            resolver, parent, MIME_NEUTRAL, name
        ) ?: run {
            call.reject("SAF_CREATE_FAILED")
            return
        }
        try {
            resolver.openOutputStream(doc, "w")?.use { out ->
                out.write(content.toByteArray(Charsets.UTF_8))
            } ?: run {
                DocumentsContract.deleteDocument(resolver, doc)
                call.reject("SAF_OPEN_FAILED")
                return
            }
            // Доказываем копию ДО прунинга. Не прошло — удаляем только
            // что созданный документ, прежние копии не трогаем.
            val written = resolver.openInputStream(doc)?.use { it.readBytes() }
            if (written == null || !isOurBackup(written)) {
                DocumentsContract.deleteDocument(resolver, doc)
                call.reject("SAF_VERIFY_FAILED")
                return
            }
        } catch (e: SecurityException) {
            try {
                DocumentsContract.deleteDocument(resolver, doc)
            } catch (_: Exception) {
            }
            call.reject("SAF_PERMISSION_LOST")
            return
        } catch (e: Exception) {
            try {
                DocumentsContract.deleteDocument(resolver, doc)
            } catch (_: Exception) {
            }
            call.reject("SAF_WRITE_FAILED: ${e.message}")
            return
        }
        prune(treeUri, parent, KEEP)
        call.resolve(JSObject().put("ok", true).put("name", name))
    }

    /** Нейтрально: ни cycle, ни backup, ни period. Уникально в пределах дня. */
    private fun neutralName(): String {
        val nonce = ByteArray(3).also { secureRandom.nextBytes(it) }
            .joinToString("") { "%02x".format(it) }.take(4)
        val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        return "journal-$date-$nonce.dat"
    }

    /**
     * Прунинг по содержимому и LAST_MODIFIED, а не по имени:
     * кандидат — только файл с нейтральным новым именем или
     * legacy-префиксом; удаляется, лишь если его содержимое —
     * валидный конверт копии. Чужие файлы не трогаем.
     */
    private fun prune(treeUri: Uri, parent: Uri, keep: Int) {
        val resolver = context.contentResolver
        val proj = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        )
        val candidates: List<Triple<Uri, Long, String>> =
            resolver.query(parent, proj, null, null, null)?.use { c ->
            val idI = c.getColumnIndexOrThrow(proj[0])
            val nmI = c.getColumnIndexOrThrow(proj[1])
            val tsI = c.getColumnIndexOrThrow(proj[2])
            buildList<Triple<Uri, Long, String>> {
                while (c.moveToNext()) {
                    val name = c.getString(nmI) ?: continue
                    if (!name.startsWith(NEW_PREFIX) && !name.startsWith(LEGACY_PREFIX)) continue
                    val docId: String = c.getString(idI) ?: continue
                    val uri: Uri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                    val bytes: ByteArray =
                        resolver.openInputStream(uri)?.use { it.readBytes() } ?: continue
                    if (!isOurBackup(bytes)) continue
                    val ts: Long = c.getLong(tsI).takeIf { it > 0 } ?: legacyDateMillis(name)
                    add(Triple(uri, ts, name))
                }
            }
        } ?: return
        candidates.sortedByDescending { it.second }.drop(keep).forEach {
            try {
                DocumentsContract.deleteDocument(resolver, it.first)
            } catch (_: Exception) {
                // Не удалось удалить одну старую копию — остальные не блокируем.
            }
        }
    }

    /** Дата из legacy-имени cycle-backup-YYYY-MM-DD.json в миллисекунды (UTC полночь). */
    private fun legacyDateMillis(name: String): Long {
        val m = LEGACY_DATE.find(name) ?: return 0L
        return try {
            SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                timeZone = java.util.TimeZone.getTimeZone("UTC")
            }.parse(m.groupValues[1])?.time ?: 0L
        } catch (e: Exception) {
            0L
        }
    }

    companion object {
        private const val PREFS = "cycle_backup"
        private const val KEY_TREE = "tree_uri"
        private const val NEW_PREFIX = "journal-"
        private const val LEGACY_PREFIX = "cycle-backup-"
        private const val MIME_NEUTRAL = "application/octet-stream"
        private const val KEEP = 3
        private val LEGACY_DATE = Regex("""cycle-backup-(\d{4}-\d{2}-\d{2})\.json$""")

        /**
         * Проверка конверта копии ПО СОДЕРЖИМОМУ (без парольной фразы):
         * JSON с format="cycle-backup", v=1, kdf{salt,iterations},
         * wrap{iv,ct} в base64 разумной длины и records — массив.
         * Это та же структурная проверка, что делает восстановление
         * в JS (src/db/crypto.ts importBackup) до расшифровки:
         * усечённый файл и чужой JSON с таким же именем не проходят.
         * ГCM-тег проверяет уже JS при реальной расшифровке; нативная
         * сторона фразы не знает и знать не должна.
         */
        fun isOurBackup(bytes: ByteArray): Boolean {
            return try {
                val text = String(bytes, Charsets.UTF_8)
                if (text.length > MAX_BACKUP_CHARS) return false
                val obj = JSONObject(text)
                if (obj.optString("format") != "cycle-backup") return false
                if (obj.optInt("v", 0) != 1) return false
                val kdf = obj.optJSONObject("kdf") ?: return false
                if (kdf.optString("salt").isEmpty()) return false
                if (kdf.optInt("iterations", 0) <= 0) return false
                val wrap = obj.optJSONObject("wrap") ?: return false
                // iv — 12 байт (16 base64-символов), ct — DEK 32 байта + тег 16.
                if (wrap.optString("iv").length != 16) return false
                if (wrap.optString("ct").length < 40) return false
                if (!obj.has("records") || obj.optJSONArray("records") == null) return false
                true
            } catch (e: Exception) {
                false
            }
        }

        private const val MAX_BACKUP_CHARS = 64 * 1024 * 1024
    }
}
