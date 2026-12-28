/**
 * Платформенный мост к @capacitor/local-notifications.
 * В веб-витрине и тестах все вызовы — no-op: напоминания работают только
 * в нативном Android-приложении. Ошибки платформы наружу не бросаем:
 * напоминание не должно ломать ввод данных.
 */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  buildPlan,
  CHANNEL_CYCLE,
  CHANNEL_PILL,
  isOurNotificationId,
  type NotifySettings,
  type PlannedNotification,
} from '../core/notify-plan';
import { predict, type Forecast } from '../core/cycle/predict';
import { addDays, today as todayDay, toISO, type EpochDay } from '../core/time';
import { getProfile } from '../db/profile-store';
import * as repo from '../db/repo';
import { tStatic } from '../ui/strings';

export type NotifyPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

const CHANNELS_CREATED = new Set<string>();

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function ensureChannels(): Promise<void> {
  if (!isNative()) return;
  for (const ch of [
    { id: CHANNEL_CYCLE, name: tStatic('notify.channelCycle') },
    { id: CHANNEL_PILL, name: tStatic('notify.channelPill') },
  ]) {
    if (CHANNELS_CREATED.has(ch.id)) continue;
    try {
      await LocalNotifications.createChannel({
        ...ch,
        importance: 3, // IMPORTANCE_DEFAULT: звук и появление без heads-up вторжения
        visibility: 0, // VISIBILITY_PRIVATE: на локскрине без деталей сверх текста
        vibration: false,
      });
      CHANNELS_CREATED.add(ch.id);
    } catch {
      // Канал мог уже существовать — Android сам это обрабатывает.
    }
  }
}

/** Текущий статус разрешения. На вебе — 'unsupported'. */
export async function permissionStatus(): Promise<NotifyPermission> {
  if (!isNative()) return 'unsupported';
  try {
    const p = await LocalNotifications.checkPermissions();
    if (p.display === 'granted') return 'granted';
    if (p.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

/**
 * Запрос разрешения по явному действию пользователя (переключатель в настройках).
 * Возвращает итоговый статус. На Android 11 (API 30) runtime-разрешения
 * POST_NOTIFICATIONS ещё нет — система сразу даёт granted.
 */
export async function requestPermission(): Promise<NotifyPermission> {
  if (!isNative()) return 'unsupported';
  try {
    const p = await LocalNotifications.requestPermissions();
    if (p.display === 'granted') return 'granted';
    if (p.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unsupported';
  }
}

/** Точные будильники разрешены? (Android 12+; на Android 11 всегда да.) */
export async function exactAlarmAllowed(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const s = await LocalNotifications.checkExactNotificationSetting();
    return s.exact_alarm === 'granted';
  } catch {
    return true;
  }
}

/** Открыть системные настройки точных будильников (если выключены). */
export async function openExactAlarmSettings(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.changeExactNotificationSetting();
  } catch {
    // Пользователь передумал в системном диалоге — это нормально.
  }
}

async function forecastFor(starts: EpochDay[]): Promise<Forecast> {
  const profile = await getProfile();
  return predict({
    starts,
    today: todayDay(),
    mode: profile.mode,
    luteal: profile.luteal,
    fallbackLength: profile.fallbackLength,
  });
}

async function takenSet(): Promise<Set<string>> {
  const m = await repo.load();
  const out = new Set<string>();
  for (const { p } of m.values()) {
    if (p.t === 'pill' && p.taken) out.add(p.date);
  }
  return out;
}

/**
 * Полная синхронизация: отменяет устаревшие наши уведомления и планирует
 * актуальные из buildPlan. Идемпотентна — можно вызывать после любого
 * изменения данных, профиля или при запуске приложения.
 * Возвращает предупреждение о точных будильниках, если они недоступны.
 */
export async function syncNotifications(): Promise<{ exactWarning: boolean }> {
  if (!isNative()) return { exactWarning: false };
  try {
    const profile = await getProfile();
    const starts = await repo.starts();
    const forecast = await forecastFor(starts);
    const taken = await takenSet();
    const plan = buildPlan({
      forecast,
      settings: profile.notify,
      pack: profile.pack,
      takenPills: taken,
      todayDay: todayDay(),
      now: new Date(),
      goal: profile.goal,
      texts: {
        cycleTitle: tStatic(profile.notify.neutral ? 'notify.neutralTitle' : 'notify.normalTitle'),
        cycleBody: tStatic(profile.notify.neutral ? 'notify.neutralBody' : 'notify.normalBody'),
        pillTitle: tStatic('notify.pillTitle'),
        pillBody: tStatic('notify.pillBody'),
      },
    });

    const pending = await LocalNotifications.getPending();
    const keep = new Set(plan.map((p) => p.id));
    const stale = pending.notifications
      .filter((n) => isOurNotificationId(n.id) && !keep.has(n.id))
      .map((n) => ({ id: n.id }));
    if (stale.length) {
      await LocalNotifications.cancel({ notifications: stale });
    }

    if (!plan.length) return { exactWarning: false };
    if ((await permissionStatus()) !== 'granted') return { exactWarning: false };

    await ensureChannels();
    const result = await LocalNotifications.schedule({
      notifications: plan.map((p: PlannedNotification) => ({
        id: p.id,
        title: p.title,
        body: p.body,
        channelId: p.channelId,
        schedule: { at: p.at, allowWhileIdle: true },
        smallIcon: 'ic_stat_notify',
      })),
    });
    return { exactWarning: Boolean(result.warning) };
  } catch {
    // Напоминания не должны ломать приложение.
    return { exactWarning: false };
  }
}

/** Отменить все наши уведомления (стирание данных, выключение всех тумблеров). */
export async function cancelAllNotifications(): Promise<void> {
  if (!isNative()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications
      .filter((n) => isOurNotificationId(n.id))
      .map((n) => ({ id: n.id }));
    if (ours.length) await LocalNotifications.cancel({ notifications: ours });
  } catch {
    // Уже отменены или платформа недоступна.
  }
}

// Переэкспорт для удобного импорта из UI.
export { addDays, toISO };
export type { NotifySettings };
