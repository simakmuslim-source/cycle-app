import 'fake-indexeddb/auto';
import * as fc from 'fast-check';
import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../../src/db/schema';
import {
  initCrypto,
  seal,
  open,
  exportBackup,
  importBackup,
  restoreDekFromBackup,
} from '../../src/db/crypto';
import { memoryKeystore } from '../../src/platform/keystore';
import * as repo from '../../src/db/repo';
import { toEpochDay, type EpochDay } from '../../src/core/time';

const ks = memoryKeystore();

beforeEach(async () => {
  await db.delete();
  await db.open();
  await repo.destroy();
  await initCrypto(ks);
});

describe('db/crypto + db/repo', () => {
  test('round-trip шифрования', async () => {
    const p = { t: 'day', v: 1, date: '2027-03-12', symptoms: ['pain'] } as const;
    expect(await open(await seal(p))).toEqual(p);
  });

  test('подмена шифртекста обнаруживается (GCM)', async () => {
    const b = await seal({ t: 'profile', v: 1, mode: 'natural', luteal: 14, fallbackLength: 28 });
    const bad = { ...b, ct: b.ct.slice(0, -4) + 'AAAA' };
    await expect(open(bad)).rejects.toThrow();
  });

  test('неверная парольная фраза не открывает бэкап', async () => {
    await repo.markStart(toEpochDay('2027-01-05'));
    const file = await exportBackup('правильная фраза');
    await expect(importBackup(file, 'другая фраза')).rejects.toThrow();
  });

  test('экспорт → стирание → импорт возвращает данные', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 3000 }), { minLength: 1, maxLength: 8 }),
        async (offsets) => {
          await repo.destroy();
          await initCrypto(ks);
          const base = toEpochDay('2025-01-01');
          for (const o of offsets) {
            await repo.markStart((base + o) as EpochDay);
          }
          const before = await repo.starts();
          const file = await exportBackup('фраза для копии');
          await repo.destroy();
          await initCrypto(ks);
          expect(await repo.starts()).toEqual([]);
          await repo.importPayloads(await importBackup(file, 'фраза для копии'));
          expect(await repo.starts()).toEqual(before);
        },
      ),
      { numRuns: 8 },
    );
  });

  test('импорт идемпотентен', async () => {
    await repo.markStart(toEpochDay('2027-02-01'));
    const file = await exportBackup('фраза');
    await repo.importPayloads(await importBackup(file, 'фраза'));
    await repo.importPayloads(await importBackup(file, 'фраза'));
    expect((await repo.starts()).length).toBe(1);
  });

  test('восстановление DEK из бэкапа при мёртвой Keystore-обёртке', async () => {
    await repo.markStart(toEpochDay('2027-01-05'));
    const file = await exportBackup('фраза для копии');
    // Портим обёртку DEK в meta — initCrypto больше не сможет её открыть.
    const { db } = await import('../../src/db/schema');
    await db.meta.put({ key: 'dek', value: 'битая-обёртка' });
    await expect(initCrypto(ks)).rejects.toThrow('err.keyInvalidated');
    // Восстановление тем же DEK из копии: записи снова читаются.
    const payloads = await restoreDekFromBackup(ks, file, 'фраза для копии');
    expect(payloads.length).toBeGreaterThan(0);
    repo.resetCache();
    expect(await repo.starts()).toEqual([toEpochDay('2027-01-05')]);
  });

  test('после паника-стирания старые блобы не читаются', async () => {
    const b = await seal({ t: 'profile', v: 1, mode: 'natural', luteal: 14, fallbackLength: 28 });
    await repo.destroy();
    await initCrypto(ks);
    await expect(open(b)).rejects.toThrow();
  });

  test('неверная фраза при восстановлении не трогает обёртку и записи', async () => {
    await repo.markStart(toEpochDay('2027-01-05'));
    const file = await exportBackup('верная фраза');
    const { db } = await import('../../src/db/schema');
    const before = (await db.meta.get('dek'))?.value;
    const recordsBefore = (await db.records.toArray()).map((r) => r.blob);
    await expect(restoreDekFromBackup(ks, file, 'неверная фраза')).rejects.toThrow();
    // Обёртка и записи байт-в-байт как были: ничего не перезаписано.
    expect((await db.meta.get('dek'))?.value).toBe(before);
    expect((await db.records.toArray()).map((r) => r.blob)).toEqual(recordsBefore);
    // И текущим DEK данные по-прежнему читаются.
    repo.resetCache();
    expect(await repo.starts()).toEqual([toEpochDay('2027-01-05')]);
  });
});
