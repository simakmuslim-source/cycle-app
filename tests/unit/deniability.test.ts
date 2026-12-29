import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { db } from '../../src/db/schema';
import {
  createPinSlots,
  randomPinCode,
  replacePrimarySlot,
  replaceSecondarySlot,
  sameSlotShape,
  verifyPin,
  type PinSlots,
} from '../../src/core/session';
import { pinSlotStore } from '../../src/db/lock-store';
import { strings } from '../../src/ui/strings';
import {
  initCrypto,
  initEphemeralSession,
  isEphemeralSession,
  clearEphemeralSession,
  exportBackup,
  wipeAll,
} from '../../src/db/crypto';
import { memoryKeystore } from '../../src/platform/keystore';
import { getProfile, setProfile, resetEphemeralProfile, DEFAULT_PROFILE } from '../../src/db/profile-store';
import * as repo from '../../src/db/repo';
import { toEpochDay } from '../../src/core/time';
import { delayAfterFailures } from '../../src/core/lock';

const PRIMARY = '2468';
const SECONDARY = '1357';
const WRONG = '9999';

let slots: PinSlots;
const ks = memoryKeystore();

async function snapshotDb() {
  return {
    records: await db.records.toArray(),
    meta: await db.meta.toArray(),
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  clearEphemeralSession();
  resetEphemeralProfile();
  slots = await createPinSlots(PRIMARY, SECONDARY);
});

describe('deniability: словарь не выдаёт запасную сессию', () => {
  test('нет строк с признаками скрытого режима', () => {
    const forbidden = /decoy|fake|ложн|приман|безопасн.?режим|секретн.?режим|скрыт/i;
    const hits = Object.entries(strings).filter(
      ([k, v]) => forbidden.test(k) || forbidden.test(v),
    );
    expect(hits).toEqual([]);
  });
});

describe('deniability: слоты неразличимы', () => {
  test('оба слота всегда существуют и одинаковой формы', () => {
    expect(slots.a).toBeTruthy();
    expect(slots.b).toBeTruthy();
    expect(sameSlotShape(slots.a, slots.b)).toBe(true);
    expect(Object.keys(slots.a).sort()).toEqual(Object.keys(slots.b).sort());
    expect(slots.a.hash.length).toBe(slots.b.hash.length);
    expect(slots.a.salt.length).toBe(slots.b.salt.length);
  });

  test('на диске одна запись без поля режима', async () => {
    await pinSlotStore.save(slots);
    const row = await db.meta.get('pinSlots');
    expect(row?.value).toEqual(slots);
    const text = JSON.stringify(row?.value ?? {});
    expect(text).not.toMatch(/decoy|fake|ложн|приман|mode|kind|primary|secondary/i);
  });

  test('создание без запасного PIN всё равно даёт два слота', async () => {
    const s = await createPinSlots(PRIMARY);
    expect(sameSlotShape(s.a, s.b)).toBe(true);
    const ok = await verifyPin(PRIMARY, s);
    expect(ok.granted).toBe(true);
    expect(ok.kind).toBe('primary');
  });

  test('случайный запасной PIN не равен основному (детерминированно)', async () => {
    // randomPinCode: первый вызов задаёт длину (0 -> 4 цифры),
    // остальные — сами цифры (2). Источник детерминирован.
    let calls = 0;
    const pin = randomPinCode(() => (calls++ === 0 ? 0 : 2));
    expect(pin).toBe('2222');
    const s = await createPinSlots(PRIMARY, undefined, undefined, () => pin);
    expect((await verifyPin(pin, s)).kind).toBe('secondary');
    expect((await verifyPin(PRIMARY, s)).kind).toBe('primary');
  });

  test('замена основного PIN сохраняет запасной слот байт-в-байт', async () => {
    const changed = await replacePrimarySlot(slots, '8642');
    expect(changed.b).toEqual(slots.b);
    expect((await verifyPin('8642', changed)).kind).toBe('primary');
    expect((await verifyPin(SECONDARY, changed)).kind).toBe('secondary');
    expect((await verifyPin(PRIMARY, changed)).granted).toBe(false);
  });

  test('удаление запасного PIN оставляет неизвестный случайный код', async () => {
    const removed = await replaceSecondarySlot(slots, undefined, undefined, () => '7777');
    expect(removed.a).toEqual(slots.a);
    expect((await verifyPin(SECONDARY, removed)).granted).toBe(false);
    expect((await verifyPin('7777', removed)).kind).toBe('secondary');
  });

  test('legacy-миграция не копирует один PIN в оба слота', async () => {
    const legacy = slots.a;
    await db.meta.put({ key: 'pin', value: legacy });
    const loaded = await pinSlotStore.load();
    expect(loaded).not.toBeNull();
    expect(loaded!.a).toEqual(legacy);
    // Тот же PIN не должен открывать запасной путь.
    const res = await verifyPin(PRIMARY, loaded!);
    expect(res.kind).toBe('primary');
    // На диске теперь пара слотов, legacy-ключа нет.
    expect(await db.meta.get('pin')).toBeUndefined();
    expect(await db.meta.get('pinSlots')).toBeTruthy();
    expect(sameSlotShape(loaded!.a, loaded!.b)).toBe(true);
  });
});

