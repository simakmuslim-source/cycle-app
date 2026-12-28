/**
 * Чистая логика домашнего виджета: из прогноза, дня цикла, фазы и упаковки КОК
 * выбирает две строки для виджета. Никакой платформы, UI и БД здесь нет.
 *
 * Приватность важнее удобства:
 * - выключенный виджет → пустые строки (нативный провайдер показывает заглушку);
 * - нейтральный режим → только пара «Напоминание / Загляните в заметки»,
 *   независимо от остальных данных. Виджет виден любому, кто смотрит на экран,
 *   поэтому по умолчанию включён именно нейтральный режим.
 * - цель «Беременность» → тоже нейтральный текст: сам факт беременности
 *   на главном экране не раскрываем, даже если нейтральный режим выключен.
 * Отправкой в Android занимается src/platform/widget.ts.
 */
import type { Forecast } from './cycle/predict';
import type { PackSummary } from './pill';

export interface WidgetSettings {
  enabled: boolean;
  /** Нейтральный текст: без темы цикла и таблеток, как в уведомлениях. */
  neutral: boolean;
}

/** Тексты виджета, выбранные вызывающим кодом из словаря UI. */
export interface WidgetTexts {
  neutralTitle: string;
  neutralBody: string;
  appName: string;
  emptyTitle: string;
  emptyBody: string;
  /** «День {n}» или null, если начал цикла ещё не отмечено. */
  dayTitle: string | null;
  /** «Сегодня активный день…» / «Сегодня перерыв…» для режима КОК. */
  pillTodayText: string | null;
  /** Предупреждение о вчерашнем неотмеченном дне (только КОК). */
  pillMissedText: string | null;
  /** Сводка упаковки (только КОК). */
  pillSummaryText: string | null;
  /** Объяснение режима без прогноза (КОК, послеродовой период и т.п.). */
  modeText: string | null;
}

export interface WidgetData {
  title: string;
  body: string;
}

/** Виджет узкий: длинные строки обрезаем на границе ядра, а не в нативе. */
const MAX_LEN = 120;

function clip(s: string): string {
  return s.length > MAX_LEN ? `${s.slice(0, MAX_LEN - 1)}…` : s;
}

export function buildWidgetData(input: {
  settings: WidgetSettings;
  forecast: Forecast;
  cycleDay: number | null;
  phaseText: string | null;
  nextStartText: string | null;
  pill: PackSummary | null;
  texts: WidgetTexts;
  goal?: 'cycle' | 'planning' | 'pregnancy';
}): WidgetData {
  const { settings, texts, goal } = input;

  if (!settings.enabled) return { title: '', body: '' };

  // Нейтральный режим и цель «Беременность» перекрывают всё: тема не должна
  // утекать на экран, который видит посторонний человек.
  if (settings.neutral || goal === 'pregnancy') {
    return { title: clip(texts.neutralTitle), body: clip(texts.neutralBody) };
  }

  // Режим КОК: цикл задаёт упаковка, прогноз отключён по смыслу.
  if (input.forecast.mode === 'coc' && input.pill) {
    const body =
      input.pill.missedYesterday && texts.pillMissedText
        ? texts.pillMissedText
        : (texts.pillSummaryText ?? texts.modeText ?? texts.appName);
    return { title: clip(texts.pillTodayText ?? texts.appName), body: clip(body) };
  }

  const hasData =
    input.cycleDay !== null || input.nextStartText !== null || input.phaseText !== null;
  if (!hasData) {
    return { title: clip(texts.emptyTitle), body: clip(texts.emptyBody) };
  }

  const body =
    input.nextStartText ?? input.phaseText ?? texts.modeText ?? texts.emptyBody;
  return { title: clip(texts.dayTitle ?? texts.appName), body: clip(body) };
}
