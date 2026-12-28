# STATE — обновляется в конце каждой сессии

Дата: 28.12.2026
Спринт: S0 завершён, начало S1

Сделано:
- Создан публичный репозиторий cycle-app, каркас Vite + React 19.3 + TypeScript strict.
- Ядро: src/core/time.ts (EpochDay), src/core/cycle/{config,lengths,predict}.ts, версии алгоритма cycle-1.0.0.
- Слой данных: Dexie-схема (все записи целиком под AES-GCM), crypto.ts (DEK/Keystore + бэкап с парольной фразой), repo.ts, экран Today.
- Словарь строк src/ui/strings.ts (дефект в perimenopause найден и исправлен), реестр вычитки, гейты check:copy / check:manifest / backtest.
- Документы: BRIEF, DECISIONS (D-01…D-20), THREAT_MODEL, COPY_RULES, ALGORITHM, LEGAL, MONETIZATION, ORIGINALITY, ROADMAP, EVALUATION.

Решения приняты в этой сессии: зафиксированы реальные версии npm (Capacitor 9, Vitest 5) вместо указанных в переписке; TypeScript оставлен на 5.9.x; React Compiler отложен до проверки совместимости.

Гейты: verify — см. CI; backtest — MAE и покрытие в пределах порогов на синтетике.

Долги: Keystore не проверен на реальном устройстве; Android-сборка ещё не создана (check:manifest пропускает); PIN/биометрия как UI-замок не реализованы; FLAG_SECURE и dataExtractionRules — на Sprint 1/3.

Следующий шаг (одна задача): Sprint 1 — PIN-экран как UI-замок поверх Keystore + автоблокировка по простою и в фоне, с тестами.

Открытые вопросы владельцу:
1. Финальное название и проверка товарных знаков (O-01).
2. Bundle ID для Android (сейчас ru.cycleapp.app) — подтвердить или заменить.
3. Тестовое устройство Android (модель/версия) для калибровки бюджета первого кадра.
4. Реальные файлы экспорта добровольцев для парсера импорта (Sprint 4).
5. Обращение «вы»/«ты» в интерфейсе — подтвердить «вы».
