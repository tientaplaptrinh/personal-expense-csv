import Papa from 'papaparse';
import {
  detectAmbiguousDates,
  parseCsvDate,
  type DateFormatMode,
} from './dateParser.ts';
import {
  inferThousandSeparator,
  parseCsvAmount,
  type ThousandSeparatorMode,
} from './amountParser.ts';
import type { Direction } from '../types.ts';

export type CsvDelimiterOption = 'auto' | ',' | ';' | '\t';
export type AmountMappingMode = 'signed' | 'debit_credit' | 'amount_with_type';

export interface ColumnMapping {
  dateColumn: number | null;
  descriptionColumn: number | null;
  amountMode: AmountMappingMode;
  amountColumn: number | null;
  debitColumn: number | null;
  creditColumn: number | null;
  typeColumn: number | null;
  referenceCodeColumn: number | null;
}

export interface CsvParseOptions {
  delimiter?: CsvDelimiterOption;
  dateFormat?: DateFormatMode;
  thousandSeparator?: ThousandSeparatorMode;
  mapping?: ColumnMapping;
  /** Cap preview rows for UI rendering performance on large files (default 200). */
  maxPreviewRows?: number;
}

export interface RowErrorDetail {
  field: string;
  message: string;
}

export interface NormalizedCsvRow {
  rowNumber: number;
  date: string;
  description: string;
  amount: number;
  direction: Direction;
  referenceCode?: string;
}

export interface ParsedPreviewRow {
  rowNumber: number;
  rawCells: string[];
  status: 'valid' | 'error';
  date?: string;
  description?: string;
  amount?: number;
  direction?: Direction;
  referenceCode?: string;
  errors: RowErrorDetail[];
}

export interface CsvAnalysisResult {
  hadBom: boolean;
  detectedDelimiter: ',' | ';' | '\t';
  headers: string[];
  suggestedMapping: ColumnMapping;
  appliedMapping: ColumnMapping;
  resolvedThousandSeparator: 'dot' | 'comma';
  totalDataRows: number;
  validCount: number;
  errorCount: number;
  fileError?: string;
  mappingErrors: string[];
  ambiguity: {
    hasAmbiguousDates: boolean;
    ambiguousDateExamples: string[];
    hasAmbiguousThousands: boolean;
    ambiguousThousandExamples: string[];
  };
  validRows: NormalizedCsvRow[];
  previewRows: ParsedPreviewRow[];
  errorPreviewRows: ParsedPreviewRow[];
}

export function stripUtf8Bom(text: string): { content: string; hadBom: boolean } {
  if (text.charCodeAt(0) === 0xfeff) {
    return { content: text.slice(1), hadBom: true };
  }
  return { content: text, hadBom: false };
}

