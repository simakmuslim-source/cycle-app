/**
 * Автобэкап при входе (Sprint 9): если в профиле включён автобэкап и
 * папка доступна, записываем свежую зашифрованную копию. Парольная фраза
 * при этом нужна — она живёт только в памяти (её вводит пользователь
 * в настройках), на диск не пишется. Поэтому после перезапуска
 * приложения автобэкап сам не срабатывает, пока фраза не введена снова:
 * это сознательный компромисс, он честно описан в UI-подсказке.
 *
 * Модуль держит фразу в памяти на время жизни приложения (как PIN-кэш
 * в LockScreen), а не в localStorage/meta.
 */
import { getProfile } from '../db/profile-store';
import { backupStatus, writeAutobackup } from './backup';

let memoryPassphrase: string | null = null;

/** Запомнить парольную фразу в памяти (вызывается из настроек при записи копии). */
export function rememberBackupPassphrase(passphrase: string): void {
  memoryPassphrase = passphrase.length >= 8 ? passphrase : null;
}

/** Сбросить фразу из памяти (стирание данных, блокировка не требуется). */
export function forgetBackupPassphrase(): void {
  memoryPassphrase = null;
}

export function hasBackupPassphrase(): boolean {
  return memoryPassphrase !== null;
}

/**
 * Попробовать автобэкап при входе/изменении данных. Молча пропускает,
 * если: платформа не поддерживает, папка не выбрана, доступ потерян,
 * фраза не введена в этой сессии. Ошибки наружу не бросает.
 */
export async function syncAutobackup(): Promise<boolean> {
  if (!memoryPassphrase) return false;
  try {
    const profile = await getProfile();
    if (!profile.autobackup.enabled) return false;
    const st = await backupStatus();
    if (!st.configured || !st.accessible) return false;
    await writeAutobackup(memoryPassphrase);
    return true;
  } catch {
    return false;
  }
}
