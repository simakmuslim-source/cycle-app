/**
 * Базальная температура тела (БТТ): своя реализация опубликованного
 * симптотермального подхода (правило трёх дней поверх линии покровов).
 *
 * Это НЕ метод контрацепции и не медицинская рекомендация: модуль
 * только описывает наблюдаемую температурную динамику — линию
 * покровов (coverline), три дня подряд выше неё и сдвиг на ≥0.2 °C.
 * Интерпретация всегда показывается вместе с дисклеймером.
 *
 * Температура хранится в сотых градуса Цельсия (целое число):
 * 3650 = 36.50 °C. Целые числа исключают ошибки округления и
 * сохраняют порядок сортировки без вещественных ключей.
 */
import type { EpochDay } from './time';
import { addDays } from './time';

export type TempCenti = number & { readonly __tempCenti?: unique symbol };

export const TEMP_MIN_CENTI = 3400; // 34.00 °C — ниже не бывает у живого человека
export const TEMP_MAX_CENTI = 4200; // 42.00 °C — верхняя граница измерения
export const TEMP_DEFAULT_CENTI = 3650;

/** Правило трёх дней: три значения подряд выше линии покровов. */
export const CONFIRM_DAYS = 3;
/** Сдвиг температуры для подтверждения — не менее 0.20 °C. */
export const SHIFT_MIN_CENTI = 20;
/** Линия покровов: максимум из шести предыдущих дней (классика метода). */
export const COVERLINE_LOOKBACK = 6;
/** Сколько последних циклов смотреть при поиске подтверждений. */
export const ANALYSIS_CYCLES = 6;

export interface TempPoint {
  day: EpochDay;
  tempCenti: TempCenti;
}

export interface BbtConfirmation {
  /** День третьего дня подтверждения (первый день подтверждённого подъёма). */
  day: EpochDay;
  /** Линия покровов, которую превысили (°C ×100). */
  coverlineCenti: TempCenti;
  /** Минимальная температура трёх дней подтверждения (°C ×100). */
  minOfThreeCenti: TempCenti;
  /** Сдвиг minOfThree − coverline (°C ×100), всегда ≥ 20. */
  shiftCenti: number;
}

export interface BbtAnalysis {
  confirmations: BbtConfirmation[];
  /** Последняя точка подтверждения или null, если подъём не подтверждён. */
  last: BbtConfirmation | null;
  /** Число дней с температурой в анализируемом окне. */
  points: number;
  /** Минимум и максимум окна (°C ×100) или null при пустом окне. */
  minCenti: TempCenti | null;
  maxCenti: TempCenti | null;
}

export function isValidTempCenti(v: number): v is TempCenti {
  return Number.isInteger(v) && v >= TEMP_MIN_CENTI && v <= TEMP_MAX_CENTI;
}

/** «3650» / 36.5 / «36,50» → сотые градуса или null, если не похоже на температуру. */
export function parseTempCenti(raw: string): TempCenti | null {
  const cleaned = raw.trim().replace(',', '.').replace(/\s+/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  // Значения < 100 трактуем как градусы (36.5), ≥100 — уже сотые (3650).
  const centi = num < 100 ? Math.round(num * 100) : Math.round(num);
  return isValidTempCenti(centi) ? (centi as TempCenti) : null;
}

/** 3650 → «36,50». */
export function formatTempCenti(centi: number): string {
  const sign = centi < 0 ? '-' : '';
  const abs = Math.abs(Math.round(centi));
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

function byDay(points: readonly TempPoint[]): Map<EpochDay, TempCenti> {
  const m = new Map<EpochDay, TempCenti>();
  for (const p of points) {
    if (isValidTempCenti(p.tempCenti)) m.set(p.day, p.tempCenti);
  }
  return m;
}

/**
 * Линия покровов для кандидата на третий день подтверждения:
 * максимум температуры за шесть календарных дней, предшествующих
 * ПЕРВОМУ дню подъёма (подъём = день d, d+1, d+2). Нужны все шесть
 * дней: без полного окна линию не строим — честнее «нет данных»,
 * чем заниженная линия.
 */
export function coverlineBefore(
  temps: Map<EpochDay, TempCenti>,
  firstRiseDay: EpochDay,
): TempCenti | null {
  let max: number | null = null;
  for (let back = COVERLINE_LOOKBACK; back >= 1; back--) {
    const t = temps.get(addDays(firstRiseDay, -back));
    if (t === undefined) return null;
    max = max === null ? t : Math.max(max, t);
  }
  return max as TempCenti | null;
}

/**
 * Найти подтверждения подъёма БТТ в окне. Подтверждение — три
 * календарных дня подряд с температурой строго выше линии покровов
 * и сдвигом минимума трёх дней не менее чем на 0.20 °C над линией.
 * Пропуски измерений ломают цепочку: правило честно требует три
 * ПОДРЯД идущих дня.
 */
export function analyzeBbt(points: readonly TempPoint[]): BbtAnalysis {
  const temps = byDay(points);
  const days = [...temps.keys()].sort((a, b) => a - b);
  const confirmations: BbtConfirmation[] = [];

  for (const first of days) {
    const d2 = addDays(first, 1);
    const d3 = addDays(first, 2);
    const t1 = temps.get(first);
    const t2 = temps.get(d2);
    const t3 = temps.get(d3);
    if (t1 === undefined || t2 === undefined || t3 === undefined) continue;
    const cover = coverlineBefore(temps, first);
    if (cover === null) continue;
    if (t1 <= cover || t2 <= cover || t3 <= cover) continue;
    const minOfThree = Math.min(t1, t2, t3);
    const shift = minOfThree - cover;
    if (shift < SHIFT_MIN_CENTI) continue;
    confirmations.push({
      day: d3,
      coverlineCenti: cover,
      minOfThreeCenti: minOfThree as TempCenti,
      shiftCenti: shift,
    });
  }

  const values = days.map((d) => temps.get(d) as TempCenti);
  return {
    confirmations,
    last: confirmations.length ? confirmations[confirmations.length - 1] : null,
    points: days.length,
    minCenti: values.length ? (Math.min(...values) as TempCenti) : null,
    maxCenti: values.length ? (Math.max(...values) as TempCenti) : null,
  };
}

/** Точки БТТ за последние N циклов (циклы заданы началами, по возрастанию). */
export function windowSinceCycle(
  points: readonly TempPoint[],
  starts: readonly EpochDay[],
  cycles: number = ANALYSIS_CYCLES,
): TempPoint[] {
  if (starts.length === 0) return [...points];
  const idx = Math.max(0, starts.length - cycles);
  const from = starts[idx];
  return points.filter((p) => p.day >= from);
}