function normalizeHeaderName(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Counts delimiter candidates in the first non-empty logical header record outside quotes.
 */
export function detectCsvDelimiter(content: string): ',' | ';' | '\t' {
  const candidates: Array<',' | ';' | '\t'> = [',', ';', '\t'];
  const counts: Record<',' | ';' | '\t', number> = { ',': 0, ';': 0, '\t': 0 };

  let inQuotes = false;
  let scannedLines = 0;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') {
      if (inQuotes && content[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\n') {
        scannedLines++;
        if (scannedLines >= 5) break;
      } else if (ch === ',' || ch === ';' || ch === '\t') {
        counts[ch]++;
      }
    }
  }

  let best: ',' | ';' | '\t' = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    if (counts[delim] > bestCount) {
      bestCount = counts[delim];
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

export function suggestColumnMapping(headers: readonly string[]): ColumnMapping {
  const normalized = headers.map(normalizeHeaderName);

  const findIndex = (exactList: string[], partialList: string[]): number | null => {
    for (const target of exactList) {
      const idx = normalized.indexOf(target);
      if (idx !== -1) return idx;
    }
    for (let i = 0; i < normalized.length; i++) {
      for (const part of partialList) {
        if (normalized[i].includes(part)) return i;
      }
    }
    return null;
  };

  const dateColumn = findIndex(
    ['ngay', 'ngay giao dich', 'ngay gd', 'date', 'transaction date', 'posting date'],
    ['ngay', 'date']
  );

  const descriptionColumn = findIndex(
    ['mo ta', 'noi dung', 'dien giai', 'description', 'details', 'memo', 'remark'],
    ['mo ta', 'noi dung', 'dien giai', 'description', 'memo', 'chi tiet giao dich', 'noi dung gd']
  );

  const debitColumn = findIndex(
    ['so tien ghi no', 'phat sinh no', 'so tien rut', 'tien ra', 'ghi no', 'no', 'so tien chi', 'chi', 'debit', 'withdrawal', 'outflow'],
    ['ghi no', 'debit', 'withdrawal']
  );

  const creditColumn = findIndex(
    ['so tien ghi co', 'phat sinh co', 'so tien gui', 'tien vao', 'ghi co', 'co', 'so tien thu', 'credit', 'deposit', 'inflow'],
    ['ghi co', 'credit', 'deposit']
  );

  const typeColumn = findIndex(
    ['loai', 'loai giao dich', 'chieu', 'type', 'direction', 'dr cr'],
    ['type', 'loai', 'chieu', 'direction']
  );

  const amountColumn = findIndex(
    ['so tien', 'so tien co dau', 'amount', 'value', 'gia tri'],
    ['so tien', 'amount']
  );

  const referenceCodeColumn = findIndex(
    ['so tham chieu', 'ma tham chieu', 'so giao dich', 'ma giao dich', 'ma gd', 'so but toan', 'reference', 'ref', 'transaction id', 'tx id'],
    ['ma giao dich', 'ma gd', 'reference', 'but toan']
  );

  let amountMode: AmountMappingMode = 'signed';
  if (debitColumn !== null && creditColumn !== null) {
    amountMode = 'debit_credit';
  } else if (amountColumn !== null && typeColumn !== null) {
    amountMode = 'amount_with_type';
  }

  return {
    dateColumn,
    descriptionColumn,
    amountMode,
    amountColumn,
    debitColumn,
    creditColumn,
    typeColumn,
    referenceCodeColumn,
  };
}

function validateMapping(mapping: ColumnMapping, columnCount: number): string[] {
  const errors: string[] = [];
  const inRange = (idx: number | null): idx is number =>
    idx !== null && idx >= 0 && idx < columnCount;

  if (!inRange(mapping.dateColumn)) {
    errors.push('Thiếu cột bắt buộc: Ngày giao dịch');
  }
  if (!inRange(mapping.descriptionColumn)) {
    errors.push('Thiếu cột bắt buộc: Mô tả / Nội dung');
  }

  if (mapping.amountMode === 'signed') {
    if (!inRange(mapping.amountColumn)) {
      errors.push('Thiếu cột bắt buộc: Số tiền có dấu');
    }
  } else if (mapping.amountMode === 'debit_credit') {
    if (!inRange(mapping.debitColumn) || !inRange(mapping.creditColumn)) {
      errors.push('Thiếu cột bắt buộc: cả Ghi nợ và Ghi có');
    } else if (mapping.debitColumn === mapping.creditColumn) {
      errors.push('Cột Ghi nợ và Ghi có không thể trỏ cùng một cột');
    }
  } else if (mapping.amountMode === 'amount_with_type') {
    if (!inRange(mapping.amountColumn) || !inRange(mapping.typeColumn)) {
      errors.push('Thiếu cột bắt buộc: Số tiền và Loại giao dịch (thu/chi)');
    } else if (mapping.amountColumn === mapping.typeColumn) {
      errors.push('Cột Số tiền và Loại giao dịch không thể trỏ cùng một cột');
    }
  }

  return errors;
}

function parseDirectionType(rawType: string): Direction | null {
  const norm = normalizeHeaderName(rawType);
  if (!norm) return null;
  if (
    norm === 'thu' ||
    norm === 'income' ||
    norm === 'credit' ||
    norm === 'cr' ||
    norm === 'in' ||
    norm === 'ghi co' ||
    norm === 'nhan' ||
    norm === 'hoan tien' ||
    rawType.trim() === '+'
  ) {
    return 'income';
  }
  if (
    norm === 'chi' ||
    norm === 'expense' ||
    norm === 'debit' ||
    norm === 'dr' ||
    norm === 'out' ||
    norm === 'ghi no' ||
    norm === 'tra' ||
    rawType.trim() === '-'
  ) {
    return 'expense';
  }
  return null;
}

export function parseAndNormalizeCsv(
  rawCsvText: string,
  options: CsvParseOptions = {}
): CsvAnalysisResult {
  const { content, hadBom } = stripUtf8Bom(rawCsvText);
  const trimmedCheck = content.trim();

  if (!trimmedCheck) {
    return {
      hadBom,
      detectedDelimiter: ',',
      headers: [],
      suggestedMapping: suggestColumnMapping([]),
      appliedMapping: suggestColumnMapping([]),
      resolvedThousandSeparator: 'dot',
      totalDataRows: 0,
      validCount: 0,
      errorCount: 0,
      fileError: 'Tệp CSV trống, không có dữ liệu.',
      mappingErrors: [],
      ambiguity: {
        hasAmbiguousDates: false,
        ambiguousDateExamples: [],
        hasAmbiguousThousands: false,
        ambiguousThousandExamples: [],
      },
      validRows: [],
      previewRows: [],
      errorPreviewRows: [],
    };
  }

  const detectedDelimiter =
    options.delimiter && options.delimiter !== 'auto'
      ? options.delimiter
      : detectCsvDelimiter(content);

  const parsed = Papa.parse<string[]>(content, {
    header: false,
    delimiter: detectedDelimiter,
    skipEmptyLines: 'greedy',
  });

  const matrix = parsed.data.filter((row) =>
    row.some((cell) => cell !== undefined && cell !== null && String(cell).trim() !== '')
  );

  if (matrix.length === 0) {
    return {
      hadBom,
      detectedDelimiter,
      headers: [],
      suggestedMapping: suggestColumnMapping([]),
      appliedMapping: suggestColumnMapping([]),
      resolvedThousandSeparator: 'dot',
      totalDataRows: 0,
      validCount: 0,
      errorCount: 0,
      fileError: 'Tệp CSV trống, không có dữ liệu.',
      mappingErrors: [],
      ambiguity: {
        hasAmbiguousDates: false,
        ambiguousDateExamples: [],
        hasAmbiguousThousands: false,
        ambiguousThousandExamples: [],
      },
      validRows: [],
      previewRows: [],
      errorPreviewRows: [],
    };
  }

  const headers = matrix[0].map((cell, idx) => {
    const cleaned = String(cell ?? '').replace(/^\uFEFF/, '').trim();
    return cleaned || `Cột ${idx + 1}`;
  });
  const dataRows = matrix.slice(1);
  const suggestedMapping = suggestColumnMapping(headers);
  const appliedMapping = options.mapping ?? suggestedMapping;
  const mappingErrors = validateMapping(appliedMapping, headers.length);

  if (dataRows.length === 0) {
    return {
      hadBom,
      detectedDelimiter,
      headers,
      suggestedMapping,
      appliedMapping,
      resolvedThousandSeparator: 'dot',
      totalDataRows: 0,
      validCount: 0,
      errorCount: 0,
      fileError: 'Tệp CSV chỉ có dòng tiêu đề, không có dòng giao dịch nào.',
      mappingErrors,
      ambiguity: {
        hasAmbiguousDates: false,
        ambiguousDateExamples: [],
        hasAmbiguousThousands: false,
        ambiguousThousandExamples: [],
      },
      validRows: [],
      previewRows: [],
      errorPreviewRows: [],
    };
  }

  const dateFormat: DateFormatMode = options.dateFormat ?? 'DMY';

  // Inspect date & thousand separator ambiguity across mapped columns
  const dateSampleValues: string[] = [];
  const amountSampleValues: string[] = [];
  const sampleLimit = Math.min(dataRows.length, 500);
  for (let i = 0; i < sampleLimit; i++) {
    const row = dataRows[i];
    if (appliedMapping.dateColumn !== null) {
      dateSampleValues.push(String(row[appliedMapping.dateColumn] ?? ''));
    }
    if (appliedMapping.amountMode === 'debit_credit') {
      if (appliedMapping.debitColumn !== null) {
        amountSampleValues.push(String(row[appliedMapping.debitColumn] ?? ''));
      }
      if (appliedMapping.creditColumn !== null) {
        amountSampleValues.push(String(row[appliedMapping.creditColumn] ?? ''));
      }
    } else if (appliedMapping.amountColumn !== null) {
      amountSampleValues.push(String(row[appliedMapping.amountColumn] ?? ''));
    }
  }

  const ambiguousDateExamples = detectAmbiguousDates(dateSampleValues);
  const thousandInfo = inferThousandSeparator(amountSampleValues);
  const resolvedThousandSeparator =
    options.thousandSeparator && options.thousandSeparator !== 'auto'
      ? options.thousandSeparator
      : thousandInfo.resolved;

  const maxPreview = options.maxPreviewRows ?? 200;
  const validRows: NormalizedCsvRow[] = [];
  const previewRows: ParsedPreviewRow[] = [];
  const errorPreviewRows: ParsedPreviewRow[] = [];
  let validCount = 0;
  let errorCount = 0;

  if (mappingErrors.length > 0) {
    return {
      hadBom,
      detectedDelimiter,
      headers,
      suggestedMapping,
      appliedMapping,
      resolvedThousandSeparator,
      totalDataRows: dataRows.length,
      validCount: 0,
      errorCount: 0,
      mappingErrors,
      ambiguity: {
        hasAmbiguousDates: ambiguousDateExamples.length > 0,
        ambiguousDateExamples,
        hasAmbiguousThousands: thousandInfo.ambiguousExamples.length > 0,
        ambiguousThousandExamples: thousandInfo.ambiguousExamples,
      },
      validRows: [],
      previewRows: [],
      errorPreviewRows: [],
    };
  }

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const rowNumber = i + 2; // 1-based including header row
    const errors: RowErrorDetail[] = [];

    const rawDate = String(row[appliedMapping.dateColumn!] ?? '');
    const dateRes = parseCsvDate(rawDate, dateFormat);
    if (!dateRes.ok) {
      errors.push({ field: 'Ngày', message: dateRes.message });
    }

    const rawDesc = String(row[appliedMapping.descriptionColumn!] ?? '').trim();
    if (!rawDesc) {
      errors.push({ field: 'Mô tả', message: 'Mô tả giao dịch bị trống' });
    }

    let finalAmount: number | undefined;
    let finalDirection: Direction | undefined;

    if (appliedMapping.amountMode === 'signed') {
      const rawAmt = String(row[appliedMapping.amountColumn!] ?? '');
      const amtRes = parseCsvAmount(rawAmt, resolvedThousandSeparator);
      if (!amtRes.ok) {
        errors.push({ field: 'Số tiền', message: amtRes.message });
      } else if (amtRes.value === 0) {
        errors.push({ field: 'Số tiền', message: 'Số tiền phải khác 0' });
      } else {
        finalAmount = amtRes.value;
        finalDirection = amtRes.value > 0 ? 'income' : 'expense';
      }
    } else if (appliedMapping.amountMode === 'debit_credit') {
      const rawDebit = String(row[appliedMapping.debitColumn!] ?? '').trim();
      const rawCredit = String(row[appliedMapping.creditColumn!] ?? '').trim();

      const debitParsed = rawDebit ? parseCsvAmount(rawDebit, resolvedThousandSeparator) : null;
      const creditParsed = rawCredit ? parseCsvAmount(rawCredit, resolvedThousandSeparator) : null;

      if (debitParsed && !debitParsed.ok) {
        errors.push({ field: 'Ghi nợ', message: debitParsed.message });
      }
      if (creditParsed && !creditParsed.ok) {
        errors.push({ field: 'Ghi có', message: creditParsed.message });
      }

      const debitVal = debitParsed && debitParsed.ok ? debitParsed.value : 0;
      const creditVal = creditParsed && creditParsed.ok ? creditParsed.value : 0;

      if (debitVal < 0) {
        errors.push({ field: 'Ghi nợ', message: 'Ghi nợ không được là số âm' });
      }
      if (creditVal < 0) {
        errors.push({ field: 'Ghi có', message: 'Ghi có không được là số âm' });
      }

      if (debitVal > 0 && creditVal > 0) {
        errors.push({
          field: 'Ghi nợ / Ghi có',
          message: 'Một dòng không thể vừa có Ghi nợ dương vừa có Ghi có dương',
        });
      } else if (debitVal === 0 && creditVal === 0 && (!debitParsed || debitParsed.ok) && (!creditParsed || creditParsed.ok)) {
        errors.push({
          field: 'Ghi nợ / Ghi có',
          message: 'Cả Ghi nợ và Ghi có đều trống hoặc bằng 0',
        });
      } else if (errors.every((e) => e.field !== 'Ghi nợ' && e.field !== 'Ghi có')) {
        if (creditVal > 0) {
          finalAmount = creditVal;
          finalDirection = 'income';
        } else if (debitVal > 0) {
          finalAmount = -debitVal;
          finalDirection = 'expense';
        }
      }
    } else if (appliedMapping.amountMode === 'amount_with_type') {
      const rawAmt = String(row[appliedMapping.amountColumn!] ?? '');
      const rawType = String(row[appliedMapping.typeColumn!] ?? '');

      const amtRes = parseCsvAmount(rawAmt, resolvedThousandSeparator);
      const dir = parseDirectionType(rawType);

      if (!amtRes.ok) {
        errors.push({ field: 'Số tiền', message: amtRes.message });
      } else if (amtRes.value <= 0) {
        errors.push({
          field: 'Số tiền',
          message: 'Với chế độ cột Loại (thu/chi), số tiền phải lớn hơn 0',
        });
      }

      if (!dir) {
        errors.push({
          field: 'Loại giao dịch',
          message: `Không nhận diện được chiều thu/chi từ "${rawType.trim()}"`,
        });
      }

      if (amtRes.ok && amtRes.value > 0 && dir) {
        finalDirection = dir;
        finalAmount = dir === 'income' ? amtRes.value : -amtRes.value;
      }
    }

    const rawRef =
      appliedMapping.referenceCodeColumn !== null
        ? String(row[appliedMapping.referenceCodeColumn] ?? '').trim() || undefined
        : undefined;

    if (errors.length === 0 && dateRes.ok && finalAmount !== undefined && finalDirection) {
      validCount++;
      validRows.push({
        rowNumber,
        date: dateRes.isoDate,
        description: rawDesc,
        amount: finalAmount,
        direction: finalDirection,
        referenceCode: rawRef,
      });

      if (previewRows.length < maxPreview) {
        previewRows.push({
          rowNumber,
          rawCells: row,
          status: 'valid',
          date: dateRes.isoDate,
          description: rawDesc,
          amount: finalAmount,
          direction: finalDirection,
          referenceCode: rawRef,
          errors: [],
        });
      }
    } else {
      errorCount++;
      const errRow: ParsedPreviewRow = {
        rowNumber,
        rawCells: row,
        status: 'error',
        date: dateRes.ok ? dateRes.isoDate : undefined,
        description: rawDesc || undefined,
        amount: finalAmount,
        direction: finalDirection,
        referenceCode: rawRef,
        errors,
      };
      if (previewRows.length < maxPreview) {
        previewRows.push(errRow);
      }
      if (errorPreviewRows.length < maxPreview) {
        errorPreviewRows.push(errRow);
      }
    }
  }

  return {
    hadBom,
    detectedDelimiter,
    headers,
    suggestedMapping,
    appliedMapping,
    resolvedThousandSeparator,
    totalDataRows: dataRows.length,
    validCount,
    errorCount,
    mappingErrors,
    ambiguity: {
      hasAmbiguousDates: ambiguousDateExamples.length > 0,
      ambiguousDateExamples,
      hasAmbiguousThousands: thousandInfo.ambiguousExamples.length > 0,
      ambiguousThousandExamples: thousandInfo.ambiguousExamples,
    },
    validRows,
    previewRows,
    errorPreviewRows,
  };
}
