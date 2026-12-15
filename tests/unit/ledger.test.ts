import { afterEach, beforeEach, expect, it } from 'vitest';
import { SoChiTieuDatabase } from '../../src/storage/db.ts';
import {
  balances,
  budgetStatus,
  parseMoney,
  recurringCandidates,
  shiftMonth,
  suggestions,
} from '../../src/domain/ledger.ts';
import { computeFinancialSummary, filterTransactions } from '../../src/domain/reports/analytics.ts';
import {
  commitImportBatch,
  createAccount,
  exportBackupFromDb,
  prepareImportDedupPlan,
  restoreBackupAtomically,
  undoImportBatch,
} from '../../src/storage/repositories.ts';
import {
  copyBudgets,
  deleteManual,
  saveEntry,
  savePlan,
  setPair,
  undoDelete,
} from '../../src/storage/ledger.ts';
import { validateBackupJson } from '../../src/domain/backup/backup.ts';
import { parseAndNormalizeCsv } from '../../src/domain/csv/parser.ts';

let db: SoChiTieuDatabase;
let a: string, b: string;
const base = {
  date: '2026-12-01',
  description: 'Tiền mặt',
  categoryId: 'cat-food',
  amount: -25000,
};
beforeEach(async () => {
  db = new SoChiTieuDatabase('ledger-' + Math.random());
  a = (await createAccount({ name: 'A', openingBalance: 100000 }, db)).id;
  b = (await createAccount({ name: 'B' }, db)).id;
});
afterEach(async () => {
  await db.delete();
});

