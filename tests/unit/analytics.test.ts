import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { analyze, describeCorrelation, wilsonLowerBound } from '../../src/core/analytics';
import { buildDoctorPdf } from '../../src/core/pdf';
import { toEpochDay, addDays, type EpochDay } from '../../src/core/time';
import type { Payload } from '../../src/core/types';

const d = (iso: string): EpochDay => toEpochDay(iso);

function periodsFrom(starts: string[], len = 5) {
  return starts.map((s) => {
    const start = d(s);
    return { start, end: addDays(start, len - 1) };
  });
}

describe('analytics', () => {
  test('пустая история: enough=false, без падений', () => {
    const a = analyze([], [], d('2027-03-01'));
    expect(a.enough).toBe(false);
    expect(a.cyclesTotal).toBe(0);
    expect(a.insights).toEqual([]);
  });

  test('медиана, разброс и наблюдения при достаточной поддержке', () => {
    // 6 циклов по 28 дней, затем один длинный 45 — медиана 28, sigma заметная.
    const starts = ['2026-09-01', '2026-09-29', '2026-10-27', '2026-11-24', '2026-12-22', '2027-01-19'];
    const periods = periodsFrom(starts);
    const a = analyze(periods, [], d('2027-02-16'));
    expect(a.enough).toBe(true);
    expect(a.cyclesTotal).toBe(6);
    expect(a.medianLength).toBe(28);
    expect(a.avgPeriodDays).toBe(5);
    expect(a.recent).toHaveLength(6);
  });

  test('симптомы считаются только внутри окна последних циклов', () => {
    const starts = ['2027-01-05', '2027-02-02', '2027-03-02'];
    const periods = periodsFrom(starts);
    const days: Array<Extract<Payload, { t: 'day' }>> = [
      { t: 'day', v: 1, date: '2026-12-01', symptoms: ['Старый симптом'] },
      { t: 'day', v: 1, date: '2027-01-06', symptoms: ['Боль'] },
      { t: 'day', v: 1, date: '2027-02-03', symptoms: ['Боль'] },
      { t: 'day', v: 1, date: '2027-03-03', symptoms: ['Сон'] },
    ];
    const a = analyze(periods, days, d('2027-03-10'));
    expect(a.topSymptoms.map((s) => s.name)).not.toContain('Старый симптом');
    expect(a.topSymptoms[0].name).toBe('Боль');
    expect(a.topSymptoms[0].days).toBe(2);
  });

  test('окно ограничено 12 циклами', () => {
    const starts: string[] = [];
    let cur = d('2025-01-01');
    for (let i = 0; i < 15; i++) {
      starts.push(new Date(cur * 86_400_000).toISOString().slice(0, 10));
      cur = addDays(cur, 28);
    }
    const a = analyze(periodsFrom(starts), [], addDays(cur, 5));
    expect(a.cyclesTotal).toBe(15);
    expect(a.recent).toHaveLength(12);
    expect(a.recent[0].index).toBe(4);
  });
});

describe('pdf', () => {
  test('генерирует валидный по структуре PDF с кириллицей и подмножеством шрифта', async () => {
    const regular = readFileSync('src/assets/fonts/NotoSans-Regular.ttf');
    const bold = readFileSync('src/assets/fonts/NotoSans-Bold.ttf');
    const periods = periodsFrom(['2027-01-05', '2027-02-02', '2027-03-02']);
    const a = analyze(periods, [], d('2027-03-10'));
    const blob = buildDoctorPdf(
      a,
      {
        title: 'PDF врачу',
        generated: 'Сформировано: 2027-03-10',
        summary: 'Сводка за 12 циклов',
        tableHeader: 'Последние циклы',
        symptoms: 'Частые симптомы',
        insights: 'Наблюдения',
        disclaimer: 'Справочная сводка, не диагноз.',
        noData: 'Мало данных',
        cycleWord: 'Циклов всего',
        dayWord: 'дней',
      },
      {
        regular: regular.buffer.slice(regular.byteOffset, regular.byteOffset + regular.byteLength),
        bold: bold.buffer.slice(bold.byteOffset, bold.byteOffset + bold.byteLength),
      },
    );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const head = new TextDecoder().decode(bytes.slice(0, 8));
    expect(head.startsWith('%PDF-')).toBe(true);
    const tail = new TextDecoder().decode(bytes.slice(-32));
    expect(tail).toContain('%%EOF');
    // Подмножество шрифта встроено, но файл заметно меньше исходных двух TTF.
    expect(bytes.length).toBeLessThan(400_000);
    // xref присутствует в хвосте файла.
    const tailText = new TextDecoder().decode(bytes.slice(-400));
    expect(tailText).toContain('xref');
    expect(tailText).toContain('trailer');
  });
});

