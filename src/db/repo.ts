import { db } from './schema';
import { seal, open, wipeAll } from './crypto';
import { migratePayload, naturalKey, type ISODate, type Payload } from './types';
import { toEpochDay, toISO, type EpochDay } from '../core/time';
import { buildOwnExport } from '../core/importer';

let cache: Map<string, { id: string; p: Payload }> | null = null;

/** Сброс кеша расшифрованных записей после смены DEK (восстановление из копии). */
export function resetCache(): void {
  cache = null;
}

export async function load(): Promise<Map<string, { id: string; p: Payload }>> {
  if (cache) return cache;
  const rows = await db.records.toArray();
  const payloads = await Promise.all(
    rows.map(async (r) => ({ id: r.id, p: migratePayload(await open<Payload>(r.blob)) })),
  );
  cache = new Map(payloads.map((r) => [naturalKey(r.p), r]));
  return cache;
}

export async function upsert(p: Payload): Promise<void> {
  const m = await load();
  const k = naturalKey(p);
  const id = m.get(k)?.id ?? crypto.randomUUID();
  await db.records.put({ id, blob: await seal(p) });
  m.set(k, { id, p });
}

export async function remove(p: Payload): Promise<void> {
  const m = await load();
  const row = m.get(naturalKey(p));
  if (!row) return;
  await db.records.delete(row.id);
  m.delete(naturalKey(p));
}

/** Единственное место, где ISO превращается в EpochDay. */
export async function starts(): Promise<EpochDay[]> {
  const m = await load();
  return [...m.values()]
    .map((r) => r.p)
    .filter((p): p is Extract<Payload, { t: 'period' }> => p.t === 'period')
    .map((p) => toEpochDay(p.start))
    .sort((a, b) => a - b);
}

export const markStart = (d: EpochDay): Promise<void> =>
  upsert({ t: 'period', v: 1, start: toISO(d) as ISODate, end: null });

export interface PeriodRange {
  start: EpochDay;
  end: EpochDay | null;
}

/** Все периоды одним отсортированным списком — для календаря и фаз. */
export async function periods(): Promise<PeriodRange[]> {
  const m = await load();
  return [...m.values()]
    .map((r) => r.p)
    .filter((p): p is Extract<Payload, { t: 'period' }> => p.t === 'period')
    .map((p) => ({
      start: toEpochDay(p.start),
      end: p.end ? toEpochDay(p.end) : null,
    }))
    .sort((a, b) => a.start - b.start);
}

/** Период, содержащий день, или null. */
export async function periodContaining(day: EpochDay): Promise<PeriodRange | null> {
  const list = await periods();
  return list.find((p) => day >= p.start && (p.end === null || day <= p.end)) ?? null;
}

export async function removeStart(day: EpochDay): Promise<void> {
  await remove({ t: 'period', v: 1, start: toISO(day) as ISODate, end: null });
}

/**
 * Отметить конец последнего периода днём day.
 * Конец не может быть раньше начала; если периода нет — ничего не делаем.
 */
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

/** Отметить конец именно того периода, который содержит день (для календаря). */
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
  const m = await load();
  const row = m.get(`day:${toISO(day)}`);
  return row && row.p.t === 'day' ? row.p : null;
}

export async function putDay(p: DayPayload): Promise<void> {
  await upsert(p);
}

export async function removeDay(day: EpochDay): Promise<void> {
  await remove({ t: 'day', v: 1, date: toISO(day) as ISODate, symptoms: [] });
}

/** Дневник целиком, от новых к старым — для вкладки «Дневник». */
export async function listDays(): Promise<DayPayload[]> {
  const m = await load();
  return [...m.values()]
    .map((r) => r.p)
    .filter((p): p is DayPayload => p.t === 'day')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export type PillPayload = Extract<Payload, { t: 'pill' }>;

export async function getPill(day: EpochDay, scheme: string): Promise<PillPayload | null> {
  const m = await load();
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

/**
 * Открытый экспорт истории (без парольной фразы): периоды и дни в JSON.
 * Это НЕ резервная копия: файл не шифруется, его читают и другие приложения.
 */
export async function exportOwn(): Promise<string> {
  const m = await load();
  const all = [...m.values()].map((r) => r.p);
  return buildOwnExport(all, all);
}

export async function destroy(): Promise<void> {
  await wipeAll();
  cache = null;
}
