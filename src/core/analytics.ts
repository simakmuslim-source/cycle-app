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
  /** Локальные корреляции симптомов с днём цикла (правила с порогом поддержки). */
  correlations: SymptomCorrelation[];
  /** Достаточно ли данных для аналитики вообще. */
  enough: boolean;
}

export type Insight =
  | { kind: 'lengthTrend'; delta: number }
  | { kind: 'irregular'; sigma: number }
  | { kind: 'longPeriod'; avg: number }
  | { kind: 'outsideFigo'; median: number }
  | { kind: 'delayed'; days: number }
  | {
      kind: 'symptomCorrelation';
      symptom: string;
      offset: number;
      share: number;
      cycles: number;
      hits: number;
      confidence: Confidence;
      safePercent: boolean;
    };

export type Confidence = 'low' | 'medium' | 'high';

export interface SymptomCorrelation {
  symptom: string;
  /** Смещение в днях от начала цикла (отрицательное — до начала). */
  offset: number;
  /** Доля циклов с записями дней, где симптом встретился в этом смещении (0..1). */
  share: number;
  /** Сколько циклов с записями дней вошло в знаменатель (общий для всех симптомов). */
  cycles: number;
  /** Сколько циклов с записями попало в симптом на этом смещении (числитель). */
  hits: number;
  /** Уверенность по нижней границе Уилсона: подпись, а не новый гейт. */
  confidence: Confidence;
  /** Голый процент печатаем только при n>=6; при меньшем n — «k из n». */
  safePercent: boolean;
}

/** Нижняя граница 95% интервала Уилсона для доли k/n. */
export function wilsonLowerBound(k: number, n: number, z = 1.96): number {
  if (n <= 0) return 0;
  const p = k / n;
  const z2 = z * z;
  const centre = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return Math.max(0, (centre - margin) / (1 + z2 / n));
}

/**
 * Описание корреляции: гейт n>=3 и share>=0.6 НЕ меняется — добавляется
 * только подпись уверенности. При n<6 голый процент небезопасен:
 * «100%» при n=3 — это шум, поданный как результат.
 */
export function describeCorrelation(
  k: number,
  n: number,
  minCycles = 3,
  threshold = 0.6,
): { show: boolean; share: number; k: number; n: number; confidence: Confidence; safePercent: boolean } {
  const share = n > 0 ? k / n : 0;
  const show = n >= minCycles && share >= threshold;
  const lb = wilsonLowerBound(k, n);
  const confidence: Confidence = n >= 6 && lb >= 0.4 ? 'high' : lb >= 0.25 ? 'medium' : 'low';
  return { show, share, k, n, confidence, safePercent: n >= 6 };
}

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

  // Корреляции: симптом → смещение от начала цикла. Окна циклов
  // непересекающиеся: цикл i — [start[i]−3, start[i+1]−3), последний —
  // [start−3, start+35]. Каждая запись дня относится ровно к одному
  // циклу, смещения −3…−1 при этом попадают в «свой» будущий цикл.
  // Знаменатель — общее число циклов, в окне которых есть хотя бы одна
  // запись дня: без записей «не было симптома» неотличимо от «не
  // отмечали ничего». Знаменатель одинаков для всех симптомов, иначе
  // редкий симптом искусственно завышал бы долю (считался бы только по
  // циклам, где он сам отмечен). Показываем только при поддержке
  // ≥3 циклов с записями и доле ≥60% таких циклов, а в тексте всегда
  // уточняем базу: «% циклов с записями», а не просто «% циклов».
  const correlations: SymptomCorrelation[] = [];
  if (sorted.length >= 3) {
    const dayByEpoch = new Map<EpochDay, Extract<Payload, { t: 'day' }>>();
    for (const d of days) {
      const [y, m, dd] = d.date.split('-').map(Number);
      if (!y || !m || !dd) continue;
      dayByEpoch.set((Date.UTC(y, m - 1, dd) / 86_400_000) as EpochDay, d);
    }
    const hits = new Map<string, Map<number, number>>();
    let cyclesWithRecords = 0;
    for (let ci = 0; ci < sorted.length; ci++) {
      const start = sorted[ci].start;
      const lo = addDays(start, -3);
      const next = sorted[ci + 1]?.start ?? null;
      const hi = next !== null ? addDays(next, -4) : addDays(start, 35);
      let hasRecord = false;
      const seenInCycle = new Map<string, Set<number>>();
      for (let day = lo; day <= hi; day = addDays(day, 1)) {
        const rec = dayByEpoch.get(day);
        if (!rec) continue;
        hasRecord = true;
        const offset = diffDays(day, start);
        for (const sym of rec.symptoms) {
          let offsets = seenInCycle.get(sym);
          if (!offsets) { offsets = new Set(); seenInCycle.set(sym, offsets); }
          offsets.add(offset);
        }
      }
      if (!hasRecord) continue;
      cyclesWithRecords++;
      for (const [sym, offsets] of seenInCycle) {
        let perSym = hits.get(sym);
        if (!perSym) { perSym = new Map(); hits.set(sym, perSym); }
        for (const offset of offsets) perSym.set(offset, (perSym.get(offset) ?? 0) + 1);
      }
    }
    if (cyclesWithRecords >= 3) {
      for (const [symptom, perOff] of hits) {
        for (const [offset, n] of perOff) {
          const d = describeCorrelation(n, cyclesWithRecords);
          if (d.show) {
            correlations.push({
              symptom,
              offset,
              share: Math.round(d.share * 100) / 100,
              cycles: cyclesWithRecords,
              hits: n,
              confidence: d.confidence,
              safePercent: d.safePercent,
            });
          }
        }
      }
    }
    correlations.sort((a, b) => b.share - a.share || Math.abs(a.offset) - Math.abs(b.offset));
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
    correlations,
    insights: [
      ...insights,
      ...correlations.slice(0, 2).map(
        (c): Insight => ({
          kind: 'symptomCorrelation',
          symptom: c.symptom,
          offset: c.offset,
          share: c.share,
          cycles: c.cycles,
          hits: c.hits,
          confidence: c.confidence,
          safePercent: c.safePercent,
        }),
      ),
    ],
    enough: sorted.length >= 2,
  };
}
