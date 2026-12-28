import { describe, expect, test } from 'vitest';
import * as fc from 'fast-check';
import { buildWidgetData, type WidgetTexts } from '../../src/core/widget';
import type { Forecast } from '../../src/core/cycle/predict';
import type { PackSummary } from '../../src/core/pill';
import { toEpochDay, type EpochDay } from '../../src/core/time';

const d = (iso: string): EpochDay => toEpochDay(iso);
const LEAK = /менстру|месячн|овуляц|пмс|цикл|таблетк/i;

const TEXTS: WidgetTexts = {
  neutralTitle: 'Напоминание',
  neutralBody: 'Загляните в заметки',
  appName: 'Ритм',
  emptyTitle: 'Отметьте начало месячных — покажу прогноз',
  emptyBody: 'Ваш цикл. Только в вашем телефоне.',
  dayTitle: 'День 14',
  pillTodayText: 'Сегодня активный день 5 из 21.',
  pillMissedText: 'Вчера таблетка не отмечена.',
  pillSummaryText: 'Упаковка: принято 4, пропущено 0',
  modeText: 'Прогноз недоступен для текущего режима',
};

function forecast(partial: Partial<Forecast>): Forecast {
  return {
    algo: 'test',
    status: 'ok',
    mode: 'natural',
    seeDoctor: false,
    outsideFigo: false,
    explain: { n: 3, center: 28, sigma: 1, halfWidth: 3 },
    ...partial,
  };
}

function pack(partial: Partial<PackSummary>): PackSummary {
  return {
    scheme: { active: 21, breakDays: 7 },
    todayIndex: 4,
    todayKind: 'active',
    takenCount: 4,
    missedCount: 0,
    pendingCount: 1,
    missedYesterday: false,
    overdueUnmarked: [],
    daysLeftInPack: 23,
    ...partial,
  };
}

const base = {
  forecast: forecast({ from: d('2027-03-10'), to: d('2027-03-16') }),
  cycleDay: 14,
  phaseText: 'Фолликулярная фаза',
  nextStartText: 'Следующее начало: 10–16 марта',
  pill: null,
  texts: TEXTS,
};

describe('widget: приватность', () => {
  test('выключенный виджет даёт пустые строки', () => {
    const out = buildWidgetData({ ...base, settings: { enabled: false, neutral: false } });
    expect(out).toEqual({ title: '', body: '' });
  });

  test('нейтральный режим перекрывает всё и не раскрывает тему', () => {
    const out = buildWidgetData({ ...base, settings: { enabled: true, neutral: true } });
    expect(out).toEqual({ title: 'Напоминание', body: 'Загляните в заметки' });
    expect(`${out.title} ${out.body}`).not.toMatch(LEAK);
  });

  test('цель «беременность» форсит нейтральный текст даже без нейтрального режима', () => {
    const out = buildWidgetData({
      ...base,
      settings: { enabled: true, neutral: false },
      goal: 'pregnancy',
    });
    expect(out).toEqual({ title: 'Напоминание', body: 'Загляните в заметки' });
    expect(`${out.title} ${out.body}`).not.toMatch(LEAK);

    const coc = buildWidgetData({
      ...base,
      settings: { enabled: true, neutral: false },
      goal: 'pregnancy',
      forecast: forecast({ mode: 'coc', status: 'no-forecast' }),
      pill: pack({ missedYesterday: true }),
    });
    expect(`${coc.title} ${coc.body}`).not.toMatch(LEAK);
  });

  test('property: нейтральный режим не течёт при любых входных текстах', () => {
    fc.assert(
      fc.property(
        fc.record({
          dayTitle: fc.string(),
          nextStart: fc.string(),
          phase: fc.string(),
          pillToday: fc.string(),
          pillMissed: fc.string(),
        }),
        (r) => {
          const out = buildWidgetData({
            settings: { enabled: true, neutral: true },
            forecast: forecast({ mode: 'coc' }),
            cycleDay: 3,
            phaseText: r.phase,
            nextStartText: r.nextStart,
            pill: pack({ missedYesterday: true }),
            texts: {
              ...TEXTS,
              dayTitle: r.dayTitle,
              pillTodayText: r.pillToday,
              pillMissedText: r.pillMissed,
            },
          });
          expect(`${out.title} ${out.body}`).not.toMatch(LEAK);
          expect(out.title).toBe(TEXTS.neutralTitle);
        },
      ),
    );
  });
});

describe('widget: обычный режим', () => {
  test('день цикла и ближайшее начало', () => {
    const out = buildWidgetData({ ...base, settings: { enabled: true, neutral: false } });
    expect(out).toEqual({ title: 'День 14', body: 'Следующее начало: 10–16 марта' });
  });

  test('без даты начала следующего цикла — фаза', () => {
    const out = buildWidgetData({
      ...base,
      nextStartText: null,
      settings: { enabled: true, neutral: false },
    });
    expect(out.body).toBe('Фолликулярная фаза');
  });

  test('нет данных — приглашение отметить начало', () => {
    const out = buildWidgetData({
      settings: { enabled: true, neutral: false },
      forecast: forecast({ status: 'cold' }),
      cycleDay: null,
      phaseText: null,
      nextStartText: null,
      pill: null,
      texts: TEXTS,
    });
    expect(out.title).toBe(TEXTS.emptyTitle);
    expect(out.body).toBe(TEXTS.emptyBody);
  });
});

describe('widget: режим КОК', () => {
  test('активный день и сводка упаковки', () => {
    const out = buildWidgetData({
      ...base,
      settings: { enabled: true, neutral: false },
      forecast: forecast({ mode: 'coc', status: 'no-forecast' }),
      pill: pack({}),
    });
    expect(out.title).toBe('Сегодня активный день 5 из 21.');
    expect(out.body).toBe(TEXTS.pillSummaryText);
  });

  test('пропущенный вчера день важнее сводки', () => {
    const out = buildWidgetData({
      ...base,
      settings: { enabled: true, neutral: false },
      forecast: forecast({ mode: 'coc', status: 'no-forecast' }),
      pill: pack({ missedYesterday: true }),
    });
    expect(out.body).toBe(TEXTS.pillMissedText);
  });

  test('нейтральный режим скрывает и таблеточную тему', () => {
    const out = buildWidgetData({
      ...base,
      settings: { enabled: true, neutral: true },
      forecast: forecast({ mode: 'coc', status: 'no-forecast' }),
      pill: pack({ missedYesterday: true }),
    });
    expect(`${out.title} ${out.body}`).not.toMatch(LEAK);
  });
});

describe('widget: длинные строки', () => {
  test('строки обрезаются до 120 символов', () => {
    const long = 'а'.repeat(500);
    const out = buildWidgetData({
      ...base,
      settings: { enabled: true, neutral: false },
      texts: { ...TEXTS, dayTitle: long, modeText: long },
      nextStartText: long,
    });
    expect(out.title.length).toBeLessThanOrEqual(120);
    expect(out.body.length).toBeLessThanOrEqual(120);
    expect(out.title.endsWith('…')).toBe(true);
  });
});
