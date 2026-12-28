# STATE — обновляется в конце каждой сессии

Дата: 28.12.2026
Спринт: S1 в работе (PIN-замок готов)

Сделано:
- Создан публичный репозиторий cycle-app, каркас Vite + React 19.3 + TypeScript strict.
- Ядро: src/core/time.ts (EpochDay), src/core/cycle/{config,lengths,predict}.ts, версии алгоритма cycle-1.0.0.
- Слой данных: Dexie-схема (все записи целиком под AES-GCM), crypto.ts (DEK/Keystore + бэкап с парольной фразой), repo.ts, экран Today.
- Словарь строк src/ui/strings.ts (дефект в perimenopause найден и исправлен), реестр вычитки, гейты check:copy / check:manifest / backtest.
- Документы: BRIEF, DECISIONS (D-01…D-20), THREAT_MODEL, COPY_RULES, ALGORITHM, LEGAL, MONETIZATION, ORIGINALITY, ROADMAP, EVALUATION.

Решения приняты в этой сессии: зафиксированы реальные версии npm (Capacitor 9, Vitest 5) вместо указанных в переписке; TypeScript оставлен на 5.9.x; React Compiler отложен до проверки совместимости.

Гейты: verify — см. CI; backtest — MAE и покрытие в пределах порогов на синтетике.

Долги: Keystore не проверен на реальном устройстве; Android-сборка ещё не создана (check:manifest пропускает); PIN/биометрия как UI-замок не реализованы; FLAG_SECURE и dataExtractionRules — на Sprint 1/3.

Сделано в S1 (эта сессия): core/lock.ts (хеш PIN, нарастающая задержка, автоблокировка 2 мин), db/lock-store.ts, экран LockScreen (unlock/set), обёртка App с гейтом блокировки, visibilitychange-блокировка, кнопки включения/выключения PIN. CI на GitHub зелёный (run 5224010). Тестовое устройство владельца: Android 11 (API 30) — minSdk 26 покрывает, бюджет первого кадра калибруем под Android 11-класс.
Проверка S1 после rebase поверх CI-коммита владельца: npm run verify зелёный (typecheck, lint, 30 тестов, бэктест MAE 2,69 / покрытие 89,7%, copy 115 ключей, сборка 108,79 КБ gzip). Исправлены лишний ENCRYPT_MODE в Kotlin unwrap() и seed-dependent падение property-теста времени (fc.date → целочисленный генератор). Подтверждено поиском по коду: PIN-замок не обращается к DEK и не меняет его.
Долги S1: Keystore не проверен на реальном устройстве; Android-сборка ещё не создана (check:manifest пропускает); FLAG_SECURE и dataExtractionRules — на Sprint 1/3.
Следующий шаг (одна задача): Sprint 1 остаток — первая Android-сборка (cap add android), проверка merged manifest без INTERNET, регистрация KeystorePlugin в MainActivity.

Открытые вопросы владельцу:
1. Финальное название и проверка товарных знаков (O-01).
2. Bundle ID для Android (сейчас ru.cycleapp.app) — подтвердить или заменить.
3. Тестовое устройство: Android 11 — принято, калибруем бюджет первого кадра ≤400 мс под него.
4. Реальные файлы экспорта добровольцев для парсера импорта (Sprint 4).
5. Обращение «вы»/«ты» в интерфейсе — подтвердить «вы».
