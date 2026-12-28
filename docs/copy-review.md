# COPY-REVIEW — реестр вычитки текстов

Источник текста — src/ui/strings.ts (версия словаря: 1.0.0).
Этот файл — не копия текстов, а журнал их статусов. Дублировать формулировки сюда нельзя: разойдутся.

## Статусы

- draft — написан агентом, не проверялся
- review — ждёт вычитки владельцем (медицинские и юридические — обязательно юристом)
- approved — вычитан, можно в релиз
- locked — юридически значимый текст; изменение требует новой вычитки и записи в DECISIONS.md

## Правила

1. Новый ключ → строка в реестре со статусом draft. Без строки CI падает (`npm run check:copy`).
2. Изменение значения ключа → статус сбрасывается на draft, дата обновляется.
3. Релиз блокируется, если есть ключи не в статусе approved/locked: `npm run check:copy -- --release`.
4. Строки группы можно покрыть маской (`common.*`), но ключи с риском — только поштучно.
5. Запрещённые формулировки — docs/COPY_RULES.md. Автоматическую проверку дополняет человек.

## Реестр

| Ключ | Экран | Риск | Статус | Дата |
|------|-------|------|--------|------|
| `common.*` | везде | — | draft | 28.12.2026 |
| `nav.*` | нижняя навигация | — | draft | 28.12.2026 |
| `settings.*` | настройки, режим учёта | медицинские формулировки режимов | draft | 28.12.2026 |
| `app.*` | шапка, о приложении | бренд (название не подтверждено) | draft | 28.12.2026 |
| `onboard.*` | онбординг | обещание приватности | review | 28.12.2026 |
| `today.*` | Сегодня | — | draft | 28.12.2026 |
| `phase.*` | Сегодня, календарь | медицинская терминология | review | 28.12.2026 |
| `forecast.cold0` | Сегодня | — | draft | 28.12.2026 |
| `forecast.cold` | Сегодня | ложная уверенность | review | 28.12.2026 |
| `forecast.ok` | Сегодня | ложная уверенность | review | 28.12.2026 |
| `forecast.irregular` | Сегодня | медицинская | review | 28.12.2026 |
| `forecast.delayed` | Сегодня | высокий | review | 28.12.2026 |
| `forecast.outsideFigo` | Сегодня | высокий: диагноз | review | 28.12.2026 |
| `forecast.coc` | Сегодня | медицинская | review | 28.12.2026 |
| `forecast.postpartum` | Сегодня | медицинская | review | 28.12.2026 |
| `forecast.perimenopause` | Сегодня | медицинская | draft | 28.12.2026 |
| `forecast.none` | Сегодня | — | draft | 28.12.2026 |
| `forecast.how` | Сегодня | — | draft | 28.12.2026 |
| `forecast.explainTitle` | Как считаю | — | draft | 28.12.2026 |
| `forecast.explainBody` | Как считаю | обещание точности | review | 28.12.2026 |
| `forecast.disclaimer` | прогноз, стор | юридический | review | 28.12.2026 |
| `cal.*` | Календарь | — | draft | 28.12.2026 |
| `cal.legendOvulation` | Календарь | контрацепция | review | 28.12.2026 |
| `sym.*` | День | — | draft | 28.12.2026 |
| `pill.*` | Таблетки | медицинская (без дозировок) | review | 28.12.2026 |
| `import.title` | Перенос | честность результата | review | 28.12.2026 |
| `import.pick` | Перенос | честность результата | review | 28.12.2026 |
| `import.running` | Перенос | честность результата | review | 28.12.2026 |
| `import.result` | Перенос | честность результата | review | 28.12.2026 |
| `import.showSkipped` | Перенос | честность результата | review | 28.12.2026 |
| `import.exportOwn` | Перенос | честность результата | review | 28.12.2026 |
| `import.exportOwnDone` | Перенос | честность результата | review | 28.12.2026 |
| `import.hint` | Перенос | честность результата | review | 28.12.2026 |
| `import.skippedList` | Перенос | честность результата | review | 28.12.2026 |
| `import.reason` | Перенос | честность результата | review | 28.12.2026 |
| `import.fail` | Перенос | честность результата | review | 28.12.2026 |
| `backup.*` | Копия | необратимость доступа | review | 28.12.2026 |
| `privacy.*` | Приватность | — | draft | 28.12.2026 |
| `lock.*` | Замок PIN | T-01, ложное обещание шифрования | review | 28.12.2026 |
| `privacy.panic` | Приватность | необратимость | review | 28.12.2026 |
| `privacy.panicConfirm1` | Приватность | необратимость | review | 28.12.2026 |
| `privacy.panicConfirm2` | Приватность | необратимость | review | 28.12.2026 |
| `delete.*` | Настройки | необратимость | review | 28.12.2026 |
| `notify.normalTitle` | Уведомление | приватность на локскрине | review | 28.12.2026 |
| `notify.normalBody` | Уведомление | приватность на локскрине | review | 28.12.2026 |
| `notify.neutralTitle` | Уведомление | T-02 | review | 28.12.2026 |
| `notify.neutralBody` | Уведомление | T-02 | review | 28.12.2026 |
| `notify.pillTitle` | Уведомление | приватность | review | 28.12.2026 |
| `notify.pillBody` | Уведомление | приватность | review | 28.12.2026 |
| `notify.channelCycle` | Настройки канала | приватность | review | 28.12.2026 |
| `notify.channelPill` | Настройки канала | приватность | review | 28.12.2026 |
| `notify.denied` | Настройки | — | draft | 28.12.2026 |
| `notify.exactOff` | Настройки | — | draft | 28.12.2026 |
| `notify.title` | Настройки | приватность на локскрине | review | 28.12.2026 |
| `notify.cycleToggle` | Настройки | — | review | 28.12.2026 |
| `notify.pillToggle` | Настройки | — | review | 28.12.2026 |
| `notify.neutralToggle` | Настройки | T-02 | review | 28.12.2026 |
| `notify.neutralHint` | Настройки | T-02 | review | 28.12.2026 |
| `notify.cycleTime` | Настройки | — | review | 28.12.2026 |
| `notify.pillTime` | Настройки | — | review | 28.12.2026 |
| `notify.leadDays` | Настройки | — | review | 28.12.2026 |
| `notify.enabled` | Настройки | — | review | 28.12.2026 |
| `notify.disabled` | Настройки | — | review | 28.12.2026 |
| `notify.needPermission` | Настройки | — | review | 28.12.2026 |
| `notify.requestPermission` | Настройки | — | review | 28.12.2026 |
| `plus.*` | Плюс | оферта, возвраты | review | 28.12.2026 |
| `err.*` | везде | — | draft | 28.12.2026 |
| `about.*` | О приложении | — | draft | 28.12.2026 |
| `about.notMedical` | О приложении, стор | юридический | review | 28.12.2026 |
| `insight.*` | Наблюдения | «не диагноз» — проверить формулировку | review | 28.12.2026 |
| `analytics.title` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.summary` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.table` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.cycles` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.cycle` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.days` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.median` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.sigma` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.avgPeriod` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.symptoms` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.insights` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.noData` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.trend` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.irregular` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.longPeriod` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.outsideFigo` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.delayed` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.pdfTitle` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.pdfButton` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.pdfHint` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.generated` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.disclaimer` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `analytics.correlation` | Аналитика | «не диагноз», порог поддержки | review | 28.12.2026 |
| `analytics.correlationSafe` | Аналитика | «не диагноз», k из n при n<6, без голого процента | review | 28.12.2026 |
| `analytics.confidence.low` | Аналитика | подпись уверенности Wilson LB | review | 28.12.2026 |
| `analytics.confidence.medium` | Аналитика | подпись уверенности Wilson LB | review | 28.12.2026 |
| `analytics.confidence.high` | Аналитика | подпись уверенности Wilson LB | review | 28.12.2026 |
| `analytics.corrBefore` | Аналитика | нейтральные формулировки смещения | review | 28.12.2026 |
| `analytics.corrOn` | Аналитика | нейтральные формулировки смещения | review | 28.12.2026 |
| `analytics.corrAfter` | Аналитика | нейтральные формулировки смещения | review | 28.12.2026 |
| `nav.analytics` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `insight.note` | Аналитика | «не диагноз» | review | 28.12.2026 |
| `widget.*` | Настройки, виджет | нейтральный режим по умолчанию | review | 28.12.2026 |
| `help.*` | Справка | «не диагноз», без рекомендаций | review | 28.12.2026 |
| `ics.*` | Экспорт .ics | нейтральные названия | review | 28.12.2026 |
| `err.keyInvalidated` | Ошибка Keystore | восстановление из копии | review | 28.12.2026 |
| `err.recoverTitle` | Восстановление ключа | восстановление из копии | review | 28.12.2026 |
| `err.recoverHint` | Восстановление ключа | восстановление из копии | review | 28.12.2026 |
| `err.recoverButton` | Восстановление ключа | восстановление из копии | review | 28.12.2026 |
| `err.recoverDone` | Восстановление ключа | восстановление из копии | review | 28.12.2026 |
| `backup.autoTitle` | Автобэкап SAF | честно про парольную фразу в памяти | review | 28.12.2026 |
| `backup.autoHint` | Автобэкап SAF | честно про парольную фразу в памяти | review | 28.12.2026 |
| `backup.autoPick` | Автобэкап SAF | без облачных обещаний | review | 28.12.2026 |
| `backup.autoToggle` | Автобэкап SAF | без облачных обещаний | review | 28.12.2026 |
| `backup.autoClear` | Автобэкап SAF | отзыв доступа к папке | review | 28.12.2026 |
| `backup.autoDone` | Автобэкап SAF | нейтральная формулировка | review | 28.12.2026 |
| `backup.autoNeedPass` | Автобэкап SAF | подсказка про фразу | review | 28.12.2026 |
| `backup.autoNoFolder` | Автобэкап SAF | подсказка про выбор папки | review | 28.12.2026 |
| `backup.autoLost` | Автобэкап SAF | потеря persistable-доступа | review | 28.12.2026 |
| `backup.autoUnsupported` | Автобэкап SAF | только Android-приложение | review | 28.12.2026 |
| `stealth.title` | Стелс-иконка | нейтральное название без «скрытия» | review | 28.12.2026 |
| `stealth.hint` | Стелс-иконка | данные не меняются | review | 28.12.2026 |
| `stealth.default` | Стелс-иконка | варианты ярлыка | review | 28.12.2026 |
| `stealth.calc` | Стелс-иконка | варианты ярлыка | review | 28.12.2026 |
| `stealth.notes` | Стелс-иконка | варианты ярлыка | review | 28.12.2026 |
| `stealth.done` | Стелс-иконка | подтверждение смены | review | 28.12.2026 |
| `bbt.*` | Календарь, Сегодня | наблюдение БТТ, не контрацепция | review | 28.12.2026 |
| `bbt.disclaimer` | Календарь, Сегодня | юридический, «не безопасные дни» | review | 28.12.2026 |
| `goal.*` | Настройки, Сегодня | режимы планирования/беременности | review | 28.12.2026 |
| `today.bbtTitle` | Сегодня | — | review | 28.12.2026 |
| `today.bbtNone` | Сегодня | — | review | 28.12.2026 |
| `today.bbtOpenCalendar` | Сегодня | — | review | 28.12.2026 |

## Журнал вычиток

| Дата | Кто | Что | Итог |
|------|-----|-----|------|
| 28.12.2026 | разработчик | создан словарь 1.0.0 и реестр | все статусы draft/review, approved нет |