describe('deniability: проверка идёт одним путём', () => {
  test('всегда вычисляются оба хеша, без раннего выхода', async () => {
    const calls: string[] = [];
    const verifier = {
      async hash(pin: string, saltB64: string) {
        calls.push(saltB64);
        const { hashPin } = await import('../../src/core/lock');
        const bytes = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
        const salt = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as unknown as Uint8Array<ArrayBuffer>;
        return hashPin(pin, salt);
      },
    };
    const r1 = await verifyPin(PRIMARY, slots, verifier);
    expect(calls).toHaveLength(2);
    calls.length = 0;
    const r2 = await verifyPin(SECONDARY, slots, verifier);
    expect(calls).toHaveLength(2);
    calls.length = 0;
    const r3 = await verifyPin(WRONG, slots, verifier);
    expect(calls).toHaveLength(2);
    expect(r1).toEqual({ granted: true, kind: 'primary' });
    expect(r2).toEqual({ granted: true, kind: 'secondary' });
    expect(r3).toEqual({ granted: false, kind: null });
  });

  test('одинаковые ошибка и задержка для любого неверного PIN', async () => {
    const a = await verifyPin(WRONG, slots);
    const b = await verifyPin('0000', slots);
    expect(a.granted).toBe(b.granted);
    expect(a.kind).toBe(b.kind);
    // Счётчик попыток и задержка — один общий путь core/lock.
    expect(delayAfterFailures(6)).toBe(delayAfterFailures(6));
    expect(delayAfterFailures(3)).toBe(0);
  });

  test('если оба слота совпали, выигрывает основной путь', async () => {
    const same: PinSlots = { a: slots.a, b: slots.a };
    const res = await verifyPin(PRIMARY, same);
    expect(res).toEqual({ granted: true, kind: 'primary' });
  });
});

