import Papa from 'papaparse';
import type { Account, Category, Transaction } from '../types.ts';
import { UNCATEGORIZED_LABEL } from '../reports/analytics.ts';

const FORMULA_START_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection on text cells starting with =, +, -, @, tab, or CR
 * (even after optional leading spaces) by prefixing an apostrophe so spreadsheets treat it as text.
 */
export function sanitizeCsvFormulaCell(value: string): string {
  if (!value) return '';
  if (FORMULA_START_RE.test(value) || FORMULA_START_RE.test(value.trimStart())) {
    return `'${value}`;
  }
  return value;
}

function sourceLabel(source: Transaction['categorySource']): string {
  switch (source) {
    case 'manual':
      return 'Chỉnh tay';
    case 'rule':
      return 'Quy tắc';
    case 'default':
      return 'Mặc định';
    default:
      return 'Chưa phân loại';
  }
}

export function exportTransactionsToCsv(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[]
): string {
  const accountById = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryById = new Map(categories.map((c) => [c.id, c.name]));

  const headers = [
    'Ngày',
    'Mô tả',
    'Danh mục',
    'Tài khoản',
    'Số tiền (VND)',
    'Chiều',
    'Mã giao dịch',
    'Nguồn phân loại',
  ];

  const rows: Array<Array<string | number>> = transactions.map((tx) => {
    const categoryName = tx.categoryId
      ? categoryById.get(tx.categoryId) ?? UNCATEGORIZED_LABEL
      : UNCATEGORIZED_LABEL;
    const accountName = accountById.get(tx.accountId) ?? tx.accountId;
    const directionLabel = tx.transferPeer ? 'Chuyển nội bộ' : tx.amount > 0 ? 'Thu' : 'Chi';

    return [
      sanitizeCsvFormulaCell(tx.date),
      sanitizeCsvFormulaCell(tx.description),
      sanitizeCsvFormulaCell(categoryName),
      sanitizeCsvFormulaCell(accountName),
      tx.amount,
      directionLabel,
      sanitizeCsvFormulaCell(tx.referenceCode ?? ''),
      sourceLabel(tx.categorySource),
    ];
  });

  const csvBody = Papa.unparse(
    { fields: headers, data: rows },
    {
      quotes: (field) => typeof field === 'string',
      newline: '\r\n',
    }
  );

  // Prefix UTF-8 BOM for clean Vietnamese rendering in Excel
  return `\uFEFF${csvBody}\r\n`;
}
