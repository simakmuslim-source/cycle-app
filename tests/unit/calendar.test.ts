import { describe, expect, test } from 'vitest';
import { predict } from '../../src/core/cycle/predict';
import { toEpochDay, addDays, weekdayMon0, type EpochDay } from '../../src/core/time';
import {
  monthGrid,
  cycleDayNumber,
  phaseForDay,
  yearMonthOf,
  dayOfMonth,
} from '../../src/ui/calendar';

const t = (iso: string): EpochDay => toEpochDay(iso);

describe('ui/calendar', () => {
  test('сетка месяца: 42 ячейки, понедельник первым, 1-е число внутри', () => {
    const g = monthGrid(2027, 0);
    expect(g.cells).toHaveLength(42);
    expect(weekdayMon0(g.cells[0])).toBe(0);
    expect(g.cells).toContain(t('2027-01-01'));
    expect(g.cells[0]).toBeLessThanOrEqual(t('2027-01-01'));
    // Ячейки идут подряд без пропусков.
    for (let i = 1; i < g.cells.length; i++) {
      expect(g.cells[i] - g.cells[i - 1]).toBe(1);
    }
  });

  test('февраль невисокосного года не содержит 29 февраля', () => {
    const g = monthGrid(2027, 1);
    // toEpochDay('2027-02-29') молча превращается в 1 марта (Date.UTC), поэтому
    // проверяем ISO-представление ячеек, а не несуществующую дату.
    const isos = g.cells.map((c) => new Date(c * 86_400_000).toISOString().slice(0, 10));
    expect(isos).not.toContain('2027-02-29');
    expect(isos).toContain('2027-02-28');
    expect(g.cells).toContain(t('2027-02-28'));
  });

  test('год и месяц обратно читаются из дня', () => {
    expect(yearMonthOf(t('2027-12-31'))).toEqual({ year: 2027, month: 11 });
    expect(dayOfMonth(t('2027-01-05'))).toBe(5);
  });

  test('день цикла считается от последнего начала', () => {
    const starts = [t('2027-01-01'), t('2027-01-29')];
    expect(cycleDayNumber(t('2027-01-29'), starts)).toBe(1);
    expect(cycleDayNumber(t('2027-02-05'), starts)).toBe(8);
    expect(cycleDayNumber(t('2026-12-31'), starts)).toBeNull();
  });

  test('фаза: записанный период важнее прогноза', () => {
    const periods = [{ start: t('2027-01-01'), end: t('2027-01-05') }];
    const f = predict({ starts: [t('2027-01-01')], today: t('2027-01-03') });
    expect(phaseForDay(t('2027-01-03'), periods, f)).toBe('menstrual');
  });

  test('фаза после овуляции — luteal, в день овуляции — ovulatory', () => {
    const starts = ['2026-12-01', '2026-12-29', '2027-01-26'].map(t);
    const f = predict({ starts, today: t('2027-02-01') });
    expect(f.ovulation).toBeDefined();
    expect(phaseForDay(f.ovulation!, [{ start: starts[2], end: null }], f)).toBe('ovulatory');
    expect(phaseForDay(addDays(f.ovulation!, 3), [{ start: starts[2], end: null }], f)).toBe(
      'luteal',
    );
    expect(
      phaseForDay(addDays(f.ovulation!, -5), [{ start: starts[2], end: null }], f),
    ).toBe('follicular');
  });

  test('без истории фаза не определена', () => {
    expect(phaseForDay(t('2027-01-10'), [], null)).toBe('none');
  });

  test('открытый период без конца длится не дольше 8 дней', () => {
    const periods = [{ start: t('2027-01-01'), end: null }];
    expect(phaseForDay(t('2027-01-08'), periods, null)).toBe('menstrual');
    expect(phaseForDay(t('2027-01-09'), periods, null)).not.toBe('menstrual');
  });
});
