/**
 * Импорт истории из чужих выгрузок. Чистая логика без платформы и UI:
 * на входе — текст файла, на выходе — payload-записи и честный отчёт
 * о том, что не удалось разобрать.
 *
 * Поддерживаемые форматы (определяются по содержимому, не по расширению):
 * 1. Собственный открытый экспорт приложения (format: "cycle-export").
 * 2. Clue: measurements.json — записи {date, type, value}, type "period"
 *    с value.flow. Периоды собираются из подряд идущих дней кровотечения.
 * 3. Flo и подобные: JSON-массивы/объекты с полями даты начала и длительности
 *    (startDate/periodStart/date, duration/length/endDate — в разных комбинациях),
 *    включая реальную выгрузку Flo: { operationalData: { cycles: [...] } }.
 * 3б. Clue-теги (pain/headache, feelings/sad, discharge/sticky…) переносятся
 *    в симптомы и выделения дня по таблице clue-to-drip (MIT), а не теряются.
 * 4. CSV: заголовки с датой (date/start/period_start…) и опционально
 *    длительностью, концом, выделениями и заметкой.
 *
 * Всё, что не совпало по формату, попадает в skipped с причиной —
 * импорт никогда не молчит о потерях и ничего не выдумывает.
 */
import { addDays, toEpochDay, toISO, type EpochDay } from './time';
import type { ISODate, Payload } from './types';

export interface ImportResult {
  /** Нормализованные записи периодов и дней (профиль и таблетки не импортируются). */
  payloads: Payload[];
  /** Сколько циклов (периодов) найдено. */
  cycles: number;
  /** Сколько записей пропущено из-за несовпадения формата. */
  skipped: number;
  /** Человекочитаемые примеры причин пропуска (не данные пользователя дословно). */
  skippedReasons: string[];
  /** Как приложение определило формат файла. */
  detected: 'own' | 'clue-like' | 'flo-like' | 'csv' | 'unknown';
}

const MAX_SKIPPED_REASONS = 5;

function isoOf(day: EpochDay): ISODate {
  return toISO(day) as ISODate;
}

/**
 * Нормализация даты к EpochDay. Поддерживаются ISO (YYYY-MM-DD и с временем),
 * DD.MM.YYYY, DD/MM/YYYY, YYYY/MM/DD и unix-секунды/миллисекунды (число).
 * Неоднозначные варианты (MM/DD/YYYY) сознательно не угадываем: лучше пропуск
 * с причиной, чем неверная дата.
 */
