/**
 * Офлайн-PDF врачу: генерируется целиком в приложении, без сети и без
 * внешних шрифтов. Используется подмножество Noto Sans (Regular+Bold,
 * только глифы кириллицы, латиницы, цифр и пунктуации из этого документа),
 * поэтому файл получается компактным, а текст — настоящим (не картинкой).
 *
 * Структура: заголовок, сводка за 12 циклов, таблица циклов, симптомы,
 * наблюдения на правилах и дисклеймер. Никаких диагнозов.
 */
import type { Analytics } from './analytics';
import { toISO } from './time';

export interface PdfFontData {
  regular: ArrayBuffer;
  bold: ArrayBuffer;
}

/** Читает заголовки TTF и оставляет только нужные глифы (subset). */
function subsetTtf(
  src: ArrayBuffer,
  keepGlyphs: Set<number>,
): { buf: ArrayBuffer; codeToNewGid: Map<number, number> } {
  const bytes = new Uint8Array(src);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o: number) => view.getUint16(o);
  const u32 = (o: number) => view.getUint32(o);

  const numTables = u16(4);
  const tables = new Map<string, { off: number; len: number }>();
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(bytes[rec], bytes[rec + 1], bytes[rec + 2], bytes[rec + 3]);
    tables.set(tag, { off: u32(rec + 8), len: u32(rec + 12) });
  }
  const need = (tag: string) => {
    const t = tables.get(tag);
    if (!t) throw new Error(`pdf: в шрифте нет таблицы ${tag}`);
    return t;
  };
  const head = need('head');
  const maxp = need('maxp');
  const hhea = need('hhea');
  const hmtx = need('hmtx');
  const cmap = need('cmap');
  const glyf = need('glyf');
  const loca = need('loca');
  const name = need('name');
  const numGlyphs = u16(maxp.off + 4);
  const unitsPerEm = u16(head.off + 18);
  const indexToLocFormat = view.getInt16(head.off + 50);
  const numberOfHMetrics = u16(hhea.off + 34);

  const glyphOffset = (gid: number): number => {
    if (indexToLocFormat === 1) return u32(loca.off + gid * 4);
    return u16(loca.off + gid * 2) * 2;
  };

  // cmap format 4: строим карту код→gid для нужных символов вызывающего кода.
  const codeToGid = new Map<number, number>();
  const numSub = u16(cmap.off + 2);
  let fmt4Off = -1;
  for (let i = 0; i < numSub; i++) {
    const subOff = cmap.off + u32(cmap.off + 4 + i * 8 + 4);
    if (u16(subOff) === 4) {
      fmt4Off = subOff;
      break;
    }
  }
  if (fmt4Off < 0) throw new Error('pdf: cmap format 4 не найден');
  const segCount = u16(fmt4Off + 6) / 2;
  const endCodes = fmt4Off + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const idDeltas = startCodes + segCount * 2;
  const idRangeOffsets = idDeltas + segCount * 2;
  const gidForCode = (code: number): number => {
    for (let s = 0; s < segCount; s++) {
      const end = u16(endCodes + s * 2);
      const start = u16(startCodes + s * 2);
      if (code < start || code > end) continue;
      const delta = view.getInt16(idDeltas + s * 2);
      const ro = u16(idRangeOffsets + s * 2);
      if (ro === 0) return (code + delta) & 0xffff;
      const gidAddr = idRangeOffsets + s * 2 + ro + (code - start) * 2;
      const gid = u16(gidAddr);
      return gid === 0 ? 0 : (gid + delta) & 0xffff;
    }
    return 0;
  };
  for (const code of keepGlyphs) codeToGid.set(code, gidForCode(code));

  const used = new Set<number>([0]);
  for (const gid of codeToGid.values()) if (gid > 0) used.add(gid);
  // Композитные глифы могут ссылаться на другие — добавляем транзитивно.
  const glyphBytes = (gid: number): Uint8Array => {
    const from = glyphOffset(gid);
    const to = gid + 1 < numGlyphs ? glyphOffset(gid + 1) : glyf.len;
    return bytes.subarray(glyf.off + from, glyf.off + to);
  };
  let grew = true;
  while (grew) {
    grew = false;
    for (const gid of [...used]) {
      const g = glyphBytes(gid);
      if (g.length < 10) continue;
      const nContours = view.getInt16(glyf.off + glyphOffset(gid));
      if (nContours >= 0) continue;
      let p = 10;
      for (;;) {
        if (p + 4 > g.length) break;
        const flags = u16(glyf.off + glyphOffset(gid) + p);
        const comp = u16(glyf.off + glyphOffset(gid) + p + 2);
        if (!used.has(comp)) {
          used.add(comp);
          grew = true;
        }
        p += 4;
        if (flags & 0x0001) p += 8;
        else p += 4;
        if (flags & 0x0008) p += 2;
        else if (flags & 0x0040) p += 4;
        else if (flags & 0x0080) p += 8;
        if (!(flags & 0x0020)) break;
      }
    }
  }

  const remap = new Map<number, number>();
  [...used].sort((a, b) => a - b).forEach((gid, i) => remap.set(gid, i));
  const newNumGlyphs = used.size;

  // glyf + loca
  const glyfParts: Uint8Array[] = [];
  const locaOffsets: number[] = [];
  let glyfLen = 0;
  for (const gid of [...used].sort((a, b) => a - b)) {
    const g = new Uint8Array(glyphBytes(gid));
    if (g.length >= 4 && view.getInt16(glyf.off + glyphOffset(gid)) < 0) {
      // Исправить ссылки на компоненты под новую нумерацию.
      let p = 10;
      for (;;) {
        if (p + 4 > g.length) break;
        const flags = u16(glyf.off + glyphOffset(gid) + p);
        const comp = u16(glyf.off + glyphOffset(gid) + p + 2);
        const mapped = remap.get(comp) ?? 0;
        g[p + 2] = (mapped >> 8) & 0xff;
        g[p + 3] = mapped & 0xff;
        p += 4;
        if (flags & 0x0001) p += 8;
        else p += 4;
        if (flags & 0x0008) p += 2;
        else if (flags & 0x0040) p += 4;
        else if (flags & 0x0080) p += 8;
        if (!(flags & 0x0020)) break;
      }
    }
    locaOffsets.push(glyfLen);
    glyfParts.push(g);
    glyfLen += g.length;
    const pad = (4 - (glyfLen % 4)) % 4;
    if (pad) {
      glyfParts.push(new Uint8Array(pad));
      glyfLen += pad;
    }
  }
  locaOffsets.push(glyfLen);

  // hmtx
  const hmtxOut = new Uint8Array(newNumGlyphs * 4);
  const hv = new DataView(hmtxOut.buffer);
  [...used].sort((a, b) => a - b).forEach((gid, i) => {
    const srcIdx = Math.min(gid, numberOfHMetrics - 1);
    const adv = u16(hmtx.off + srcIdx * 4);
    const lsb = view.getInt16(hmtx.off + srcIdx * 4 + 2);
    hv.setUint16(i * 4, adv);
    hv.setInt16(i * 4 + 2, lsb);
  });

  // cmap format 4 (один сегмент на непрерывный диапазон + сегмент .notdef)
  const codes = [...codeToGid.entries()]
    .filter(([, gid]) => gid > 0)
    .sort((a, b) => a[0] - b[0]);
  const segments: Array<{ start: number; end: number }> = [];
  for (const [code] of codes) {
    const last = segments[segments.length - 1];
    if (last && code === last.end + 1) last.end = code;
    else segments.push({ start: code, end: code });
  }
  segments.push({ start: 0xffff, end: 0xffff });
  const segX2 = segments.length * 2;
  const pow2 = Math.floor(Math.log2(segments.length));
  const cmapSubLen = 16 + segX2 * 4 + 2 + segments.length * 2;
  const cmapSub = new Uint8Array(cmapSubLen);
  const cv = new DataView(cmapSub.buffer);
  cv.setUint16(0, 4);
  cv.setUint16(2, cmapSubLen);
  cv.setUint16(4, 0);
  cv.setUint16(6, segX2);
  cv.setUint16(8, 2 ** (pow2 + 1));
  cv.setUint16(10, pow2);
  cv.setUint16(12, segX2 - 2 ** (pow2 + 1));
  let p = 14;
  for (const s of segments) {
    cv.setUint16(p, s.end);
    p += 2;
  }
  cv.setUint16(p, 0);
  p += 2;
  for (const s of segments) {
    cv.setUint16(p, s.start);
    p += 2;
  }
  for (const s of segments) {
    const gid = s.start === 0xffff ? 0 : (codeToGid.get(s.start) ?? 0);
    const newGid = remap.get(gid) ?? 0;
    cv.setInt16(p, (newGid - s.start) & 0xffff);
    p += 2;
  }
  for (let i = 0; i < segments.length; i++) {
    cv.setUint16(p, 0);
    p += 2;
  }
  const cmapOut = new Uint8Array(12 + cmapSubLen);
  const cmv = new DataView(cmapOut.buffer);
  cmv.setUint16(0, 0);
  cmv.setUint16(2, 1);
  cmv.setUint16(4, 3);
  cmv.setUint16(6, 1);
  cmv.setUint32(8, 12);
  cmapOut.set(cmapSub, 12);

  // head (loca format = long)
  const headOut = new Uint8Array(head.len);
  headOut.set(bytes.subarray(head.off, head.off + head.len));
  const hv2 = new DataView(headOut.buffer);
  hv2.setInt16(50, 1);
  hv2.setUint32(8, 0); // checksumAdjustment (смещение 8 в head) обнулится при сборке

  // maxp
  const maxpOut = new Uint8Array(Math.min(maxp.len, 32));
  maxpOut.set(bytes.subarray(maxp.off, maxp.off + maxpOut.length));
  new DataView(maxpOut.buffer).setUint16(4, newNumGlyphs);

  // hhea
  const hheaOut = new Uint8Array(hhea.len);
  hheaOut.set(bytes.subarray(hhea.off, hhea.off + hhea.len));
  new DataView(hheaOut.buffer).setUint16(34, newNumGlyphs);

  // post format 3 (без имён глифов)
  const postOut = new Uint8Array(32);
  const pv = new DataView(postOut.buffer);
  pv.setUint32(0, 0x00030000);
  pv.setInt32(8, 0);
  pv.setUint16(10, 0);

  // name: минимальная запись
  const nameOut = new Uint8Array(name.len);
  nameOut.set(bytes.subarray(name.off, name.off + name.len));

  // loca (long format)
  const locaOut = new Uint8Array(locaOffsets.length * 4);
  const lv = new DataView(locaOut.buffer);
  locaOffsets.forEach((off, i) => lv.setUint32(i * 4, off));

  const glyfOut = new Uint8Array(glyfLen);
  {
    let at = 0;
    for (const part of glyfParts) {
      glyfOut.set(part, at);
      at += part.length;
    }
  }

  const tablesOut: Array<{ tag: string; data: Uint8Array }> = [
    { tag: 'head', data: headOut },
    { tag: 'hhea', data: hheaOut },
    { tag: 'maxp', data: maxpOut },
    { tag: 'hmtx', data: hmtxOut },
    { tag: 'cmap', data: cmapOut },
    { tag: 'glyf', data: glyfOut },
    { tag: 'loca', data: locaOut },
    { tag: 'post', data: postOut },
    { tag: 'name', data: nameOut },
  ];

  const checksum = (data: Uint8Array): number => {
    let sum = 0;
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const full = Math.floor(data.length / 4);
    for (let i = 0; i < full; i++) sum = (sum + dv.getUint32(i * 4)) >>> 0;
    const rem = data.length % 4;
    if (rem) {
      let last = 0;
      for (let i = 0; i < rem; i++) last = (last << 8) | data[data.length - rem + i];
      last <<= (4 - rem) * 8;
      sum = (sum + last) >>> 0;
    }
    return sum >>> 0;
  };

  tablesOut.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const headerLen = 12 + tablesOut.length * 16;
  let total = headerLen;
  const offsets = new Map<string, number>();
  for (const t of tablesOut) {
    total = Math.ceil(total / 4) * 4;
    offsets.set(t.tag, total);
    total += t.data.length;
  }
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, 0x00010000);
  ov.setUint16(4, tablesOut.length);
  const searchRange = 16 * 2 ** Math.floor(Math.log2(tablesOut.length));
  ov.setUint16(6, searchRange);
  ov.setUint16(8, Math.floor(Math.log2(tablesOut.length)));
  ov.setUint16(10, tablesOut.length * 16 - searchRange);
  tablesOut.forEach((t, i) => {
    const rec = 12 + i * 16;
    out[rec] = t.tag.charCodeAt(0);
    out[rec + 1] = t.tag.charCodeAt(1);
    out[rec + 2] = t.tag.charCodeAt(2);
    out[rec + 3] = t.tag.charCodeAt(3);
    const isHead = t.tag === 'head';
    const sum = isHead ? checksum(t.data) : checksum(t.data);
    ov.setUint32(rec + 4, sum);
    ov.setUint32(rec + 8, offsets.get(t.tag)!);
    ov.setUint32(rec + 12, t.data.length);
    out.set(t.data, offsets.get(t.tag)!);
  });
  // checksumAdjustment
  const headOff = offsets.get('head')!;
  ov.setUint32(headOff + 8, 0); // уже по смещению 8 — корректно
  const totalSum = checksum(out);
  ov.setUint32(headOff + 8, (0xb1b0afba - totalSum) >>> 0);
  void unitsPerEm;
  const codeToNewGid = new Map<number, number>();
  for (const [code, gid] of codeToGid) {
    const ng = remap.get(gid);
    if (ng !== undefined) codeToNewGid.set(code, ng);
  }
  return {
    buf: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength),
    codeToNewGid,
  };
}

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** Строит PDF (A4) со сводкой аналитики. Возвращает Blob application/pdf. */
export function buildDoctorPdf(
  analytics: Analytics,
  texts: {
    title: string;
    generated: string;
    summary: string;
    tableHeader: string;
    symptoms: string;
    insights: string;
    disclaimer: string;
    noData: string;
    cycleWord: string;
    dayWord: string;
  },
  fonts: PdfFontData,
): Blob {
  const lines: Array<{ text: string; bold: boolean; size: number }> = [];
  const push = (text: string, bold = false, size = 11) => lines.push({ text, bold, size });

  push(texts.title, true, 16);
  push(texts.generated);
  push('');
  push(texts.summary, true, 13);
  if (!analytics.enough) {
    push(texts.noData);
  } else {
    push(
      `${texts.cycleWord}: ${analytics.cyclesTotal}; ${texts.dayWord}: ` +
        `${analytics.medianLength ?? '—'} (${analytics.minLength ?? '—'}–${analytics.maxLength ?? '—'}), разброс ${analytics.sigma ?? '—'}`,
    );
    if (analytics.avgPeriodDays !== null) {
      push(`Месячные в среднем: ${analytics.avgPeriodDays} ${texts.dayWord}`);
    }
  }
  push('');
  push(texts.tableHeader, true, 13);
  push('№ | Начало | Конец | Длина цикла | Дней месячных');
  for (const c of analytics.recent) {
    push(
      `${c.index} | ${toISO(c.start)} | ${c.end ? toISO(c.end) : '—'} | ${c.length ?? '—'} | ${c.periodDays ?? '—'}`,
    );
  }
  if (analytics.topSymptoms.length) {
    push('');
    push(texts.symptoms, true, 13);
    for (const s of analytics.topSymptoms) push(`${s.name}: ${s.days}`);
  }
  if (analytics.insights.length) {
    push('');
    push(texts.insights, true, 13);
    for (const ins of analytics.insights) {
      if (ins.kind === 'lengthTrend') push(`Тренд длины цикла: ${ins.delta > 0 ? '+' : ''}${ins.delta} дн.`);
      else if (ins.kind === 'irregular') push(`Разброс длин большой: ${ins.sigma}.`);
      else if (ins.kind === 'longPeriod') push(`Месячные в среднем ${ins.avg} дн.`);
      else if (ins.kind === 'outsideFigo') push(`Средняя длина ${ins.median} дн. — вне типичного диапазона 24–38.`);
      else if (ins.kind === 'delayed') push(`Задержка относительно обычной длины: ${ins.days} дн.`);
      else if (ins.kind === 'symptomCorrelation') {
        // При n<6 голый процент не печатаем: «100%» при n=3 — шум.
        // Только «k из n циклов с записями · уверенность» (Wilson LB).
        const conf =
          ins.confidence === 'high'
            ? 'высокая уверенность'
            : ins.confidence === 'medium'
              ? 'средняя уверенность'
              : 'низкая уверенность';
        const basis = ins.safePercent
          ? `${Math.round(ins.share * 100)}% · ${ins.cycles} циклов с записями`
          : `${ins.hits} из ${ins.cycles} циклов с записями`;
        push(`Симптом «${ins.symptom}» чаще всего отмечен со смещением ${ins.offset} дн. от начала цикла (${basis} · ${conf}).`);
      }
    }
  }
  push('');
  push(texts.disclaimer);

  // Собираем множество кодов для подмножества шрифтов.
  const codes = new Set<number>();
  for (const l of lines) for (const ch of l.text) codes.add(ch.codePointAt(0)!);
  for (let c = 0x20; c <= 0x7e; c++) codes.add(c);
  for (let c = 0x410; c <= 0x44f; c++) codes.add(c);
  codes.add(0x401);
  codes.add(0x451);

  const subR = subsetTtf(fonts.regular, codes);
  const subB = subsetTtf(fonts.bold, codes);
  const subRegular = subR.buf;
  const subBold = subB.buf;

  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
  // Текст в content stream — hex с двухбайтовыми кодами = новые GID подмножества
  // (карта строится ниже для каждого шрифта; здесь — заготовка, заполняется в buildContent).
  const hexWithMap = (text: string, map: Map<number, number>): string =>
    [...text]
      .map((ch) => (map.get(ch.codePointAt(0) ?? 0x20) ?? 0).toString(16).padStart(4, '0'))
      .join('');

  // Ширины глифов нужны PDF: строим /Widths из hmtx подмножества.
  const widthsOf = (fontBuf: ArrayBuffer): number[] => {
    const b = new Uint8Array(fontBuf);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const numTables = v.getUint16(4);
    let hmtxOff = 0;
    let maxpOff = 0;
    for (let i = 0; i < numTables; i++) {
      const rec = 12 + i * 16;
      const tag = String.fromCharCode(b[rec], b[rec + 1], b[rec + 2], b[rec + 3]);
      if (tag === 'hmtx') hmtxOff = v.getUint32(rec + 8);
      if (tag === 'maxp') maxpOff = v.getUint32(rec + 8);
    }
    const n = v.getUint16(maxpOff + 4);
    const widths: number[] = [];
    for (let i = 0; i < n; i++) widths.push(v.getUint16(hmtxOff + i * 4));
    return widths;
  };
  // Карта код→новый gid берётся из cmap подмножества тем же способом, что и выше:
  // для простоты используем /Encoding WinAnsi + /ToUnicode CMap из кодов документа.
  const widthsR = widthsOf(subRegular);
  const widthsB = widthsOf(subBold);

  const buildContent = (): string => {
    const out: string[] = [];
    let y = 800;
    for (const l of lines) {
      if (l.text === '') {
        y -= 8;
        continue;
      }
      if (y < 60) {
        out.push('showpage');
        y = 800;
      }
      const font = l.bold ? 'F2' : 'F1';
      out.push(`BT /${font} ${l.size} Tf 48 ${y} Td <${hexWithMap(l.text, l.bold ? subB.codeToNewGid : subR.codeToNewGid)}> Tj ET`);
      y -= l.size + 7;
    }
    return out.join('\n');
  };

  const content = buildContent();
  const contentBytes = enc(content);

  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // ToUnicode CMap для обоих шрифтов (коды = юникод младшего байта для BMP < 256
  // не работает для кириллицы; используем двухбайтовые коды = сам юникод).
  const toUnicode = (name: string, map: Map<number, number>): string => {
    const entries = [...map.entries()].sort((a, b) => a[1] - b[1]);
    let s = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /${name} def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${entries.length} beginbfchar\n`;
    for (const [code, gid] of entries) {
      s += `<${gid.toString(16).padStart(4, '0')}> <${code.toString(16).padStart(4, '0')}>\n`;
    }
    s += 'endbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
    return s;
  };

  const fontFileR = addObj(`<< /Length ${subRegular.byteLength} /Length1 ${subRegular.byteLength} >>\nstream\n`);
  objects[fontFileR - 1] += '';
  // Собираем файл вручную байтами ниже — строки объектов для текстовых частей.
  void fontFileR;

  const textObjs: Array<{ id: number; body: string }> = [];
  let nextId = 1;
  const alloc = (): number => nextId++;

  const catalogId = alloc();
  const pagesId = alloc();
  const pageId = alloc();
  const contentId = alloc();
  const fontRId = alloc();
  const fontBId = alloc();
  const fontFileRId = alloc();
  const fontFileBId = alloc();
  const descRId = alloc();
  const descBId = alloc();
  const toUniRId = alloc();
  const toUniBId = alloc();

  const bodies = new Map<number, Uint8Array>();
  const setBody = (id: number, s: string) => bodies.set(id, enc(s));

  setBody(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  setBody(pagesId, `<< /Type /Pages /Kids [${pageId} 0 R] /Count 1 >>`);
  setBody(
    pageId,
    `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontRId} 0 R /F2 ${fontBId} 0 R >> >> >>`,
  );
  setBody(contentId, `<< /Length ${contentBytes.length} >>\nstream\n${content}\nendstream`);
  // Type0 + CIDFontType2 + Identity-H: двухбайтовые коды = юникод, глифы — по cmap подмножества.
  const cidSystemInfo = '<< /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>';
  const cidWidths = (w: number[]): string =>
    `[0 [${w.map((x) => Math.round((x / 2048) * 1000)).join(' ')}]]`;
  setBody(
    fontRId,
    `<< /Type /Font /Subtype /Type0 /BaseFont /NotoSans /Encoding /Identity-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSans /CIDSystemInfo ${cidSystemInfo} /FontDescriptor ${descRId} 0 R /CIDToGIDMap /Identity /W ${cidWidths(widthsR)} >>] /ToUnicode ${toUniRId} 0 R >>`,
  );
  setBody(
    fontBId,
    `<< /Type /Font /Subtype /Type0 /BaseFont /NotoSans-Bold /Encoding /Identity-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSans-Bold /CIDSystemInfo ${cidSystemInfo} /FontDescriptor ${descBId} 0 R /CIDToGIDMap /Identity /W ${cidWidths(widthsB)} >>] /ToUnicode ${toUniBId} 0 R >>`,
  );
  setBody(
    descRId,
    `<< /Type /FontDescriptor /FontName /NotoSans /Flags 32 /FontBBox [0 -200 1000 900] /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${fontFileRId} 0 R >>`,
  );
  setBody(
    descBId,
    `<< /Type /FontDescriptor /FontName /NotoSans-Bold /Flags 32 /FontBBox [0 -200 1000 900] /Ascent 900 /Descent -200 /CapHeight 700 /StemV 120 /FontFile2 ${fontFileBId} 0 R >>`,
  );
  setBody(toUniRId, `<< /Length ${enc(toUnicode('NotoSans', subR.codeToNewGid)).length} >>\nstream\n${toUnicode('NotoSans', subR.codeToNewGid)}\nendstream`);
  setBody(toUniBId, `<< /Length ${enc(toUnicode('NotoSans-Bold', subB.codeToNewGid)).length} >>\nstream\n${toUnicode('NotoSans-Bold', subB.codeToNewGid)}\nendstream`);
  void textObjs;

  // Собираем PDF байтами с учётом бинарных шрифтов.
  const chunks: Uint8Array[] = [];
  const offsets = new Map<number, number>();
  let pos = 0;
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    pos += b.length;
  };
  pushBytes(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  const writeObj = (id: number, body: Uint8Array) => {
    offsets.set(id, pos);
    pushBytes(enc(`${id} 0 obj\n`));
    pushBytes(body);
    pushBytes(enc('\nendobj\n'));
  };
  const binObj = (len: number, data: ArrayBuffer): Uint8Array => {
    const head = enc(`<< /Length ${len} /Length1 ${len} >>\nstream\n`);
    const tail = enc('\nendstream');
    const out = new Uint8Array(head.length + data.byteLength + tail.length);
    out.set(head, 0);
    out.set(new Uint8Array(data), head.length);
    out.set(tail, head.length + data.byteLength);
    return out;
  };

  writeObj(catalogId, bodies.get(catalogId)!);
  writeObj(pagesId, bodies.get(pagesId)!);
  writeObj(pageId, bodies.get(pageId)!);
  writeObj(contentId, bodies.get(contentId)!);
  writeObj(fontRId, bodies.get(fontRId)!);
  writeObj(fontBId, bodies.get(fontBId)!);
  writeObj(descRId, bodies.get(descRId)!);
  writeObj(descBId, bodies.get(descBId)!);
  writeObj(fontFileRId, binObj(subRegular.byteLength, subRegular));
  writeObj(fontFileBId, binObj(subBold.byteLength, subBold));
  writeObj(toUniRId, bodies.get(toUniRId)!);
  writeObj(toUniBId, bodies.get(toUniBId)!);

  const xrefPos = pos;
  let xref = `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let id = 1; id < nextId; id++) {
    xref += `${String(offsets.get(id) ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${nextId} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  pushBytes(enc(xref));

  const total = new Uint8Array(pos);
  {
    let at = 0;
    for (const c of chunks) {
      total.set(c, at);
      at += c.length;
    }
  }
  void toHex;
  return new Blob([total.buffer.slice(total.byteOffset, total.byteOffset + total.byteLength)], {
    type: 'application/pdf',
  });
}
