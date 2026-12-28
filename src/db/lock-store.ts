import { db } from './schema';
import type { PinSlot, PinSlots, PinSlotStore } from '../core/session';
import { createPinSlots } from '../core/session';

/** Совместимость: одиночный слот (старая запись одного PIN). */
export interface PinRecord {
  salt: string; // base64
  hash: string; // base64, PBKDF2 из PIN (только для UI-замка, не ключ данных)
}

export type { PinSlot, PinSlots };

export interface LockSettings {
  pinEnabled: boolean;
  idleMs: number;
}

const SLOTS_KEY = 'pinSlots';
const LEGACY_KEY = 'pin';

function isSlot(v: unknown): v is PinSlot {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.salt === 'string' &&
    o.salt.length > 0 &&
    typeof o.hash === 'string' &&
    o.hash.length > 0
  );
}

function isSlots(v: unknown): v is PinSlots {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return isSlot(o.a) && isSlot(o.b);
}

/**
 * Хранилище двух слотов PIN. На диске всегда одна запись одинаковой
 * формы: {a:{salt,hash}, b:{salt,hash}} — без поля режима.
 *
 * Старая одиночная запись (ключ 'pin') мигрируется при чтении:
 * legacy-слот становится первым, второй получает случайный
 * неизвестный PIN той же формы. Один и тот же PIN никогда не
 * копируется в оба слота — иначе он совпадал бы сразу с обоими
 * и мог бы открыть запасную сессию вместо основной.
 *
 * Миграция пишется обратно в хранилище (одна запись той же формы),
 * чтобы следующий запуск уже видел пару слотов.
 */
export const pinSlotStore: PinSlotStore = {
  async load(): Promise<PinSlots | null> {
    const row = await db.meta.get(SLOTS_KEY);
    const v = row?.value;
    if (isSlots(v)) return v;
    const legacy = await db.meta.get(LEGACY_KEY);
    const lv = legacy?.value;
    if (isSlot(lv)) {
      // Второй слот той же формы со случайным PIN, которого никто не
      // знает: проверка по нему не совпадёт ни с одним введённым кодом,
      // кроме случайно угаданного. Основной PIN при этом не дублируется.
      const migrated = await createPinSlotsFromLegacy(lv);
      await pinSlotStore.save(migrated);
      return migrated;
    }
    return null;
  },
  async save(slots: PinSlots): Promise<void> {
    await db.meta.put({ key: SLOTS_KEY, value: slots });
    await db.meta.delete(LEGACY_KEY);
  },
  async clear(): Promise<void> {
    await db.meta.delete(SLOTS_KEY);
    await db.meta.delete(LEGACY_KEY);
  },
};

async function createPinSlotsFromLegacy(legacy: PinSlot): Promise<PinSlots> {
  // createPinSlots хэширует заданный PIN; для миграции нужен слот b
  // со случайным кодом. PIN для слота a не пересоздаём — legacy остаётся как есть.
  const fresh = await createPinSlots('0000');
  return { a: legacy, b: fresh.b };
}

/** Совместимые обёртки для старого кода (одиночный слот). */
export async function getPinRecord(): Promise<PinRecord | null> {
  const slots = await pinSlotStore.load();
  return slots ? slots.a : null;
}

export async function setPinRecord(rec: PinRecord): Promise<void> {
  const existing = await pinSlotStore.load();
  const b: PinSlot = existing?.b ?? (await createPinSlots('0000')).b;
  await pinSlotStore.save({ a: rec, b });
}

export async function clearPinRecord(): Promise<void> {
  await pinSlotStore.clear();
}

export async function getLockSettings(): Promise<LockSettings> {
  const row = await db.meta.get('lockSettings');
  const v = row?.value as Partial<LockSettings> | undefined;
  return { pinEnabled: v?.pinEnabled ?? false, idleMs: v?.idleMs ?? 120_000 };
}

export async function setLockSettings(s: LockSettings): Promise<void> {
  await db.meta.put({ key: 'lockSettings', value: s });
}

export { isSlot, isSlots };
