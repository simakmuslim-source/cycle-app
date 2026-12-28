import { CFG } from './config';
import { addDays, type EpochDay } from '../time';
import { deriveLengths, uniqueStarts } from './lengths';

export type Mode = 'natural' | 'coc' | 'postpartum' | 'perimenopause';
export type Status = 'ok' | 'cold' | 'irregular' | 'delayed' | 'no-forecast';

export interface Forecast {
  algo: string;
  status: Status;
  mode: Mode;
  nextStart?: EpochDay;
  from?: EpochDay;
  to?: EpochDay;
  ovulation?: EpochDay;
  fertile?: [EpochDay, EpochDay];
  delayDays?: number;
  seeDoctor: boolean;
  outsideFigo: boolean;
  explain: { n: number; center: number; sigma: number; halfWidth: number };
}

const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const emptyExplain = { n: 0, center: 0, sigma: 0, halfWidth: 0 };

/**
 * Прогноз следующего начала цикла (cycle-1.1.0).
 * Центр — медиана последних валидных длин (устойчива к выбросам и пропускам).
 * Режим perimenopause: окно 12, K=1.8, порог нерегулярности 10 (см. CFG).
 * Интервал калиброван на синтетическом бэктесте (см. scripts/backtest.ts).
 * Овуляция — оценка по календарю (nextStart − luteal), не факт овуляции.
 * Дубликаты дат начал схлопываются до расчёта (см. lengths.ts).
 */
export function predict(input: {
  starts: EpochDay[];
  today: EpochDay;
  mode?: Mode;
  luteal?: number;
  fallbackLength?: number;
}): Forecast {
  const { starts, today: now, mode = 'natural', luteal = CFG.LUTEAL, fallbackLength = 28 } = input;
  const base = { algo: CFG.ALGO, mode, seeDoctor: false, outsideFigo: false };

  if (mode === 'coc' || mode === 'postpartum') {
    return { ...base, status: 'no-forecast', explain: { ...emptyExplain } };
  }

  const peri = mode === 'perimenopause' ? CFG.PERIMENOPAUSE : null;
  const window = peri ? peri.WINDOW : CFG.WINDOW;
  const kCoef = peri ? peri.K : CFG.K;
  const irregularSd = peri ? peri.IRREGULAR_SD : CFG.IRREGULAR_SD;

  const uniq = uniqueStarts(starts);
  const lengths = deriveLengths(uniq);
  const v = lengths.slice(-window);
  const n = v.length;
  const center = n ? median(v) : fallbackLength;
  const sd =
    n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - center) ** 2, 0) / (n - 1)) : 3;
  const mad = n > 1 ? 1.4826 * median(v.map((x) => Math.abs(x - center))) : 3;
  const sigma = Math.max(mad, sd);
  const halfWidth = Math.round(Math.max(CFG.FLOOR, kCoef * sigma) * (n < 3 ? CFG.COLD : 1));

  const last = uniq.at(-1);
  if (last === undefined) {
    return { ...base, status: 'cold', explain: { n: 0, center, sigma: 3, halfWidth } };
  }

  const nextStart = addDays(last, Math.round(center));
  const from = addDays(nextStart, -halfWidth);
  const to = addDays(nextStart, halfWidth);
  const ovulation = addDays(nextStart, -luteal);
  const delayDays = Math.max(0, now - to);

  const status: Status =
    delayDays > 0 ? 'delayed' : n < 3 ? 'cold' : sd > irregularSd ? 'irregular' : 'ok';

  return {
    ...base,
    status,
    nextStart,
    from,
    to,
    ovulation,
    fertile: [addDays(ovulation, -5), addDays(ovulation, 1)],
    delayDays,
    seeDoctor: delayDays >= CFG.DELAY_DOCTOR,
    outsideFigo: center < CFG.FIGO[0] || center > CFG.FIGO[1],
    explain: {
      n,
      center: Math.round(center * 10) / 10,
      sigma: Math.round(sigma * 10) / 10,
      halfWidth,
    },
  };
}
