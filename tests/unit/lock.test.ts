import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  delayAfterFailures,
  hashPin,
  initialLockState,
  isLockedByAttempts,
  isValidPinFormat,
  newPinSalt,
  registerFailure,
  registerSuccess,
  shouldAutoLock,
  LOCK_AFTER_MS,
} from '../../src/core/lock';

describe('core/lock', () => {
  test('формат PIN: 4–12 цифр', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('123456789012')).toBe(true);
    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('1234567890123')).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);
    expect(isValidPinFormat('')).toBe(false);
  });

  test('хеш детерминирован для той же соли и чувствителен к PIN', async () => {
    const salt = newPinSalt();
    const a = await hashPin('1234', salt);
    const b = await hashPin('1234', salt);
    const c = await hashPin('1235', salt);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  test('первые 4 ошибки без задержки, дальше нарастающая', () => {
    expect(delayAfterFailures(1)).toBe(0);
    expect(delayAfterFailures(4)).toBe(0);
    expect(delayAfterFailures(5)).toBeGreaterThan(0);
    expect(delayAfterFailures(6)).toBeGreaterThan(delayAfterFailures(5));
    expect(delayAfterFailures(20)).toBeLessThanOrEqual(60_000);
  });

  test('registerFailure блокирует, registerSuccess сбрасывает', () => {
    let s = initialLockState();
    const now = 1_000_000;
    for (let i = 0; i < 5; i++) s = registerFailure(s, now);
    expect(isLockedByAttempts(s, now)).toBe(true);
    expect(isLockedByAttempts(s, now + 120_000)).toBe(false);
    expect(registerSuccess()).toEqual(initialLockState());
  });

  test('автоблокировка по простою 2 минуты (property)', () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), (last) => {
        expect(shouldAutoLock(last, last + LOCK_AFTER_MS - 1)).toBe(false);
        expect(shouldAutoLock(last, last + LOCK_AFTER_MS)).toBe(true);
      }),
    ));
});
