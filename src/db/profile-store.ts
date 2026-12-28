import { db } from './schema';
import type { Mode } from '../core/cycle/predict';
import type { Payload } from './types';
import { migratePayload } from './types';
import { open, seal } from './crypto';

export interface Profile {
  mode: Mode;
  luteal: number;
  fallbackLength: number;
}

export const DEFAULT_PROFILE: Profile = {
  mode: 'natural',
  luteal: 14,
  fallbackLength: 28,
};

/**
 * Профиль хранится как обычная зашифрованная запись (payload profile),
 * а не в meta: meta в проекте не шифруется, и режим — тоже личные данные.
 */
export async function getProfile(): Promise<Profile> {
  const rows = await db.records.toArray();
  for (const r of rows) {
    try {
      const p = migratePayload(await open<Payload>(r.blob));
      if (p.t === 'profile') {
        return { mode: p.mode, luteal: p.luteal, fallbackLength: p.fallbackLength };
      }
    } catch {
      // Чужая/повреждённая запись не должна ломать чтение профиля.
    }
  }
  return { ...DEFAULT_PROFILE };
}

export async function setProfile(profile: Profile): Promise<void> {
  // Одна запись профиля на всю базу: сначала удаляем старую, затем пишем новую.
  const rows = await db.records.toArray();
  for (const r of rows) {
    try {
      const p = migratePayload(await open<Payload>(r.blob));
      if (p.t === 'profile') await db.records.delete(r.id);
    } catch {
      // Повреждённую запись не трогаем.
    }
  }
  const payload: Payload = { t: 'profile', v: 1, ...profile };
  await db.records.put({ id: crypto.randomUUID(), blob: await seal(payload) });
}
