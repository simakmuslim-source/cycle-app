import { CFG } from './config';
import { addDays, type EpochDay } from '../time';
import { deriveLengths } from './lengths';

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
 * Прогноз следующего начала цикла.
 * Центр — медиана последних 6 валидных длин (устойчива к выбросам и пропускам).
 * Интервал калиброван на синтетическом бэктесте (~80% покрытие, см. scripts/backtest.ts).
 * Овуляция — оценка по календарю (nextStart − luteal), не факт овуляции.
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

  const lengths = deriveLengths(starts);
  const v = lengths.slice(-CFG.WINDOW);
  const n = v.length;
  const center = n ? median(v) : fallbackLength;
  const sd =
    n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - center) ** 2, 0) / (n - 1)) : 3;
  const mad = n > 1 ? 1.4826 * median(v.map((x) => Math.abs(x - center))) : 3;
  const sigma = Math.max(mad, sd);
  const halfWidth = Math.round(Math.max(CFG.FLOOR, CFG.K * sigma) * (n < 3 ? CFG.COLD : 1));

  const last = starts.length ? [...starts].sort((a, b) => a - b).at(-1) : undefined;
  if (last === undefined) {
    return { ...base, status: 'cold', explain: { n: 0, center, sigma: 3, halfWidth } };
  }

  const nextStart = addDays(last, Math.round(center));
  const from = addDays(nextStart, -halfWidth);
  const to = addDays(nextStart, halfWidth);
  const ovulation = addDays(nextStart, -luteal);
  const delayDays = Math.max(0, now - to);

  const status: Status =
    delayDays > 0 ? 'delayed' : n < 3 ? 'cold' : sd > CFG.IRREGULAR_SD ? 'irregular' : 'ok';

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
