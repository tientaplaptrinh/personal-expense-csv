import { describe, expect, it } from 'vitest';
import {
  formatCalendarDate,
  formatIsoDateDisplay,
  formatMonthLabel,
  getMonthKey,
  isIsoDateString,
} from '../../src/domain/date.ts';
import { assertSafeIntegerAmount, formatVnd, sumSafeIntegers } from '../../src/domain/money.ts';
import {
  computeFinancialSummary,
  filterTransactions,
  getAvailableMonths,
} from '../../src/domain/reports/analytics.ts';
import { DEFAULT_CATEGORIES, DEMO_TRANSACTIONS } from '../../src/demo/fixtures.ts';

describe('Phase 1: Date, Money, Demo Fixtures & Analytics', () => {
  it('validates calendar dates and prevents timezone shift on YYYY-MM-DD', () => {
    expect(isIsoDateString('2026-04-03')).toBe(true);
    expect(isIsoDateString('2024-02-29')).toBe(true);
    expect(isIsoDateString('2026-02-29')).toBe(false);
    expect(isIsoDateString('2026-04-31')).toBe(false);
    expect(formatCalendarDate(2026, 4, 3)).toBe('2026-04-03');
    expect(getMonthKey('2026-01-01')).toBe('2026-01');
    expect(formatIsoDateDisplay('2026-12-01')).toBe('01/12/2026');
    expect(formatMonthLabel('2026-12')).toBe('Tháng 12/2026');
  });

  it('enforces safe integer amounts and vi-VN VND formatting', () => {
    expect(assertSafeIntegerAmount(-150000)).toBe(-150000);
    expect(() => assertSafeIntegerAmount(12.5)).toThrow();
    expect(() => assertSafeIntegerAmount(Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(sumSafeIntegers([22000000, -5500000, 340000])).toBe(16840000);

    expect(formatVnd(22000000, { showPlusSign: true })).toBe('+22.000.000 VND');
    expect(formatVnd(-5500000)).toBe('-5.500.000 VND');
    expect(formatVnd(-5500000, { absolute: true })).toBe('5.500.000 VND');
  });

  it('provides exactly 30 demo transactions across 3 months including refunds as income', () => {
    expect(DEMO_TRANSACTIONS).toHaveLength(30);
    expect(getAvailableMonths(DEMO_TRANSACTIONS)).toEqual(['2026-12', '2026-11', '2026-10']);

    const refunds = DEMO_TRANSACTIONS.filter((t) => t.categoryId === 'cat-refund');
    expect(refunds.length).toBe(3);
    for (const refund of refunds) {
      expect(refund.amount).toBeGreaterThan(0);
    }

    const categoriesPresent = new Set(DEMO_TRANSACTIONS.map((t) => t.categoryId));
    expect(categoriesPresent.has('cat-salary')).toBe(true);
    expect(categoriesPresent.has('cat-food')).toBe(true);
    expect(categoriesPresent.has('cat-transport')).toBe(true);
    expect(categoriesPresent.has('cat-shopping')).toBe(true);
    expect(categoriesPresent.has('cat-refund')).toBe(true);
  });

  it('computes exact monthly income, expense, net, and category breakdown for 2026-10 and 2026-12', () => {
    const octTx = filterTransactions(DEMO_TRANSACTIONS, { month: '2026-10' });
    expect(octTx).toHaveLength(10);
    const octSummary = computeFinancialSummary(octTx, DEFAULT_CATEGORIES);
    expect(octSummary.totalIncome).toBe(22340000);
    expect(octSummary.totalExpense).toBe(9505000);
    expect(octSummary.netAmount).toBe(12835000);
    expect(octSummary.categories[0]).toMatchObject({
      categoryId: 'cat-bills',
      amount: 5500000,
    });

    const decTx = filterTransactions(DEMO_TRANSACTIONS, { month: '2026-12' });
    expect(decTx).toHaveLength(10);
    const decSummary = computeFinancialSummary(decTx, DEFAULT_CATEGORIES);
    expect(decSummary.totalIncome).toBe(23950000);
    expect(decSummary.totalExpense).toBe(9933000);
    expect(decSummary.netAmount).toBe(14017000);
  });

  it('handles zero expenses safely without dividing by zero', () => {
    const incomeOnly = DEMO_TRANSACTIONS.filter((t) => t.amount > 0);
    const summary = computeFinancialSummary(incomeOnly, DEFAULT_CATEGORIES);
    expect(summary.totalExpense).toBe(0);
    expect(summary.categories).toEqual([]);
    expect(summary.netAmount).toBe(summary.totalIncome);
  });
});
