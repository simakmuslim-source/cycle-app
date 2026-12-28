import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  analyzeBbt,
  coverlineBefore,
  formatTempCenti,
  isValidTempCenti,
  parseTempCenti,
  windowSinceCycle,
  type TempCenti,
  type TempPoint,
} from '../../src/core/bbt';
import { toEpochDay, addDays, type EpochDay } from '../../src/core/time';

const d = (iso: string): EpochDay => toEpochDay(iso);
const tc = (v: number): TempCenti => v as TempCenti;
const pt = (iso: string, v: number): TempPoint => ({ day: d(iso), tempCenti: tc(v) });

/** Шесть спокойных дней 36.40, затем подъём 36.70 три дня подряд. */
function classicShift(): TempPoint[] {
  const base = d('2027-01-01');
  const pts: TempPoint[] = [];
  for (let i = 0; i < 6; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3640) });
  for (let i = 6; i < 9; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3670) });
  return pts;
}

describe('core/bbt: парсинг и формат', () => {
  test('36,50 / 36.5 / 3650 → 3650', () => {
    expect(parseTempCenti('36,50')).toBe(3650);
    expect(parseTempCenti('36.5')).toBe(3650);
    expect(parseTempCenti('3650')).toBe(3650);
    expect(parseTempCenti(' 36,05 ')).toBe(3605);
  });

  test('мусор и вне диапазона → null', () => {
    expect(parseTempCenti('')).toBeNull();
    expect(parseTempCenti('abc')).toBeNull();
    expect(parseTempCenti('30')).toBeNull(); // 30.00 °C — ниже минимума
    expect(parseTempCenti('45')).toBeNull();
    expect(parseTempCenti('36,5,0')).toBeNull();
  });

  test('формат обратен парсингу', () => {
    expect(formatTempCenti(3650)).toBe('36,50');
    expect(formatTempCenti(3605)).toBe('36,05');
    expect(formatTempCenti(3400)).toBe('34,00');
  });

  test('валидность: только целые в диапазоне (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 3000, max: 4500 }), (v) => {
        expect(isValidTempCenti(v)).toBe(v >= 3400 && v <= 4200);
      }),
    );
  });
});

describe('core/bbt: линия покровов и правило трёх дней', () => {
  test('классический сдвиг подтверждается на третий день', () => {
    const a = analyzeBbt(classicShift());
    expect(a.last).not.toBeNull();
    expect(a.last!.coverlineCenti).toBe(3640);
    expect(a.last!.shiftCenti).toBe(30);
    // Третий день подъёма: 2027-01-09.
    expect(a.last!.day).toBe(d('2027-01-09'));
    expect(a.points).toBe(9);
    expect(a.minCenti).toBe(3640);
    expect(a.maxCenti).toBe(3670);
  });

  test('сдвиг ровно 0.20 °C подтверждается, 0.19 — нет', () => {
    const base = d('2027-01-01');
    const mk = (rise: number): TempPoint[] => {
      const pts: TempPoint[] = [];
      for (let i = 0; i < 6; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3640) });
      for (let i = 6; i < 9; i++) pts.push({ day: addDays(base, i), tempCenti: tc(rise) });
      return pts;
    };
    expect(analyzeBbt(mk(3660)).last).not.toBeNull();
    expect(analyzeBbt(mk(3659)).last).toBeNull();
  });

  test('два дня выше линии — не подтверждение', () => {
    const base = d('2027-01-01');
    const pts: TempPoint[] = [];
    for (let i = 0; i < 6; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3640) });
    for (let i = 6; i < 8; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3680) });
    expect(analyzeBbt(pts).last).toBeNull();
  });

  test('пропуск измерения ломает цепочку из трёх дней', () => {
    const pts = classicShift().filter((p) => p.day !== d('2027-01-08'));
    expect(analyzeBbt(pts).last).toBeNull();
  });

  test('без шести предшествующих дней линия не строится', () => {
    const base = d('2027-01-01');
    const pts: TempPoint[] = [];
    for (let i = 0; i < 3; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3640) });
    for (let i = 3; i < 6; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3680) });
    const temps = new Map(pts.map((p) => [p.day, p.tempCenti]));
    expect(coverlineBefore(temps, addDays(base, 3))).toBeNull();
    expect(analyzeBbt(pts).last).toBeNull();
  });

  test('день подъёма, равный линии, не считается выше', () => {
    const base = d('2027-01-01');
    const pts: TempPoint[] = [];
    for (let i = 0; i < 6; i++) pts.push({ day: addDays(base, i), tempCenti: tc(3640) });
    pts.push({ day: addDays(base, 6), tempCenti: tc(3640) });
    pts.push({ day: addDays(base, 7), tempCenti: tc(3680) });
    pts.push({ day: addDays(base, 8), tempCenti: tc(3680) });
    expect(analyzeBbt(pts).last).toBeNull();
  });

  test('пустое окно → нет подтверждений и нет min/max', () => {
    const a = analyzeBbt([]);
    expect(a.last).toBeNull();
    expect(a.confirmations).toEqual([]);
    expect(a.minCenti).toBeNull();
    expect(a.maxCenti).toBeNull();
  });

  test('невалидные точки игнорируются, дубли схлопываются', () => {
    const pts = [...classicShift(), pt('2027-01-05', 9999), pt('2027-01-05', 3640)];
    const a = analyzeBbt(pts);
    expect(a.last).not.toBeNull();
    expect(a.points).toBe(9);
  });

  test('инвариант: каждое подтверждение имеет сдвиг ≥20 и день = третий день (property)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            offset: fc.integer({ min: 0, max: 40 }),
            temp: fc.integer({ min: 3600, max: 3750 }),
          }),
          { maxLength: 30 },
        ),
        (rows) => {
          const base = d('2027-01-01');
          const pts: TempPoint[] = rows.map((r) => ({
            day: addDays(base, r.offset),
            tempCenti: tc(r.temp),
          }));
          const a = analyzeBbt(pts);
          for (const c of a.confirmations) {
            expect(c.shiftCenti).toBeGreaterThanOrEqual(20);
            expect(c.minOfThreeCenti - c.coverlineCenti).toBe(c.shiftCenti);
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('core/bbt: окно по циклам', () => {
  test('берёт только последние N циклов', () => {
    const pts = [pt('2027-01-01', 3640), pt('2027-02-01', 3650), pt('2027-03-01', 3660)];
    const starts = [d('2027-01-01'), d('2027-02-01'), d('2027-03-01')];
    const w = windowSinceCycle(pts, starts, 2);
    expect(w.map((p) => p.day)).toEqual([d('2027-02-01'), d('2027-03-01')]);
  });

  test('без начал возвращает все точки', () => {
    const pts = [pt('2027-01-01', 3640)];
    expect(windowSinceCycle(pts, [])).toEqual(pts);
  });
});
