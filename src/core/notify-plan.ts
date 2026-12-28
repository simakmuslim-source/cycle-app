/**
 * Чистый планировщик напоминаний: из прогноза цикла и упаковки КОК строит
 * список локальных уведомлений. Никакой платформы, UI и БД здесь нет —
 * только даты, время и уже выбранные вызывающим тексты.
 * Отправкой занимается src/platform/notify.ts.
 */
import type { Forecast } from './cycle/predict';
import { addDays, toISO, type EpochDay } from './time';

export interface NotifySettings {
  cycleEnabled: boolean;
  pillEnabled: boolean;
  neutral: boolean;
  /** Локальное время напоминания о цикле, HH:MM. */
  cycleTime: string;
  /** Локальное время напоминания о таблетке, HH:MM. */
  pillTime: string;
  /** За сколько дней до начала окна прогноза предупреждать (1–3). */
  cycleLeadDays: number;
}

export interface PackInfo {
  /** ISO-дата начала упаковки. */
  start: string;
  scheme: string;
}

/** Тексты уведомлений, выбранные вызывающим кодом из словаря UI. */
export interface NotifyTexts {
  cycleTitle: string;
  cycleBody: string;
  pillTitle: string;
  pillBody: string;
}

export type NotifyKind = 'cycle' | 'pill';

export interface PlannedNotification {
  /** Стабильный положительный 32-битный id для Android. */
  id: number;
  kind: NotifyKind;
  /** Локальное время срабатывания. */
  at: Date;
  title: string;
  body: string;
  channelId: string;
}

export const CHANNEL_CYCLE = 'cycle-reminders';
export const CHANNEL_PILL = 'pill-reminders';

/** Диапазон id: цикл — 1000…, таблетки — 2000…. Отмена старых — по префиксу. */
const ID_BASE: Record<NotifyKind, number> = { cycle: 1000, pill: 2000 };

/** Локальная дата+время из календарного дня и HH:MM — граница с платформой. */
export function atLocalTime(day: EpochDay, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const iso = toISO(day);
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m, 0, 0);
}

function parseScheme(scheme: string): { active: number; breakDays: number } | null {
  const m = /^(\d+)\+(\d+)$/.exec(scheme);
  if (!m) return null;
  const active = Number(m[1]);
  const breakDays = Number(m[2]);
  if (!Number.isInteger(active) || !Number.isInteger(breakDays)) return null;
  if (active < 1 || active > 31 || breakDays < 0 || breakDays > 14) return null;
  return { active, breakDays };
}

/**
 * Дни упаковки, ещё не принятые и не пропущенные как «в прошлом»:
 * от сегодня и дальше, только активные дни приёма.
 * Упаковки идут подряд: после перерыва начинается следующая.
 */
export function pillDays(
  pack: PackInfo,
  todayDay: EpochDay,
  taken: ReadonlySet<string>,
  horizonDays = 62,
): EpochDay[] {
  const sch = parseScheme(pack.scheme);
  if (!sch) return [];
  const cycleLen = sch.active + sch.breakDays;
  if (cycleLen <= 0) return [];
  let start: EpochDay;
  try {
    const [y, m, d] = pack.start.split('-').map(Number);
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return [];
    start = (Date.UTC(y, m - 1, d) / 86_400_000) as EpochDay;
  } catch {
    return [];
  }
  const out: EpochDay[] = [];
  for (let offset = 0; offset <= horizonDays; offset++) {
    const day = addDays(start, offset);
    if (day < todayDay) continue;
    const pos = offset % cycleLen;
    if (pos >= sch.active) continue; // перерыв — таблеток нет
    if (taken.has(toISO(day))) continue; // уже отмечено принятым
    out.push(day);
  }
  return out;
}

/**
 * Полный план: что должно быть запланировано прямо сейчас.
 * - cycle: одно напоминание за leadDays до начала окна прогноза в cycleTime;
 *   только если время ещё не прошло и прогноз существует.
 * - pill: по одному на каждый будущий активный день упаковки в pillTime;
 *   только в режиме coc (расписание задаёт упаковка, не цикл).
 * - goal 'pregnancy': цикл не планируется вовсе (прогноз при беременности
 *   не показывается и на экране «Сегодня»); таблетки не затрагиваются.
 */
export function buildPlan(input: {
  forecast: Forecast;
  settings: NotifySettings;
  pack: PackInfo | null;
  takenPills: ReadonlySet<string>;
  todayDay: EpochDay;
  now: Date;
  texts: NotifyTexts;
  goal?: 'cycle' | 'planning' | 'pregnancy';
}): PlannedNotification[] {
  const { forecast, settings, pack, takenPills, todayDay: td, now, texts, goal } = input;
  const plan: PlannedNotification[] = [];

  if (
    goal !== 'pregnancy' &&
    settings.cycleEnabled &&
    forecast.from !== undefined &&
    forecast.nextStart !== undefined
  ) {
    const day = addDays(forecast.from, -settings.cycleLeadDays);
    const at = atLocalTime(day, settings.cycleTime);
    if (at.getTime() > now.getTime()) {
      plan.push({
        id: ID_BASE.cycle + 1,
        kind: 'cycle',
        at,
        title: texts.cycleTitle,
        body: texts.cycleBody,
        channelId: CHANNEL_CYCLE,
      });
    }
  }

  if (settings.pillEnabled && pack && forecast.mode === 'coc') {
    const days = pillDays(pack, td, takenPills);
    days.forEach((day, i) => {
      const at = atLocalTime(day, settings.pillTime);
      if (at.getTime() <= now.getTime()) return;
      plan.push({
        id: ID_BASE.pill + i + 1,
        kind: 'pill',
        at,
        // Таблетки — нейтрально по своей природе: тема не раскрывается даже
        // в обычном режиме, чтобы локскрин ничего не выдавал.
        title: texts.pillTitle,
        body: texts.pillBody,
        channelId: CHANNEL_PILL,
      });
    });
  }

  return plan.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Id всех уведомлений приложения (для полной отмены при стирании данных). */
export function isOurNotificationId(id: number): boolean {
  return (id >= ID_BASE.cycle && id < ID_BASE.pill) || id >= ID_BASE.pill;
}