describe('analytics: корреляции симптомов', () => {
  test('симптом за 2 дня до начала в ≥60% циклов даёт наблюдение', () => {
    const periods = [
      { start: toEpochDay('2027-01-01'), end: toEpochDay('2027-01-05') },
      { start: toEpochDay('2027-01-29'), end: toEpochDay('2027-02-02') },
      { start: toEpochDay('2027-02-26'), end: toEpochDay('2027-03-02') },
      { start: toEpochDay('2027-03-26'), end: toEpochDay('2027-03-30') },
    ];
    const days = [
      { t: 'day' as const, v: 1 as const, date: '2026-12-30' as const, symptoms: ['Головная боль'] },
      { t: 'day' as const, v: 1 as const, date: '2027-01-27' as const, symptoms: ['Головная боль'] },
      { t: 'day' as const, v: 1 as const, date: '2027-02-24' as const, symptoms: ['Головная боль'] },
      { t: 'day' as const, v: 1 as const, date: '2027-03-24' as const, symptoms: ['Головная боль'] },
    ];
    const a = analyze(periods, days, toEpochDay('2027-04-01'));
    const corr = a.correlations.find((c) => c.symptom === 'Головная боль' && c.offset === -2);
    expect(corr).toBeTruthy();
    expect(a.insights.some((i) => i.kind === 'symptomCorrelation')).toBe(true);
  });

  test('знаменатель — все циклы с записями, а не только циклы с симптомом', () => {
    // 5 циклов, записи есть во всех пяти, симптом «Редкий» — только в трёх
    // на смещении +2 (3/5 = 60% — проходит), а «Частый-но-не-всегда» в трёх
    // из пяти при пустых днях в остальных не должен считаться по 3/3=100%:
    // здесь второй симптом на +4 есть в 3 циклах из 5 с записями — ровно 60%.
    // Регрессия старой семантики: знаменатель по циклам с самим симптомом
    // дал бы 100% даже при 3 попаданиях из 10 циклов с записями.
    const periods = [
      { start: toEpochDay('2027-01-01'), end: toEpochDay('2027-01-05') },
      { start: toEpochDay('2027-01-29'), end: toEpochDay('2027-02-02') },
      { start: toEpochDay('2027-02-26'), end: toEpochDay('2027-03-02') },
      { start: toEpochDay('2027-03-26'), end: toEpochDay('2027-03-30') },
      { start: toEpochDay('2027-04-23'), end: toEpochDay('2027-04-27') },
    ];
    const days = [
      // цикл 1: симптом на +2, пустая запись (другой симптом) на +10
      { t: 'day' as const, v: 1 as const, date: '2027-01-03' as const, symptoms: ['Редкий'] },
      { t: 'day' as const, v: 1 as const, date: '2027-01-11' as const, symptoms: ['Другое'] },
      // цикл 2
      { t: 'day' as const, v: 1 as const, date: '2027-01-31' as const, symptoms: ['Редкий'] },
      { t: 'day' as const, v: 1 as const, date: '2027-02-08' as const, symptoms: ['Другое'] },
      // цикл 3
      { t: 'day' as const, v: 1 as const, date: '2027-02-28' as const, symptoms: ['Редкий'] },
      { t: 'day' as const, v: 1 as const, date: '2027-03-08' as const, symptoms: ['Другое'] },
      // цикл 4: только пустая запись — симптома нет, но цикл в знаменателе
      { t: 'day' as const, v: 1 as const, date: '2027-04-05' as const, symptoms: ['Другое'] },
      // цикл 5: только пустая запись
      { t: 'day' as const, v: 1 as const, date: '2027-05-03' as const, symptoms: ['Другое'] },
    ];
    const a = analyze(periods, days, toEpochDay('2027-05-10'));
    const corr = a.correlations.find((c) => c.symptom === 'Редкий' && c.offset === 2);
    // 3/5 = 60% → проходит, cycles = 5 (все циклы с записями), не 3.
    expect(corr).toBeTruthy();
    expect(corr?.cycles).toBe(5);
    expect(corr?.share).toBe(0.6);
  });

  test('симптом в 3 из 6 циклов с записями (50%) наблюдение не даёт', () => {
    const starts = ['2027-01-01', '2027-01-29', '2027-02-26', '2027-03-26', '2027-04-23', '2027-05-21'];
    const periods = starts.map((s) => ({ start: toEpochDay(s), end: addDays(toEpochDay(s), 4) }));
    const days: Array<Extract<Payload, { t: 'day' }>> = [];
    // Во всех 6 циклах есть запись на +10 (цикл в знаменателе),
    // симптом «Половина» на +2 — только в первых трёх циклах.
    for (let i = 0; i < 6; i++) {
      days.push({ t: 'day', v: 1, date: new Date(addDays(periods[i].start, 10) * 86_400_000).toISOString().slice(0, 10) as '2027-01-01', symptoms: ['Другое'] });
      if (i < 3) {
        days.push({ t: 'day', v: 1, date: new Date(addDays(periods[i].start, 2) * 86_400_000).toISOString().slice(0, 10) as '2027-01-01', symptoms: ['Половина'] });
      }
    }
    const a = analyze(periods, days, toEpochDay('2027-06-01'));
    expect(a.correlations.some((c) => c.symptom === 'Половина')).toBe(false);
  });

  test('запись за 2 дня до начала не считается дважды в соседних циклах', () => {
    const periods = [
      { start: toEpochDay('2027-01-01'), end: toEpochDay('2027-01-05') },
      { start: toEpochDay('2027-01-29'), end: toEpochDay('2027-02-02') },
      { start: toEpochDay('2027-02-26'), end: toEpochDay('2027-03-02') },
      { start: toEpochDay('2027-03-26'), end: toEpochDay('2027-03-30') },
    ];
    // Головная боль только за 2 дня до ПЕРВОГО цикла: одного попадания мало.
    const days = [
      { t: 'day' as const, v: 1 as const, date: '2026-12-30' as const, symptoms: ['Головная боль'] },
    ];
    const a = analyze(periods, days, toEpochDay('2027-04-01'));
    expect(a.correlations.some((c) => c.symptom === 'Головная боль')).toBe(false);
  });

  test('последний открытый цикл учитывается со смещением +5', () => {
    const periods = [
      { start: toEpochDay('2027-01-01'), end: toEpochDay('2027-01-05') },
      { start: toEpochDay('2027-01-29'), end: toEpochDay('2027-02-02') },
      { start: toEpochDay('2027-02-26'), end: toEpochDay('2027-03-02') },
      { start: toEpochDay('2027-03-26'), end: toEpochDay('2027-03-30') },
    ];
    const days = [
      { t: 'day' as const, v: 1 as const, date: '2027-01-06' as const, symptoms: ['Сон'] },
      { t: 'day' as const, v: 1 as const, date: '2027-02-03' as const, symptoms: ['Сон'] },
      { t: 'day' as const, v: 1 as const, date: '2027-03-03' as const, symptoms: ['Сон'] },
      { t: 'day' as const, v: 1 as const, date: '2027-03-31' as const, symptoms: ['Сон'] },
    ];
    const a = analyze(periods, days, toEpochDay('2027-04-01'));
    const corr = a.correlations.find((c) => c.symptom === 'Сон' && c.offset === 5);
    expect(corr).toBeTruthy();
    expect(corr?.cycles).toBe(4);
  });

  test('редкий симптом наблюдение не даёт', () => {
    const periods = [
      { start: toEpochDay('2027-01-01'), end: toEpochDay('2027-01-05') },
      { start: toEpochDay('2027-01-29'), end: toEpochDay('2027-02-02') },
      { start: toEpochDay('2027-02-26'), end: toEpochDay('2027-03-02') },
    ];
    const days = [
      { t: 'day' as const, v: 1 as const, date: '2027-01-10' as const, symptoms: ['Разовое'] },
    ];
    const a = analyze(periods, days, toEpochDay('2027-03-10'));
    expect(a.insights.some((i) => i.kind === 'symptomCorrelation')).toBe(false);
  });

  // Таблица аудита (патч 4): гейт 3/0.6 не меняется, меняется только подпись.
  test.each([
    // k, n, show, confidence, safePercent
    [3, 5, true, 'low', false],
    [3, 6, false, 'low', true],
    [6, 6, true, 'high', true],
    [12, 20, true, 'medium', true],
    [3, 3, true, 'medium', false],
    [1, 3, false, 'low', false],
  ])('describeCorrelation k=%i n=%i → show=%s conf=%s safe=%s', (k, n, show, confidence, safePercent) => {
    const d = describeCorrelation(k, n);
    expect(d.show).toBe(show);
    expect(d.confidence).toBe(confidence);
    expect(d.safePercent).toBe(safePercent);
    expect(d.k).toBe(k);
    expect(d.n).toBe(n);
  });

  test('wilsonLowerBound: опорные значения таблицы аудита', () => {
    expect(wilsonLowerBound(3, 5)).toBeCloseTo(0.23, 2);
    expect(wilsonLowerBound(6, 6)).toBeCloseTo(0.61, 2);
    expect(wilsonLowerBound(12, 20)).toBeCloseTo(0.39, 2);
    expect(wilsonLowerBound(0, 0)).toBe(0);
    expect(wilsonLowerBound(3, 3)).toBeCloseTo(0.44, 2);
  });

  test('корреляция несёт hits/confidence/safePercent в insight', () => {
    const periods = [
      { start: toEpochDay('2027-01-01'), end: toEpochDay('2027-01-05') },
      { start: toEpochDay('2027-01-29'), end: toEpochDay('2027-02-02') },
      { start: toEpochDay('2027-02-26'), end: toEpochDay('2027-03-02') },
      { start: toEpochDay('2027-03-26'), end: toEpochDay('2027-03-30') },
    ];
    const days = [
      { t: 'day' as const, v: 1 as const, date: '2026-12-30' as const, symptoms: ['Головная боль'] },
      { t: 'day' as const, v: 1 as const, date: '2027-01-27' as const, symptoms: ['Головная боль'] },
      { t: 'day' as const, v: 1 as const, date: '2027-02-24' as const, symptoms: ['Головная боль'] },
      { t: 'day' as const, v: 1 as const, date: '2027-03-24' as const, symptoms: ['Головная боль'] },
    ];
    const a = analyze(periods, days, toEpochDay('2027-04-01'));
    const ins = a.insights.find((i) => i.kind === 'symptomCorrelation');
    expect(ins?.kind).toBe('symptomCorrelation');
    if (ins?.kind === 'symptomCorrelation') {
      expect(ins.hits).toBe(4);
      expect(ins.cycles).toBe(4);
      expect(ins.safePercent).toBe(false); // n=4 < 6: голый процент запрещён
      expect(ins.confidence).toBe('medium'); // Wilson LB(4/4)≈0.51
    }
  });
});
