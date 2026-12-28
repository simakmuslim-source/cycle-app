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
}>('Keystore');

export const androidKeystore: Keystore = {
  async wrap(raw) {
    return (await native.wrap({ raw: b64(raw) })).wrapped;
  },
  async unwrap(w) {
    return unb64((await native.unwrap({ wrapped: w })).raw);
  },
  async isHardwareBacked() {
    return (await native.isHardwareBacked()).value;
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
  };
}
