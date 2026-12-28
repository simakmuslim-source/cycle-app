import { toISO, type EpochDay } from '../core/time';

const DAY = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', timeZone: 'UTC' });
const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const asDate = (d: EpochDay): Date => new Date(toISO(d));

/** «12–16 марта» внутри месяца, «28 февраля – 3 марта» на стыке. */
export function rangeRu(from: EpochDay, to: EpochDay): string {
  if (from === to) return DAY_MONTH.format(asDate(from));
  const a = asDate(from);
  const b = asDate(to);
  const sameMonth =
    a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
  return sameMonth
    ? `${DAY.format(a)}–${DAY_MONTH.format(b)}`
    : `${DAY_MONTH.format(a)} – ${DAY_MONTH.format(b)}`;
}

/** Русские склонения: 1 день / 2 дня / 5 дней / 11 дней / 21 день. */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

export const days = (n: number): string => `${n} ${plural(n, ['день', 'дня', 'дней'])}`;
export const cycles = (n: number): string =>
  `${n} ${plural(n, ['цикл', 'цикла', 'циклов'])}`;

const FULL = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const SHORT = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** Полная дата: «5 января 2027». */
export function fullDateRu(d: EpochDay): string {
  return FULL.format(asDate(d));
}

/** Короткая дата: «5 янв.» — для списков дневника. */
export function shortDateRu(d: EpochDay): string {
  return SHORT.format(asDate(d));
}

/** ISO-строка для <input type="date"> и ключей дневника. */
export function isoOf(d: EpochDay): string {
  return toISO(d);
}
