import { existsSync, readFileSync } from 'node:fs';
import { globSync } from 'node:fs';

const candidates = [
  'android/app/build/intermediates/merged_manifests/release/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifest/release/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifests/debug/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifest/debug/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifests/debug/processDebugManifest/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml',
  'android/app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml',
  'android/app/src/main/AndroidManifest.xml',
];
const path = candidates.find((p) => existsSync(p));
if (!path) {
  console.log('manifest: Android-сборка ещё не создана, пропускаем (проверить после cap add android)');
  process.exit(0);
}
const m = readFileSync(path, 'utf8');
const forbidden = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.READ_CONTACTS',
];
const found = forbidden.filter((p) => m.includes(p));
if (found.length) {
  console.error('Запрещённые разрешения:', found.join(', '));
  process.exit(1);
}
// Автобэкап ОС не должен уносить данные приложения в облако (T-06).
if (!m.includes('android:allowBackup="false"')) {
  console.error('manifest: allowBackup должен быть "false"');
  process.exit(1);
}
// Sprint 7: виджет должен быть объявлен; провайдер только отображает строки
// из SharedPreferences, подготовленные JS, и базу данных не читает.
if (path.endsWith('src/main/AndroidManifest.xml')) {
  const required = [
    'CycleWidgetProvider',
    'android.appwidget.action.APPWIDGET_UPDATE',
    '@xml/cycle_widget_info',
  ];
  const missing = required.filter((r) => !m.includes(r));
  if (missing.length) {
    console.error('manifest: виджет не объявлен полностью, нет:', missing.join(', '));
    process.exit(1);
  }
  const providerSrc = readFileSync(
    'android/app/src/main/java/ru/cycleapp/widget/CycleWidgetProvider.java',
    'utf8',
  );
  if (
    !providerSrc.includes('SharedPreferences') ||
    providerSrc.includes('Dexie') ||
    providerSrc.includes('open(')
  ) {
    console.error('manifest: провайдер виджета не должен читать базу данных');
    process.exit(1);
  }
}
// FLAG_SECURE: скриншоты и превью в recents не должны раскрывать содержимое.
const mainActivity = readFileSync(
  'android/app/src/main/java/ru/cycleapp/app/MainActivity.java',
  'utf8',
);
if (!mainActivity.includes('FLAG_SECURE')) {
  console.error('manifest: FLAG_SECURE отсутствует в MainActivity');
  process.exit(1);
}
// Keystore: инвалидация ключа должна помечаться маркером для UI-восстановления.
const keystoreKt = readFileSync(
  'android/app/src/main/java/ru/cycleapp/keystore/KeystorePlugin.kt',
  'utf8',
);
if (!keystoreKt.includes('KeyPermanentlyInvalidatedException') || !keystoreKt.includes('keyInvalidated')) {
  console.error('manifest: KeystorePlugin должен помечать инвалидацию ключа');
  process.exit(1);
}
console.log(`manifest ok (${path}): сеть отсутствует, виджет объявлен, FLAG_SECURE на месте`);
void globSync;
