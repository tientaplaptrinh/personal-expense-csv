import { describe, expect, it } from 'vitest';
import { parseAndNormalizeCsv } from '../../src/domain/csv/parser.ts';
import { parseCsvAsync } from '../../src/domain/csv/workerClient.ts';
import { computeFinancialSummary } from '../../src/domain/reports/analytics.ts';
import { DEFAULT_CATEGORIES } from '../../src/demo/fixtures.ts';
import { generateDataset } from '../../scripts/generate-benchmark-csv.mjs';

describe('Phase 6: Deterministic Benchmark Generator & Consistency', () => {
  it('generates deterministic 1,000-row dataset matching exact parsed counts and financial totals', async () => {
    const { csvText, stats } = generateDataset(1000, 20261213);
    expect(stats.validCount).toBe(980);
    expect(stats.errorCount).toBe(20);

    const parsed = parseAndNormalizeCsv(csvText, {
      dateFormat: 'DMY',
      maxPreviewRows: 200,
    });

    expect(parsed.validCount).toBe(stats.validCount);
    expect(parsed.errorCount).toBe(stats.errorCount);
    expect(parsed.previewRows).toHaveLength(200); // capped preview rows!

    const txs = parsed.validRows.map((r, i) => ({
      id: `b-${i}`,
      accountId: 'acc-1',
      date: r.date,
      description: r.description,
      normalizedDescription: r.description.toLowerCase(),
      amount: r.amount,
      categoryId: null,
      categorySource: 'uncategorized' as const,
      fingerprint: `fp-${i}`,
      createdAt: '',
      updatedAt: '',
    }));

    const summary = computeFinancialSummary(txs, DEFAULT_CATEGORIES);
    expect(summary.totalIncome).toBe(stats.totalIncome);
    expect(summary.totalExpense).toBe(stats.totalExpense);
    expect(summary.netAmount).toBe(stats.netAmount);

    const asyncRes = await parseCsvAsync(csvText, { dateFormat: 'DMY', maxPreviewRows: 200 }, true);
    expect(asyncRes.analysis.validCount).toBe(stats.validCount);
    expect(asyncRes.fileHash).toBeTruthy();
  });
});
