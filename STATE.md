# STATE — обновляется в конце каждой сессии

Дата: 28.12.2026
Спринт: S1 завершён (PIN-замок + первая Android-сборка)

Сделано:
- Создан публичный репозиторий cycle-app, каркас Vite + React 19.3 + TypeScript strict.
- Ядро: src/core/time.ts (EpochDay), src/core/cycle/{config,lengths,predict}.ts, версии алгоритма cycle-1.0.0.
- Слой данных: Dexie-схема (все записи целиком под AES-GCM), crypto.ts (DEK/Keystore + бэкап с парольной фразой), repo.ts, экран Today.
- Словарь строк src/ui/strings.ts (дефект в perimenopause найден и исправлен), реестр вычитки, гейты check:copy / check:manifest / backtest.
- Документы: BRIEF, DECISIONS (D-01…D-20), THREAT_MODEL, COPY_RULES, ALGORITHM, LEGAL, MONETIZATION, ORIGINALITY, ROADMAP, EVALUATION.

Решения приняты в этой сессии: зафиксированы реальные версии npm (Capacitor 9, Vitest 5) вместо указанных в переписке; TypeScript оставлен на 5.9.x; React Compiler отложен до проверки совместимости.

Гейты: verify — см. CI; backtest — MAE и покрытие в пределах порогов на синтетике.

Долги: Keystore не проверен на реальном устройстве (нужен тест на Android 11 владельца); FLAG_SECURE — на Sprint 3.

Сделано в S1 (эта сессия): core/lock.ts (хеш PIN, нарастающая задержка, автоблокировка 2 мин), db/lock-store.ts, экран LockScreen (unlock/set), обёртка App с гейтом блокировки, visibilitychange-блокировка, кнопки включения/выключения PIN. CI на GitHub зелёный (run 5224010). Тестовое устройство владельца: Android 11 (API 30) — minSdk 26 покрывает, бюджет первого кадра калибруем под Android 11-класс.
Проверка S1 после rebase поверх CI-коммита владельца: npm run verify зелёный (typecheck, lint, 30 тестов, бэктест MAE 2,69 / покрытие 89,7%, copy 115 ключей, сборка 108,79 КБ gzip). Исправлены лишний ENCRYPT_MODE в Kotlin unwrap() и seed-dependent падение property-теста времени (fc.date → целочисленный генератор). Подтверждено поиском по коду: PIN-замок не обращается к DEK и не меняет его.
Первая Android-сборка выполнена: cap add android (Capacitor CLI запущен бинарём Node 24, основной стек остался на Node 22), KeystorePlugin размещён в пакете ru.cycleapp.keystore и зарегистрирован в MainActivity, в манифесте убраны INTERNET и allowBackup=true, добавлены allowBackup=false и data_extraction_rules.xml. Debug APK собран Gradle (4,7 МБ); merged manifest проверен гейтом check:manifest (без INTERNET/ACCESS_NETWORK_STATE, minSdk 26), разрешения APK — только уведомления/будильники от local-notifications, сети нет; класс KeystorePlugin присутствует в dex.
Следующий шаг (одна задача): установка debug APK на Android 11 владельца и проверка Keystore + PIN-замка на реальном устройстве; затем Sprint 2 по ROADMAP.

Открытые вопросы владельцу:
1. Финальное название и проверка товарных знаков (O-01).
2. Bundle ID для Android (сейчас ru.cycleapp.app) — подтвердить или заменить.
3. Тестовое устройство: Android 11 — принято, калибруем бюджет первого кадра ≤400 мс под него.
4. Реальные файлы экспорта добровольцев для парсера импорта (Sprint 4).
5. Обращение «вы»/«ты» в интерфейсе — подтвердить «вы».
