export type Direction = 'income' | 'expense';

export type CategorySource = 'default' | 'rule' | 'manual' | 'uncategorized';

export interface Account {
  id: string;
  name: string;
  openingBalance?: number;
  bankName?: string;
  accountMask?: string;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  kind: 'expense' | 'income' | 'both';
  isSystem?: boolean;
}

export interface Transaction {
  id: string;
  accountId: string;
  /** Calendar date strictly stored as YYYY-MM-DD (timezone-independent). */
  date: string;
  description: string;
  normalizedDescription: string;
  /** Safe integer in VND: positive for income, negative for expense. */
  amount: number;
  categoryId: string | null;
  categorySource: CategorySource;
  referenceCode?: string;
  transferPeer?: string;
  importBatchId?: string;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImportBatch {
  id: string;
  fileName: string;
  fileHash: string;
  accountId: string;
  importedAt: string;
  totalRows: number;
  savedCount: number;
  errorCount: number;
  duplicateSkippedCount: number;
  presetUsed?: string;
}

export interface ClassificationRule {
  id: string;
  name: string;
  pattern: string;
  matchType: 'contains' | 'startsWith' | 'exact';
  caseSensitive: boolean;
  categoryId: string;
  priority: number;
  enabled: boolean;
  createdAt: string;
}

export interface CategoryBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  color: string;
  amount: number;
  percentage: number;
  transactionCount: number;
}

export interface FinancialSummary {
  totalIncome: number;
  /** Magnitude of total expenses (>= 0) for display; raw signed sum is -totalExpense. */
  totalExpense: number;
  /** Signed net cash flow: totalIncome - totalExpense. */
  netAmount: number;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  categories: CategoryBreakdownItem[];
}

export interface TransactionFilter {
  month?: string; // 'YYYY-MM' or 'all'
  searchQuery?: string;
  dateFrom?: string;
  dateTo?: string;
  accountId?: string;
  categoryId?: string; // 'all' | 'uncategorized' | category.id
  direction?: 'all' | 'income' | 'expense' | 'transfer';
  sortBy?: 'date' | 'amount';
  sortOrder?: 'asc' | 'desc';
}

export type Plan =
  | { id: string; kind: 'budget'; month: string; categoryId: string; amount: number }
  | { id: string; kind: 'goal' | 'borrow' | 'lend'; name: string; due: string; amount: number; paid: number }
  | { id: string; kind: 'bill' | 'salary'; name: string; due: string; amount: number; day: number };
