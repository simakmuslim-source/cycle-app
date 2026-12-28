import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { predict } from '../../src/core/cycle/predict';
import { addDays, toEpochDay, type EpochDay } from '../../src/core/time';

const t = (iso: string): EpochDay => toEpochDay(iso);

describe('core/cycle/predict', () => {
  test('пустая история → cold, без выдуманных дат', () => {
    const f = predict({ starts: [], today: t('2027-01-05') });
    expect(f.status).toBe('cold');
    expect(f.nextStart).toBeUndefined();
  });

  test('КОК → прогноз отключён', () =>
    expect(
      predict({ starts: [t('2026-12-01')], today: t('2027-01-05'), mode: 'coc' }).status,
    ).toBe('no-forecast'));

  test('послеродовой режим → прогноз отключён', () =>
    expect(
      predict({
        starts: [t('2026-12-01')],
        today: t('2027-01-05'),
        mode: 'postpartum',
      }).status,
    ).toBe('no-forecast'));

  test('выброс 60 дней не ломает медиану', () => {
    const starts = [
      '2026-06-01',
      '2026-06-29',
      '2026-07-27',
      '2026-09-25',
      '2026-10-23',
      '2026-11-20',
    ].map(t);
    const f = predict({ starts, today: t('2026-12-01') });
    expect(f.explain.center).toBe(28);
  });

  test('регулярный цикл → статус ok, интервал содержит точку', () => {
    const starts = ['2026-09-03', '2026-10-01', '2026-10-29', '2026-11-26'].map(t);
    const f = predict({ starts, today: t('2026-12-10') });
    expect(f.status).toBe('ok');
    expect(f.nextStart).toBe(t('2026-12-24'));
    expect(f.from! <= f.nextStart!).toBe(true);
    expect(f.to! >= f.nextStart!).toBe(true);
    expect(f.to! - f.from!).toBeGreaterThanOrEqual(4);
  });

  test('интервал всегда содержит точку и не уже ±2 дней (property)', () =>
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 20, max: 40 }), { minLength: 3, maxLength: 12 }),
        (arr) => {
          let day = t('2025-01-01');
          const starts: EpochDay[] = [day];
          for (const l of arr) {
            day = addDays(day, l);
            starts.push(day);
          }
          const f = predict({ starts, today: day });
          expect(f.from!).toBeLessThanOrEqual(f.nextStart!);
          expect(f.nextStart!).toBeLessThanOrEqual(f.to!);
          expect(f.to! - f.from!).toBeGreaterThanOrEqual(4);
        },
      ),
    ));

  test('пропущенный цикл (60 дней) не отравляет медиану', () => {
    const starts = ['2026-01-01', '2026-01-29', '2026-03-29', '2026-04-26'].map(t);
    const f = predict({ starts, today: t('2026-05-01') });
    // длины: 28, 59 (пропуск), 28 → медиана 28
    expect(f.explain.center).toBe(28);
  });

  test('задержка считается от конца интервала', () => {
    const starts = ['2026-10-01', '2026-10-29', '2026-11-26'].map(t);
    const f = predict({ starts, today: t('2027-01-15') });
    expect(f.status).toBe('delayed');
    expect(f.delayDays).toBeGreaterThan(0);
  });
});
