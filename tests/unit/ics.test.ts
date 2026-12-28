import { describe, expect, test } from 'vitest';
import { buildCalendarIcs } from '../../src/core/ics';
import { toEpochDay } from '../../src/core/time';

const LEAK = /менстру|месячн|овуляц|цикл|таблетк|period|cycle/i;

describe('ics: приватный календарный экспорт', () => {
  test('события нейтральны, даты и формат верны', () => {
    const text = buildCalendarIcs({
      windows: [{ from: toEpochDay('2027-03-10'), to: toEpochDay('2027-03-12') }],
      periodDays: [toEpochDay('2027-02-01'), toEpochDay('2027-02-02')],
      neutralTitle: 'Личное',
      periodTitle: 'Личное',
      stamp: new Date('2027-03-01T00:00:00Z'),
    });
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain('DTSTART;VALUE=DATE:20270310');
    expect(text).toContain('SUMMARY:Личное');
    expect(text).not.toMatch(LEAK);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(5);
  });
});