it('parses exact VND shorthand and rejects malformed amounts', () => {
  expect(['1,5tr', '2.001k', '50.000', '25K', '1.000.000'].map((v) => parseMoney(v))).toEqual([
    1500000, 2001, 50000, 25000, 1000000,
  ]);
  for (const v of ['0', '-12', '1.5', '2.0001k', '2e5', '9007199254740993', ''])
    expect(() => parseMoney(v)).toThrow();
});
it('creates an atomic transfer, excludes both sides and supports undo', async () => {
  await expect(saveEntry({ ...base, accountId: a, to: a }, db)).rejects.toThrow();
  expect(await db.transactions.count()).toBe(0);
  await saveEntry({ ...base, accountId: a, to: b }, db);
  const rows = await db.transactions.toArray();
  expect(rows).toHaveLength(2);
  expect(balances(await db.accounts.toArray(), rows)).toEqual(
    new Map([
      [a, 75000n],
      [b, 25000n],
    ]),
  );
  expect(computeFinancialSummary(rows, [])).toMatchObject({
    totalIncome: 0,
    totalExpense: 0,
    netAmount: 0,
  });
  expect(filterTransactions(rows, { direction: 'expense' })).toHaveLength(0);
  expect(filterTransactions(rows, { direction: 'transfer' })).toHaveLength(2);
  const removed = await deleteManual(rows[0], db);
  expect(await db.transactions.count()).toBe(0);
  await undoDelete(removed, db);
  expect(await db.transactions.count()).toBe(2);
});
it('suggests unique pairs, preserves categories and detaches peers after batch undo', async () => {
  await saveEntry({ ...base, accountId: a }, db);
  const res = await commitImportBatch(
    {
      accountId: b,
      fileHash: 'bank1',
      fileName: 'sample.csv',
      totalRows: 1,
      errorCount: 0,
      decisions: {},
      validRows: [
        {
          rowNumber: 2,
          amount: 25000,
          date: '2026-12-02',
          description: 'Gửi tiền',
          direction: 'income',
        },
      ],
    },
    db,
  );
  const rows = await db.transactions.toArray();
  const [[x, y]] = suggestions(rows);
  expect(suggestions([...rows, { ...x, id: 'ambiguous' }])).toHaveLength(0);
  await setPair(x, y, true, db);
  await undoImportBatch(res.batch!.id, db);
  const [manual] = await db.transactions.toArray();
  expect(manual.transferPeer).toBeUndefined();
  expect(manual.categoryId).toBe('cat-food');
  expect(computeFinancialSummary([manual], []).totalExpense).toBe(25000);
});
it('warns on a bank reference matching a manual date and amount', async () => {
  await saveEntry({ ...base, accountId: a }, db);
  const plan = await prepareImportDedupPlan(
    {
      accountId: a,
      fileHash: 'x',
      validRows: [
        {
          rowNumber: 2,
          date: base.date,
          amount: base.amount,
          direction: 'expense',
          description: 'Nhà hàng',
          referenceCode: 'abc',
        },
      ],
    },
    db,
  );
  expect(plan.suspectedDuplicates).toHaveLength(1);
  expect(plan.suspectedDuplicates[0].action).toBe('keep');
});
it('handles leap days, forecasts and copying only missing budgets', async () => {
  expect(shiftMonth('2024-01', 1, 31)).toBe('2024-02-29');
  expect(shiftMonth('2024-02', 1, 31)).toBe('2024-03-31');
  expect(budgetStatus('2024-02', 1000, 900, '2024-02-28')).toMatchObject({
    daily: 50,
    projected: 932,
    label: 'Sắp hết',
  });
  expect(budgetStatus('2024-02', 1000, 1100, '2024-03-01')).toMatchObject({
    daily: null,
    projected: null,
    label: 'Vượt hạn mức',
  });
  await savePlan(
    {
      kind: 'budget',
      id: '2026-12:cat-food',
      month: '2026-12',
      categoryId: 'cat-food',
      amount: 1000,
    },
    db,
  );
  expect(await copyBudgets('2026-12', '2027-01', db)).toBe(1);
  expect(await copyBudgets('2026-12', '2027-01', db)).toBe(0);
});
it('round-trips plans, balances, pairs and rejects malformed backups while accepting v2', async () => {
  await saveEntry({ ...base, accountId: a, to: b }, db);
  await savePlan(
    { kind: 'goal', name: 'Quỹ', id: 'goal', amount: 60000, paid: 1, due: '2027-01-12' },
    db,
  );
  const json = await exportBackupFromDb(db);
  const valid = validateBackupJson(JSON.stringify(json));
  expect(valid.ok).toBe(true);
  if (!valid.ok) throw Error();
  await db.plans.clear();
  await restoreBackupAtomically(valid.payload, db);
  expect(await db.plans.count()).toBe(1);
  expect((await db.accounts.get(a))?.openingBalance).toBe(100000);
  expect((await db.transactions.toArray())[0].transferPeer).toBeTruthy();
  json.data.plans![0].amount = 0;
  expect(validateBackupJson(JSON.stringify(json)).ok).toBe(false);
  delete json.data.plans;
  json.schemaVersion = 2;
  expect(validateBackupJson(JSON.stringify(json)).ok).toBe(true);
  json.data.transactions.pop();
  expect(validateBackupJson(JSON.stringify(json)).ok).toBe(false);
});
it('recognizes additional debit and credit headers', () => {
  const result = parseAndNormalizeCsv(
    'Ngày GD,Chi tiết giao dịch,Phát sinh nợ,Phát sinh có,Số tham chiếu\n01/12/2026,Trưa,25000,,B11',
  );
  expect(result.validRows[0]).toMatchObject({ referenceCode: 'B11', amount: -25000 });
});

it('suggests recurring entries without counting transfers or ambiguous months', async () => {
  await saveEntry({ ...base, accountId: a }, db);
  const [t] = await db.transactions.toArray();
  const rows = ['10', '11', '12'].map((m) => ({ ...t, id: m, date: '2026-' + m + '-01' }));
  expect(recurringCandidates(rows)).toEqual([rows[2]]);
  expect(recurringCandidates([...rows, rows[1]])).toHaveLength(0);
  expect(
    recurringCandidates([...rows.slice(0, 2), { ...rows[2], transferPeer: 'peer' }]),
  ).toHaveLength(0);
});
