/**
 * Единственный источник интерфейсных строк.
 * Изменение любого значения = новая вычитка в docs/copy-review.md.
 * Язык MVP — русский. Ключи готовы к локализации.
 */
import type { Status } from '../core/cycle/predict';

export const STRINGS_VERSION = '1.0.0';

export const strings = {
  'common.cancel': 'Отмена',
  'common.save': 'Сохранить',
  'common.delete': 'Удалить',
  'common.undo': 'Отменить',
  'common.close': 'Закрыть',
  'common.back': 'Назад',
  'common.done': 'Готово',
  'common.retry': 'Повторить',
  'common.show': 'Показать',
  'common.edit': 'Изменить',
  'common.add': 'Добавить',
  'common.remove': 'Убрать',
  'common.reset': 'Сбросить',

  'app.name': 'Ритм',
  'app.tagline': 'Ваш цикл. Только в вашем телефоне.',

  'nav.today': 'Сегодня',
  'nav.calendar': 'Календарь',
  'nav.diary': 'Дневник',
  'nav.more': 'Ещё',

  'onboard.title': 'Без аккаунта и без интернета',
  'onboard.promise': 'Записи остаются на устройстве. Мы их не получаем и не можем восстановить.',
  'onboard.age': 'Приложение для взрослых, 18+.',
  'onboard.start': 'Отметить начало месячных',
  'onboard.history': 'Перенести историю из другого приложения',

  'today.day': 'День {n}',
  'today.empty': 'Отметьте начало месячных — покажу прогноз',
  'today.markStart': 'Начались',
  'today.markEnd': 'Закончились',
  'today.marked': 'Отмечено',
  'today.edit': 'Изменить день',
  'today.markedStart': 'Начало отмечено на сегодня',
  'today.markedEnd': 'Сегодня отмечено последним днём',
  'today.noStartToEnd': 'Сначала отметьте начало месячных',
  'today.nextStart': 'Следующее начало: {range}',
  'today.cycleDayOf': 'День цикла {n}',
  'today.openCalendar': 'Открыть календарь',
  'phase.menstrual': 'Менструация',
  'phase.follicular': 'Фолликулярная фаза',
  'phase.ovulatory': 'Овуляторная фаза',
  'phase.luteal': 'Лютеиновая фаза',

  'forecast.cold0': 'Отметьте начало месячных — покажу прогноз',
  'forecast.cold': 'Ориентировочно {range}. Данных пока мало, диапазон широкий',
  'forecast.ok': 'Обычно {range}',
  'forecast.irregular': 'Цикл меняется: разброс {sigma}. Поэтому диапазон широкий',
  'forecast.delayed': 'Задержка {delay}. Если задержки повторяются — обсудите с гинекологом',
  'forecast.outsideFigo':
    'Ваша средняя — {center}. Типичный диапазон 24–38 дней. Это повод обсудить с врачом',
  'forecast.coc': 'На КОК ритм задаёт схема упаковки. Прогноз цикла отключён',
  'forecast.postpartum': 'После родов цикл восстанавливается неравномерно. Прогноз пока не считаем',
  'forecast.perimenopause': 'Цикл может меняться. Диапазон специально расширен',
  'forecast.none': 'Прогноз недоступен для текущего режима',
  'forecast.how': 'Как я считаю',
  'forecast.explainTitle': 'Как получен прогноз',
  'forecast.explainBody':
    'По {n} последним циклам. Медиана — {center}, разброс — {sigma}. Диапазон подобран так, чтобы охватывать большинство ваших циклов.',
  'forecast.disclaimer': 'Оценка по вашим записям. Не подходит для контрацепции.',

  'cal.title': 'Календарь',
  'cal.prev': 'Предыдущий месяц',
  'cal.next': 'Следующий месяц',
  'cal.legendPeriod': 'Месячные',
  'cal.legendForecast': 'Ожидаемое начало',
  'cal.legendOvulation': 'Овуляция (оценка)',
  'cal.cellA11y': '{date}, день цикла {n}, {phase}',
  'cal.goToday': 'Сегодня',
  'cal.cellNoCycle': '{date}, день цикла не определён',
  'cal.noDataDay': 'За этот день пока нет записей',
  'cal.addPeriod': 'Отметить начало здесь',
  'cal.removePeriod': 'Убрать начало этого дня',
  'cal.addEnd': 'Отметить конец здесь',
  'cal.flowLabel': 'Выделения',
  'cal.flow0': 'Нет',
  'cal.flow1': 'Слабо',
  'cal.flow2': 'Обычно',
  'cal.flow3': 'Обильно',
  'cal.wd0': 'Пн',
  'cal.wd1': 'Вт',
  'cal.wd2': 'Ср',
  'cal.wd3': 'Чт',
  'cal.wd4': 'Пт',
  'cal.wd5': 'Сб',
  'cal.wd6': 'Вс',

  'sym.title': 'Самочувствие',
  'sym.add': 'Добавить',
  'sym.custom': 'Свой симптом',
  'sym.pain': 'Боль',
  'sym.headache': 'Головная боль',
  'sym.mood': 'Настроение',
  'sym.sleep': 'Сон',
  'sym.discharge': 'Выделения',
  'sym.energy': 'Энергия',
  'sym.note': 'Заметка',
  'sym.customPlaceholder': 'Например, тошнота',
  'sym.saved': 'Сохранено',
  'sym.emptyDiary': 'Пока нет записей в дневнике',
  'sym.recentTitle': 'Последние записи',
  'sym.pickDate': 'Выбрать день',
  'sym.removeDay': 'Удалить запись дня',
  'sym.dayTitle': 'День {date}',
  'sym.flowNone': 'Без оценки',

  'pill.title': 'Таблетки',
  'pill.take': 'Принять',
  'pill.taken': 'Принято',
  'pill.missed': 'Пропущено',
  'pill.newPack': 'Новая упаковка',
  'pill.scheme': 'Схема {active}+{break}',
  'pill.packStart': 'Начало упаковки',
  'pill.schemeLabel': 'Схема приёма',
  'pill.scheme217': '21 + 7',
  'pill.scheme244': '24 + 4',
  'pill.activeDay': 'Активный день {n}',
  'pill.breakDay': 'День перерыва {n}',
  'pill.markTaken': 'Принято',
  'pill.markMissed': 'Пропущено',
  'pill.stateNone': 'Не отмечено',
  'pill.newPackHint': 'Новая упаковка начнётся сегодня, а схема применится к дням ниже.',
  'pill.onlyCoc': 'Учёт таблеток относится к режиму приёма КОК в настройках ниже.',
  'pill.summary': 'Упаковка: принято {taken}, пропущено {missed}',
  'pill.todayActive': 'Сегодня активный день {n} из {active}.',
  'pill.todayBreak': 'Сегодня перерыв, день {n} из {break}.',
  'pill.missedYesterday': 'Вчера таблетка не отмечена. Отметьте, пожалуйста, как было на самом деле.',
  'pill.overdue': 'Неотмеченных дней в прошлом: {n}.',
  'pill.noMedicalAdvice': 'Приложение не даёт медицинских советов о пропущенных таблетках — сверьтесь с инструкцией к препарату.',
  'pill.progress': 'Осталось дней в упаковке: {n}.',

  'settings.title': 'Настройки',
  'settings.modeLabel': 'Режим учёта',
  'settings.modeNatural': 'Обычный цикл',
  'settings.modeCoc': 'Приём КОК',
  'settings.modePostpartum': 'После родов',
  'settings.modePerimenopause': 'Перименопауза',
  'settings.lutealLabel': 'Длина второй фазы, дней',
  'settings.fallbackLabel': 'Обычная длина цикла, дней',
  'settings.saved': 'Настройки сохранены',
  'settings.dangerTitle': 'Опасная зона',
  'settings.versionLine': 'Версия приложения: {v}',
  'settings.stringsVersionLine': 'Версия текстов: {v}',

  'import.title': 'Перенос истории',
  'import.pick': 'Выбрать файл выгрузки',
  'import.running': 'Читаю файл…',
  'import.result': 'Перенесено циклов: {n}. Пропущено записей: {m} — они не совпали по формату.',
  'import.showSkipped': 'Показать пропущенные',
  'import.exportOwn': 'Экспорт истории (открытый файл)',
  'import.exportOwnDone': 'Файл истории создан. Он не зашифрован — храните его бережно.',
  'import.hint':
    'Подходит выгрузка из Flo, Clue и других трекеров (JSON или CSV), а также наш открытый экспорт. Что не совпало по формату — покажем в отчёте ниже.',
  'import.skippedList': 'Пропущено записей: {m}',
  'import.reason': 'Примеры причин: {list}',
  'import.fail':
    'Не удалось прочитать файл. Ваши записи не изменились. Попробуйте другую выгрузку.',

  'backup.title': 'Резервная копия',
  'backup.create': 'Сохранить копию',
  'backup.passphrase': 'Парольная фраза',
  'backup.passphraseHint': 'Без неё копию не открыть. Мы не сможем её восстановить.',
  'backup.restore': 'Восстановить из копии',
  'backup.cloudWarn': 'Файл зашифрован. Куда его отправить — решаете вы.',
  'backup.savedFile': 'Копия создана. Сохраните файл в надёжном месте.',
  'backup.merged': 'Добавлено записей из копии: {n}',
  'backup.badPassphrase': 'Не удалось открыть копию. Проверьте парольную фразу.',
  'backup.badFile': 'Файл повреждён или имеет другой формат.',
  'backup.pickFile': 'Выбрать файл копии',
  'backup.autoTitle': 'Автобэкап в папку',
  'backup.autoHint': 'Приложение само записывает зашифрованную копию в выбранную папку при каждом открытии. Парольная фраза хранится только в памяти до перезапуска.',
  'backup.autoPick': 'Выбрать папку',
  'backup.autoToggle': 'Автобэкап включён',
  'backup.autoClear': 'Отвязать папку',
  'backup.autoDone': 'Копия записана в выбранную папку.',
  'backup.autoNeedPass': 'Введите парольную фразу выше, чтобы записать копию в папку.',
  'backup.autoNoFolder': 'Сначала выберите папку для автобэкапа.',
  'backup.autoLost': 'Доступ к папке потерян. Выберите папку заново.',
  'backup.autoUnsupported': 'Автобэкап доступен только в Android-приложении.',
  'stealth.title': 'Значок приложения',
  'stealth.hint': 'Вид ярлыка на рабочем столе. Данные при смене значка не меняются.',
  'stealth.default': 'Обычный',
  'stealth.calc': 'Калькулятор',
  'stealth.notes': 'Заметки',
  'stealth.done': 'Значок изменён.',

  'privacy.title': 'Приватность',
  'privacy.lock': 'Заблокировать',
  'privacy.pin': 'PIN-код',
  'privacy.biometric': 'Вход по отпечатку пальца',
  'privacy.panic': 'Стереть все данные',
  'privacy.panicConfirm1': 'Данные будут удалены безвозвратно. Восстановить можно только из резервной копии.',
  'privacy.panicConfirm2': 'Стереть все записи на этом устройстве?',

  'lock.title': 'Введите PIN-код',
  'lock.setTitle': 'Задайте PIN-код',
  'lock.changeTitle': 'Смените PIN-код',
  'lock.hint': 'PIN-код — замок от посторонних глаз на этом телефоне. Ключ шифрования он не создаёт: записи защищены аппаратным ключом устройства.',
  'lock.repeat': 'Повторите PIN-код',
  'lock.unlock': 'Разблокировать',
  'lock.enable': 'Включить PIN-код',
  'lock.disable': 'Выключить PIN-код',
  'lock.wrong': 'Неверный PIN-код. Попробуйте ещё раз.',
  'lock.noPin': 'PIN-код не задан.',
  'lock.badFormat': 'PIN-код должен быть от 4 до 12 цифр.',
  'lock.mismatch': 'PIN-коды не совпали. Введите ещё раз.',
  'lock.wait': 'Подождите {seconds} с.',
  'lock.secondTitle': 'Запасной PIN-код',
  'lock.secondHint': 'Откроет пустой профиль только на этом запуске. Основные записи не покажет и не изменит. Настройки виджета и напоминаний не тронет.',
  'lock.secondSet': 'Задать запасной PIN-код',
  'lock.secondRemove': 'Убрать запасной PIN-код',
  'lock.secondSaved': 'Запасной PIN-код сохранён.',
  'lock.secondRemoved': 'Запасной PIN-код убран.',

  'delete.title': 'Удалить все данные',
  'delete.body': 'Все записи на устройстве будут удалены. Это действие нельзя отменить.',
  'delete.doneTitle': 'Данные на этом устройстве удалены',
  'delete.startAgain': 'Начать заново',

  'notify.normalTitle': 'Напоминание',
  'notify.normalBody': 'Скоро начало цикла',
  'notify.neutralTitle': 'Напоминание',
  'notify.neutralBody': 'Загляните в заметки',
  'notify.pillTitle': 'Напоминание',
  'notify.pillBody': 'Время для таблетки',
  'notify.channelCycle': 'Цикл',
  'notify.channelPill': 'Таблетки',
  'notify.denied': 'Разрешите уведомления в настройках телефона',
  'notify.exactOff': 'Точные будильники выключены. Напоминание может прийти позже.',
  'notify.title': 'Напоминания',
  'notify.cycleToggle': 'Напоминание о начале цикла',
  'notify.pillToggle': 'Напоминание о таблетке',
  'notify.neutralToggle': 'Нейтральный текст уведомлений',
  'notify.neutralHint': 'На экране блокировки будет видно только «Напоминание», без подробностей.',
  'notify.cycleTime': 'Время напоминания о цикле',
  'notify.pillTime': 'Время напоминания о таблетке',
  'notify.leadDays': 'Предупреждать за дней',
  'notify.enabled': 'Напоминания включены',
  'notify.disabled': 'Напоминания выключены',
  'notify.needPermission': 'Сначала разрешите уведомления в настройках телефона',
  'notify.requestPermission': 'Разрешить уведомления',

  'widget.title': 'Виджет на главном экране',
  'widget.toggle': 'Показывать виджет',
  'widget.neutralToggle': 'Нейтральный текст виджета',
  'widget.neutralHint':
    'На виджете будет видно только «Напоминание», без подробностей. Подробный текст виджета может увидеть каждый, кто смотрит на экран телефона.',
  'widget.hint':
    'Добавьте виджет «Ритм» на главный экран: долгое нажатие на свободном месте экрана, затем «Виджеты» и выбор Ритма. Текст обновляется, когда вы открываете приложение.',
  'widget.enabled': 'Виджет включён',
  'widget.disabled': 'Виджет выключен',

  'help.title': 'Справка и памятки',
  'help.redFlagsTitle': 'Когда стоит обратиться к врачу',
  'help.redFlagsBody':
    'Обратитесь к гинекологу, если: месячные длятся дольше 8 дней; выделения очень обильные (прокладка или тампон полностью промокают за час несколько часов подряд); между месячными есть кровянистые выделения; боль мешает обычной жизни; задержка дольше 10 дней повторяется; тест положительный. Это не диагнозы, а поводы обсудить ситуацию с врачом.',
  'help.doctorTitle': 'Памятка перед приёмом',
  'help.doctorBody':
    'Возьмите PDF-сводку из вкладки «Аналитика»: длины циклов, длительность месячных и частые симптомы за последние 12 циклов. Запишите вопросы заранее и препараты, которые принимаете.',
  'help.doctorPdfHint': 'PDF создаётся на устройстве и никуда не отправляется — покажите его врачу с экрана или распечатайте.',
  'help.batteryTitle': 'Напоминания и экономия батареи',
  'help.batteryBody':
    'Некоторые телефоны (Xiaomi, Samsung, Huawei) могут задерживать напоминания ради экономии батареи. Если напоминания о таблетках или цикле приходят поздно: откройте настройки телефона, раздел «Приложения», приложение «Ритм», раздел «Батарея» — выберите «Без ограничений» или разрешите автозапуск. Точные будильники приложение запрашивает отдельно, только когда вы включаете напоминания.',
  'help.privacyTitle': 'Что приложение не делает',
  'help.privacyBody':
    'Приложение не имеет доступа в интернет, аккаунтов и аналитики. Все записи зашифрованы на устройстве, виджет и уведомления в нейтральном режиме не показывают тему на экране блокировки, скриншоты заблокированы. Резервную копию с парольной фразой храните отдельно от телефона.',
  'ics.title': 'Календарный файл (.ics)',
  'ics.neutralTitle': 'Личное',
  'ics.periodTitle': 'Личное',
  'ics.button': 'Скачать календарный файл',
  'ics.done': 'Файл календаря создан. Названия событий нейтральные — импортируйте его в свой календарь вручную.',
  'err.keyInvalidated':
    'Ключ шифрования на устройстве больше недоступен (например, после смены блокировки экрана). Ваши записи не удалены: восстановить доступ можно из резервной копии с парольной фразой ниже.',
  'err.recoverTitle': 'Восстановить доступ к записям',
  'err.recoverHint':
    'Выберите файл резервной копии и введите ту же парольную фразу. Записи на устройстве не будут изменены, пока копия не откроется.',
  'err.recoverButton': 'Восстановить ключ из копии',
  'err.recoverDone': 'Ключ восстановлен. Записи снова доступны.',

  'plus.title': 'Плюс',
  'plus.body': 'Расширенная аналитика, темы и виджеты. Базовые функции и приватность всегда бесплатны.',

  'err.generic': 'Что-то пошло не так. Ваши записи не изменились.',
  'err.noKey': 'Ключ шифрования не найден. Восстановите данные из резервной копии.',

  'about.title': 'О приложении',
  'about.notMedical': 'Справочное приложение. Не является медицинским изделием и не ставит диагнозов.',
  'about.version': 'Версия',

  'insight.note': 'Наблюдение по вашим записям, не диагноз.',
  'analytics.title': 'Аналитика',
  'analytics.summary': 'Сводка за 12 циклов',
  'analytics.table': 'Последние циклы',
  'analytics.cycles': 'Циклов всего',
  'analytics.cycle': 'Цикл',
  'analytics.days': 'дней',
  'analytics.median': 'Медианная длина цикла',
  'analytics.sigma': 'Разброс',
  'analytics.avgPeriod': 'Средняя длительность месячных',
  'analytics.symptoms': 'Частые симптомы',
  'analytics.insights': 'Наблюдения',
  'analytics.noData': 'Пока мало данных: отметьте начала хотя бы двух циклов, и здесь появится сводка.',
  'analytics.trend': 'Длина цикла изменилась в среднем на {delta} дней между первой и второй половиной истории.',
  'analytics.irregular': 'Разброс длин цикла большой: {sigma}. Поэтому прогноз даётся широким диапазоном.',
  'analytics.longPeriod': 'Месячные длятся в среднем {avg} дней.',
  'analytics.outsideFigo': 'Средняя длина цикла {median} дней — вне типичного диапазона 24–38 дней.',
  'analytics.delayed': 'От обычной длины уже {days} дней. Если так повторяется — обсудите с врачом.',
  'analytics.correlation': 'Симптом «{symptom}» чаще всего отмечен {when} от начала цикла ({share}% циклов с записями).',
  'analytics.correlationSafe': 'Симптом «{symptom}» чаще всего отмечен {when} от начала цикла ({hits} из {cycles} циклов с записями — {confidence}).',
  'analytics.confidence.low': 'низкая уверенность',
  'analytics.confidence.medium': 'средняя уверенность',
  'analytics.confidence.high': 'высокая уверенность',
  'analytics.corrBefore': 'за {n} дн. до',
  'analytics.corrOn': 'в день',
  'analytics.corrAfter': 'через {n} дн. после',
  'analytics.pdfTitle': 'PDF врачу',
  'analytics.pdfButton': 'Скачать PDF для врача',
  'analytics.pdfHint': 'Сводка за 12 циклов одним файлом. Файл создаётся на устройстве, никуда не отправляется.',
  'analytics.generated': 'Сформировано',
  'analytics.disclaimer': 'Справочная сводка по вашим записям. Не является медицинским документом и не ставит диагнозов.',
  'nav.analytics': 'Аналитика',
  'bbt.title': 'Базальная температура',
  'bbt.label': 'Температура утром (градусы Цельсия)',
  'bbt.placeholder': '36,50',
  'bbt.save': 'Сохранить температуру',
  'bbt.saved': 'Температура сохранена.',
  'bbt.badValue': 'Проверьте значение: нужны градусы Цельсия, например 36,50.',
  'bbt.remove': 'Убрать температуру',
  'bbt.chartTitle': 'График температуры',
  'bbt.chartHint': 'Точки — дни с измерением. Линия — линия покровов для последнего подтверждённого подъёма.',
  'bbt.noData': 'Температур пока нет. Отметьте утреннюю температуру в дне календаря.',
  'bbt.coverline': 'Линия покровов: {v}',
  'bbt.confirmed': 'Подъём подтверждён по трём дням: {date}.',
  'bbt.notConfirmed': 'Подъём по трём дням пока не подтверждён.',
  'bbt.disclaimer': 'Наблюдение за температурой — не метод контрацепции и не медицинская рекомендация. График не определяет дни, когда зачатие невозможно.',
  'goal.label': 'Цель наблюдений',
  'goal.cycle': 'Учёт цикла',
  'goal.planning': 'Планирование',
  'goal.pregnancy': 'Беременность',
  'goal.planningHint': 'Экран «Сегодня» покажет температуру и подтверждённые подъёмы.',
  'goal.pregnancyHint': 'Прогноз цикла не показывается: приложение не считает дни цикла при беременности.',
  'today.bbtTitle': 'Базальная температура',
  'today.bbtNone': 'Сегодня температура не отмечена.',
  'today.bbtOpenCalendar': 'Отметить в календаре',
} as const;

