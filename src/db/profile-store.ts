import { db } from './schema';
import type { Mode } from '../core/cycle/predict';
import type { ISODate, Payload } from './types';
import { migratePayload } from './types';
import { open, seal } from './crypto';

import type { NotifySettings, PackInfo } from '../core/notify-plan';
import type { WidgetSettings } from '../core/widget';
import { isEphemeralSession, assertPrimarySession } from './crypto';

export type { NotifySettings, PackInfo };
export type { WidgetSettings };

export type Goal = 'cycle' | 'planning' | 'pregnancy';

export interface Profile {
  mode: Mode;
  luteal: number;
  fallbackLength: number;
  /** Цель наблюдений: обычный цикл, планирование или беременность. */
  goal: Goal;
  notify: NotifySettings;
  widget: WidgetSettings;
  pack: PackInfo | null;
  /** SAF-автобэкап: включён и папка выбрана (URI хранит нативный плагин). */
  autobackup: { enabled: boolean; folderChosen: boolean };
  /** Режим иконки на рабочем столе (activity-alias). */
  iconMode: 'default' | 'calc' | 'notes';
}

export const DEFAULT_NOTIFY: NotifySettings = {
  cycleEnabled: false,
  pillEnabled: false,
  neutral: true,
  cycleTime: '09:00',
  pillTime: '09:00',
  cycleLeadDays: 1,
};

export const DEFAULT_WIDGET: WidgetSettings = { enabled: false, neutral: true };

export const DEFAULT_AUTOBACKUP: Profile['autobackup'] = { enabled: false, folderChosen: false };
export const DEFAULT_ICON_MODE: Profile['iconMode'] = 'default';

export const DEFAULT_PROFILE: Profile = {
  mode: 'natural',
  goal: 'cycle',
  luteal: 14,
  fallbackLength: 28,
  notify: { ...DEFAULT_NOTIFY },
  widget: { ...DEFAULT_WIDGET },
  pack: null,
  autobackup: { ...DEFAULT_AUTOBACKUP },
  iconMode: DEFAULT_ICON_MODE,
};

function sanitizeWidget(raw: WidgetSettings | undefined): WidgetSettings {
  if (!raw) return { ...DEFAULT_WIDGET };
  return {
    enabled: raw.enabled === true,
    neutral: raw.neutral !== false,
  };
}

function sanitizeNotify(raw: Profile['notify'] | undefined): NotifySettings {
  if (!raw) return { ...DEFAULT_NOTIFY };
  const timeOk = (s: unknown): s is string =>
    typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const lead =
    typeof raw.cycleLeadDays === 'number' && Number.isFinite(raw.cycleLeadDays)
      ? Math.min(3, Math.max(1, Math.round(raw.cycleLeadDays)))
      : DEFAULT_NOTIFY.cycleLeadDays;
  return {
    cycleEnabled: raw.cycleEnabled === true,
    pillEnabled: raw.pillEnabled === true,
    neutral: raw.neutral !== false,
    cycleTime: timeOk(raw.cycleTime) ? raw.cycleTime : DEFAULT_NOTIFY.cycleTime,
    pillTime: timeOk(raw.pillTime) ? raw.pillTime : DEFAULT_NOTIFY.pillTime,
    cycleLeadDays: lead,
  };
}

function sanitizeAutobackup(raw: Profile['autobackup'] | undefined): Profile['autobackup'] {
  if (!raw) return { ...DEFAULT_AUTOBACKUP };
  return {
    enabled: raw.enabled === true,
    folderChosen: raw.folderChosen === true,
  };
}

function sanitizeIconMode(raw: Profile['iconMode'] | undefined): Profile['iconMode'] {
  return raw === 'calc' || raw === 'notes' ? raw : 'default';
}

function sanitizeGoal(raw: Goal | undefined): Goal {
  return raw === 'planning' || raw === 'pregnancy' ? raw : 'cycle';
}

/**
 * Профиль хранится как обычная зашифрованная запись (payload profile),
 * а не в meta: meta в проекте не шифруется, и режим — тоже личные данные.
 * Старые записи без notify/pack читаются с дефолтами (по умолчанию всё выключено).
 *
 * В запасной сессии профиль не читается с диска и не пишется на диск:
 * там только in-memory копия поверх DEFAULT_PROFILE. Любая попытка
 * записать постоянный профиль в запасной сессии падает в
 * assertPrimarySession — настоящие настройки не меняются.
 */
let ephemeralProfile: Profile | null = null;

function defaultProfileCopy(): Profile {
  return {
    ...DEFAULT_PROFILE,
    notify: { ...DEFAULT_NOTIFY },
    widget: { ...DEFAULT_WIDGET },
    autobackup: { ...DEFAULT_AUTOBACKUP },
  };
}

export async function getProfile(): Promise<Profile> {
  if (isEphemeralSession()) {
    if (!ephemeralProfile) ephemeralProfile = defaultProfileCopy();
    return ephemeralProfile;
  }
  const rows = await db.records.toArray();
  for (const r of rows) {
    try {
      const p = migratePayload(await open<Payload>(r.blob));
      if (p.t === 'profile') {
        return {
          mode: p.mode,
          luteal: p.luteal,
          fallbackLength: p.fallbackLength,
          goal: sanitizeGoal(p.goal),
          notify: sanitizeNotify(p.notify),
          widget: sanitizeWidget(p.widget),
          pack: p.pack ?? null,
          autobackup: sanitizeAutobackup(p.autobackup),
          iconMode: sanitizeIconMode(p.iconMode),
        };
      }
    } catch {
      // Чужая/повреждённая запись не должна ломать чтение профиля.
    }
  }
  return defaultProfileCopy();
}

export async function setProfile(profile: Profile): Promise<void> {
  if (isEphemeralSession()) {
    // Только память: настоящая запись профиля не создаётся и не меняется.
    ephemeralProfile = {
      ...profile,
      goal: sanitizeGoal(profile.goal),
      notify: sanitizeNotify(profile.notify),
      widget: sanitizeWidget(profile.widget),
      autobackup: sanitizeAutobackup(profile.autobackup),
      iconMode: sanitizeIconMode(profile.iconMode),
    };
    return;
  }
  assertPrimarySession('setProfile');
  // Одна запись профиля на всю базу: сначала удаляем старую, затем пишем новую.
  const rows = await db.records.toArray();
  for (const r of rows) {
    try {
      const p = migratePayload(await open<Payload>(r.blob));
      if (p.t === 'profile') await db.records.delete(r.id);
    } catch {
      // Повреждённую запись не трогаем.
    }
  }
  const payload: Payload = {
    t: 'profile',
    v: 1,
    mode: profile.mode,
    luteal: profile.luteal,
    fallbackLength: profile.fallbackLength,
    goal: sanitizeGoal(profile.goal),
    notify: sanitizeNotify(profile.notify),
    widget: sanitizeWidget(profile.widget),
    autobackup: sanitizeAutobackup(profile.autobackup),
    iconMode: sanitizeIconMode(profile.iconMode),
    ...(profile.pack ? { pack: { start: profile.pack.start as ISODate, scheme: profile.pack.scheme } } : {}),
  };
  await db.records.put({ id: crypto.randomUUID(), blob: await seal(payload) });
}

/** Забыть in-memory профиль запасной сессии (блокировка/выход). */
export function resetEphemeralProfile(): void {
  ephemeralProfile = null;
}
