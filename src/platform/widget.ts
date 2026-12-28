/**
 * Платформенный мост к нативному виджету (ru.cycleapp.widget.WidgetPlugin).
 * JS готовит готовые строки с учётом настроек приватности профиля и пишет их
 * в SharedPreferences; нативный провайдер только отображает их и базу не читает.
 * В веб-витрине и тестах все вызовы — no-op, ошибки наружу не бросаем.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { buildWidgetData, type WidgetData } from '../core/widget';
import { predict, type Forecast } from '../core/cycle/predict';
import { summarizePack } from '../core/pill';
import { today as todayDay, type EpochDay } from '../core/time';
import { getProfile } from '../db/profile-store';
import * as repo from '../db/repo';
import { t, tStatic } from '../ui/strings';
import { rangeRu } from '../ui/format';
import { phaseForDay, PHASE_KEY, cycleDayNumber } from '../ui/calendar';

interface WidgetNative {
  setWidgetData(p: { title: string; body: string }): Promise<{ ok: boolean }>;
}

const native = registerPlugin<WidgetNative>('CycleWidget');

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function pillSummary(profilePack: { start: string; scheme: string } | null, all: Awaited<ReturnType<typeof repo.load>>) {
  if (!profilePack) return null;
  const [y, m, d] = profilePack.start.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  const taken = new Set<string>();
  const missed = new Set<string>();
  for (const { p } of all.values()) {
    if (p.t === 'pill' && p.scheme === profilePack.scheme) {
      (p.taken ? taken : missed).add(p.date);
    }
  }
  return summarizePack({
    packStart: (Date.UTC(y, m - 1, d) / 86_400_000) as EpochDay,
    schemeStr: profilePack.scheme,
    taken,
    missed,
    todayDay: todayDay(),
  });
}

/**
 * Пересчитать строки виджета из текущих данных и отправить в Android.
 * Идемпотентна: вызывать при входе в приложение и после любого изменения
 * данных или настроек (как syncNotifications). Выключенный виджет очищает
 * строки — на экране останется только нейтральная заглушка провайдера.
 */
export async function syncWidget(): Promise<void> {
  if (!isNative()) return;
  try {
    const profile = await getProfile();
    const periods = await repo.periods();
    const starts = periods.map((p) => p.start);
    const now = todayDay();
    const forecast: Forecast = predict({
      starts,
      today: now,
      mode: profile.mode,
      luteal: profile.luteal,
      fallbackLength: profile.fallbackLength,
    });

    const all = await repo.load();
    const pill = profile.mode === 'coc' ? pillSummary(profile.pack, all) : null;

    const phase = phaseForDay(now, periods, forecast);
    const phaseText: string | null =
      phase === 'none' ? null : tStatic(PHASE_KEY[phase as Exclude<typeof phase, 'none'>]);
    const nextStartText =
      forecast.from && forecast.to && forecast.status !== 'no-forecast'
        ? t('today.nextStart', { range: rangeRu(forecast.from, forecast.to) })
        : null;

    const modeText: string | null =
      forecast.status === 'no-forecast'
        ? profile.mode === 'coc'
          ? t('forecast.coc')
          : profile.mode === 'postpartum'
            ? t('forecast.postpartum')
            : t('forecast.none')
        : null;

    const pillTodayText =
      pill && pill.todayKind === 'active' && pill.todayIndex !== null
        ? t('pill.todayActive', { n: pill.todayIndex + 1, active: pill.scheme.active })
        : pill && pill.todayKind === 'break' && pill.todayIndex !== null
          ? t('pill.todayBreak', {
              n: pill.todayIndex - pill.scheme.active + 1,
              break: pill.scheme.breakDays,
            })
          : null;

    const cycleDay = cycleDayNumber(now, starts);
    const data: WidgetData = buildWidgetData({
      settings: profile.widget,
      forecast,
      cycleDay,
      phaseText,
      nextStartText,
      pill,
      goal: profile.goal,
      texts: {
        neutralTitle: tStatic('notify.neutralTitle'),
        neutralBody: tStatic('notify.neutralBody'),
        appName: tStatic('app.name'),
        emptyTitle: t('today.empty'),
        emptyBody: t('app.tagline'),
        dayTitle:
          cycleDay !== null ? t('today.day', { n: cycleDay }) : null,
        pillTodayText,
        pillMissedText: pill?.missedYesterday ? t('pill.missedYesterday') : null,
        pillSummaryText: pill
          ? t('pill.summary', { taken: pill.takenCount, missed: pill.missedCount })
          : null,
        modeText,
      },
    });

    await native.setWidgetData(data);
  } catch {
    // Виджет не должен ломать приложение.
  }
}

/** Очистить строки виджета (стирание данных). */
export async function clearWidget(): Promise<void> {
  if (!isNative()) return;
  try {
    await native.setWidgetData({ title: '', body: '' });
  } catch {
    // Уже очищено или платформа недоступна.
  }
}
