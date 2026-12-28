/**
 * Приватный экспорт в .ics: события с нейтральными названиями («Личное»),
 * без темы цикла. Идея — ovumcy-web; реализация своя, файл собирается локально
 * и импортируется пользователем в любой календарь вручную.
 */
import { addDays, toISO, type EpochDay } from './time';

export interface IcsEvent {
  /** YYYYMMDD */
  date: string;
  summary: string;
}

function ymd(d: EpochDay): string {
  return toISO(d).replace(/-/g, '');
}

function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/**
 * События: окна прогноза (from..to) и дни месячных из истории.
 * Названия нейтральные всегда — это контракт модуля, проверяется тестом.
 */
export function buildCalendarIcs(input: {
  windows: Array<{ from: EpochDay; to: EpochDay }>;
  periodDays: EpochDay[];
  neutralTitle: string;
  periodTitle: string;
  stamp: Date;
}): string {
  const events: IcsEvent[] = [];
  for (const w of input.windows) {
    for (let d = w.from; d <= w.to; d = addDays(d, 1)) {
      events.push({ date: ymd(d), summary: input.neutralTitle });
    }
  }
  for (const d of input.periodDays) {
    events.push({ date: ymd(d), summary: input.periodTitle });
  }
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const dtstamp = input.stamp.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Private Calendar//RU',
    'CALSCALE:GREGORIAN',
  ];
  events.forEach((e, i) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.date}-${i}@local`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${e.date}`,
      `SUMMARY:${esc(e.summary)}`,
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
