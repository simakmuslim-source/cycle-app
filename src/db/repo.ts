import { db } from './schema';
import { seal, open, wipeAll } from './crypto';
import { migratePayload, naturalKey, type ISODate, type Payload } from './types';
import { toEpochDay, toISO, type EpochDay } from '../core/time';

let cache: Map<string, { id: string; p: Payload }> | null = null;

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

export async function destroy(): Promise<void> {
  await wipeAll();
  cache = null;
}
