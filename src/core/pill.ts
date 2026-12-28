/**
 * Таблетница КОК: схемы 21+7 и 24+4, состояние упаковки и пропуск-ловушка.
 * Чистая логика: на входе — начало упаковки, схема и отмеченные дни,
 * на выходе — сводка для экрана и баннера «пропущено».
 *
 * Пропуск-ловушка: если вчерашний активный день не отмечен принятым,
 * экран показывает заметное предупреждение. Мы не даём медицинских
 * советов о том, что делать с пропущенной таблеткой — только показываем факт.
 */
import { addDays, toISO, type EpochDay } from './time';

export interface PillScheme {
  active: number;
  breakDays: number;
}

export const SCHEMES: Record<string, PillScheme> = {
  '21+7': { active: 21, breakDays: 7 },
  '24+4': { active: 24, breakDays: 4 },
};

export type PillDayState = 'active' | 'break' | 'past' | 'today';

export interface PackSummary {
  scheme: PillScheme;
  /** День упаковки сегодня (0-based от начала текущей упаковки) или null, если вне окна. */
  todayIndex: number | null;
  todayKind: 'active' | 'break' | null;
  takenCount: number;
  missedCount: number;
  pendingCount: number;
  /** Вчера был активный день и он не отмечен принятым. */
  missedYesterday: boolean;
  /** Неотмеченные активные дни в прошлом (кроме вчера — он отдельно). */
  overdueUnmarked: EpochDay[];
  /** Дней до конца перерыва / до следующей упаковки. */
  daysLeftInPack: number | null;
}

export function parseScheme(scheme: string): PillScheme | null {
  const m = /^(\d+)\+(\d+)$/.exec(scheme);
  if (!m) return null;
  const active = Number(m[1]);
  const breakDays = Number(m[2]);
  if (active < 1 || active > 31 || breakDays < 0 || breakDays > 14) return null;
  return { active, breakDays };
}

export function packDayIndex(packStart: EpochDay, scheme: PillScheme, day: EpochDay): number {
  void scheme;
  return day - packStart;
}

export function isActiveDay(packStart: EpochDay, scheme: PillScheme, day: EpochDay): boolean {
  const idx = day - packStart;
  if (idx < 0) return false;
  const len = scheme.active + scheme.breakDays;
  return idx % len < scheme.active;
}

export function summarizePack(input: {
  packStart: EpochDay;
  schemeStr: string;
  /** ISO-дата → принята ли таблетка в этот день (только true храним). */
  taken: ReadonlySet<string>;
  /** ISO-дата → отмечено как пропущено. */
  missed: ReadonlySet<string>;
  todayDay: EpochDay;
}): PackSummary | null {
  const scheme = parseScheme(input.schemeStr);
  if (!scheme) return null;
  const len = scheme.active + scheme.breakDays;
  const { packStart, todayDay } = input;

  const todayIndexRaw = todayDay - packStart;
  const todayInWindow = todayIndexRaw >= 0 && todayIndexRaw < len * 4;
  const todayIndex = todayInWindow ? todayIndexRaw % len : null;
  const todayKind =
    todayIndex === null ? null : todayIndex < scheme.active ? 'active' : 'break';

  let takenCount = 0;
  let missedCount = 0;
  let pendingCount = 0;
  const overdueUnmarked: EpochDay[] = [];

  for (let offset = 0; offset < len; offset++) {
    const day = addDays(packStart, offset);
    const iso = toISO(day);
    if (offset >= scheme.active) continue;
    if (input.taken.has(iso)) {
      takenCount++;
    } else if (input.missed.has(iso)) {
      missedCount++;
    } else if (day < todayDay) {
      overdueUnmarked.push(day);
    } else if (day === todayDay) {
      pendingCount++;
    }
  }

  const yesterday = addDays(todayDay, -1);
  const missedYesterday =
    isActiveDay(packStart, scheme, yesterday) &&
    !input.taken.has(toISO(yesterday)) &&
    !input.missed.has(toISO(yesterday));

  return {
    scheme,
    todayIndex,
    todayKind,
    takenCount,
    missedCount,
    pendingCount,
    missedYesterday,
    overdueUnmarked: overdueUnmarked.filter((d) => d !== yesterday),
    daysLeftInPack: todayIndex !== null ? len - 1 - todayIndex : null,
  };
}