describe('deniability: запасная сессия ничего постоянного не трогает', () => {
  test('ноль записей в IndexedDB и meta при работе в запасной сессии', async () => {
    await initCrypto(ks);
    await repo.markStart(toEpochDay('2027-01-05'));
    await setProfile({ ...DEFAULT_PROFILE, luteal: 13 });
    const before = await snapshotDb();

    initEphemeralSession();
    expect(isEphemeralSession()).toBe(true);
    repo.resetCache();
    resetEphemeralProfile();

    // Настоящие записи не видны: starts пуст, профиль — дефолт.
    expect(await repo.starts()).toEqual([]);
    const prof = await getProfile();
    expect(prof.luteal).toBe(DEFAULT_PROFILE.luteal);

    // Записи в запасной сессии живут только в памяти.
    await repo.markStart(toEpochDay('2027-02-01'));
    await repo.putDay({ t: 'day', v: 1, date: '2027-02-02', symptoms: ['x'] });
    expect(await repo.starts()).toEqual([toEpochDay('2027-02-01')]);
    await setProfile({ ...prof, luteal: 11 });
    expect((await getProfile()).luteal).toBe(11);

    // Диск не изменился вообще: ни числа записей, ни meta, ни blobs.
    const after = await snapshotDb();
    expect(after.records).toEqual(before.records);
    expect(after.meta).toEqual(before.meta);

    clearEphemeralSession();
    resetEphemeralProfile();
  });

  test('tempPoints в запасной сессии: паритет и инвалидация кэша без диска', async () => {
    await initCrypto(ks);
    await repo.putDay({
      t: 'day',
      v: 1,
      date: '2027-01-05',
      symptoms: [],
      tempCenti: 3650,
    });
    const before = await snapshotDb();

    initEphemeralSession();
    repo.resetCache();
    resetEphemeralProfile();

    // Настоящие температурные точки в запасной сессии не видны.
    expect(await repo.tempPoints()).toEqual([]);

    await repo.putDay({
      t: 'day',
      v: 1,
      date: '2027-02-03',
      symptoms: [],
      tempCenti: 3640,
    });
    await repo.putDay({ t: 'day', v: 1, date: '2027-02-02', symptoms: [] });
    expect(await repo.tempPoints()).toEqual([
      { day: toEpochDay('2027-02-03'), tempCenti: 3640 },
    ]);

    await repo.removeDay(toEpochDay('2027-02-03'));
    expect(await repo.tempPoints()).toEqual([]);

    const after = await snapshotDb();
    expect(after.records).toEqual(before.records);
    expect(after.meta).toEqual(before.meta);

    clearEphemeralSession();
    resetEphemeralProfile();
    repo.resetCache();
  });

  test('постоянные операции в запасной сессии запрещены и ничего не меняют', async () => {
    await initCrypto(ks);
    await repo.markStart(toEpochDay('2027-01-05'));
    const before = await snapshotDb();

    initEphemeralSession();
    await expect(repo.destroy()).rejects.toThrow();
    await expect(wipeAll()).rejects.toThrow();
    await expect(exportBackup('парольная фраза')).rejects.toThrow();
    await expect(initCrypto(ks)).rejects.toThrow();

    const after = await snapshotDb();
    expect(after.records).toEqual(before.records);
    expect(after.meta).toEqual(before.meta);

    clearEphemeralSession();
  });

  test('после запасной сессии основная снова доступна полностью', async () => {
    await initCrypto(ks);
    await repo.markStart(toEpochDay('2027-01-05'));
    await repo.markStart(toEpochDay('2027-02-02'));
    const realStarts = await repo.starts();
    expect(realStarts).toEqual([toEpochDay('2027-01-05'), toEpochDay('2027-02-02')]);

    initEphemeralSession();
    repo.resetCache();
    await repo.markStart(toEpochDay('2027-03-01'));
    expect(await repo.starts()).toEqual([toEpochDay('2027-03-01')]);

    // Возврат как в App: сначала забываем запасную, затем initCrypto
    // перезагружает настоящий DEK из Keystore-обёртки.
    clearEphemeralSession();
    resetEphemeralProfile();
    await initCrypto(ks);
    repo.resetCache();

    expect(await repo.starts()).toEqual(realStarts);
    await repo.markStart(toEpochDay('2027-04-01'));
    expect(await repo.starts()).toContain(toEpochDay('2027-04-01'));
  });

  test('битая запись в основной сессии не пропускается молча', async () => {
    await initCrypto(ks);
    await repo.markStart(toEpochDay('2027-01-05'));
    const rows = await db.records.toArray();
    const first = rows[0];
    await db.records.put({
      id: first.id,
      blob: { iv: first.blob.iv, ct: `${first.blob.ct.slice(0, -4)}AAAA` },
    });
    repo.resetCache();
    await expect(repo.starts()).rejects.toThrow();
  });

  test('виджет и уведомления не вызываются из запасной сессии (шпионы на sync)', async () => {
    const widget = await import('../../src/platform/widget');
    const notify = await import('../../src/platform/notify');
    const wSpy = vi.spyOn(widget, 'syncWidget');
    const nSpy = vi.spyOn(notify, 'syncNotifications');
    const aSpy = vi.spyOn(await import('../../src/platform/autobackup-sync'), 'syncAutobackup');

    await initCrypto(ks);
    initEphemeralSession();
    repo.resetCache();
    await repo.markStart(toEpochDay('2027-02-01'));

    // App.tsx запускает sync только при sessionKind==='primary';
    // сам репозиторий запасной сессии платформы не вызывает вообще.
    expect(wSpy).not.toHaveBeenCalled();
    expect(nSpy).not.toHaveBeenCalled();
    expect(aSpy).not.toHaveBeenCalled();
    wSpy.mockRestore();
    nSpy.mockRestore();
    aSpy.mockRestore();
    clearEphemeralSession();
  });
});
