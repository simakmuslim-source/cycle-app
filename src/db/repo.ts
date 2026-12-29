import { db } from './schema';
import { seal, open, wipeAll, isEphemeralSession, assertPrimarySession } from './crypto';
import { migratePayload, naturalKey, type ISODate, type Payload } from './types';
import { toEpochDay, toISO, type EpochDay } from '../core/time';
import { buildOwnExport } from '../core/importer';
import type { TempPoint } from '../core/bbt';
import * as ephemeral from './ephemeral-repo';

/**
 * Единая точка доступа экранов к записям. Маршрутизация зависит от
 * сессии и больше ни от чего:
 * - основная сессия: зашифрованная постоянная БД (IndexedDB), как раньше;
 * - запасная сессия: только in-memory репозиторий ephemeral-repo.ts.
 *
 * Запасная сессия не открывает настоящие blob'ы и не пишет в
 * постоянную БД вообще: db.records/db.meta в ней не вызываются.
 * Постоянные операции (wipeAll, exportBackup) дополнительно
 * запрещены assertPrimarySession в crypto.ts.
 */

let cache: Map<string, { id: string; p: Payload }> | null = null;

/**
 * Версия данных и кэш производных выборок (Sprint 15).
 * Каждая запись/удаление увеличивает версию; выборки (периоды, дни,
 * точки БТТ) пересобираются только при смене версии. Возвращаемые
 * массивы — замороженные снимки на версию: вызывающие не должны их
 * мутировать (экраны только читают и сортируют копии при необходимости).
 * Кэш живёт только в памяти процесса и сбрасывается вместе с `cache`.
 */
let dataVersion = 0;
let derivedCache: {
  version: number;
  periods?: PeriodRange[];
  starts?: EpochDay[];
  days?: DayPayload[];
  temps?: TempPoint[];
} | null = null;

/** Сброс кеша расшифрованных записей после смены DEK (восстановление из копии). */
export function resetCache(): void {
  cache = null;
  dataVersion++;
  derivedCache = null;
  ephemeral.resetEphemeralRepo();
}

function touch(): void {
  dataVersion++;
}

function derived() {
  if (!derivedCache || derivedCache.version !== dataVersion) {
    derivedCache = { version: dataVersion };
  }
  return derivedCache;
}

async function loadPrimary(): Promise<Map<string, { id: string; p: Payload }>> {
  if (cache) return cache;
  const rows = await db.records.toArray();
  // Строгая загрузка: битая или чужая запись в основной сессии — это
  // потеря данных, о ней нужно знать, а не молча пропускать.
  const payloads = await Promise.all(
    rows.map(async (r) => ({ id: r.id, p: migratePayload(await open<Payload>(r.blob)) })),
  );
  cache = new Map(payloads.map((r) => [naturalKey(r.p), r]));
  return cache;
}

export async function load(): Promise<Map<string, { id: string; p: Payload }>> {
  if (isEphemeralSession()) return ephemeral.load();
  return loadPrimary();
}

export async function upsert(p: Payload): Promise<void> {
  if (isEphemeralSession()) return ephemeral.upsert(p);
  const m = await loadPrimary();
  const k = naturalKey(p);
  const id = m.get(k)?.id ?? crypto.randomUUID();
  await db.records.put({ id, blob: await seal(p) });
  m.set(k, { id, p });
  touch();
}

export async function remove(p: Payload): Promise<void> {
  if (isEphemeralSession()) return ephemeral.remove(p);
  const m = await loadPrimary();
  const row = m.get(naturalKey(p));
  if (!row) return;
  await db.records.delete(row.id);
  m.delete(naturalKey(p));
  touch();
}

/** Единственное место, где ISO превращается в EpochDay. */
export async function starts(): Promise<EpochDay[]> {
  if (isEphemeralSession()) return ephemeral.starts();
  if (derived().starts) return derived().starts as EpochDay[];
  const m = await loadPrimary();
  // После await версия могла смениться (параллельная запись): снимок
  // пишем в актуальный объект кэша, а не в захваченный до загрузки.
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

/** Все периоды одним отсортированным списком — для календаря и фаз. */
export async function periods(): Promise<PeriodRange[]> {
  if (isEphemeralSession()) return ephemeral.periods();
  if (derived().periods) return derived().periods as PeriodRange[];
  const m = await loadPrimary();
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
  if (isEphemeralSession()) return ephemeral.getDay(day);
  const m = await loadPrimary();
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
  if (isEphemeralSession()) return ephemeral.listDays();
  if (derived().days) return derived().days as DayPayload[];
  const m = await loadPrimary();
  derived().days = [...m.values()]
    .map((r) => r.p)
    .filter((p): p is DayPayload => p.t === 'day')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return derived().days as DayPayload[];
}

/**
 * Точки БТТ по возрастанию дня — специализированный запрос для графиков
 * (Sprint 15): экранам «Сегодня» и календаря не нужен весь дневник с
 * симптомами и заметками, только температура по дням.
 */
export async function tempPoints(): Promise<TempPoint[]> {
  if (isEphemeralSession()) return ephemeral.tempPoints();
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
  if (isEphemeralSession()) return ephemeral.getPill(day, scheme);
  const m = await loadPrimary();
  const row = m.get(`pill:${toISO(day)}:${scheme}`);
  return row && row.p.t === 'pill' ? row.p : null;
}

export async function putPill(p: PillPayload): Promise<void> {
  await upsert(p);
}

export async function importPayloads(
  list: Payload[],
): Promise<{ added: number; skipped: number }> {
  if (isEphemeralSession()) return ephemeral.importPayloads(list);
  // Пакетная запись (Sprint 15): все записи шифруются заранее, затем
  // пишутся одной транзакцией IndexedDB вместо отдельной транзакции
  // на каждую запись. Семантика added/skipped прежняя: запись с
  // неизвестной версией пропускается, остальные импортируются.
  const m = await loadPrimary();
  let added = 0;
  let skipped = 0;
  const rows: { id: string; blob: Awaited<ReturnType<typeof seal>> }[] = [];
  for (const p of list) {
    try {
      const migrated = migratePayload(p);
      const k = naturalKey(migrated);
      const id = m.get(k)?.id ?? crypto.randomUUID();
      rows.push({ id, blob: await seal(migrated) });
      m.set(k, { id, p: migrated });
      added++;
    } catch {
      skipped++;
    }
  }
  if (rows.length > 0) {
    try {
      await db.records.bulkPut(rows);
    } catch (e) {
      // Запись не состоялась, а in-memory карта уже обновлена: сбрасываем
      // её, чтобы следующее чтение честно перечитало базу с диска.
      cache = null;
      dataVersion++;
      derivedCache = null;
      throw e;
    }
    touch();
  }
  return { added, skipped };
}

/**
 * Открытый экспорт истории (без парольной фразы): периоды и дни в JSON.
 * Это НЕ резервная копия: файл не шифруется, его читают и другие приложения.
 */
export async function exportOwn(): Promise<string> {
  if (isEphemeralSession()) return ephemeral.exportOwn();
  const m = await loadPrimary();
  const all = [...m.values()].map((r) => r.p);
  return buildOwnExport(all, all);
}

export async function destroy(): Promise<void> {
  // Паника-стирание — только основная сессия. В запасной оно запрещено:
  // иначе кнопка стирания могла бы уничтожить настоящие данные.
  assertPrimarySession('destroy');
  await wipeAll();
  cache = null;
  dataVersion++;
  derivedCache = null;
}
