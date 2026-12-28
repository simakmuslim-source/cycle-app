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
console.log(`manifest ok (${path}): сеть отсутствует`);
void globSync;
