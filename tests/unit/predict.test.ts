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

  test('дубликат последнего начала не меняет прогноз (идемпотентность)', () => {
    const starts = ['2026-10-01', '2026-10-29', '2026-11-26'].map(t);
    const a = predict({ starts, today: t('2026-12-10') });
    const b = predict({ starts: [...starts, starts[starts.length - 1]], today: t('2026-12-10') });
    expect(b.nextStart).toBe(a.nextStart);
    expect(b.from).toBe(a.from);
    expect(b.to).toBe(a.to);
    expect(b.explain).toEqual(a.explain);
  });

  test('perimenopause: шире окно и интервал, статус не no-forecast', () => {
    // 10 циклов с умеренным разбросом длин.
    const lens = [28, 30, 26, 32, 27, 31, 29, 33, 28, 30];
    let day = t('2026-01-01');
    const starts: EpochDay[] = [day];
    for (const l of lens) {
      day = addDays(day, l);
      starts.push(day);
    }
    const natural = predict({ starts, today: day, mode: 'natural' });
    const peri = predict({ starts, today: day, mode: 'perimenopause' });
    expect(peri.status).not.toBe('no-forecast');
    expect(peri.algo).toBe('cycle-1.1.0');
    // Окно natural — 6 длин, perimenopause — 10: n в explain больше.
    expect(peri.explain.n).toBeGreaterThan(natural.explain.n);
    // K у perimenopause выше (1.8 против 1.4): интервал не уже.
    expect(peri.explain.halfWidth).toBeGreaterThanOrEqual(natural.explain.halfWidth);
    expect(peri.from!).toBeLessThanOrEqual(peri.nextStart!);
    expect(peri.nextStart!).toBeLessThanOrEqual(peri.to!);
  });

  test('perimenopause: порог нерегулярности выше (SD 8 — ещё ok, не irregular)', () => {
    // Длины с SD около 8: в natural это irregular, в perimenopause — нет.
    const lens = [20, 36, 22, 34, 21, 35];
    let day = t('2026-01-01');
    const starts: EpochDay[] = [day];
    for (const l of lens) {
      day = addDays(day, l);
      starts.push(day);
    }
    const natural = predict({ starts, today: day, mode: 'natural' });
    const peri = predict({ starts, today: day, mode: 'perimenopause' });
    expect(natural.status).toBe('irregular');
    expect(peri.status).not.toBe('irregular');
  });

  test('инварианты: delayed ⇔ today>to; cold при n<3 не бывает ok (property)', () =>
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 20, max: 40 }), { minLength: 1, maxLength: 10 }),
        fc.integer({ min: -5, max: 60 }),
        (arr, extra) => {
          let day = t('2025-01-01');
          const starts: EpochDay[] = [day];
          for (const l of arr) {
            day = addDays(day, l);
            starts.push(day);
          }
          const today = addDays(day, extra);
          const f = predict({ starts, today });
          if (f.to !== undefined) {
            expect(f.status === 'delayed').toBe(today > f.to);
          }
          if (f.explain.n < 3 && f.status !== 'delayed') {
            expect(f.status).toBe('cold');
          }
          if (f.nextStart !== undefined && f.from !== undefined && f.to !== undefined) {
            expect(f.from).toBeLessThanOrEqual(f.nextStart);
            expect(f.nextStart).toBeLessThanOrEqual(f.to);
          }
        },
      ),
    ));
});
