import { addDays, toEpochDay, toISO, weekdayMon0, type EpochDay } from '../core/time';
import type { Forecast } from '../core/cycle/predict';
import type { StaticStringKey } from './strings';

export type Phase = 'menstrual' | 'follicular' | 'ovulatory' | 'luteal' | 'none';

export const PHASE_KEY: Record<Exclude<Phase, 'none'>, StaticStringKey> = {
  menstrual: 'phase.menstrual',
  follicular: 'phase.follicular',
  ovulatory: 'phase.ovulatory',
  luteal: 'phase.luteal',
};

/**
 * Фаза дня по последней известной истории и прогнозу.
 * Менструация определяется по фактическим записям периодов, а не по календарю:
 * если день внутри записанного периода — это menstrual, даже если прогноз иной.
 * Открытый период без даты конца не тянется бесконечно: после 8 дней
 * (FIGO-максимум кровотечения) день считается по фазам цикла.
 */
export function phaseForDay(
  day: EpochDay,
  periods: ReadonlyArray<{ start: EpochDay; end: EpochDay | null }>,
  forecast: Forecast | null,
): Phase {
  for (const p of periods) {
    if (p.end !== null && day >= p.start && day <= p.end) return 'menstrual';
    if (p.end === null && day >= p.start && day < p.start + 8) return 'menstrual';
  }
  const last = periods.length ? periods[periods.length - 1].start : undefined;
  if (last === undefined || day < last) return 'none';
  if (forecast?.ovulation !== undefined) {
    if (day === forecast.ovulation) return 'ovulatory';
    if (day > forecast.ovulation) return 'luteal';
    return 'follicular';
  }
  // Без прогноза (cold): считаем только день цикла от последнего начала.
  return 'follicular';
}

export interface MonthGrid {
  /** Первый день месяца (EpochDay). */
  first: EpochDay;
  /** Все ячейки сетки 7×6, включая соседние месяцы. */
  cells: EpochDay[];
  year: number;
  month: number; // 0–11
}

/** Сетка месяца для календаря: понедельник — первый день недели, ровно 42 ячейки. */
export function monthGrid(year: number, month: number): MonthGrid {
  const first = toEpochDay(`${year}-${String(month + 1).padStart(2, '0')}-01`);
  const lead = weekdayMon0(first);
  const start = addDays(first, -lead);
  const cells: EpochDay[] = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(start, i));
  return { first, cells, year, month };
}

export function yearMonthOf(day: EpochDay): { year: number; month: number } {
  const iso = toISO(day);
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) - 1 };
}

export function monthTitle(year: number, month: number): string {
  const names = [
    'январь',
    'февраль',
    'март',
    'апрель',
    'май',
    'июнь',
    'июль',
    'август',
    'сентябрь',
    'октябрь',
    'ноябрь',
    'декабрь',
  ];
  return `${names[month]} ${year}`;
}

export function dayOfMonth(day: EpochDay): number {
  return Number(toISO(day).slice(8, 10));
}

/** День цикла (1-based) от последнего начала не позже этого дня; null, если начал нет. */
export function cycleDayNumber(day: EpochDay, starts: EpochDay[]): number | null {
  let last: EpochDay | undefined;
  for (const s of starts) {
    if (s <= day && (last === undefined || s > last)) last = s;
  }
  return last === undefined ? null : day - last + 1;
}
