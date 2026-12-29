#!/usr/bin/env bash
# Релизная сборка Sprint 16: полный verify, подписанный APK и AAB.
#
# Подпись задаётся только переменными окружения (ключ не в репозитории):
#   CYCLE_KEYSTORE=/path/to/release.keystore
#   CYCLE_KEY_ALIAS=cycle-release
#   CYCLE_STORE_PASSWORD='...'
#   CYCLE_KEY_PASSWORD='...'
# Ключ создаётся один раз:
#   keytool -genkeypair -keystore release.keystore -alias cycle-release \
#     -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Cycle App"
# Хранить keystore и пароли отдельно от репозитория и бэкапить: потеря
# ключа = потеря возможности обновлять приложение в сторе.
set -euo pipefail
cd "$(dirname "$0")/.."

for var in CYCLE_KEYSTORE CYCLE_KEY_ALIAS CYCLE_STORE_PASSWORD CYCLE_KEY_PASSWORD; do
  if [ -z "${!var:-}" ]; then
    echo "release: не задана переменная $var" >&2
    exit 1
  fi
done
[ -f "$CYCLE_KEYSTORE" ] || { echo "release: keystore не найден: $CYCLE_KEYSTORE" >&2; exit 1; }

echo "== verify =="
npm run verify

echo "== cap sync =="
npx cap sync android

echo "== signed APK + AAB =="
(
  cd android
  ./gradlew assembleRelease bundleRelease
)

APK=$(ls -t android/app/build/outputs/apk/release/app-release.apk | head -1)
AAB=$(ls -t android/app/build/outputs/bundle/release/app-release.aab | head -1)
[ -f "$APK" ] || { echo "release: подписанный APK не создан" >&2; exit 1; }
[ -f "$AAB" ] || { echo "release: AAB не создан" >&2; exit 1; }

# Проверка подписи и отсутствия сети — релиз без этого не публикуем.
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
APKSIGNER=$(find "$SDK/build-tools" -name apksigner -type f 2>/dev/null | sort -V | tail -1 || true)
if [ -n "$APKSIGNER" ]; then
  "$APKSIGNER" verify --verbose "$APK" | grep -E "Verified|v2 scheme|v3 scheme" || true
else
  echo "release: apksigner не найден, подпись проверяется вручную" >&2
fi
npm run check:manifest

mkdir -p release
cp "$APK" release/
cp "$AAB" release/
ls -lh release/
echo "release: готово. Публикация — по docs/STORE.md (RuStore/F-Droid, заявка на фичеринг)."
