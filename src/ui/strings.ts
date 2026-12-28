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

  'app.name': 'Ритм',
  'app.tagline': 'Ваш цикл. Только в вашем телефоне.',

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

  'pill.title': 'Таблетки',
  'pill.take': 'Принять',
  'pill.taken': 'Принято',
  'pill.missed': 'Пропущено',
  'pill.newPack': 'Новая упаковка',
  'pill.scheme': 'Схема {active}+{break}',

  'import.title': 'Перенос истории',
  'import.pick': 'Выбрать файл выгрузки',
  'import.running': 'Читаю файл…',
  'import.result': 'Перенесено циклов: {n}. Пропущено записей: {m} — они не совпали по формату.',
  'import.showSkipped': 'Показать пропущенные',
  'import.fail':
    'Не удалось прочитать файл. Ваши записи не изменились. Попробуйте другую выгрузку.',

  'backup.title': 'Резервная копия',
  'backup.create': 'Сохранить копию',
  'backup.passphrase': 'Парольная фраза',
  'backup.passphraseHint': 'Без неё копию не открыть. Мы не сможем её восстановить.',
  'backup.restore': 'Восстановить из копии',
  'backup.cloudWarn': 'Файл зашифрован. Куда его отправить — решаете вы.',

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

  'delete.title': 'Удалить все данные',
  'delete.body': 'Все записи на устройстве будут удалены. Это действие нельзя отменить.',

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

  'plus.title': 'Плюс',
  'plus.body': 'Расширенная аналитика, темы и виджеты. Базовые функции и приватность всегда бесплатны.',

  'err.generic': 'Что-то пошло не так. Ваши записи не изменились.',
  'err.noKey': 'Ключ шифрования не найден. Восстановите данные из резервной копии.',

  'about.title': 'О приложении',
  'about.notMedical': 'Справочное приложение. Не является медицинским изделием и не ставит диагнозов.',
  'about.version': 'Версия',

  'insight.note': 'Наблюдение по вашим записям, не диагноз.',
} as const;

export type StringKey = keyof typeof strings;

type Params<K extends StringKey> = (typeof strings)[K] extends `${string}{${infer P}}${string}`
  ? { [key in P & string]: string | number }
  : Record<string, never>;

export function t<K extends StringKey>(
  key: K,
  ...rest: [Params<K>] extends [Record<string, never>] ? [params?: Record<string, never>] : [params: Params<K>]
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

export const FORECAST_KEY: Record<Status, StringKey> = {
  ok: 'forecast.ok',
  cold: 'forecast.cold',
  irregular: 'forecast.irregular',
  delayed: 'forecast.delayed',
  'no-forecast': 'forecast.none',
};
