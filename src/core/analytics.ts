/**
 * Аналитика по истории: последние 12 циклов, распределения и наблюдения
 * на правилах (без LLM и без диагнозов). Чистая логика: на входе —
 * периоды и дни из репозитория, на выходе — сводка для UI и PDF врачу.
 *
 * Принцип честности: наблюдение показывается только при достаточной
 * поддержке в данных (≥3 циклов или ≥60% записей с симптомом).
 */
import { deriveLengths } from './cycle/lengths';
import { addDays, diffDays, type EpochDay } from './time';
import type { Payload } from './types';

export interface CycleStat {
  /** Номер цикла от начала истории (1-based). */
  index: number;
  start: EpochDay;
  end: EpochDay | null;
  length: number | null;
  periodDays: number | null;
}

export interface Analytics {
  cyclesTotal: number;
  /** Последние до 12 циклов, от старых к новым. */
  recent: CycleStat[];
  /** Длины последних 12 циклов (без null). */
  lengths: number[];
  medianLength: number | null;
  minLength: number | null;
  maxLength: number | null;
  /** Среднее квадратическое отклонение длин. */
  sigma: number | null;
  /** Средняя длительность самих месячных за последние 12 циклов. */
  avgPeriodDays: number | null;
  /** Топ симптомов за последние 12 циклов: название → доля дней с симптомом. */
  topSymptoms: Array<{ name: string; days: number; share: number }>;
  /** Наблюдения на правилах (строки уже готовы к показу, без диагнозов). */
  insights: Insight[];
  /** Достаточно ли данных для аналитики вообще. */
  enough: boolean;
}

export type Insight =
  | { kind: 'lengthTrend'; delta: number }
  | { kind: 'irregular'; sigma: number }
  | { kind: 'longPeriod'; avg: number }
  | { kind: 'outsideFigo'; median: number }
  | { kind: 'delayed'; days: number };

const WINDOW = 12;
const IRREGULAR_SD = 7;

function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stddev(a: number[], center: number): number | null {
  if (a.length < 2) return null;
  return Math.sqrt(a.reduce((s, x) => s + (x - center) ** 2, 0) / (a.length - 1));
}

export function analyze(
  periods: Array<{ start: EpochDay; end: EpochDay | null }>,
  days: Array<Extract<Payload, { t: 'day' }>>,
  todayDay: EpochDay,
): Analytics {
  const sorted = [...periods].sort((a, b) => a.start - b.start);
  const lengths = deriveLengths(sorted.map((p) => p.start));

  const recent: CycleStat[] = sorted.slice(-WINDOW).map((p, i) => {
    const globalIndex = sorted.length - Math.min(WINDOW, sorted.length) + i + 1;
    const len = lengths[sorted.indexOf(p)] ?? null;
    return {
      index: globalIndex,
      start: p.start,
      end: p.end,
      length: len,
      periodDays: p.end !== null ? diffDays(p.end, p.start) + 1 : null,
    };
  });

  const recentLengths = recent.map((c) => c.length).filter((x): x is number => x !== null);
  const med = median(recentLengths);
  const sigma = med !== null ? stddev(recentLengths, med) : null;

  const periodDayValues = recent
    .map((c) => c.periodDays)
    .filter((x): x is number => x !== null);
  const avgPeriodDays = periodDayValues.length
    ? Math.round((periodDayValues.reduce((s, x) => s + x, 0) / periodDayValues.length) * 10) / 10
    : null;

  // Симптомы: считаем по дням внутри окна последних 12 циклов.
  const windowStart = recent[0]?.start ?? null;
  const counts = new Map<string, number>();
  let daysInWindow = 0;
  if (windowStart !== null) {
    for (const d of days) {
      const iso = d.date;
      const [y, m, dd] = iso.split('-').map(Number);
      const epoch = (Date.UTC(y, m - 1, dd) / 86_400_000) as EpochDay;
      if (epoch < windowStart) continue;
      daysInWindow++;
      for (const s of d.symptoms) counts.set(s, (counts.get(s) ?? 0) + 1);
    }
  }
  const topSymptoms = [...counts.entries()]
    .map(([name, n]) => ({ name, days: n, share: daysInWindow ? Math.round((n / daysInWindow) * 100) / 100 : 0 }))
    .sort((a, b) => b.days - a.days)
    .slice(0, 5);

  const insights: Insight[] = [];
  if (recentLengths.length >= 6) {
    const firstHalf = recentLengths.slice(0, Math.floor(recentLengths.length / 2));
    const secondHalf = recentLengths.slice(Math.floor(recentLengths.length / 2));
    const m1 = median(firstHalf);
    const m2 = median(secondHalf);
    if (m1 !== null && m2 !== null && Math.abs(m2 - m1) >= 3) {
      insights.push({ kind: 'lengthTrend', delta: Math.round(m2 - m1) });
    }
  }
  if (sigma !== null && sigma > IRREGULAR_SD && recentLengths.length >= 4) {
    insights.push({ kind: 'irregular', sigma: Math.round(sigma * 10) / 10 });
  }
  if (avgPeriodDays !== null && avgPeriodDays > 8 && periodDayValues.length >= 3) {
    insights.push({ kind: 'longPeriod', avg: avgPeriodDays });
  }
  if (med !== null && recentLengths.length >= 3 && (med < 24 || med > 38)) {
    insights.push({ kind: 'outsideFigo', median: med });
  }
  const last = sorted[sorted.length - 1];
  if (last && med !== null) {
    const expected = addDays(last.start, Math.round(med));
    const delay = diffDays(todayDay, expected);
    if (delay >= 10 && recentLengths.length >= 3) {
      insights.push({ kind: 'delayed', days: delay });
    }
  }

  return {
    cyclesTotal: sorted.length,
    recent,
    lengths: recentLengths,
    medianLength: med,
    minLength: recentLengths.length ? Math.min(...recentLengths) : null,
    maxLength: recentLengths.length ? Math.max(...recentLengths) : null,
    sigma: sigma !== null ? Math.round(sigma * 10) / 10 : null,
    avgPeriodDays,
    topSymptoms,
    insights,
    enough: sorted.length >= 2,
  };
}
