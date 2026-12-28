/**
 * PIN — только UI-замок. Он НЕ является источником ключа шифрования:
 * DEK обёрнут аппаратным ключом Keystore (см. db/crypto.ts), а этот модуль
 * лишь решает, можно ли показать уже расшифрованное содержимое.
 * Хеш PIN здесь нужен только чтобы не хранить PIN открытым в meta;
 * защита от офлайн-подбора для замка не требуется — его роль честно ограничена
 * моделью угроз (T-01: посторонний у разблокированного телефона).
 */

const enc = new TextEncoder();

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 12;
export const LOCK_AFTER_MS = 2 * 60 * 1000;
export const MAX_ATTEMPTS_BEFORE_DELAY = 5;

export function isValidPinFormat(pin: string): boolean {
  return pin.length >= PIN_MIN_LENGTH && pin.length <= PIN_MAX_LENGTH && /^\d+$/.test(pin);
}

/** Соль + PBKDF2 из PIN. Результат хранится в meta рядом с параметрами KDF. */
export async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    base,
    256,
  );
  return b64(new Uint8Array(bits));
}

export function newPinSalt(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(16));
}

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};

/** Нарастающая задержка после неверных попыток: 0, 0, …, 2с, 5с, 15с, 30с, 60с… */
export function delayAfterFailures(failures: number): number {
  if (failures < MAX_ATTEMPTS_BEFORE_DELAY) return 0;
  const extra = failures - MAX_ATTEMPTS_BEFORE_DELAY;
  return Math.min(60_000, 2_000 * 2 ** extra);
}

export interface LockState {
  failures: number;
  lockedUntil: number; // epoch ms; 0 = не заблокировано по попыткам
}

export function initialLockState(): LockState {
  return { failures: 0, lockedUntil: 0 };
}

export function registerFailure(state: LockState, now: number): LockState {
  const failures = state.failures + 1;
  const delay = delayAfterFailures(failures);
  return { failures, lockedUntil: delay > 0 ? now + delay : 0 };
}

export function registerSuccess(): LockState {
  return initialLockState();
}

export function isLockedByAttempts(state: LockState, now: number): boolean {
  return state.lockedUntil > now;
}

/** Пора ли блокировать по простою: true, если с последнего действия прошло ≥ LOCK_AFTER_MS. */
export function shouldAutoLock(lastActivityMs: number, now: number): boolean {
  return now - lastActivityMs >= LOCK_AFTER_MS;
}
