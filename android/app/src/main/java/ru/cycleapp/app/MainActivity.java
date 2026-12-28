package ru.cycleapp.app;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Наш Keystore-плагин не из npm: регистрируем вручную до загрузки моста.
        registerPlugin(ru.cycleapp.keystore.KeystorePlugin.class);
        registerPlugin(ru.cycleapp.widget.WidgetPlugin.class);
        registerPlugin(ru.cycleapp.backup.BackupPlugin.class);
        registerPlugin(ru.cycleapp.stealth.StealthPlugin.class);
        super.onCreate(savedInstanceState);
        // Запрет скриншотов и превью в списке последних задач: содержимое
        // приложения посторонний не должен увидеть мимо PIN-замка.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        // Парольная фраза не должна осесть в AutofillManager и словаре IME:
        // всё поддерево WebView исключаем из автозаполнения (API 26+).
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setImportantForAutofill(
                    View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        }
        EdgeToEdge.enable(this);
    }
}
