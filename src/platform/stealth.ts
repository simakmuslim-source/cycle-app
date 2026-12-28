/**
 * Платформенный мост стелс-иконки (ru.cycleapp.stealth.StealthPlugin).
 * Режим ярлыка на рабочем столе: обычный, «Калькулятор» или «Заметки».
 * Переключение — через activity-alias в манифесте; данные не затрагиваются.
 * На вебе — no-op с режимом 'default'.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

export type IconMode = 'default' | 'calc' | 'notes';

interface StealthNative {
  setIcon(p: { mode: IconMode }): Promise<{ ok: boolean; mode: IconMode }>;
  getIcon(): Promise<{ mode: IconMode }>;
}

const native = registerPlugin<StealthNative>('CycleStealth');

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function getIconMode(): Promise<IconMode> {
  if (!isNative()) return 'default';
  try {
    return (await native.getIcon()).mode;
  } catch {
    return 'default';
  }
}

export async function setIconMode(mode: IconMode): Promise<void> {
  if (!isNative()) return;
  await native.setIcon({ mode });
}
