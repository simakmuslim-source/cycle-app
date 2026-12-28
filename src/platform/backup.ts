/**
 * Платформенный мост SAF-автобэкапа (ru.cycleapp.backup.BackupPlugin).
 *
 * Автобэкап пишет тот же зашифрованный файл, что и ручная резервная копия
 * (exportBackup с парольной фразой), но без диалога сохранения: в папку,
 * которую пользователь выбрал один раз через системный SAF-диалог.
 * Парольная фраза хранится в памяти до включения автобэкапа и не пишется
 * на диск: после перезапуска приложения автобэкап сам не сработает —
 * нужно ввести фразу заново (это сознательный компромисс безопасности).
 *
 * Имя файла: cycle-backup-YYYY-MM-DD.json (дата — локальная). Нативная
 * сторона оставляет последние 3 таких файла в папке.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { exportBackup } from '../db/crypto';
import { toISO, today } from '../core/time';

interface BackupNative {
  pickFolder(): Promise<{ uri: string | null; cancelled: boolean }>;
  status(): Promise<{ configured: boolean; accessible: boolean; uri: string | null }>;
  clearFolder(): Promise<{ ok: boolean }>;
  writeBackup(p: { content: string; name: string }): Promise<{ ok: boolean; name: string }>;
}

const native = registerPlugin<BackupNative>('CycleBackup');

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export interface BackupStatus {
  /** Папка выбрана хотя бы раз. */
  configured: boolean;
  /** Persistable-доступ к папке жив (можно писать прямо сейчас). */
  accessible: boolean;
  supported: boolean;
}

/** Статус автобэкапа. На вебе — {configured:false, accessible:false, supported:false}. */
export async function backupStatus(): Promise<BackupStatus> {
  if (!isNative()) return { configured: false, accessible: false, supported: false };
  try {
    const s = await native.status();
    return { configured: s.configured, accessible: s.accessible, supported: true };
  } catch {
    return { configured: false, accessible: false, supported: true };
  }
}

/**
 * Открыть системный выбор папки. Возвращает true, если папка выбрана
 * (или уже была). Отмена пользователем — false, это не ошибка.
 */
export async function pickBackupFolder(): Promise<boolean> {
  if (!isNative()) return false;
  const r = await native.pickFolder();
  return !r.cancelled && !!r.uri;
}

/** Отвязать папку автобэкапа (снять persistable-доступ). */
export async function clearBackupFolder(): Promise<void> {
  if (!isNative()) return;
  await native.clearFolder();
}

/** Имя файла автобэкапа по локальной дате: cycle-backup-2027-03-05.json. */
export function autobackupFileName(day: number = today()): string {
  return `cycle-backup-${toISO(day as never)}.json`;
}

/**
 * Записать зашифрованную копию в выбранную папку. passphrase нужен,
 * потому что файл шифруется тем же конвертом, что и ручной бэкап:
 * без фразы его не открыть ни в приложении, ни где-либо ещё.
 * Возвращает имя записанного файла; бросает при потере доступа к папке.
 */
export async function writeAutobackup(passphrase: string): Promise<string> {
  if (!isNative()) throw new Error('backup: автобэкап доступен только в приложении');
  const file = await exportBackup(passphrase);
  const name = autobackupFileName();
  await native.writeBackup({ content: JSON.stringify(file), name });
  return name;
}
