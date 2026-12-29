import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../../src/db/schema';
import { initCrypto } from '../../src/db/crypto';
import { memoryKeystore } from '../../src/platform/keystore';
import * as repo from '../../src/db/repo';
import { toEpochDay, type EpochDay } from '../../src/core/time';

const ks = memoryKeystore();
const t = (iso: string): EpochDay => toEpochDay(iso);

beforeEach(async () => {
  await db.delete();
  await db.open();
  await repo.destroy();
  await initCrypto(ks);
});

describe('db/repo: периоды, дневник, таблетки', () => {
  test('конец периода записывается и находится', async () => {
    await repo.markStart(t('2027-01-10'));
    expect(await repo.markEnd(t('2027-01-14'))).toBe(true);
    const periods = await repo.periods();
    expect(periods).toHaveLength(1);
    expect(periods[0].end).toBe(t('2027-01-14'));
    expect(await repo.periodContaining(t('2027-01-12'))).not.toBeNull();
    expect(await repo.periodContaining(t('2027-01-20'))).toBeNull();
  });

  test('конец раньше начала не записывается', async () => {
    await repo.markStart(t('2027-01-10'));
    expect(await repo.markEnd(t('2027-01-05'))).toBe(false);
  });

  test('удаление начала убирает период', async () => {
    await repo.markStart(t('2027-01-10'));
    await repo.removeStart(t('2027-01-10'));
    expect(await repo.starts()).toEqual([]);
  });

  test('дневник: запись, чтение, обновление и удаление', async () => {
    await repo.putDay({
      t: 'day',
      v: 1,
      date: '2027-02-03',
      symptoms: ['Боль'],
      flow: 2,
      note: 'тест',
    });
    const day = await repo.getDay(t('2027-02-03'));
    expect(day?.symptoms).toEqual(['Боль']);
    expect(day?.flow).toBe(2);
    expect(await repo.listDays()).toHaveLength(1);

    await repo.putDay({
      t: 'day',
      v: 1,
      date: '2027-02-03',
      symptoms: ['Сон'],
      flow: 1,
    });
    expect((await repo.getDay(t('2027-02-03')))?.symptoms).toEqual(['Сон']);
    expect(await repo.listDays()).toHaveLength(1);

    await repo.removeDay(t('2027-02-03'));
    expect(await repo.getDay(t('2027-02-03'))).toBeNull();
    expect(await repo.listDays()).toEqual([]);
  });

  test('таблетки: запись по схеме', async () => {
    await repo.putPill({ t: 'pill', v: 1, date: '2027-03-01', scheme: '21+7', taken: true });
    expect((await repo.getPill(t('2027-03-01'), '21+7'))?.taken).toBe(true);
    expect(await repo.getPill(t('2027-03-01'), '24+4')).toBeNull();
  });

  test('БТТ: температура сохраняется, обновляется и убирается, не ломая день', async () => {
    await repo.putDay({
      t: 'day',
      v: 1,
      date: '2027-03-05',
      symptoms: ['Боль'],
      tempCenti: 3640,
    });
    expect((await repo.getDay(t('2027-03-05')))?.tempCenti).toBe(3640);

    // Обновление температуры сохраняет остальные поля дня.
    await repo.putDay({
      t: 'day',
      v: 1,
      date: '2027-03-05',
      symptoms: ['Боль'],
      tempCenti: 3675,
    });
    const day = await repo.getDay(t('2027-03-05'));
    expect(day?.tempCenti).toBe(3675);
    expect(day?.symptoms).toEqual(['Боль']);

    // Запись без температуры (старый формат) читается как раньше.
    await repo.putDay({ t: 'day', v: 1, date: '2027-03-06', symptoms: [] });
    expect((await repo.getDay(t('2027-03-06')))?.tempCenti).toBeUndefined();
  });

  test('tempPoints: только дни с температурой, по возрастанию, без дневника', async () => {
    await repo.putDay({ t: 'day', v: 1, date: '2027-03-07', symptoms: [], tempCenti: 3650 });
    await repo.putDay({ t: 'day', v: 1, date: '2027-03-05', symptoms: ['Боль'] });
    await repo.putDay({ t: 'day', v: 1, date: '2027-03-06', symptoms: [], tempCenti: 3640 });
    await repo.markStart(t('2027-03-01'));
    expect(await repo.tempPoints()).toEqual([
      { day: t('2027-03-06'), tempCenti: 3640 },
      { day: t('2027-03-07'), tempCenti: 3650 },
    ]);
  });

  test('кэш производных выборок инвалидируется после записи, обновления и удаления', async () => {
    await repo.putDay({ t: 'day', v: 1, date: '2027-04-01', symptoms: [], tempCenti: 3600 });
    expect(await repo.tempPoints()).toHaveLength(1);
    expect(await repo.listDays()).toHaveLength(1);
    expect(await repo.starts()).toEqual([]);

    // Повторные чтения без изменений отдают тот же снимок.
    expect(await repo.tempPoints()).toBe(await repo.tempPoints());

    await repo.putDay({ t: 'day', v: 1, date: '2027-04-02', symptoms: [], tempCenti: 3610 });
    expect(await repo.tempPoints()).toHaveLength(2);
    expect(await repo.listDays()).toHaveLength(2);

    await repo.putDay({ t: 'day', v: 1, date: '2027-04-02', symptoms: [], tempCenti: 3620 });
    expect((await repo.tempPoints())[1].tempCenti).toBe(3620);

    await repo.removeDay(t('2027-04-02'));
    expect(await repo.tempPoints()).toHaveLength(1);
    expect(await repo.listDays()).toHaveLength(1);

    await repo.markStart(t('2027-04-10'));
    expect(await repo.starts()).toEqual([t('2027-04-10')]);
    expect(await repo.periods()).toHaveLength(1);
    await repo.removeStart(t('2027-04-10'));
    expect(await repo.starts()).toEqual([]);
    expect(await repo.periods()).toEqual([]);
  });

  test('пакетный импорт: добавляет записи и пропускает неизвестные версии', async () => {
    const res = await repo.importPayloads([
      { t: 'day', v: 1, date: '2027-05-01', symptoms: [], tempCenti: 3630 },
      { t: 'day', v: 1, date: '2027-05-02', symptoms: [] },
      { t: 'period', v: 1, start: '2027-05-10', end: null },
      // Неизвестная версия полезной нагрузки — запись пропускается.
      { t: 'day', v: 99, date: '2027-05-03', symptoms: [] } as never,
    ]);
    expect(res).toEqual({ added: 3, skipped: 1 });
    expect(await repo.tempPoints()).toEqual([{ day: t('2027-05-01'), tempCenti: 3630 }]);
    expect(await repo.listDays()).toHaveLength(2);
    expect(await repo.starts()).toEqual([t('2027-05-10')]);
  });
});
