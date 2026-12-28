import { CFG } from './config';
import { diffDays, type EpochDay } from '../time';

/**
 * Длины циклов = расстояния между соседними началами.
 * Пропуски (> 90 дней) и ошибки ввода (< 15 дней) в статистику не попадают,
 * но сами даты не теряются — они просто не участвуют в медиане.
 */
export function deriveLengths(starts: EpochDay[]): number[] {
  const s = [...starts].sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 1; i < s.length; i++) {
    const d = diffDays(s[i], s[i - 1]);
    if (d >= CFG.VALID[0] && d <= CFG.VALID[1]) out.push(d);
  }
  return out;
}
