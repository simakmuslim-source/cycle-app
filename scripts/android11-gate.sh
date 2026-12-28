#!/usr/bin/env bash
# Однопроходный acceptance для Android 11 (API 30, debuggable APK).
# Запуск на машине с adb и подключённым устройством, ПОСЛЕ полной
# готовности приложения. Скрипт ничего не меняет в устройстве, только
# печатает проверки; шаги с ручным действием помечены «->».
set -uo pipefail

PKG="ru.cycleapp.app"
APK="${1:-android/app/build/outputs/apk/debug/app-debug.apk}"
say() { printf '\n=== %s ===\n' "$1"; }

say "0. Устройство (нужен API 30 / Android 11)"
adb shell getprop ro.build.version.sdk || true
adb shell getprop ro.build.version.release || true

say "1. Разрешения (INTERNET должно быть пусто)"
if command -v aapt >/dev/null 2>&1; then
  aapt dump permissions "$APK" | grep -i 'uses-permission' || true
else
  echo "aapt не найден — проверить через: adb shell dumpsys package $PKG | grep permission"
  adb shell dumpsys package "$PKG" | grep -i 'uses-permission' || true
fi
echo "-> Ожидается: INTERNET и ACCESS_NETWORK_STATE отсутствуют."

say "2. Ровно один launcher alias + явные состояния"
adb shell cmd package resolve-activity --brief \
  -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$PKG" || true
adb shell dumpsys package "$PKG" | grep -iE 'MainActivity(Default|Calc|Notes)|enabled=true|enabled=false' | head -30 || true
echo "-> Переключить иконку «Калькулятор» в приложении, повторить resolve-activity:"
echo "   ровно 1 activity, имя alias изменилось, остальные disabled."

say "3. Уведомление после смены иконки: тап открывает MainActivity"
adb shell dumpsys notification --noredact | grep -i -A4 "$PKG" \
  | grep -viE 'цикл|месяч|овуля|кров|flow|period' || echo "OK: PII в тексте уведомления нет"
echo "-> Дождаться напоминания, тапнуть: приложение открывается,"
echo "   ActivityNotFoundException нет, текст нейтрален (без темы цикла)."

say "4. Виджет вне границы PIN"
adb shell dumpsys appwidget | grep -i -A3 "$PKG" || true
echo "-> Визуально: нейтральный шаблон («Напоминание / Загляните в заметки»)."
echo "   До ввода PIN виджет не показывает фазу и «день цикла N»."

say "5. SAF: persistable permission + 3 копии + нейтральные имена"
adb shell dumpsys package "$PKG" | grep -iA6 'grantedUriPermissions\|Uri Permission Grants' || true
echo "-> В выбранной папке ровно 3 файла journal-<дата>-<nonce>.dat,"
echo "   рядом лежит чужой файл с похожим именем — он цел и не тронут."
echo "-> Отозвать доступ к папке в Настройках Android: приложение честно"
echo "   показывает «Доступ к папке потерян», SecurityException в логе нет."

say "6. Инвалидация Keystore: восстановление из копии"
adb shell run-as "$PKG" ls -la databases/ 2>/dev/null || true
echo "-> Записать резервную копию с парольной фразой, добавить отпечаток"
echo "   в Настройках, открыть приложение: предлагается восстановление,"
echo "   тот же DEK, число записей до == после."
echo "-> Неверная фраза НЕ меняет обёртку/ключ/записи; повторный wrap не падает."

say "7. Логкат без PII"
adb logcat -d -v brief | grep -iE "$PKG|Backup|Stealth|Key" \
  | grep -iE 'cycle|period|flow|pin|dek|парол' && echo "FAIL: PII в логе" || echo "OK: PII в логе нет"

say "8. Recents / autofill"
echo "-> «Недавние»: превью затемнено (FLAG_SECURE)."
echo "-> При вводе парольной фразы нет подсказки автозаполнения"
echo "   (IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS на WebView)."

say "9. Запасной PIN: пустой контекст, ноль следов на диске (Sprint 11)"
echo "-> В Настройках задать запасной PIN (только основная сессия)."
echo "-> Заблокировать, ввести запасной PIN: открывается пустой профиль,"
echo "   настоящих записей не видно, виджет/уведомления не изменились."
echo "-> В запасной сессии отметить день и температуру, заблокировать:"
echo "   контекст забыт. Ввести основной PIN: настоящая история цела,"
echo "   записи запасной сессии не появились."
echo "-> В запасной сессии кнопки бэкапа/стирания недоступны."
echo "-> Неверный PIN: та же ошибка и нарастающая задержка, что и для"
echo "   любого неверного PIN (один счётчик попыток)."

say "10. БТТ и цель наблюдений (Sprint 12)"
echo "-> Календарь → день → «Температура утром»: ввести 36,50 — точка"
echo "   появилась на графике; симптомы и заметка дня не пропали."
echo "-> Ввести мусор (например «30») — честная ошибка, запись не тронута."
echo "-> Шесть дней подряд по 36,40 и три дня по 36,70: на графике"
echo "   линия покровов 36,40 и текст «Подъём подтверждён по трём дням»."
echo "-> Цель «Планирование» в Настройках: карточка БТТ на «Сегодня»."
echo "-> Цель «Беременность»: прогноз цикла и «Как я считаю» не показываются."
echo "-> Дисклеймер БТТ виден под графиком: наблюдение, не контрацепция."

say "Готово. Все пункты выше должны совпасть с ожиданиями."
