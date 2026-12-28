/**
 * Сессия доступа: два слота проверки PIN-кода всегда одинаковой формы.
 *
 * Форма записи на диске не различает, какой слот «главный»: нет поля
 * режима, нет признака запасного PIN-кода в имени ключа, длине или
 * структуре. Оба слота создаются при первом включении PIN — второй
 * объясним как остаток ротации при смене кода.
 *
 * Этот модуль — чистая логика поверх интерфейса хранилища слотов:
 * он не знает про Dexie, виджет, уведомления и репозиторий записей.
 * Решение о доступе возвращает только внутреннее значение для App;
 * в интерфейс и на диск оно не пишется.
 */
import { hashPin } from './lock';

export interface PinSlot {
  salt: string; // base64, 16 байт
  hash: string; // base64, PBKDF2-HMAC-SHA256 из PIN
}

export interface PinSlots {
  a: PinSlot;
  b: PinSlot;
}

export type AccessKind = 'primary' | 'secondary';

/** Время проверки одного слота не должно зависеть от результата. */
export interface PinSlotStore {
  load(): Promise<PinSlots | null>;
  save(slots: PinSlots): Promise<void>;
  clear(): Promise<void>;
}

export interface PinVerifier {
  hash(pin: string, saltB64: string): Promise<string>;
}

const defaultVerifier: PinVerifier = {
  async hash(pin, saltB64) {
    const bytes = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
    const salt = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as unknown as Uint8Array<ArrayBuffer>;
    return hashPin(pin, salt);
  },
};

function timingSafeEqualText(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * Проверить PIN по ОБОИМ слотам всегда: сначала вычисляются оба хеша,
 * затем сравниваются оба без раннего выхода. Неверный PIN, запасной PIN
 * и основной PIN проходят один и тот же путь вычислений; наружу
 * возвращается только булево «доступ разрешён» и внутренняя метка,
 * нужная App, чтобы не читать настоящий репозиторий в запасной сессии.
 *
 * Если оба слота совпали (один и тот же PIN задан в обоих — так бывает
 * только при ручной порче хранилища), доступ даётся как основной:
 * запасной путь никогда не должен выигрывать у основного.
 */
export async function verifyPin(
  pin: string,
  slots: PinSlots,
  verifier: PinVerifier = defaultVerifier,
): Promise<{ granted: boolean; kind: AccessKind | null }> {
  const [ha, hb] = await Promise.all([
    verifier.hash(pin, slots.a.salt),
    verifier.hash(pin, slots.b.salt),
  ]);
  const matchA = timingSafeEqualText(ha, slots.a.hash);
  const matchB = timingSafeEqualText(hb, slots.b.hash);
  if (matchA) return { granted: true, kind: 'primary' };
  if (matchB) return { granted: true, kind: 'secondary' };
  return { granted: false, kind: null };
}

/** Одинаковая форма слотов: одни ключи, одинаковая длина hash и salt. */
export function sameSlotShape(x: PinSlot, y: PinSlot): boolean {
  const kx = Object.keys(x).sort();
  const ky = Object.keys(y).sort();
  return (
    kx.length === ky.length &&
    kx.every((k, i) => k === ky[i]) &&
    x.salt.length === y.salt.length &&
    x.hash.length === y.hash.length
  );
}

const toB64 = (u: Uint8Array): string => {
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};

/** Случайный PIN-код в том же формате, что задаёт пользователь (4–12 цифр). */
export function randomPinCode(
  randomInt?: (maxExclusive: number) => number,
): string {
  const next = randomInt ?? ((n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n);
  const len = 4 + next(9); // 4..12 цифр — как у пользовательского PIN
  let pin = '';
  for (let i = 0; i < len; i++) pin += String(next(10));
  return pin;
}

/**
 * Создать пару слотов: первый — для заданного PIN, второй — для
 * запасного PIN ротации. Если запасной не передан, второй слот
 * получает случайный PIN (он не записывается никуда и не показывается;
 * слот существует всегда, поэтому его наличие ничего не доказывает).
 */
export async function createPinSlots(
  primaryPin: string,
  secondaryPin?: string,
  makeSalt?: () => Uint8Array<ArrayBuffer>,
  randomPin?: () => string,
): Promise<PinSlots> {
  const saltOf = makeSalt ?? (() => crypto.getRandomValues(new Uint8Array(16)));
  const second = secondaryPin ?? randomPin?.() ?? randomPinCode();
  const sa = saltOf();
  const sb = saltOf();
  return {
    a: { salt: toB64(sa), hash: await hashPin(primaryPin, sa) },
    b: { salt: toB64(sb), hash: await hashPin(second, sb) },
  };
}

/**
 * Заменить запасной слот новым PIN-кодом, основной не трогая.
 * Если запасной PIN не передан — слот получает случайный неизвестный
 * код: форма записи та же, известный запасной PIN исчезает.
 */
export async function replaceSecondarySlot(
  slots: PinSlots,
  secondaryPin?: string,
  makeSalt?: () => Uint8Array<ArrayBuffer>,
  randomPin?: () => string,
): Promise<PinSlots> {
  const fresh = await createPinSlots(secondaryPin ?? '0000', secondaryPin, makeSalt, randomPin);
  return { a: slots.a, b: fresh.b };
}

/**
 * Сменить основной PIN, запасной слот не трогая: прежний запасной
 * PIN продолжает работать, как работал до смены.
 */
export async function replacePrimarySlot(
  slots: PinSlots,
  primaryPin: string,
  makeSalt?: () => Uint8Array<ArrayBuffer>,
): Promise<PinSlots> {
  const fresh = await createPinSlots(primaryPin, '0000', makeSalt, () => '0000');
  return { a: fresh.a, b: slots.b };
}
