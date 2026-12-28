import { describe, expect, test } from 'vitest';
import * as fc from 'fast-check';
import { summarizePack, isActiveDay, parseScheme } from '../../src/core/pill';
import { toEpochDay, addDays, toISO, type EpochDay } from '../../src/core/time';

const d = (iso: string): EpochDay => toEpochDay(iso);

describe('pill: ядро таблетницы', () => {
  test('схема 21+7: активные дни и перерыв', () => {
    const start = d('2027-03-01');
    const scheme = parseScheme('21+7')!;
    expect(isActiveDay(start, scheme, addDays(start, 20))).toBe(true); // 21-й день
    expect(isActiveDay(start, scheme, addDays(start, 21))).toBe(false); // перерыв
    expect(isActiveDay(start, scheme, addDays(start, 28))).toBe(true); // следующая упаковка
  });

  test('пропуск-ловушка: вчера активный день не отмечен', () => {
    const start = d('2027-03-01');
    const summary = summarizePack({
      packStart: start,
      schemeStr: '21+7',
      taken: new Set(['2027-03-01', '2027-03-02']),
      missed: new Set(),
      todayDay: d('2027-03-04'),
    });
    expect(summary).not.toBeNull();
    expect(summary!.missedYesterday).toBe(true); // 03.03 не отмечен
    expect(summary!.takenCount).toBe(2);
    expect(summary!.todayKind).toBe('active');
    expect(summary!.todayIndex).toBe(3);
  });

  test('вчера отмечен принятым — ловушка молчит; перерыв — тоже', () => {
    const start = d('2027-03-01');
    const ok = summarizePack({
      packStart: start,
      schemeStr: '21+7',
      taken: new Set(['2027-03-01', '2027-03-02', '2027-03-03']),
      missed: new Set(),
      todayDay: d('2027-03-04'),
    });
    expect(ok!.missedYesterday).toBe(false);

    const breakDay = summarizePack({
      packStart: start,
      schemeStr: '21+7',
      taken: new Set(),
      missed: new Set(),
      todayDay: d('2027-03-23'), // день перерыва (22-й день упаковки)
    });
    expect(breakDay!.todayKind).toBe('break');
    expect(breakDay!.missedYesterday).toBe(false);
  });

  test('битая схема возвращает null', () => {
    expect(parseScheme('мусор')).toBeNull();
    expect(parseScheme('99+99')).toBeNull();
    expect(
      summarizePack({
        packStart: d('2027-03-01'),
        schemeStr: 'мусор',
        taken: new Set(),
        missed: new Set(),
        todayDay: d('2027-03-02'),
      }),
    ).toBeNull();
  });

  test('property: счётчики не превышают активных дней упаковки', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 60 }), (offset) => {
        const start = d('2027-01-01');
        const today = addDays(start, offset);
        const summary = summarizePack({
          packStart: start,
          schemeStr: '24+4',
          taken: new Set([toISO(start)]),
          missed: new Set(),
          todayDay: today,
        });
        expect(summary).not.toBeNull();
        expect(summary!.takenCount).toBeLessThanOrEqual(24);
        expect(summary!.takenCount + summary!.missedCount).toBeLessThanOrEqual(24);
        expect(typeof summary!.missedYesterday).toBe('boolean');
      }),
      { numRuns: 40 },
    );
  });
});
