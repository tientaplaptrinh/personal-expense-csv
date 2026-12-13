import { formatCalendarDate, isValidCalendarDateParts } from '../date.ts';

export type DateFormatMode = 'DMY' | 'MDY' | 'YMD';

export interface ParsedDateResult {
  ok: true;
  isoDate: string;
  ambiguous: boolean;
}

export interface ParsedDateError {
  ok: false;
  message: string;
}

const DATE_PARTS_RE =
  /^(\d{1,4})([\/.\-])(\d{1,2})\2(\d{1,4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;

export function parseCsvDate(
  rawValue: string,
  format: DateFormatMode
): ParsedDateResult | ParsedDateError {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { ok: false, message: 'Ngày giao dịch bị trống' };
  }

  const match = DATE_PARTS_RE.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      message: `Định dạng ngày không hợp lệ ("${trimmed}")`,
    };
  }

  const p1Str = match[1];
  const p2Str = match[3];
  const p3Str = match[4];

  const p1 = Number(p1Str);
  const p2 = Number(p2Str);
  const p3 = Number(p3Str);

  // Explicit 4-digit year first (e.g. 2026-04-03 or 2026/04/03)
  if (p1Str.length === 4) {
    if (p3Str.length !== 2 && p3Str.length !== 1) {
      return { ok: false, message: `Định dạng ngày không hợp lệ ("${trimmed}")` };
    }
    if (!isValidCalendarDateParts(p1, p2, p3)) {
      return { ok: false, message: `Ngày không tồn tại trên lịch ("${trimmed}")` };
    }
    return {
      ok: true,
      isoDate: formatCalendarDate(p1, p2, p3),
      ambiguous: false,
    };
  }

  // When format is strictly YMD, require 4-digit year first
  if (format === 'YMD') {
    return {
      ok: false,
      message: `Ngày "${trimmed}" không khớp định dạng YYYY-MM-DD đang chọn`,
    };
  }

  // Expect 4-digit year at the end: DD/MM/YYYY or MM/DD/YYYY
  if (p3Str.length !== 4) {
    return {
      ok: false,
      message: `Năm phải có 4 chữ số trong "${trimmed}"`,
    };
  }

  const year = p3;
  const day = format === 'DMY' ? p1 : p2;
  const month = format === 'DMY' ? p2 : p1;

  if (!isValidCalendarDateParts(year, month, day)) {
    return {
      ok: false,
      message: `Ngày không tồn tại theo ${format === 'DMY' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'} ("${trimmed}")`,
    };
  }

  const ambiguous = p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 12 && p1 !== p2;

  return {
    ok: true,
    isoDate: formatCalendarDate(year, month, day),
    ambiguous,
  };
}

export function detectAmbiguousDates(values: readonly string[]): string[] {
  const examples: string[] = [];
  const seen = new Set<string>();
  for (const val of values) {
    const trimmed = val.trim();
    const match = DATE_PARTS_RE.exec(trimmed);
    if (!match) continue;
    if (match[1].length === 4 || match[4].length !== 4) continue;
    const a = Number(match[1]);
    const b = Number(match[3]);
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12 && a !== b) {
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        examples.push(trimmed);
        if (examples.length >= 5) break;
      }
    }
  }
  return examples;
}
