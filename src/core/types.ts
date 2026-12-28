import type { Mode } from './cycle/predict';

export type ISODate = `${number}-${number}-${number}`;

export type Payload =
  | { t: 'period'; v: 1; start: ISODate; end: ISODate | null }
  | { t: 'day'; v: 1; date: ISODate; symptoms: string[]; flow?: 0 | 1 | 2 | 3; note?: string }
  | { t: 'pill'; v: 1; date: ISODate; scheme: string; taken: boolean }
  | {
      t: 'profile';
      v: 1;
      mode: Mode;
      luteal: number;
      fallbackLength: number;
      /** Настройки напоминаний живут в той же зашифрованной записи профиля. */
      notify?: {
        cycleEnabled: boolean;
        pillEnabled: boolean;
        neutral: boolean;
        /** Время напоминания, HH:MM локальное. */
        cycleTime: string;
        pillTime: string;
        /** За сколько дней до окна прогноза предупреждать (1–3). */
        cycleLeadDays: number;
      };
      /** Настройки домашнего виджета — тоже в зашифрованной записи профиля. */
      widget?: { enabled: boolean; neutral: boolean };
      /**
       * SAF-автобэкап (Sprint 9): включение и факт выбора папки.
       * Сам URI папки живёт в нативных SharedPreferences плагина —
       * в профиле только флаг, чтобы UI знал, что папка когда-то выбрана.
       * Парольная фраза на диск не пишется никогда.
       */
      autobackup?: { enabled: boolean; folderChosen: boolean };
      /** Режим иконки на рабочем столе (activity-alias): default/calc/notes. */
      iconMode?: 'default' | 'calc' | 'notes';
      /** Начало текущей упаковки КОК (ISO) и её схема — источник расписания таблеток. */
      pack?: { start: ISODate; scheme: string };
    };

export function naturalKey(p: Payload): string {
  return p.t === 'period'
    ? `period:${p.start}`
    : p.t === 'pill'
      ? `pill:${p.date}:${p.scheme}`
      : p.t === 'day'
        ? `day:${p.date}`
        : 'profile';
}

/** Миграция полезной нагрузки: расшифровали → привели к текущей версии. */
export function migratePayload(raw: { v: number }): Payload {
  if (raw.v === 1) return raw as Payload;
  throw new Error(`payload: неизвестная версия ${raw.v}`);
}