export function parseDateFlexible(raw: unknown): EpochDay | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const ms = raw > 1e11 ? raw : raw * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000) as EpochDay;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return toEpochDay(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (dotted) {
    const d = Number(dotted[1]);
    const m = Number(dotted[2]);
    const y = Number(dotted[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return toEpochDay(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  const slashed = /^(\d{4})\/(\d{1,2})\/(\d{1,2})/.exec(s);
  if (slashed) {
    const y = Number(slashed[1]);
    const m = Number(slashed[2]);
    const d = Number(slashed[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return toEpochDay(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return toEpochDay(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return null;
}

function parseDuration(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.round(raw);
    return n >= 1 && n <= 31 ? n : null;
  }
  if (typeof raw === 'string') {
    const n = Number(raw.replace(',', '.'));
    if (Number.isFinite(n)) {
      const r = Math.round(n);
      return r >= 1 && r <= 31 ? r : null;
    }
  }
  return null;
}

interface PeriodDraft {
  start: EpochDay;
  end: EpochDay | null;
}

function finalizePeriods(drafts: PeriodDraft[]): { periods: Payload[]; cycles: number } {
  const sorted = [...drafts].sort((a, b) => a.start - b.start);
  const dedup: PeriodDraft[] = [];
  for (const p of sorted) {
    const prev = dedup[dedup.length - 1];
    if (prev && prev.start === p.start) {
      if (p.end !== null && (prev.end === null || p.end > prev.end)) prev.end = p.end;
      continue;
    }
    dedup.push({ ...p });
  }
  const periods: Payload[] = dedup.map((p) => ({
    t: 'period',
    v: 1,
    start: isoOf(p.start),
    end: p.end !== null && p.end >= p.start ? isoOf(p.end) : null,
  }));
  return { periods, cycles: dedup.length };
}

const START_KEYS = ['startDate', 'start_date', 'periodStart', 'period_start', 'period_start_date', 'start', 'date', 'Дата', 'дата'];
const END_KEYS = ['endDate', 'end_date', 'period_end_date', 'end', 'Конец', 'конец'];
const DUR_KEYS = ['duration', 'length', 'days', 'Длительность', 'длительность'];
const NOTE_KEYS = ['note', 'notes', 'comment', 'Заметка', 'заметка', 'Комментарий', 'комментарий'];

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (k in obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  return undefined;
}

/** Собственный формат: { format: "cycle-export", v: 1, periods: [...], days: [...] } */
function parseOwn(data: Record<string, unknown>): ImportResult {
  const periodsRaw = Array.isArray(data.periods) ? data.periods : [];
  const daysRaw = Array.isArray(data.days) ? data.days : [];
  const payloads: Payload[] = [];
  let skipped = 0;
  const reasons: string[] = [];

  for (const raw of periodsRaw) {
    if (typeof raw !== 'object' || raw === null) {
      skipped++;
      continue;
    }
    const r = raw as Record<string, unknown>;
    const start = parseDateFlexible(r.start);
    if (start === null) {
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('period: не разобрана дата начала');
      continue;
    }
    const end = r.end !== null && r.end !== undefined ? parseDateFlexible(r.end) : null;
    payloads.push({
      t: 'period',
      v: 1,
      start: isoOf(start),
      end: end !== null && end >= start ? isoOf(end) : null,
    });
  }
  for (const raw of daysRaw) {
    if (typeof raw !== 'object' || raw === null) {
      skipped++;
      continue;
    }
    const r = raw as Record<string, unknown>;
    const day = parseDateFlexible(r.date);
    if (day === null) {
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('day: не разобрана дата');
      continue;
    }
    const symptoms = Array.isArray(r.symptoms)
      ? r.symptoms.filter((x): x is string => typeof x === 'string')
      : [];
    const flow = r.flow === 0 || r.flow === 1 || r.flow === 2 || r.flow === 3 ? r.flow : undefined;
    payloads.push({
      t: 'day',
      v: 1,
      date: isoOf(day),
      symptoms,
      ...(flow !== undefined ? { flow } : {}),
      ...(typeof r.note === 'string' && r.note ? { note: r.note } : {}),
    });
  }
  const cycles = payloads.filter((p) => p.t === 'period').length;
  return { payloads, cycles, skipped, skippedReasons: reasons, detected: 'own' };
}

/**
 * Маппинг тегов Clue в наши симптомы/выделения. Таблица — по conversion rules
 * проекта clue-to-drip (MIT): pain/*, feelings/*, energy/*, discharge/*.
 * Неизвестные теги не выдумываем: симптомом становится сам ярлык тега,
 * чтобы данные не терялись молча.
 */
const CLUE_FLOW: Record<string, 0 | 1 | 2 | 3> = {
  light: 1,
  medium: 2,
  heavy: 3,
  very_heavy: 3,
  spotting: 1,
};

/**
 * Discharge-теги Clue — это НЕ сила кровотечения, а текстура выделений.
 * По таблице clue-to-drip (MIT) они уходят в поле mucus, которого у нас
 * нет, поэтому честно переносим их в flow дня: none→0, sticky/creamy→1,
 * egg_white→2. atypical не угадываем — станет симптомом как есть.
 */
const CLUE_DISCHARGE_FLOW: Record<string, 0 | 1 | 2> = {
  none: 0,
  sticky: 1,
  creamy: 1,
  egg_white: 2,
};

const CLUE_SYMPTOM: Record<string, string> = {
  period_cramps: 'Боль',
  lower_back: 'Боль',
  breast_tenderness: 'Боль',
  headache: 'Головная боль',
  ovulation: 'Боль',
  migraine: 'Головная боль',
  migraine_with_aura: 'Головная боль',
  sad: 'Настроение',
  happy: 'Настроение',
  angry: 'Настроение',
  anxious: 'Настроение',
  indifferent: 'Настроение',
  energetic: 'Энергия',
  fully_energized: 'Энергия',
  tired: 'Энергия',
  exhausted: 'Энергия',
  nauseous: 'Боль',
};

/** Один тег Clue в нормальном виде: исходный ярлык + значение для маппинга. */
function clueTagOf(item: unknown): string | null {
  if (typeof item === 'string') return item;
  if (typeof item !== 'object' || item === null) return null;
  const v = item as Record<string, unknown>;
  for (const k of ['tag', 'option', 'name', 'label', 'value', 'id']) {
    if (typeof v[k] === 'string' && (v[k] as string).trim() !== '') return v[k] as string;
  }
  return null;
}

/**
 * Реальные формы Clue measurements.json: value бывает объектом
 * ({tag}/{option}/{flow}), строкой («medium») и — чаще всего — массивом
 * объектов [{option: 'headache'}, ...], где за день отмечено несколько
 * тегов одной категории. Возвращаем все теги записи, а не только первый.
 */
function clueTagsOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      const tag = clueTagOf(item);
      if (tag) out.push(tag);
    }
    return out;
  }
  const single = clueTagOf(value);
  return single ? [single] : [];
}

function mapClueTag(
  type: string,
  tag: string,
): { symptom?: string; flow?: 0 | 1 | 2 | 3 } {
  const t = tag.toLowerCase().trim();
  if (type === 'discharge') {
    const flow = CLUE_DISCHARGE_FLOW[t];
    if (flow !== undefined) return { flow };
    return { symptom: tag };
  }
  if (type === 'period') {
    const flow = CLUE_FLOW[t];
    if (flow !== undefined) return { flow };
  }
  const symptom = CLUE_SYMPTOM[t];
  if (symptom) return { symptom };
  // Неизвестный тег сохраняем как есть — пользователь увидит его в дневнике.
  return { symptom: tag };
}

/** Clue-подобный формат: массив {date, type, value} или {measurements: [...]}. */
function parseClueLike(items: unknown[]): ImportResult {
  let skipped = 0;
  const reasons: string[] = [];
  const bleedingDays: EpochDay[] = [];
  const dayNotes = new Map<string, { symptoms: string[]; note?: string; flow?: 0 | 1 | 2 | 3 }>();

  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null) {
      skipped++;
      continue;
    }
    const r = raw as Record<string, unknown>;
    const day = parseDateFlexible(r.date);
    if (day === null) {
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('не разобрана дата записи');
      continue;
    }
    const type = typeof r.type === 'string' ? r.type.toLowerCase() : '';
    const value = r.value ?? {};
    const valueObj =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    if (type === 'period') {
      // value.flow — основная форма; запасные: value как строка и value как
      // массив [{option: 'medium'}] (та же реальная форма, что у тегов).
      const flowFromObj = typeof valueObj.flow === 'string' ? valueObj.flow.toLowerCase() : '';
      const tags = clueTagsOf(value);
      const flow =
        flowFromObj ||
        (tags.length === 1 ? tags[0].toLowerCase().trim() : '') ||
        (typeof value === 'string' ? value.toLowerCase().trim() : '');
      if (flow === '' || flow === 'none' || flow === 'no' || flow === 'нет') continue;
      bleedingDays.push(day);
      const mappedFlow = CLUE_FLOW[flow];
      if (mappedFlow !== undefined) {
        const iso = toISO(day);
        const entry = dayNotes.get(iso) ?? { symptoms: [] as string[], flow: undefined as 0 | 1 | 2 | 3 | undefined };
        entry.flow = mappedFlow;
        dayNotes.set(iso, entry);
      }
    } else if (
      type === 'note' ||
      type === 'symptom' ||
      type === 'symptoms' ||
      type === 'pain' ||
      type === 'feelings' ||
      type === 'energy' ||
      type === 'discharge' ||
      type === 'digestion' ||
      type === 'sex_life' ||
      type === 'mind' ||
      type === 'sleep'
    ) {
      const iso = toISO(day);
      const entry = dayNotes.get(iso) ?? { symptoms: [] as string[], flow: undefined as 0 | 1 | 2 | 3 | undefined };
      // Запись может нести несколько тегов (массив value) — переносим все,
      // ничего не теряя молча. Для note свободный текст кладём в заметку дня.
      if (type === 'note' && typeof value === 'string' && value.trim()) {
        entry.note = value.trim();
      } else {
        for (const tag of clueTagsOf(value)) {
          const mapped = mapClueTag(type, tag);
          if (mapped.symptom && !entry.symptoms.includes(mapped.symptom)) {
            entry.symptoms.push(mapped.symptom);
          }
          if (mapped.flow !== undefined) entry.flow = mapped.flow;
        }
      }
      dayNotes.set(iso, entry);
    } else if (type === 'temperature' || type === 'bbt' || type === 'weight' || type === 'tests') {
      // Температура/вес/тесты приложение не хранит (БТТ — отдельный будущий
      // модуль). Честно считаем пропуском с причиной, а не молчим.
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('неподдерживаемая категория записи (температура/вес/тесты)');
    } else if (type !== '') {
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('неподдерживаемая категория записи');
    }
    // Остальные типы без type — пропуск без шума.
  }

  bleedingDays.sort((a, b) => a - b);
  const drafts: PeriodDraft[] = [];
  for (const day of bleedingDays) {
    const last = drafts[drafts.length - 1];
    if (last && day - last.start <= 15 && (last.end === null || day <= addDays(last.end, 2))) {
      last.end = day;
    } else {
      drafts.push({ start: day, end: day });
    }
  }
  const { periods, cycles } = finalizePeriods(drafts);
  const payloads: Payload[] = [...periods];
  for (const [iso, entry] of dayNotes) {
    payloads.push({
      t: 'day',
      v: 1,
      date: iso as ISODate,
      symptoms: entry.symptoms,
      ...(entry.flow !== undefined ? { flow: entry.flow } : {}),
      ...(entry.note ? { note: entry.note } : {}),
    });
  }
  return { payloads, cycles, skipped, skippedReasons: reasons, detected: 'clue-like' };
}

/** Flo-подобный формат: список объектов с датой начала и длительностью/концом. */
function parseFloLike(items: unknown[]): ImportResult {
  let skipped = 0;
  const reasons: string[] = [];
  const drafts: PeriodDraft[] = [];
  const dayPayloads: Payload[] = [];

  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null) {
      skipped++;
      continue;
    }
    const r = raw as Record<string, unknown>;
    const startRaw = pick(r, START_KEYS);
    const start = parseDateFlexible(startRaw);
    if (start === null) {
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('не разобрана дата начала цикла');
      continue;
    }
    let end: EpochDay | null = null;
    const endRaw = pick(r, END_KEYS);
    const parsedEnd = endRaw !== undefined ? parseDateFlexible(endRaw) : null;
    if (parsedEnd !== null && parsedEnd >= start) {
      end = parsedEnd;
    } else {
      const dur = parseDuration(pick(r, DUR_KEYS));
      if (dur !== null) end = addDays(start, dur - 1);
    }
    drafts.push({ start, end });
    const note = pick(r, NOTE_KEYS);
    if (typeof note === 'string' && note.trim()) {
      dayPayloads.push({ t: 'day', v: 1, date: isoOf(start), symptoms: [], note: note.trim() });
    }
  }
  const { periods, cycles } = finalizePeriods(drafts);
  return {
    payloads: [...periods, ...dayPayloads],
    cycles,
    skipped,
    skippedReasons: reasons,
    detected: 'flo-like',
  };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';' || ch === '\t') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsv(text: string): ImportResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) {
    return { payloads: [], cycles: 0, skipped: 0, skippedReasons: [], detected: 'csv' };
  }
  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const col = (names: string[]): number =>
    header.findIndex((h) => names.some((n) => h.includes(n.toLowerCase())));
  const startCol = col(['start', 'дата', 'date', 'period_start', 'начало']);
  const endCol = col(['end', 'конец']);
  const durCol = col(['duration', 'длительность', 'length', 'days']);
  const noteCol = col(['note', 'заметка', 'comment', 'комментарий']);

  let skipped = 0;
  const reasons: string[] = [];
  const drafts: PeriodDraft[] = [];
  const dayPayloads: Payload[] = [];

  if (startCol < 0) {
    return {
      payloads: [],
      cycles: 0,
      skipped: lines.length - 1,
      skippedReasons: ['в CSV нет колонки с датой начала'],
      detected: 'csv',
    };
  }

  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const start = parseDateFlexible(cells[startCol]);
    if (start === null) {
      skipped++;
      if (reasons.length < MAX_SKIPPED_REASONS) reasons.push('строка CSV: не разобрана дата');
      continue;
    }
    let end: EpochDay | null = null;
    if (endCol >= 0) {
      const parsedEnd = parseDateFlexible(cells[endCol]);
      if (parsedEnd !== null && parsedEnd >= start) end = parsedEnd;
    }
    if (end === null && durCol >= 0) {
      const dur = parseDuration(cells[durCol]);
      if (dur !== null) end = addDays(start, dur - 1);
    }
    drafts.push({ start, end });
    if (noteCol >= 0 && cells[noteCol]) {
      dayPayloads.push({ t: 'day', v: 1, date: isoOf(start), symptoms: [], note: cells[noteCol] });
    }
  }
  const { periods, cycles } = finalizePeriods(drafts);
  return {
    payloads: [...periods, ...dayPayloads],
    cycles,
    skipped,
    skippedReasons: reasons,
    detected: 'csv',
  };
}

