package ru.cycleapp.keystore

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.security.KeyStore
import java.security.KeyStoreException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec

/**
 * Нативный мост для src/platform/keystore.ts.
 * Ключ в AndroidKeyStore неизвлекаемый; PIN источником ключа не является.
 * Регистрацию плагина выполнить в MainActivity при создании android-проекта (cap add android).
 *
 * Восстановление после инвалидации (Sprint 8, доработка): смена блокировки
 * экрана помечает ключ KeyPermanentlyInvalidatedException. Такой ключ нельзя
 * «починить» — его запись в Keystore нужно удалить и создать заново под тем
 * же alias, иначе повторный wrap продолжит падать на том же мёртвом ключе.
 * Метод recreateKey() делает ровно это: deleteEntry + generateKey. Он
 * вызывается из JS только в сценарии восстановления DEK из резервной копии
 * (crypto.ts: restoreDekFromBackup) — перед повторным wrap того же DEK.
 * Записи приложения при этом не трогаются: меняется только обёртка ключа.
 */
@CapacitorPlugin(name = "Keystore")
class KeystorePlugin : Plugin() {

    private val alias = "cycle.dek.kek"

    private fun store(): KeyStore =
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    private fun generateKey(): SecretKey {
        val spec = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(false)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            .apply { init(spec) }.generateKey()
    }

    private fun key(): SecretKey {
        val ks = store()
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        return generateKey()
    }

    /** Инвалидация может лежать в cause chain (обёртки Cipher/KeyStore). */
    private fun isInvalidated(e: Throwable?): Boolean {
        var cur: Throwable? = e
        var guard = 0
        while (cur != null && guard < 16) {
            if (cur is KeyPermanentlyInvalidatedException) return true
            if (cur is KeyStoreException &&
                cur.message?.contains("permanently invalidated", ignoreCase = true) == true
            ) return true
            cur = cur.cause
            guard++
        }
        return false
    }

    private fun rejectKeyError(call: PluginCall, e: Exception) {
        // Смена блокировки экрана/отпечатка инвалидирует ключ: помечаем
        // маркером keyInvalidated, чтобы UI предложил восстановление
        // DEK из резервной копии с парольной фразой.
        val invalidated = isInvalidated(e)
        call.reject(if (invalidated) "keyInvalidated: ${e.message}" else "keystore: ${e.message}")
    }

    @PluginMethod
    fun wrap(call: PluginCall) {
        try {
            val raw = Base64.decode(call.getString("raw"), Base64.NO_WRAP)
            val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
            val out = c.doFinal(raw)
            call.resolve(JSObject().put("wrapped", Base64.encodeToString(c.iv + out, Base64.NO_WRAP)))
        } catch (e: Exception) {
            rejectKeyError(call, e)
        }
    }

    @PluginMethod
    fun unwrap(call: PluginCall) {
        try {
            val buf = Base64.decode(call.getString("wrapped"), Base64.NO_WRAP)
            // IV хранится префиксом в wrapped (12 байт), как в wrap() выше.
            val iv = buf.copyOfRange(0, 12)
            val spec = GCMParameterSpec(128, iv)
            val dec = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), spec) }
            val raw = dec.doFinal(buf, 12, buf.size - 12)
            call.resolve(JSObject().put("raw", Base64.encodeToString(raw, Base64.NO_WRAP)))
        } catch (e: Exception) {
            rejectKeyError(call, e)
        }
    }

    /**
     * Удалить инвалидированный ключ под alias и создать свежий.
     * Вызывать только перед повторным wrap восстановленного DEK:
     * существующая запись остаётся нетронутой до успешного wrap в JS.
     */
    @PluginMethod
    fun recreateKey(call: PluginCall) {
        try {
            val ks = store()
            if (ks.containsAlias(alias)) ks.deleteEntry(alias)
            generateKey()
            call.resolve(JSObject().put("ok", true))
        } catch (e: Exception) {
            rejectKeyError(call, e)
        }
    }

    @PluginMethod
    fun isHardwareBacked(call: PluginCall) {
        val k = key()
        val info = SecretKeyFactory.getInstance(k.algorithm, "AndroidKeyStore")
            .getKeySpec(k, KeyInfo::class.java) as KeyInfo
        call.resolve(JSObject().put("value", info.securityLevel != KeyProperties.SECURITY_LEVEL_SOFTWARE))
    }
}