export type StringKey = keyof typeof strings;

/** Все {param} из шаблона, включая второй и следующие (важно для строк с 2+ параметрами). */
type ParamNames<S extends string> =
  S extends `${string}{${infer Head}}${infer Rest}`
    ? Head | ParamNames<Rest>
    : never;

type Params<K extends StringKey> = ParamNames<(typeof strings)[K]> extends infer P
  ? [P] extends [never]
    ? Record<string, never>
    : { [key in P & string]: string | number }
  : never;

export function t<K extends StringKey>(
  key: K,
  ...rest: [ParamNames<(typeof strings)[K]>] extends [never]
    ? [params?: Record<string, never>]
    : [params: Params<K>]
): string {
  const params = rest[0] as Record<string, string | number> | undefined;
  let s: string = strings[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      s = s.split(`{${k}}`).join(String(v));
    }
  }
  if (s.includes('{')) throw new Error(`strings: не передан параметр для ${key}`);
  return s;
}

/** Строки без параметров, ключ приходит переменной (навигация, фазы, режимы). */
export type StaticStringKey = {
  [K in StringKey]: [ParamNames<(typeof strings)[K]>] extends [never] ? K : never;
}[StringKey];

export function tStatic(key: StaticStringKey): string {
  return strings[key];
}

export const FORECAST_KEY: Record<Status, StringKey> = {
  ok: 'forecast.ok',
  cold: 'forecast.cold',
  irregular: 'forecast.irregular',
  delayed: 'forecast.delayed',
  'no-forecast': 'forecast.none',
};
