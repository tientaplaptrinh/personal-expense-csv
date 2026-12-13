import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAndNormalizeCsv } from '../../src/domain/csv/parser.ts';

function readSample(name: string): string {
  return fs.readFileSync(path.resolve('public/samples', name), 'utf8');
}

describe('Phase 2: CSV Parsing, Column Mapping, Ambiguity & Validation', () => {
  it('parses Kiểu A (BOM, CRLF, comma, quoted comma, multiline cell, signed amount)', () => {
    const raw = readSample('saoke-kieu-a.csv');
    const result = parseAndNormalizeCsv(raw, { dateFormat: 'DMY' });

    expect(result.hadBom).toBe(true);
    expect(result.detectedDelimiter).toBe(',');
    expect(result.headers).toEqual(['Ngày', 'Mô tả', 'Số tiền']);
    expect(result.appliedMapping.amountMode).toBe('signed');
    expect(result.errorCount).toBe(0);
    expect(result.validCount).toBe(5);

    expect(result.validRows[0]).toMatchObject({
      date: '2026-04-03',
      description: 'Lương tháng 4 - Công ty Minh Tâm',
      amount: 24000000,
      direction: 'income',
    });
    expect(result.validRows[1]).toMatchObject({
      date: '2026-04-05',
      description: 'Thanh toán WinMart, hóa đơn gồm:\r\nSữa tươi và rau củ',
      amount: -485000,
      direction: 'expense',
    });
    expect(result.validRows[3]).toMatchObject({
      date: '2026-04-12',
      amount: 350000,
      direction: 'income',
    });
  });

  it('parses Kiểu B (no BOM, LF, semicolon, Ghi nợ / Ghi có / Mã giao dịch, multiline)', () => {
    const raw = readSample('saoke-kieu-b.csv');
    const result = parseAndNormalizeCsv(raw, { dateFormat: 'DMY' });

    expect(result.hadBom).toBe(false);
    expect(result.detectedDelimiter).toBe(';');
    expect(result.appliedMapping.amountMode).toBe('debit_credit');
    expect(result.errorCount).toBe(0);
    expect(result.validCount).toBe(5);

    expect(result.validRows[0]).toMatchObject({
      date: '2026-04-03',
      amount: 5000000,
      direction: 'income',
      referenceCode: 'FT260403001',
    });
    expect(result.validRows[1]).toMatchObject({
      date: '2026-04-06',
      description: 'Mua thiết bị văn phòng; bảo hành 12 tháng\nKèm hóa đơn VAT',
      amount: -1850000,
      direction: 'expense',
      referenceCode: 'FT260406002',
    });
  });

  it('parses Kiểu C (tab-delimited, date/description/amount/type thu|chi)', () => {
    const raw = readSample('saoke-kieu-c.csv');
    const result = parseAndNormalizeCsv(raw, { dateFormat: 'DMY' });

    expect(result.detectedDelimiter).toBe('\t');
    expect(result.appliedMapping.amountMode).toBe('amount_with_type');
    expect(result.errorCount).toBe(0);
    expect(result.validCount).toBe(5);

    expect(result.validRows[0]).toMatchObject({
      date: '2026-04-03',
      amount: 8500000,
      direction: 'income',
    });
    expect(result.validRows[1]).toMatchObject({
      date: '2026-04-07',
      amount: -135000,
      direction: 'expense',
    });
  });

  it('interprets ambiguous date 03/04/2026 strictly by user dateFormat choice', () => {
    const csv = 'Ngày,Mô tả,Số tiền\n03/04/2026,Mua hàng,-100.000\n';

    const dmy = parseAndNormalizeCsv(csv, { dateFormat: 'DMY' });
    expect(dmy.ambiguity.hasAmbiguousDates).toBe(true);
    expect(dmy.ambiguity.ambiguousDateExamples).toContain('03/04/2026');
    expect(dmy.validRows[0].date).toBe('2026-04-03');

    const mdy = parseAndNormalizeCsv(csv, { dateFormat: 'MDY' });
    expect(mdy.validRows[0].date).toBe('2026-03-04');
  });

  it('respects thousand separator convention for ambiguous numbers like 100.500 and 100,500', () => {
    const dotCsv = 'Ngày,Mô tả,Số tiền\n05/04/2026,Cà phê,-100.500\n';
    const dotAsThousand = parseAndNormalizeCsv(dotCsv, { thousandSeparator: 'dot' });
    expect(dotAsThousand.validCount).toBe(1);
    expect(dotAsThousand.validRows[0].amount).toBe(-100500);
    expect(dotAsThousand.ambiguity.hasAmbiguousThousands).toBe(true);

    const dotUnderCommaMode = parseAndNormalizeCsv(dotCsv, { thousandSeparator: 'comma' });
    expect(dotUnderCommaMode.errorCount).toBe(1);
    expect(dotUnderCommaMode.errorPreviewRows[0].errors[0].field).toBe('Số tiền');

    const commaCsv = 'Ngày,Mô tả,Số tiền\n05/04/2026,Cà phê,"-100,500"\n';
    const commaAsThousand = parseAndNormalizeCsv(commaCsv, { thousandSeparator: 'comma' });
    expect(commaAsThousand.validCount).toBe(1);
    expect(commaAsThousand.validRows[0].amount).toBe(-100500);
  });

  it('rejects non-existent calendar dates, malformed numbers, and > MAX_SAFE_INTEGER', () => {
    const raw = readSample('saoke-co-loi.csv');
    const res = parseAndNormalizeCsv(raw, { dateFormat: 'DMY' });

    expect(res.totalDataRows).toBe(6);
    expect(res.validCount).toBe(2);
    expect(res.errorCount).toBe(4);

    const row3 = res.errorPreviewRows.find((r) => r.rowNumber === 3); // 31/02/2026
    expect(row3?.errors[0].field).toBe('Ngày');

    const row4 = res.errorPreviewRows.find((r) => r.rowNumber === 4); // -85abc
    expect(row4?.errors[0].field).toBe('Số tiền');

    const row5 = res.errorPreviewRows.find((r) => r.rowNumber === 5); // empty description
    expect(row5?.errors[0].field).toBe('Mô tả');

    const row6 = res.errorPreviewRows.find((r) => r.rowNumber === 6); // 9007199254740993
    expect(row6?.errors[0].field).toBe('Số tiền');
    expect(row6?.errors[0].message).toContain('số nguyên an toàn');

    // Also verify leap year 29/02/2024 is valid while 29/02/2026 is invalid
    const leapCsv = 'Ngày,Mô tả,Số tiền\n29/02/2024,Hợp lệ,-10000\n29/02/2026,Không tồn tại,-10000\n';
    const leapRes = parseAndNormalizeCsv(leapCsv, { dateFormat: 'DMY' });
    expect(leapRes.validCount).toBe(1);
    expect(leapRes.errorCount).toBe(1);
  });

  it('rejects empty CSV, header-only CSV, missing required columns, and positive Debit+Credit on same row', () => {
    expect(parseAndNormalizeCsv('').fileError).toBeTruthy();
    expect(parseAndNormalizeCsv('Ngày,Mô tả,Số tiền\n').fileError).toBeTruthy();

    const missingCol = parseAndNormalizeCsv('Ngày,Ghi chú\n03/04/2026,Mua đồ\n');
    expect(missingCol.mappingErrors.length).toBeGreaterThan(0);

    const errB = parseAndNormalizeCsv(readSample('saoke-loi-ghi-no-co.csv'), {
      dateFormat: 'DMY',
    });
    expect(errB.validCount).toBe(1);
    expect(errB.errorCount).toBe(1);
    expect(errB.errorPreviewRows[0].errors[0].field).toBe('Ghi nợ / Ghi có');
    expect(errB.errorPreviewRows[0].errors[0].message).toContain('Ghi nợ dương');
  });

  it('re-evaluates preview when user overrides column mapping without mutating original input', () => {
    const customCsv = 'Col1,Col2,Col3\n2026-04-10,Ăn trưa,-75000\n';
    const initial = parseAndNormalizeCsv(customCsv);
    expect(initial.mappingErrors.length).toBeGreaterThan(0);

    const remapped = parseAndNormalizeCsv(customCsv, {
      mapping: {
        dateColumn: 0,
        descriptionColumn: 1,
        amountMode: 'signed',
        amountColumn: 2,
        debitColumn: null,
        creditColumn: null,
        typeColumn: null,
        referenceCodeColumn: null,
      },
    });
    expect(remapped.mappingErrors).toEqual([]);
    expect(remapped.validCount).toBe(1);
    expect(remapped.validRows[0]).toMatchObject({
      date: '2026-04-10',
      description: 'Ăn trưa',
      amount: -75000,
    });
  });
});