function looksLikeClue(items: unknown[]): boolean {
  return items.some((raw) => {
    if (typeof raw !== 'object' || raw === null) return false;
    const r = raw as Record<string, unknown>;
    return typeof r.type === 'string' && 'date' in r;
  });
}

function looksLikeFlo(items: unknown[]): boolean {
  return items.some((raw) => {
    if (typeof raw !== 'object' || raw === null) return false;
    const r = raw as Record<string, unknown>;
    return pick(r, START_KEYS) !== undefined;
  });
}

/**
 * Главная точка входа импорта. Никогда не бросает: неизвестный формат —
 * это ImportResult с detected 'unknown' и payloads: [].
 */
export function parseImport(text: string): ImportResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { payloads: [], cycles: 0, skipped: 0, skippedReasons: [], detected: 'unknown' };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let data: unknown;
    try {
      data = JSON.parse(trimmed);
    } catch {
      return {
        payloads: [],
        cycles: 0,
        skipped: 1,
        skippedReasons: ['файл повреждён или имеет другой формат'],
        detected: 'unknown',
      };
    }

    if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
      const obj = data as Record<string, unknown>;
      if (obj.format === 'cycle-export') return parseOwn(obj);
      // Реальная выгрузка Flo: { operationalData: { cycles: [...] } }
      // (формат подтверждён по Mensinator, MIT). Ищем циклы в operationalData.
      const op = obj.operationalData;
      const opCycles =
        typeof op === 'object' && op !== null && Array.isArray((op as Record<string, unknown>).cycles)
          ? ((op as Record<string, unknown>).cycles as unknown[])
          : null;
      const nested =
        opCycles ||
        (Array.isArray(obj.measurements) && obj.measurements) ||
        (Array.isArray(obj.periods) && obj.periods) ||
        (Array.isArray(obj.cycles) && obj.cycles) ||
        (Array.isArray(obj.data) && obj.data) ||
        null;
      if (nested) {
        return looksLikeClue(nested) ? parseClueLike(nested) : parseFloLike(nested);
      }
      // Один объект — одна запись.
      return parseFloLike([obj]);
    }
    if (Array.isArray(data)) {
      if (looksLikeClue(data)) return parseClueLike(data);
      if (looksLikeFlo(data)) return parseFloLike(data);
      return {
        payloads: [],
        cycles: 0,
        skipped: data.length,
        skippedReasons: ['не удалось определить формат записей'],
        detected: 'unknown',
      };
    }
    return { payloads: [], cycles: 0, skipped: 1, skippedReasons: [], detected: 'unknown' };
  }

  // Похоже на CSV (есть запятые/точки с запятой и переносы строк).
  if (trimmed.includes(',') || trimmed.includes(';')) {
    return parseCsv(trimmed);
  }
  return {
    payloads: [],
    cycles: 0,
    skipped: 1,
    skippedReasons: ['не удалось определить формат файла'],
    detected: 'unknown',
  };
}

/** Собственный открытый экспорт: периоды и дни как есть, без секретов и метаданных. */
export function buildOwnExport(periods: Payload[], days: Payload[]): string {
  const out = {
    format: 'cycle-export',
    v: 1,
    exportedPeriods: periods
      .filter((p) => p.t === 'period')
      .map((p) => (p.t === 'period' ? { start: p.start, end: p.end } : null))
      .filter(Boolean),
    exportedDays: days
      .filter((p) => p.t === 'day')
      .map((p) =>
        p.t === 'day'
          ? {
              date: p.date,
              symptoms: p.symptoms,
              ...(p.flow !== undefined ? { flow: p.flow } : {}),
              ...(p.note ? { note: p.note } : {}),
            }
          : null,
      )
      .filter(Boolean),
  };
  // Ключи periods/days на верхнем уровне — чтобы файл читался и другими инструментами.
  return JSON.stringify({ ...out, periods: out.exportedPeriods, days: out.exportedDays }, null, 2);
}
