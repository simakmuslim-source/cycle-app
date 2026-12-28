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
    // Пропуски: битая дата + неподдерживаемая температура — честно в отчёте.
    expect(result.skipped).toBe(2);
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

describe('importer: реальные форматы Flo и Clue (аудит референсов)', () => {
  test('Flo: operationalData.cycles с period_start_date/period_end_date', () => {
    const text = JSON.stringify({
      operationalData: {
        cycles: [
          { period_start_date: '2027-01-05', period_end_date: '2027-01-09' },
          { period_start_date: '2027-02-02', period_end_date: '2027-02-06' },
        ],
      },
    });
    const r = parseImport(text);
    expect(r.detected).toBe('flo-like');
    expect(r.cycles).toBe(2);
    const periods = r.payloads.filter((p) => p.t === 'period');
    expect(periods).toHaveLength(2);
  });

  test('Clue: теги pain/feelings/discharge переносятся в симптомы и выделения', () => {
    const text = JSON.stringify([
      { date: '2027-03-01', type: 'period', value: { flow: 'medium' } },
      { date: '2027-03-01', type: 'pain', value: { tag: 'headache' } },
      { date: '2027-03-02', type: 'feelings', value: { tag: 'sad' } },
      { date: '2027-03-03', type: 'discharge', value: { tag: 'sticky' } },
      { date: '2027-03-04', type: 'energy', value: { tag: 'tired' } },
    ]);
    const r = parseImport(text);
    expect(r.detected).toBe('clue-like');
    const days = r.payloads.filter((p) => p.t === 'day');
    const byDate = new Map(days.map((d) => [d.t === 'day' ? d.date : '', d]));
    const d1 = byDate.get('2027-03-01');
    expect(d1 && d1.t === 'day' ? d1.symptoms : []).toContain('Головная боль');
    const d3 = byDate.get('2027-03-03');
    // sticky → flow 1 по таблице clue-to-drip (текстура, не сила кровотечения).
    expect(d3 && d3.t === 'day' ? d3.flow : undefined).toBe(1);
    // period/flow medium привязывается к дню периода.
    expect(d1 && d1.t === 'day' ? d1.flow : undefined).toBe(2);
  });

  test('Clue: неподдерживаемые категории честно считаются пропуском', () => {
    const text = JSON.stringify([
      { date: '2027-03-01', type: 'temperature', value: { celsius: 36.6 } },
      { date: '2027-03-01', type: 'period', value: { flow: 'medium' } },
    ]);
    const r = parseImport(text);
    expect(r.cycles).toBe(1);
    expect(r.skipped).toBeGreaterThanOrEqual(1);
    expect(r.skippedReasons.length).toBeGreaterThan(0);
  });

  test('Clue: неизвестный тег не теряется, а становится симптомом как есть', () => {
    const text = JSON.stringify([
      { date: '2027-03-01', type: 'pain', value: { tag: 'shooting_pain' } },
    ]);
    const r = parseImport(text);
    const days = r.payloads.filter((p) => p.t === 'day');
    expect(days).toHaveLength(1);
    expect(days[0].t === 'day' ? days[0].symptoms : []).toContain('shooting_pain');
  });

  test('Clue: value-массив объектов option переносит все теги дня', () => {
    // Реальная форма measurements.json: value — массив [{option}, ...].
    const text = JSON.stringify([
      { date: '2027-03-01', type: 'pain', value: [{ option: 'headache' }, { option: 'period_cramps' }] },
      { date: '2027-03-02', type: 'discharge', value: [{ option: 'egg_white' }] },
      { date: '2027-03-03', type: 'period', value: [{ option: 'heavy' }] },
      { date: '2027-03-03', type: 'feelings', value: ['sad', 'anxious'] },
    ]);
    const r = parseImport(text);
    expect(r.detected).toBe('clue-like');
    expect(r.cycles).toBe(1);
    const days = r.payloads.filter((p) => p.t === 'day');
    const byDate = new Map(days.map((d) => [d.t === 'day' ? d.date : '', d]));
    const d1 = byDate.get('2027-03-01');
    const s1 = d1 && d1.t === 'day' ? d1.symptoms : [];
    expect(s1).toContain('Головная боль');
    expect(s1).toContain('Боль');
    const d2 = byDate.get('2027-03-02');
    expect(d2 && d2.t === 'day' ? d2.flow : undefined).toBe(2);
    const d3 = byDate.get('2027-03-03');
    // period из массива [{option:'heavy'}] → день кровотечения, flow 3.
    expect(d3 && d3.t === 'day' ? d3.flow : undefined).toBe(3);
    expect(d3 && d3.t === 'day' ? d3.symptoms : []).toContain('Настроение');
    expect(r.skipped).toBe(0);
  });

  test('Clue: value-строка для period и note свободным текстом', () => {
    const text = JSON.stringify([
      { date: '2027-03-01', type: 'period', value: 'medium' },
      { date: '2027-03-01', type: 'note', value: 'заметка дня' },
    ]);
    const r = parseImport(text);
    expect(r.cycles).toBe(1);
    const days = r.payloads.filter((p) => p.t === 'day');
    expect(days).toHaveLength(1);
    expect(days[0].t === 'day' ? days[0].flow : undefined).toBe(2);
    expect(days[0].t === 'day' ? days[0].note : undefined).toBe('заметка дня');
  });
});
