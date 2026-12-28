import { describe, expect, test } from 'vitest';
import * as fc from 'fast-check';
import {
  buildPlan,
  pillDays,
  isOurNotificationId,
  atLocalTime,
  type NotifySettings,
  type NotifyTexts,
} from '../../src/core/notify-plan';
import type { Forecast } from '../../src/core/cycle/predict';
import { addDays, toEpochDay, toISO, type EpochDay } from '../../src/core/time';
import { DEFAULT_PROFILE } from '../../src/db/profile-store';

const d = (iso: string): EpochDay => toEpochDay(iso);

const SETTINGS: NotifySettings = DEFAULT_PROFILE.notify;

const TEXTS: NotifyTexts = {
  cycleTitle: 'Напоминание',
  cycleBody: 'Загляните в заметки',
  pillTitle: 'Напоминание',
  pillBody: 'Время для таблетки',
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

describe('notify-plan: цикл', () => {
  test('нейтральный текст без утечки темы; время и дата верны', () => {
    const plan = buildPlan({
      forecast: forecast({ from: d('2027-03-10'), nextStart: d('2027-03-13') }),
      settings: { ...SETTINGS, cycleEnabled: true, neutral: true, cycleLeadDays: 2 },
      pack: null,
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now: new Date(2027, 2, 1, 8, 0),
      texts: TEXTS,
    });
    expect(plan).toHaveLength(1);
    expect(plan[0].kind).toBe('cycle');
    expect(plan[0].at.getDate()).toBe(8);
    expect(plan[0].at.getHours()).toBe(9);
    expect(`${plan[0].title} ${plan[0].body}`).not.toMatch(/менстру|месячн|овуляц|цикл|таблетк/i);
  });

  test('обычный режим использует переданные обычные тексты', () => {
    const normalTexts: NotifyTexts = { ...TEXTS, cycleBody: 'Обычный текст' };
    const plan = buildPlan({
      forecast: forecast({ from: d('2027-03-10'), nextStart: d('2027-03-13') }),
      settings: { ...SETTINGS, cycleEnabled: true, neutral: false },
      pack: null,
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now: new Date(2027, 2, 1, 8, 0),
      texts: normalTexts,
    });
    expect(plan[0].body).toBe('Обычный текст');
  });

  test('прошедшее время не планируется', () => {
    const plan = buildPlan({
      forecast: forecast({ from: d('2027-03-02'), nextStart: d('2027-03-05') }),
      settings: { ...SETTINGS, cycleEnabled: true, cycleLeadDays: 3 },
      pack: null,
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now: new Date(2027, 2, 1, 10, 0),
      texts: TEXTS,
    });
    expect(plan).toEqual([]);
  });

  test('выключенный тумблер и отсутствие прогноза дают пустой план', () => {
    const off = buildPlan({
      forecast: forecast({ from: d('2027-03-10'), nextStart: d('2027-03-13') }),
      settings: { ...SETTINGS, cycleEnabled: false },
      pack: null,
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now: new Date(2027, 2, 1, 8, 0),
      texts: TEXTS,
    });
    expect(off).toEqual([]);
    const noForecast = buildPlan({
      forecast: forecast({ status: 'cold' }),
      settings: { ...SETTINGS, cycleEnabled: true },
      pack: null,
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now: new Date(2027, 2, 1, 8, 0),
      texts: TEXTS,
    });
    expect(noForecast).toEqual([]);
  });

  test('цель «беременность» подавляет цикл-напоминание, но не таблетки', () => {
    const now = new Date(2027, 2, 1, 8, 0);
    const cyclePlan = buildPlan({
      forecast: forecast({ from: d('2027-03-10'), nextStart: d('2027-03-13') }),
      settings: { ...SETTINGS, cycleEnabled: true },
      pack: null,
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now,
      texts: TEXTS,
      goal: 'pregnancy',
    });
    expect(cyclePlan).toEqual([]);

    const pillPlan = buildPlan({
      forecast: forecast({ mode: 'coc', status: 'no-forecast' }),
      settings: { ...SETTINGS, pillEnabled: true },
      pack: { start: '2027-03-01', scheme: '21+7' },
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now,
      texts: TEXTS,
      goal: 'pregnancy',
    });
    expect(pillPlan.length).toBeGreaterThan(0);
    expect(pillPlan.every((p) => p.kind === 'pill')).toBe(true);
  });
});

describe('notify-plan: таблетки', () => {
  test('только активные дни, без перерыва и уже принятых', () => {
    const days = pillDays({ start: '2027-03-01', scheme: '21+7' }, d('2027-03-01'), new Set(['2027-03-02']));
    const isos = days.map(toISO);
    expect(isos).not.toContain('2027-03-02'); // принято
    expect(isos).not.toContain('2027-03-22'); // день перерыва (22-й день упаковки)
    expect(isos).toContain('2027-03-01');
    expect(isos).toContain('2027-03-21'); // 21-й активный день
    expect(isos).toContain('2027-03-29'); // следующая упаковка
  });

  test('план таблеток только в режиме coc и только будущие', () => {
    const now = new Date(2027, 2, 1, 8, 0);
    const plan = buildPlan({
      forecast: forecast({ mode: 'coc', status: 'no-forecast' }),
      settings: { ...SETTINGS, pillEnabled: true },
      pack: { start: '2027-03-01', scheme: '21+7' },
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now,
      texts: TEXTS,
    });
    expect(plan.length).toBeGreaterThan(10);
    expect(plan.every((p) => p.kind === 'pill')).toBe(true);
    expect(plan.every((p) => p.at.getTime() > now.getTime())).toBe(true);

    const notCoc = buildPlan({
      forecast: forecast({ mode: 'natural' }),
      settings: { ...SETTINGS, pillEnabled: true },
      pack: { start: '2027-03-01', scheme: '21+7' },
      takenPills: new Set(),
      todayDay: d('2027-03-01'),
      now,
      texts: TEXTS,
    });
    expect(notCoc).toEqual([]);
  });

  test('битая схема и битая дата не ломают планировщик', () => {
    expect(pillDays({ start: '2027-03-01', scheme: 'мусор' }, d('2027-03-01'), new Set())).toEqual([]);
    expect(pillDays({ start: 'не дата', scheme: '21+7' }, d('2027-03-01'), new Set())).toEqual([]);
  });
});

describe('notify-plan: свойства', () => {
  test('все запланированные моменты строго в будущем и id уникальны', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4000 }),
        fc.integer({ min: 1, max: 3 }),
        fc.boolean(),
        (offset, lead, neutral) => {
          const today = d('2027-01-01');
          const from = addDays(today, offset + lead + 1);
          const now = new Date(2027, 0, 1, 8, 0);
          const plan = buildPlan({
            forecast: forecast({ from, nextStart: addDays(from, 3), mode: 'coc', status: 'no-forecast' }),
            settings: {
              ...SETTINGS,
              cycleEnabled: true,
              pillEnabled: true,
              neutral,
              cycleLeadDays: lead,
            },
            pack: { start: '2027-01-01', scheme: '24+4' },
            takenPills: new Set(),
            todayDay: today,
            now,
            texts: TEXTS,
          });
          const ids = plan.map((p) => p.id);
          expect(new Set(ids).size).toBe(ids.length);
          expect(plan.every((p) => p.at.getTime() > now.getTime())).toBe(true);
          expect(plan.every((p) => isOurNotificationId(p.id))).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
  });

  test('atLocalTime строит локальное время без сдвига дня', () => {
    const at = atLocalTime(d('2027-06-15'), '23:45');
    expect(at.getFullYear()).toBe(2027);
    expect(at.getMonth()).toBe(5);
    expect(at.getDate()).toBe(15);
    expect(at.getHours()).toBe(23);
    expect(at.getMinutes()).toBe(45);
  });
});
