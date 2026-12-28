package ru.cycleapp.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Наш Keystore-плагин не из npm: регистрируем вручную до загрузки моста.
        registerPlugin(ru.cycleapp.keystore.KeystorePlugin.class);
        registerPlugin(ru.cycleapp.widget.WidgetPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
