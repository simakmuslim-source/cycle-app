package ru.cycleapp.keystore

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec

/**
 * Нативный мост для src/platform/keystore.ts.
 * Ключ в AndroidKeyStore неизвлекаемый; PIN источником ключа не является.
 * Регистрацию плагина выполнить в MainActivity при создании android-проекта (cap add android).
 */
@CapacitorPlugin(name = "Keystore")
class KeystorePlugin : Plugin() {

    private val alias = "cycle.dek.kek"

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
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

    private fun rejectKeyError(call: PluginCall, e: Exception) {
        // Смена блокировки экрана/отпечатка инвалидирует ключ: помечаем
        // маркером keyInvalidated, чтобы UI предложил восстановление
        // DEK из резервной копии с парольной фразой.
        val invalidated = e is android.security.keystore.KeyPermanentlyInvalidatedException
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

    @PluginMethod
    fun isHardwareBacked(call: PluginCall) {
        val k = key()
        val info = SecretKeyFactory.getInstance(k.algorithm, "AndroidKeyStore")
            .getKeySpec(k, KeyInfo::class.java) as KeyInfo
        call.resolve(JSObject().put("value", info.securityLevel != KeyProperties.SECURITY_LEVEL_SOFTWARE))
    }
}
