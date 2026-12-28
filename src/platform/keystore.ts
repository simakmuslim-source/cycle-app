import { registerPlugin } from '@capacitor/core';

/**
 * Обёртка DEK аппаратным ключом Android Keystore / iOS Keychain.
 * PIN — только UI-замок: источником ключа он никогда не является
 * (4 цифры = 10^4 вариантов, офлайн-перебор за секунды).
 */
export interface Keystore {
  wrap(rawDek: Uint8Array): Promise<string>;
  unwrap(wrapped: string): Promise<Uint8Array>;
  isHardwareBacked(): Promise<boolean>;
  /**
   * Удалить ключ под alias и создать свежий. Нужен только при
   * восстановлении после инвалидации: мёртвый ключ иначе не даст
   * выполнить повторный wrap. Записи приложения не затрагивает.
   */
  recreateKey(): Promise<void>;
}

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

const native = registerPlugin<{
  wrap(p: { raw: string }): Promise<{ wrapped: string }>;
  unwrap(p: { wrapped: string }): Promise<{ raw: string }>;
  isHardwareBacked(): Promise<{ value: boolean }>;
  recreateKey(): Promise<{ ok: boolean }>;
}>('Keystore');

function keystoreError(e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e);
  // Нативный плагин помечает инвалидацию ключа словом keyInvalidated —
  // UI покажет восстановление из копии, а не общий отказ.
  return msg.includes('keyInvalidated') ? new Error('err.keyInvalidated') : e instanceof Error ? e : new Error(msg);
}

export const androidKeystore: Keystore = {
  async wrap(raw) {
    try {
      return (await native.wrap({ raw: b64(raw) })).wrapped;
    } catch (e) {
      throw keystoreError(e);
    }
  },
  async unwrap(w) {
    try {
      return unb64((await native.unwrap({ wrapped: w })).raw);
    } catch (e) {
      throw keystoreError(e);
    }
  },
  async isHardwareBacked() {
    return (await native.isHardwareBacked()).value;
  },
  async recreateKey() {
    try {
      await native.recreateKey();
    } catch (e) {
      throw keystoreError(e);
    }
  },
};

/** Только для тестов и веб-витрины. В проде вызов запрещён. */
export function memoryKeystore(): Keystore {
  if ((import.meta as { env?: { PROD?: boolean } }).env?.PROD) {
    throw new Error('keystore: память-заглушка в проде запрещена');
  }
  const store = new Map<string, Uint8Array>();
  let n = 0;
  return {
    async wrap(raw) {
      const id = `dev:${n++}`;
      store.set(id, raw.slice());
      return id;
    },
    async unwrap(w) {
      const v = store.get(w);
      if (!v) throw new Error('keystore: ключ не найден');
      return v.slice();
    },
    async isHardwareBacked() {
      return false;
    },
    async recreateKey() {
      // Память-заглушка: alias не инвалидируется, пересоздавать нечего.
    },
  };
}
