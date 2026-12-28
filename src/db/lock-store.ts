import { db } from './schema';

export interface PinRecord {
  salt: string; // base64
  hash: string; // base64, PBKDF2 из PIN (только для UI-замка, не ключ данных)
}

export interface LockSettings {
  pinEnabled: boolean;
  idleMs: number;
}

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

export async function getPinRecord(): Promise<PinRecord | null> {
  const row = await db.meta.get('pin');
  return (row?.value as PinRecord | undefined) ?? null;
}

export async function setPinRecord(rec: PinRecord): Promise<void> {
  await db.meta.put({ key: 'pin', value: rec });
}

export async function clearPinRecord(): Promise<void> {
  await db.meta.delete('pin');
}

export async function getLockSettings(): Promise<LockSettings> {
  const row = await db.meta.get('lockSettings');
  const v = row?.value as Partial<LockSettings> | undefined;
  return { pinEnabled: v?.pinEnabled ?? false, idleMs: v?.idleMs ?? 120_000 };
}

export async function setLockSettings(s: LockSettings): Promise<void> {
  await db.meta.put({ key: 'lockSettings', value: s });
}

export { b64, unb64 };
