/**
 * Календарные дни без часовых поясов и DST.
 * Внутри приложения бизнес-логика работает только с EpochDay (целые дни от 1970-01-01).
 * Date используется только на границе UI/платформы (today()).
 */
export type EpochDay = number & { readonly __brand: 'EpochDay' };

const MS = 86_400_000;

export function toEpochDay(iso: string): EpochDay {
  const [y, m, d] = iso.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    throw new Error(`time: неверная дата ${iso}`);
  }
  return (Date.UTC(y, m - 1, d) / MS) as EpochDay;
}

export function toISO(d: EpochDay): string {
  return new Date(d * MS).toISOString().slice(0, 10);
}

/** Локальная «сегодня» пользователя, выраженная в календарных днях. */
export function today(now = new Date()): EpochDay {
  return (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS) as EpochDay;
}

export function addDays(d: EpochDay, n: number): EpochDay {
  return (d + n) as EpochDay;
}

export function diffDays(a: EpochDay, b: EpochDay): number {
  return a - b;
}

/** День недели: 0 = понедельник … 6 = воскресенье. 1970-01-01 — четверг. */
export function weekdayMon0(d: EpochDay): number {
  return (((d + 3) % 7) + 7) % 7;
}

const ru = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export function fmtRu(d: EpochDay): string {
  return ru.format(new Date(d * MS));
}
