/**
 * Синтетический бэктест (не клиническая валидация).
 * Генерирует детерминированные виртуальные истории и проверяет:
 * MAE ≤ 2,9 дня; покрытие интервала 75–92% (факт на синтетике v1: ~90%, коридор шире целевых ~80%, чтобы гейт ловил регрессии, а не шум генератора).
 * Набор детерминирован (seeded PRNG), поэтому гейт воспроизводим в CI.
 */
import { predict } from '../src/core/cycle/predict';
import { addDays, toEpochDay, type EpochDay } from '../src/core/time';

// mulberry32 — маленький детерминированный PRNG
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = rng(20261228);
const gauss = (): number => {
  // сумма равномерных ≈ нормальное распределение
  let s = 0;
  for (let i = 0; i < 6; i++) s += rand();
  return (s - 3) / 3; // ~ [-1, 1], sd ≈ 0.4
};

let maeSum = 0;
let maeN = 0;
let covered = 0;
let total = 0;

for (let u = 0; u < 4000; u++) {
  const base = 26 + Math.round(rand() * 6); // базовая длина 26–32
  const vol = rand() < 0.25 ? 3.2 : 1.8; // часть пользовательниц с высокой вариативностью
  let day: EpochDay = toEpochDay('2024-01-01');
  const starts: EpochDay[] = [day];
  const cycles = 16;
  for (let c = 0; c < cycles; c++) {
    let len = Math.round(base + gauss() * vol * 2);
    if (rand() < 0.10) len += rand() < 0.5 ? 30 : -5; // аномалии: пропуск / короткий цикл
    len = Math.max(15, Math.min(90, len));
    day = addDays(day, len);
    starts.push(day);
  }
  // прогноз по истории без последнего цикла, проверка на фактическом
  const history = starts.slice(0, -1);
  const actual = starts[starts.length - 1];
  const f = predict({ starts: history, today: history[history.length - 1] });
  if (f.nextStart === undefined || f.from === undefined || f.to === undefined) continue;
  maeSum += Math.abs(actual - f.nextStart);
  maeN++;
  total++;
  if (actual >= f.from && actual <= f.to) covered++;
}

const mae = maeSum / maeN;
const coverage = covered / total;
console.log(`backtest: n=${total} MAE=${mae.toFixed(2)} дн coverage=${(coverage * 100).toFixed(1)}%`);

// --- Отдельные сценарии (идея синтетических наборов с выбросами, cilab-ufersa, MIT) ---
// Ровный цикл 28 дней; проверяем, что прогноз не «ломается» от одного пропуска
// (двойная длина) и одного короткого выброса в истории.
function startsEvery(len: number, n: number): EpochDay[] {
  let day = toEpochDay('2026-01-01');
  const out: EpochDay[] = [day];
  for (let i = 1; i < n; i++) { day = addDays(day, len); out.push(day); }
  return out;
}
const scenarioErrors: string[] = [];
{
  const even = startsEvery(28, 8);
  const f = predict({ starts: even, today: even[even.length - 1] });
  const actual = addDays(even[even.length - 1], 28);
  if (f.nextStart === undefined || Math.abs(actual - f.nextStart) > 2) {
    scenarioErrors.push('сценарий ровного цикла: прогноз отклонился больше чем на 2 дня');
  }
  // Пропуск: одна длина 56 вместо 28 в середине истории.
  const skipped = [...even.slice(0, 4), ...even.slice(4).map((d) => addDays(d, 28))];
  const fs = predict({ starts: skipped, today: skipped[skipped.length - 1] });
  const actualS = addDays(skipped[skipped.length - 1], 28);
  if (fs.nextStart === undefined || Math.abs(actualS - fs.nextStart) > 4) {
    scenarioErrors.push('сценарий пропуска цикла: прогноз отклонился больше чем на 4 дня');
  }
  // Короткий выброс: одна длина 18 вместо 28.
  const short = [...even.slice(0, 4), ...even.slice(4).map((d) => addDays(d, -10))];
  const fh = predict({ starts: short, today: short[short.length - 1] });
  const actualH = addDays(short[short.length - 1], 28);
  if (fh.nextStart === undefined || Math.abs(actualH - fh.nextStart) > 4) {
    scenarioErrors.push('сценарий короткого выброса: прогноз отклонился больше чем на 4 дня');
  }
}
if (scenarioErrors.length) console.error(scenarioErrors.join('\n'));
console.log(`backtest scenarios: ${scenarioErrors.length ? 'FAIL' : 'ok (ровный цикл, пропуск, короткий выброс)'}`);

const errors: string[] = [];
if (!(mae <= 2.9)) errors.push(`MAE вырос: ${mae.toFixed(2)} > 2.9`);
if (!(coverage >= 0.75 && coverage <= 0.92)) {
  errors.push(`Покрытие интервала вне 75–92%: ${(coverage * 100).toFixed(1)}%`);
}
errors.push(...scenarioErrors);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('backtest ok');
