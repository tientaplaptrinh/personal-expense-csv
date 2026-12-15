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
  for (let i = 0; i < transactions.length; i++) {
    const d = transactions[i].date;
    const m = d.length >= 7 ? d.slice(0, 7) : getMonthKey(d);
    if (m) set.add(m);
  }
  return Array.from(set).sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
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

  const filtered: Transaction[] = [];
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (month && tx.date.slice(0, 7) !== month) continue;
    if (dateFrom && tx.date < dateFrom) continue;
    if (dateTo && tx.date > dateTo) continue;
    if (accountId && tx.accountId !== accountId) continue;
    if (categoryId === 'uncategorized') {
      if (tx.categoryId !== null) continue;
    } else if (categoryId && tx.categoryId !== categoryId) {
      continue;
    }
    if (direction === 'transfer' && !tx.transferPeer) continue;
    if (tx.transferPeer && (direction === 'income' || direction === 'expense')) continue;
    if (direction === 'income' && tx.amount <= 0) continue;
    if (direction === 'expense' && tx.amount >= 0) continue;
    if (query) {
      const descMatch = tx.normalizedDescription.includes(query);
      const refMatch = tx.referenceCode ? tx.referenceCode.toLowerCase().includes(query) : false;
      if (!descMatch && !refMatch) continue;
    }
    filtered.push(tx);
  }

  const sortBy = filter.sortBy ?? 'date';
  const sortOrder = filter.sortOrder ?? 'desc';
  const dirFactor = sortOrder === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    if (sortBy === 'amount') {
      if (a.amount !== b.amount) return (a.amount - b.amount) * dirFactor;
      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
      return 0;
    }
    if (a.date !== b.date) {
      return (a.date < b.date ? -1 : 1) * dirFactor;
    }
    if (a.id !== b.id) {
      return (a.id < b.id ? -1 : 1) * dirFactor;
    }
    return 0;
  });

  return filtered;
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

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (tx.transferPeer) continue;
    if (tx.amount > 0) {
      totalIncome += tx.amount;
      incomeCount += 1;
    } else if (tx.amount < 0) {
      const absAmount = -tx.amount;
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
