import Papa from 'papaparse';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../src/demo/fixtures.ts';
import { parseAndNormalizeCsv } from '../../src/domain/csv/parser.ts';
import { computeFileHash } from '../../src/domain/dedup/fingerprint.ts';
import { exportTransactionsToCsv, sanitizeCsvFormulaCell } from '../../src/domain/export/csvExport.ts';
import {
  computeFinancialSummary,
  filterTransactions,
  UNCATEGORIZED_LABEL,
} from '../../src/domain/reports/analytics.ts';
import {
  matchTransactionByRules,
  previewRetroactiveRules,
} from '../../src/domain/rules/classifier.ts';
import type { Account, ClassificationRule, Transaction } from '../../src/domain/types.ts';
import { SoChiTieuDatabase } from '../../src/storage/db.ts';
import {
  applyRulesRetroactively,
  commitImportBatch,
  createAccount,
  createRule,
  updateTransactionCategory,
} from '../../src/storage/repositories.ts';

const createdDbs: SoChiTieuDatabase[] = [];
function createTestDb(): SoChiTieuDatabase {
  const testDb = new SoChiTieuDatabase(
    `TestDB_P4_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );
  createdDbs.push(testDb);
  return testDb;
}

afterEach(async () => {
  while (createdDbs.length > 0) {
    const db = createdDbs.pop()!;
    db.close();
    await db.delete();
  }
});

describe('Phase 4: Filtering, Rules Priority, Retroactive Preservation & CSV Export', () => {
  it('filters across multiple months, accounts, categories (including Chưa phân loại), direction, search, and sorts cleanly', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        accountId: 'a1',
        date: '2026-03-10',
        description: 'Lương tháng 3',
        normalizedDescription: 'lương tháng 3',
        amount: 20000000,
        categoryId: 'cat-salary',
        categorySource: 'default',
        fingerprint: 'f1',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't2',
        accountId: 'a1',
        date: '2026-03-15',
        description: 'GRAB CAR đi sân bay',
        normalizedDescription: 'grab car đi sân bay',
        amount: -250000,
        categoryId: 'cat-transport',
        categorySource: 'rule',
        fingerprint: 'f2',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't3',
        accountId: 'a2',
        date: '2026-04-02',
        description: 'Cửa hàng tạp hóa chưa rõ',
        normalizedDescription: 'cửa hàng tạp hóa chưa rõ',
        amount: -180000,
        categoryId: null,
        categorySource: 'uncategorized',
        fingerprint: 'f3',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't4',
        accountId: 'a2',
        date: '2026-04-08',
        description: 'Hoàn tiền mua hàng',
        normalizedDescription: 'hoàn tiền mua hàng',
        amount: 400000,
        categoryId: 'cat-refund',
        categorySource: 'manual',
        fingerprint: 'f4',
        createdAt: '',
        updatedAt: '',
      },
    ];

    // Filter by account a2 -> t3 (-180k uncategorized) & t4 (+400k income)
    const a2Txs = filterTransactions(txs, { accountId: 'a2' });
    expect(a2Txs.map((t) => t.id)).toEqual(['t4', 't3']);
    const a2Summary = computeFinancialSummary(a2Txs, DEFAULT_CATEGORIES);
    expect(a2Summary.totalIncome).toBe(400000);
    expect(a2Summary.totalExpense).toBe(180000);
    expect(a2Summary.categories[0].categoryName).toBe(UNCATEGORIZED_LABEL);

    // Filter by date range + search + direction
    const grabTxs = filterTransactions(txs, {
      dateFrom: '2026-03-01',
      dateTo: '2026-03-31',
      searchQuery: 'grab',
      direction: 'expense',
    });
    expect(grabTxs.map((t) => t.id)).toEqual(['t2']);

    // Filter uncategorized only
    const uncat = filterTransactions(txs, { categoryId: 'uncategorized' });
    expect(uncat.map((t) => t.id)).toEqual(['t3']);

    // Sort by amount ascending (most negative expense first)
    const sortedAmt = filterTransactions(txs, { sortBy: 'amount', sortOrder: 'asc' });
    expect(sortedAmt.map((t) => t.id)).toEqual(['t2', 't3', 't4', 't1']);

    // Income only summary -> totalExpense = 0, no NaN / div-by-zero
    const incSummary = computeFinancialSummary(
      filterTransactions(txs, { direction: 'income' }),
      DEFAULT_CATEGORIES
    );
    expect(incSummary.totalExpense).toBe(0);
    expect(incSummary.categories).toEqual([]);
  });

  it('evaluates rules in strict priority order and preserves manual edits during retroactive run', async () => {
    const rules: ClassificationRule[] = [
      {
        id: 'r2',
        name: 'General GRAB',
        pattern: 'GRAB',
        matchType: 'contains',
        caseSensitive: false,
        categoryId: 'cat-transport',
        priority: 2,
        enabled: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'r1',
        name: 'GRAB FOOD higher priority',
        pattern: 'GRAB FOOD',
        matchType: 'contains',
        caseSensitive: false,
        categoryId: 'cat-food',
        priority: 1,
        enabled: true,
        createdAt: '2026-01-02T00:00:00Z',
      },
    ];

    expect(matchTransactionByRules('GRAB FOOD cơm trưa', rules)?.categoryId).toBe('cat-food');
    expect(matchTransactionByRules('GRAB CAR sân bay', rules)?.categoryId).toBe('cat-transport');

    const testDb = createTestDb();
    const acc = await createAccount({ name: 'Test Rule Acc' }, testDb);

    // Create rule: GRAB -> Đi lại
    await createRule(
      {
        name: 'GRAB -> Đi lại',
        pattern: 'GRAB',
        matchType: 'contains',
        categoryId: 'cat-transport',
        priority: 1,
      },
      testDb
    );

    const csv = [
      'Ngày,Mô tả,Số tiền',
      '05/04/2026,GRAB CAR sân bay,-180.000',
      '06/04/2026,GRAB FOOD cơm trưa,-85.000',
      '07/04/2026,HIGHLANDS COFFEE,-55.000',
    ].join('\n');
    const analysis = parseAndNormalizeCsv(csv, { dateFormat: 'DMY' });
    await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'rules.csv',
        fileHash: await computeFileHash(csv),
        totalRows: 3,
        errorCount: 0,
        validRows: analysis.validRows,
        decisions: {},
      },
      testDb
    );

    const afterImport = await testDb.transactions.toArray();
    const grabFoodTx = afterImport.find((t) => t.description.includes('GRAB FOOD'))!;
    const grabCarTx = afterImport.find((t) => t.description.includes('GRAB CAR'))!;
    const coffeeTx = afterImport.find((t) => t.description.includes('HIGHLANDS'))!;

    expect(grabCarTx.categoryId).toBe('cat-transport');
    expect(grabFoodTx.categoryId).toBe('cat-transport'); // matched GRAB rule on import
    expect(coffeeTx.categoryId).toBeNull();

    // Manually override GRAB FOOD -> Ăn uống
    await updateTransactionCategory(grabFoodTx.id, 'cat-food', testDb);

    // Add new rule: HIGHLANDS -> Ăn uống, plus higher-priority rule GRAB FOOD -> Mua sắm (to prove manual edit is preserved!)
    await createRule(
      {
        name: 'HIGHLANDS -> Ăn uống',
        pattern: 'HIGHLANDS',
        matchType: 'contains',
        categoryId: 'cat-food',
        priority: 2,
      },
      testDb
    );
    await createRule(
      {
        name: 'GRAB FOOD override test',
        pattern: 'GRAB FOOD',
        matchType: 'contains',
        categoryId: 'cat-shopping',
        priority: 0,
      },
      testDb
    );

    const preview = previewRetroactiveRules(
      await testDb.transactions.toArray(),
      await testDb.rules.toArray()
    );
    expect(preview.skippedManualCount).toBe(1);
    expect(preview.affected.map((a) => a.transactionId)).toEqual([coffeeTx.id]);

    const applyRes = await applyRulesRetroactively(testDb);
    expect(applyRes.updatedCount).toBe(1);
    expect(applyRes.skippedManualCount).toBe(1);

    const updatedGrabFood = await testDb.transactions.get(grabFoodTx.id);
    const updatedCoffee = await testDb.transactions.get(coffeeTx.id);
    expect(updatedGrabFood?.categoryId).toBe('cat-food'); // manual preserved!
    expect(updatedGrabFood?.categorySource).toBe('manual');
    expect(updatedCoffee?.categoryId).toBe('cat-food');
    expect(updatedCoffee?.categorySource).toBe('rule');
  });

  it('exports filtered transactions to RFC-4180 CSV with formula injection neutralization', () => {
    expect(sanitizeCsvFormulaCell('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(sanitizeCsvFormulaCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvFormulaCell('-SUM(A1:A2)')).toBe("'-SUM(A1:A2)");
    expect(sanitizeCsvFormulaCell('@SUM(1,2)')).toBe("'@SUM(1,2)");
    expect(sanitizeCsvFormulaCell(' =1+1')).toBe("' =1+1");
    expect(sanitizeCsvFormulaCell('Bình thường')).toBe('Bình thường');

    const accounts: Account[] = [
      { id: 'a1', name: 'VCB ••1111', createdAt: '' },
    ];
    const txs: Transaction[] = [
      {
        id: 't1',
        accountId: 'a1',
        date: '2026-04-05',
        description: '=HYPERLINK("http://evil","Click"), "test"\nLine 2',
        normalizedDescription: 'x',
        amount: -125000,
        categoryId: null,
        categorySource: 'uncategorized',
        referenceCode: '+REF01',
        fingerprint: 'fp1',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const exported = exportTransactionsToCsv(txs, accounts, DEFAULT_CATEGORIES);
    expect(exported.startsWith('\uFEFF')).toBe(true);

    const parsed = Papa.parse<string[]>(exported.slice(1), { header: false, skipEmptyLines: true });
    expect(parsed.data).toHaveLength(2);
    expect(parsed.data[1][0]).toBe('2026-04-05');
    expect(parsed.data[1][1]).toBe('=HYPERLINK("http://evil","Click"), "test"\nLine 2'.replace(/^=/, "'="));
    expect(parsed.data[1][2]).toBe(UNCATEGORIZED_LABEL);
    expect(parsed.data[1][4]).toBe('-125000');
    expect(parsed.data[1][6]).toBe("'+REF01");
  });
});
