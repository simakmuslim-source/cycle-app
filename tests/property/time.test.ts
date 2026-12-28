import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  toEpochDay,
  toISO,
  addDays,
  diffDays,
  weekdayMon0,
  type EpochDay,
} from '../../src/core/time';

describe('core/time', () => {
  test('ISO ↔ EpochDay — тождество', () =>
    fc.assert(
      fc.property(
        fc.date({ min: new Date('1990-01-01'), max: new Date('2100-12-31') }),
        (d) => {
          const iso = d.toISOString().slice(0, 10);
          expect(toISO(toEpochDay(iso))).toBe(iso);
        },
      ),
    ));

  test('арифметика дней обратима и без DST-дрейфа', () =>
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 60000 }),
        fc.integer({ min: -800, max: 800 }),
        (d, n) => {
          const day = d as EpochDay;
          expect(diffDays(addDays(day, n), day)).toBe(n);
        },
      ),
    ));

  test('день недели в диапазоне 0..6', () =>
    fc.assert(
      fc.property(fc.integer({ min: -20000, max: 60000 }), (d) => {
        const w = weekdayMon0(d as EpochDay);
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThan(7);
      }),
    ));

  test('високосный год: 28 февраля + 1 = 29 февраля', () => {
    expect(toISO(addDays(toEpochDay('2028-02-28'), 1))).toBe('2028-02-29');
    expect(toISO(addDays(toEpochDay('2028-02-29'), 1))).toBe('2028-03-01');
  });

  test('граница года', () => {
    expect(toISO(addDays(toEpochDay('2026-12-31'), 1))).toBe('2027-01-01');
  });
});
