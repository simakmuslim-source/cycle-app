import { describe, expect, test } from 'vitest';
import { strings, t, FORECAST_KEY } from '../../src/ui/strings';
import { days, rangeRu } from '../../src/ui/format';
import { toEpochDay } from '../../src/core/time';

describe('ui/strings + ui/format', () => {
  test('склонение дней', () => {
    expect(
      [1, 2, 5, 11, 14, 21, 22, 25, 100, 101, 111].map(days),
    ).toEqual([
      '1 день',
      '2 дня',
      '5 дней',
      '11 дней',
      '14 дней',
      '21 день',
      '22 дня',
      '25 дней',
      '100 дней',
      '101 день',
      '111 дней',
    ]);
  });

  test('диапазон внутри месяца и на стыке', () => {
    expect(rangeRu(toEpochDay('2027-03-12'), toEpochDay('2027-03-16'))).toBe('12–16 марта');
    expect(rangeRu(toEpochDay('2027-02-28'), toEpochDay('2027-03-03'))).toBe(
      '28 февраля – 3 марта',
    );
  });

  test('подстановка параметров', () =>
    expect(t('today.day', { n: 14 })).toBe('День 14'));

  test('все статусы прогноза покрыты ключами', () =>
    Object.values(FORECAST_KEY).forEach((k) => expect(strings[k]).toBeTruthy()));

  test('нет пустых значений', () =>
    Object.values(strings).forEach((v) => expect(v.trim().length).toBeGreaterThan(0)));

  test('тип требует параметры, рантайм бросает без параметра', () => {
    expect(() =>
      // @ts-expect-error — отсутствует обязательный {n}
      t('today.day'),
    ).toThrow();
  });
});
