/**
 * Репозиторий запасной сессии: только память текущего запуска.
 *
 * Никакого IndexedDB, никакого meta, никакого DEK: записи живут в
 * Map в памяти и исчезают при блокировке/перезапуске. Настоящая база
 * этой сессией не читается и не пишется — она просто не подключена.
 *
 * API повторяет db/repo.ts по используемым экранами операциям, но
 * хранит payload'ы как есть (без шифрования): шифровать нечем и не
 * нужно — данные не покидают память процесса.
 */
import { migratePayload, naturalKey, type ISODate, type Payload } from './types';
import { toEpochDay, toISO, type EpochDay } from '../core/time';
import { buildOwnExport } from '../core/importer';
import type { TempPoint } from '../core/bbt';

let mem: Map<string, { id: string; p: Payload }> | null = null;

/**
 * Версия данных и кэш производных выборок — та же схема, что в основном
 * репозитории (Sprint 15): выборки пересобираются только при смене
 * версии. Паритет с repo.ts обязателен, иначе экраны вели бы себя
 * по-разному в основной и запасной сессиях.
 */
let dataVersion = 0;
let derivedCache: {
  version: number;
  periods?: PeriodRange[];
  starts?: EpochDay[];
  days?: DayPayload[];
  temps?: TempPoint[];
} | null = null;

function touch(): void {
  dataVersion++;
}

function derived() {
  if (!derivedCache || derivedCache.version !== dataVersion) {
    derivedCache = { version: dataVersion };
  }
  return derivedCache;
}

function store(): Map<string, { id: string; p: Payload }> {
  if (!mem) mem = new Map();
  return mem;
}

/** Полностью забыть контекст запасной сессии (блокировка, выход). */
export function resetEphemeralRepo(): void {
  mem = null;
  dataVersion++;
  derivedCache = null;
}

export async function load(): Promise<Map<string, { id: string; p: Payload }>> {
  return store();
}

export async function upsert(p: Payload): Promise<void> {
  const m = store();
  const k = naturalKey(p);
  const id = m.get(k)?.id ?? crypto.randomUUID();
  m.set(k, { id, p: migratePayload(p) });
  touch();
}

export async function remove(p: Payload): Promise<void> {
  store().delete(naturalKey(p));
  touch();
}

export async function starts(): Promise<EpochDay[]> {
  if (derived().starts) return derived().starts as EpochDay[];
  const m = store();
  derived().starts = [...m.values()]
    .map((r) => r.p)
    .filter((p): p is Extract<Payload, { t: 'period' }> => p.t === 'period')
    .map((p) => toEpochDay(p.start))
    .sort((a, b) => a - b);
  return derived().starts as EpochDay[];
}

export const markStart = (d: EpochDay): Promise<void> =>
  upsert({ t: 'period', v: 1, start: toISO(d) as ISODate, end: null });

export interface PeriodRange {
  start: EpochDay;
  end: EpochDay | null;
}

export async function periods(): Promise<PeriodRange[]> {
  if (derived().periods) return derived().periods as PeriodRange[];
  const m = store();
  derived().periods = [...m.values()]
    .map((r) => r.p)
    .filter((p): p is Extract<Payload, { t: 'period' }> => p.t === 'period')
    .map((p) => ({
      start: toEpochDay(p.start),
      end: p.end ? toEpochDay(p.end) : null,
    }))
    .sort((a, b) => a.start - b.start);
  return derived().periods as PeriodRange[];
}

export async function periodContaining(day: EpochDay): Promise<PeriodRange | null> {
  const list = await periods();
  return list.find((p) => day >= p.start && (p.end === null || day <= p.end)) ?? null;
}

export async function removeStart(day: EpochDay): Promise<void> {
  await remove({ t: 'period', v: 1, start: toISO(day) as ISODate, end: null });
}

export async function markEnd(day: EpochDay): Promise<boolean> {
  const list = await periods();
  const last = list[list.length - 1];
  if (!last || day < last.start) return false;
  await upsert({
    t: 'period',
    v: 1,
    start: toISO(last.start) as ISODate,
    end: toISO(day) as ISODate,
  });
  return true;
}

export async function markEndAt(day: EpochDay): Promise<boolean> {
  const containing = await periodContaining(day);
  if (!containing) return false;
  await upsert({
    t: 'period',
    v: 1,
    start: toISO(containing.start) as ISODate,
    end: toISO(day) as ISODate,
  });
  return true;
}

export type DayPayload = Extract<Payload, { t: 'day' }>;

export async function getDay(day: EpochDay): Promise<DayPayload | null> {
  const m = store();
  const row = m.get(`day:${toISO(day)}`);
  return row && row.p.t === 'day' ? row.p : null;
}

export async function putDay(p: DayPayload): Promise<void> {
  await upsert(p);
}

export async function removeDay(day: EpochDay): Promise<void> {
  await remove({ t: 'day', v: 1, date: toISO(day) as ISODate, symptoms: [] });
}

export async function listDays(): Promise<DayPayload[]> {
  if (derived().days) return derived().days as DayPayload[];
  const m = store();
  derived().days = [...m.values()]
    .map((r) => r.p)
    .filter((p): p is DayPayload => p.t === 'day')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return derived().days as DayPayload[];
}

/** Точки БТТ по возрастанию дня — паритет с основным репозиторием. */
export async function tempPoints(): Promise<TempPoint[]> {
  if (derived().temps) return derived().temps as TempPoint[];
  const days = await listDays();
  derived().temps = days
    .filter((p) => p.tempCenti !== undefined)
    .map((p) => ({ day: toEpochDay(p.date), tempCenti: p.tempCenti as TempPoint['tempCenti'] }))
    .sort((a, b) => a.day - b.day);
  return derived().temps as TempPoint[];
}

export type PillPayload = Extract<Payload, { t: 'pill' }>;

export async function getPill(day: EpochDay, scheme: string): Promise<PillPayload | null> {
  const m = store();
  const row = m.get(`pill:${toISO(day)}:${scheme}`);
  return row && row.p.t === 'pill' ? row.p : null;
}

export async function putPill(p: PillPayload): Promise<void> {
  await upsert(p);
}

export async function importPayloads(
  list: Payload[],
): Promise<{ added: number; skipped: number }> {
  let added = 0;
  let skipped = 0;
  for (const p of list) {
    try {
      await upsert(migratePayload(p));
      added++;
    } catch {
      skipped++;
    }
  }
  return { added, skipped };
}

export async function exportOwn(): Promise<string> {
  const m = store();
  const all = [...m.values()].map((r) => r.p);
  return buildOwnExport(all, all);
}

/** Очистка только памяти запасной сессии. Настоящую базу не трогает никогда. */
export async function destroy(): Promise<void> {
  mem = null;
  dataVersion++;
  derivedCache = null;
}
