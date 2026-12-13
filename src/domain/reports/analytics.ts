import { getMonthKey } from '../date.ts';
import type {
  Category,
  CategoryBreakdownItem,
  FinancialSummary,
  Transaction,
  TransactionFilter,
} from '../types.ts';

export const UNCATEGORIZED_LABEL = 'Chưa phân loại';
export const UNCATEGORIZED_COLOR = '#9CA3AF';

export function getAvailableMonths(transactions: readonly Transaction[]): string[] {
  const set = new Set<string>();
  for (const tx of transactions) {
    const m = getMonthKey(tx.date);
    if (m) set.add(m);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function filterTransactions(
  transactions: readonly Transaction[],
  filter: TransactionFilter = {}
): Transaction[] {
  const query = filter.searchQuery?.trim().toLowerCase() ?? '';
  const month = filter.month && filter.month !== 'all' ? filter.month : undefined;
  const dateFrom = filter.dateFrom?.trim() || undefined;
  const dateTo = filter.dateTo?.trim() || undefined;
  const accountId = filter.accountId && filter.accountId !== 'all' ? filter.accountId : undefined;
  const categoryId = filter.categoryId && filter.categoryId !== 'all' ? filter.categoryId : undefined;
  const direction = filter.direction && filter.direction !== 'all' ? filter.direction : undefined;

  const filtered = transactions.filter((tx) => {
    if (month && getMonthKey(tx.date) !== month) return false;
    if (dateFrom && tx.date < dateFrom) return false;
    if (dateTo && tx.date > dateTo) return false;
    if (accountId && tx.accountId !== accountId) return false;
    if (categoryId === 'uncategorized') {
      if (tx.categoryId !== null) return false;
    } else if (categoryId && tx.categoryId !== categoryId) {
      return false;
    }
    if (direction === 'income' && tx.amount <= 0) return false;
    if (direction === 'expense' && tx.amount >= 0) return false;
    if (query) {
      const descMatch = tx.description.toLowerCase().includes(query);
      const refMatch = tx.referenceCode?.toLowerCase().includes(query) ?? false;
      if (!descMatch && !refMatch) return false;
    }
    return true;
  });

  const sortBy = filter.sortBy ?? 'date';
  const sortOrder = filter.sortOrder ?? 'desc';
  const dirFactor = sortOrder === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    if (sortBy === 'amount') {
      if (a.amount !== b.amount) return (a.amount - b.amount) * dirFactor;
      return b.date.localeCompare(a.date);
    }
    const dateCmp = a.date.localeCompare(b.date) * dirFactor;
    if (dateCmp !== 0) return dateCmp;
    return a.id.localeCompare(b.id) * dirFactor;
  });
}

export function computeFinancialSummary(
  transactions: readonly Transaction[],
  categories: readonly Category[]
): FinancialSummary {
  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  const expenseByCategory = new Map<string, { categoryId: string | null; amount: number; count: number }>();

  for (const tx of transactions) {
    if (tx.amount > 0) {
      totalIncome += tx.amount;
      incomeCount += 1;
    } else if (tx.amount < 0) {
      const absAmount = Math.abs(tx.amount);
      totalExpense += absAmount;
      expenseCount += 1;

      const key = tx.categoryId ?? '__uncategorized__';
      const existing = expenseByCategory.get(key);
      if (existing) {
        existing.amount += absAmount;
        existing.count += 1;
      } else {
        expenseByCategory.set(key, {
          categoryId: tx.categoryId,
          amount: absAmount,
          count: 1,
        });
      }
    }
  }

  const breakdown: CategoryBreakdownItem[] = [];
  for (const entry of expenseByCategory.values()) {
    const cat = entry.categoryId ? categoryMap.get(entry.categoryId) : undefined;
    const percentage = totalExpense > 0 ? Math.round((entry.amount / totalExpense) * 1000) / 10 : 0;
    breakdown.push({
      categoryId: cat ? cat.id : null,
      categoryName: cat ? cat.name : UNCATEGORIZED_LABEL,
      color: cat ? cat.color : UNCATEGORIZED_COLOR,
      amount: entry.amount,
      percentage,
      transactionCount: entry.count,
    });
  }

  breakdown.sort((a, b) => b.amount - a.amount);

  return {
    totalIncome,
    totalExpense,
    netAmount: totalIncome - totalExpense,
    transactionCount: transactions.length,
    incomeCount,
    expenseCount,
    categories: breakdown,
  };
}
