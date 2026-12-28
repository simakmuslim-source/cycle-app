import { db, type EncBlob } from './schema';
import type { Keystore } from '../platform/keystore';
import type { Payload } from './types';

const enc = new TextEncoder();
const dec = new TextDecoder();
const AAD = enc.encode('cycle-record-v1');
export const KDF_ITERATIONS = 600_000; // OWASP: PBKDF2-HMAC-SHA256

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
const rnd = (n: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(n));

let dek: CryptoKey | null = null;
const key = (): CryptoKey => {
  if (!dek) throw new Error('crypto: initCrypto не вызван');
  return dek;
};

/**
 * Запасная сессия: данных на диске у неё НЕТ вообще. Никакого DEK
 * (ни в meta, ни в Keystore, ни в памяти): репозиторий в этой сессии
 * работает только с in-memory копией, а криптографические операции
 * постоянного хранилища запрещены и падают с ошибкой. Поэтому
 * запасная сессия физически не может ни прочитать настоящие записи,
 * ни изменить их, ни оставить след в IndexedDB/meta/SharedPreferences.
 * После блокировки или перезапуска контекст забывается целиком.
 */
let ephemeralActive = false;

export function initEphemeralSession(): void {
  dek = null;
  ephemeralActive = true;
}

export function isEphemeralSession(): boolean {
  return ephemeralActive;
}

/** Забыть запасную сессию (блокировка в ней). DEK основной сессии не трогаем. */
export function clearEphemeralSession(): void {
  ephemeralActive = false;
}

/**
 * Запрет постоянных операций в запасной сессии. Вызывается на каждой
 * границе записи/чтения постоянной БД: лучше упасть с внутренней
 * ошибкой, чем случайно записать в настоящую базу или прочитать её.
 */
export function assertPrimarySession(action: string): void {
  if (ephemeralActive) {
    throw new Error(`crypto: операция «${action}» запрещена в запасной сессии`);
  }
}

const importDek = (raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);

/** Загружает DEK из Keystore-обёртки или создаёт новый. PIN в этом не участвует. */
export async function initCrypto(ks: Keystore): Promise<void> {
  assertPrimarySession('initCrypto');
  const row = await db.meta.get('dek');
  if (row) {
    try {
      dek = await importDek((await ks.unwrap(row.value as string)) as Uint8Array<ArrayBuffer>);
    } catch {
      // Ключ Keystore инвалидирован (смена блокировки экрана и т.п.):
      // данные на месте, но открыть их может только резервная копия.
      throw new Error('err.keyInvalidated');
    }
    return;
  }
  const fresh = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', fresh)) as Uint8Array<ArrayBuffer>;
  await db.meta.put({ key: 'dek', value: await ks.wrap(raw) });
  raw.fill(0);
  dek = fresh;
}

async function sealWith(k: CryptoKey, obj: unknown): Promise<EncBlob> {
  const iv = rnd(12);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: AAD },
    k,
    enc.encode(JSON.stringify(obj)),
  );
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

async function openWith<T>(k: CryptoKey, b: EncBlob): Promise<T> {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(b.iv), additionalData: AAD },
    k,
    unb64(b.ct),
  );
  return JSON.parse(dec.decode(pt)) as T;
}

export const seal = (obj: unknown): Promise<EncBlob> => sealWith(key(), obj);
export const open = <T>(b: EncBlob): Promise<T> => openWith<T>(key(), b);

async function kekFrom(
  pass: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

export interface BackupFile {
  format: 'cycle-backup';
  v: 1;
  kdf: { salt: string; iterations: number };
  wrap: EncBlob;
  records: EncBlob[];
}

/** Конверт: DEK обёрнут ключом из парольной фразы, записи остаются под DEK. */
export async function exportBackup(passphrase: string): Promise<BackupFile> {
  assertPrimarySession('exportBackup');
  const salt = rnd(16);
  const iv = rnd(12);
  const kek = await kekFrom(passphrase, salt, KDF_ITERATIONS);
  const wrapped = await crypto.subtle.wrapKey('raw', key(), kek, { name: 'AES-GCM', iv });
  return {
    format: 'cycle-backup',
    v: 1,
    kdf: { salt: b64(salt), iterations: KDF_ITERATIONS },
    wrap: { iv: b64(iv), ct: b64(new Uint8Array(wrapped)) },
    records: (await db.records.toArray()).map((r) => r.blob),
  };
}

/**
 * Восстановление DEK из бэкапа, когда Keystore-обёртка больше не
 * открывается (ключ инвалидирован сменой блокировки экрана и т.п.).
 * Порядок важен для безопасности и атомарности:
 * 1) Расшифровываем DEK парольной фразой и проверяем ВСЕ записи копии.
 *    Неверная фраза или битая копия падают здесь — до любых записей в БД,
 *    исходная (пусть и мёртвая) обёртка и все записи остаются как были.
 * 2) Пересоздаём ключ под alias: инвалидированный ключ иначе не даст
 *    выполнить повторный wrap (на Android 11 это единственный путь).
 * 3) Оборачиваем тот же DEK свежим ключом и пишем обёртку в meta.
 *    Записи не перешифровываются и не теряются.
 */
export async function restoreDekFromBackup(
  ks: Keystore,
  file: BackupFile,
  passphrase: string,
): Promise<Payload[]> {
  assertPrimarySession('restoreDekFromBackup');
  if (file.format !== 'cycle-backup' || file.v !== 1) {
    throw new Error('backup: неизвестный формат');
  }
  const kek = await kekFrom(passphrase, unb64(file.kdf.salt), file.kdf.iterations);
  const backupDek = await crypto.subtle.unwrapKey(
    'raw',
    unb64(file.wrap.ct),
    kek,
    { name: 'AES-GCM', iv: unb64(file.wrap.iv) },
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
  // Проверка до записи: все записи бэкапа открываются этим DEK.
  const payloads = await Promise.all(file.records.map((b) => openWith<Payload>(backupDek, b)));
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', backupDek)) as Uint8Array<ArrayBuffer>;
  try {
    // Шаг 2 — только после успешной проверки копии (неверная фраза выше
    // не должна ничего менять: ни обёртку, ни ключ Keystore).
    await ks.recreateKey();
    await db.meta.put({ key: 'dek', value: await ks.wrap(raw) });
  } finally {
    raw.fill(0);
  }
  dek = backupDek;
  return payloads;
}

export async function importBackup(
  file: BackupFile,
  passphrase: string,
): Promise<Payload[]> {
  if (file.format !== 'cycle-backup' || file.v !== 1) {
    throw new Error('backup: неизвестный формат');
  }
  const kek = await kekFrom(passphrase, unb64(file.kdf.salt), file.kdf.iterations);
  const backupDek = await crypto.subtle.unwrapKey(
    'raw',
    unb64(file.wrap.ct),
    kek,
    { name: 'AES-GCM', iv: unb64(file.wrap.iv) },
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  return Promise.all(file.records.map((b) => openWith<Payload>(backupDek, b)));
}

/** Паника-стирание: уничтожаем ключ, а не «перезаписываем байты». */
export async function wipeAll(): Promise<void> {
  assertPrimarySession('wipeAll');
  await db.transaction('rw', db.records, db.meta, async () => {
    await db.records.clear();
    await db.meta.delete('dek');
  });
  dek = null;
}
