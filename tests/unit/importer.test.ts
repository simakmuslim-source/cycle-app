import { describe, expect, test } from 'vitest';
import * as fc from 'fast-check';
import { parseImport, buildOwnExport, parseDateFlexible } from '../../src/core/importer';
import type { Payload } from '../../src/db/types';
import { addDays, toEpochDay, toISO } from '../../src/core/time';

describe('importer: даты', () => {
  test('ISO, DD.MM.YYYY, YYYY/MM/DD и unix-секунды', () => {
    expect(toISO(parseDateFlexible('2027-03-05')!)).toBe('2027-03-05');
    expect(toISO(parseDateFlexible('2027-03-05T22:10:00Z')!)).toBe('2027-03-05');
    expect(toISO(parseDateFlexible('05.03.2027')!)).toBe('2027-03-05');
    expect(toISO(parseDateFlexible('2027/3/5')!)).toBe('2027-03-05');
    expect(toISO(parseDateFlexible(1804003200)!)).toBe('2027-03-02');
    expect(parseDateFlexible('мусор')).toBeNull();
    expect(parseDateFlexible('2027-13-01')).toBeNull();
    expect(parseDateFlexible(null)).toBeNull();
  });
});

describe('importer: собственный формат', () => {
  test('round-trip: экспорт → импорт без потерь периодов и дней', () => {
    const periods: Payload[] = [
      { t: 'period', v: 1, start: '2027-01-05', end: '2027-01-09' },
      { t: 'period', v: 1, start: '2027-02-02', end: null },
    ];
    const days: Payload[] = [
      { t: 'day', v: 1, date: '2027-01-06', symptoms: ['Боль'], flow: 2, note: 'тест' },
    ];
    const text = buildOwnExport(periods, days);
    const result = parseImport(text);
    expect(result.detected).toBe('own');
    expect(result.cycles).toBe(2);
    expect(result.skipped).toBe(0);
    expect(result.payloads).toContainEqual(periods[0]);
    expect(result.payloads).toContainEqual(periods[1]);
    expect(result.payloads).toContainEqual(days[0]);
  });
});

describe('importer: Clue-подобный JSON', () => {
  test('периоды собираются из подряд идущих дней кровотечения', () => {
    const clue = JSON.stringify([
      { date: '2027-01-05', type: 'period', value: { flow: 'medium' } },
      { date: '2027-01-06', type: 'period', value: { flow: 'heavy' } },
      { date: '2027-01-07', type: 'period', value: { flow: 'light' } },
      { date: '2027-02-02', type: 'period', value: { flow: 'medium' } },
      { date: '2027-02-03', type: 'period', value: { flow: 'none' } },
      { date: '2027-01-06', type: 'symptom', value: { name: 'Боль' } },
      { date: '2027-01-08', type: 'temperature', value: { celsius: 36.6 } },
      { date: 'битая дата', type: 'period', value: { flow: 'medium' } },
    ]);
    const result = parseImport(clue);
    expect(result.detected).toBe('clue-like');
    expect(result.cycles).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-01-05', end: '2027-01-07' });
    expect(result.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-02-02', end: '2027-02-02' });
    expect(result.payloads).toContainEqual(
      expect.objectContaining({ t: 'day', date: '2027-01-06', symptoms: ['Боль'] }),
    );
  });
});

describe('importer: Flo-подобный JSON', () => {
  test('startDate + duration и start + endDate', () => {
    const flo = JSON.stringify([
      { startDate: '2027-01-05', duration: 5, note: 'первый' },
      { start: '2027-02-02T00:00:00.000Z', endDate: '2027-02-06' },
      { startDate: 'не дата', duration: 5 },
    ]);
    const result = parseImport(flo);
    expect(result.detected).toBe('flo-like');
    expect(result.cycles).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-01-05', end: '2027-01-09' });
    expect(result.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-02-02', end: '2027-02-06' });
    expect(result.payloads).toContainEqual(
      expect.objectContaining({ t: 'day', date: '2027-01-05', note: 'первый' }),
    );
  });

  test('объект с ключом periods тоже распознаётся', () => {
    const data = JSON.stringify({ periods: [{ startDate: '2027-03-01', length: 4 }] });
    const result = parseImport(data);
    expect(result.detected).toBe('flo-like');
    expect(result.cycles).toBe(1);
  });
});

describe('importer: CSV', () => {
  test('запятые и точки с запятой, длительность и конец', () => {
    const csv = [
      'start,duration,note',
      '2027-01-05,5,"первый, с запятой"',
      '02.02.2027,,',
      'мусор,3,',
    ].join('\n');
    const result = parseImport(csv);
    expect(result.detected).toBe('csv');
    expect(result.cycles).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-01-05', end: '2027-01-09' });
    expect(result.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-02-02', end: null });

    const semi = ['Дата;Длительность', '2027-03-01;4'].join('\n');
    const r2 = parseImport(semi);
    expect(r2.cycles).toBe(1);
    expect(r2.payloads).toContainEqual({ t: 'period', v: 1, start: '2027-03-01', end: '2027-03-04' });
  });

  test('CSV без колонки даты — честный пропуск всех строк', () => {
    const result = parseImport('foo,bar\n1,2\n3,4');
    expect(result.detected).toBe('csv');
    expect(result.cycles).toBe(0);
    expect(result.skipped).toBe(2);
  });
});

describe('importer: мусор и свойства', () => {
  test('повреждённый JSON и пустой текст не бросают исключений', () => {
    expect(parseImport('{битый json').detected).toBe('unknown');
    expect(parseImport('').detected).toBe('unknown');
    expect(parseImport('просто текст без разделителей').detected).toBe('unknown');
    expect(parseImport('{}').payloads).toEqual([]);
  });

  test('property: случайные даты периодов сохраняются в собственном формате', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(fc.integer({ min: 0, max: 20000 }), fc.integer({ min: 1, max: 10 })),
          { minLength: 1, maxLength: 12 },
        ),
        (items) => {
          const base = toEpochDay('2020-01-01');
          const periods: Payload[] = items.map(([off, len]) => {
            const start = addDays(base, off);
            return {
              t: 'period',
              v: 1,
              start: toISO(start) as '2020-01-01',
              end: toISO(addDays(start, len - 1)) as '2020-01-01',
            } satisfies Payload;
          });
          const result = parseImport(buildOwnExport(periods, []));
          // Дублирующиеся начала схлопываются — циклов не больше исходных.
          expect(result.cycles).toBeLessThanOrEqual(periods.length);
          expect(result.skipped).toBe(0);
          for (const p of result.payloads) {
            if (p.t === 'period') {
              expect(periods.some((o) => o.t === 'period' && o.start === p.start)).toBe(true);
            }
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});
