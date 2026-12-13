import { afterEach, describe, expect, it } from 'vitest';
import { parseAndNormalizeCsv } from '../../src/domain/csv/parser.ts';
import { computeFileHash } from '../../src/domain/dedup/fingerprint.ts';
import { SoChiTieuDatabase } from '../../src/storage/db.ts';
import {
  commitImportBatch,
  createAccount,
  getUndoBatchCount,
  prepareImportDedupPlan,
  undoImportBatch,
  updateTransactionCategory,
} from '../../src/storage/repositories.ts';

const createdDbs: SoChiTieuDatabase[] = [];

function createTestDb(): SoChiTieuDatabase {
  const name = `TestDB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const testDb = new SoChiTieuDatabase(name);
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

describe('Phase 3: IndexedDB Storage, Deduplication, Conflicts & Undo', () => {
  it('commits valid rows + batch history atomically, skips error rows, and blocks exact re-import in same account', async () => {
    const testDb = createTestDb();
    const acc1 = await createAccount({ name: 'Vietcombank Test' }, testDb);
    const acc2 = await createAccount({ name: 'Techcombank Test' }, testDb);

    const csv = [
      'Ngày,Mô tả,Số tiền',
      '03/04/2026,Lương tháng 4,+20.000.000',
      '31/02/2026,Ngày lỗi,-50.000',
      '05/04/2026,Ăn trưa,-120.000',
    ].join('\n');

    const analysis = parseAndNormalizeCsv(csv, { dateFormat: 'DMY' });
    const fileHash = await computeFileHash(csv);

    expect(analysis.validCount).toBe(2);
    expect(analysis.errorCount).toBe(1);

    const res1 = await commitImportBatch(
      {
        accountId: acc1.id,
        fileName: 'thang4.csv',
        fileHash,
        totalRows: analysis.totalDataRows,
        errorCount: analysis.errorCount,
        validRows: analysis.validRows,
        decisions: {},
      },
      testDb
    );

    expect(res1.status).toBe('committed');
    expect(res1.savedCount).toBe(2);
    expect(res1.batch?.errorCount).toBe(1);

    // Same file + same account -> blocked
    const reimportSame = await commitImportBatch(
      {
        accountId: acc1.id,
        fileName: 'thang4.csv',
        fileHash,
        totalRows: analysis.totalDataRows,
        errorCount: analysis.errorCount,
        validRows: analysis.validRows,
        decisions: {},
      },
      testDb
    );
    expect(reimportSame.status).toBe('duplicate_file');
    expect(await testDb.transactions.count()).toBe(2);
    expect(await testDb.importBatches.count()).toBe(1);

    // Same file + DIFFERENT account -> allowed!
    const importOtherAcc = await commitImportBatch(
      {
        accountId: acc2.id,
        fileName: 'thang4.csv',
        fileHash,
        totalRows: analysis.totalDataRows,
        errorCount: analysis.errorCount,
        validRows: analysis.validRows,
        decisions: {},
      },
      testDb
    );
    expect(importOtherAcc.status).toBe('committed');
    expect(importOtherAcc.savedCount).toBe(2);
    expect(await testDb.transactions.count()).toBe(4);
  });

  it('prevents concurrent double-click commit from inserting duplicate rows', async () => {
    const testDb = createTestDb();
    const acc = await createAccount({ name: 'VCB DoubleClick' }, testDb);
    const csv = 'Ngày,Mô tả,Số tiền\n05/04/2026,Ăn sáng,-45.000\n';
    const analysis = parseAndNormalizeCsv(csv, { dateFormat: 'DMY' });
    const fileHash = await computeFileHash(csv);

    const payload = {
      accountId: acc.id,
      fileName: 'double.csv',
      fileHash,
      totalRows: analysis.totalDataRows,
      errorCount: 0,
      validRows: analysis.validRows,
      decisions: {},
    };

    const results = await Promise.allSettled([
      commitImportBatch(payload, testDb),
      commitImportBatch(payload, testDb),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(await testDb.transactions.count()).toBe(1);
    expect(await testDb.importBatches.count()).toBe(1);
  });

  it('detects reference code duplicates and flags conflicting reference codes without silent overwrite', async () => {
    const testDb = createTestDb();
    const acc = await createAccount({ name: 'ACB' }, testDb);

    const csv1 = [
      'Ngày giao dịch;Nội dung;Ghi nợ;Ghi có;Mã giao dịch',
      '03/04/2026;Chuyển tiền nhà;5.000.000;;FT001',
      '04/04/2026;Mua sách;200.000;;FT002',
    ].join('\n');
    const a1 = parseAndNormalizeCsv(csv1, { dateFormat: 'DMY' });
    await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'b1.csv',
        fileHash: await computeFileHash(csv1),
        totalRows: a1.totalDataRows,
        errorCount: 0,
        validRows: a1.validRows,
        decisions: {},
      },
      testDb
    );

    const csv2 = [
      'Ngày giao dịch;Nội dung;Ghi nợ;Ghi có;Mã giao dịch',
      '03/04/2026;Chuyển tiền nhà;5.000.000;;FT001', // exact ref duplicate -> auto skip
      '04/04/2026;Mua sách đã sửa giá;350.000;;FT002', // ref conflict: different amount & desc
      '05/04/2026;Cà phê;60.000;;FT003', // brand new
    ].join('\n');
    const a2 = parseAndNormalizeCsv(csv2, { dateFormat: 'DMY' });
    const hash2 = await computeFileHash(csv2);
    const plan = await prepareImportDedupPlan(
      { accountId: acc.id, fileHash: hash2, validRows: a2.validRows },
      testDb
    );

    expect(plan.autoSkippedRefDuplicates).toHaveLength(1);
    expect(plan.referenceConflicts).toHaveLength(1);
    expect(plan.referenceConflicts[0].reason).toContain('FT002');
    expect(plan.readyRows).toHaveLength(1);

    // Commit keeping default conflict action ('skip') -> existing FT002 remains untouched!
    const res2 = await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'b2.csv',
        fileHash: hash2,
        totalRows: a2.totalDataRows,
        errorCount: 0,
        validRows: a2.validRows,
        decisions: {},
      },
      testDb
    );
    expect(res2.savedCount).toBe(1);
    expect(res2.duplicateSkippedCount).toBe(2);

    const ft002 = await testDb.transactions.where('referenceCode').equals('FT002').toArray();
    expect(ft002).toHaveLength(1);
    expect(ft002[0].amount).toBe(-200000);
    expect(ft002[0].description).toBe('Mua sách');
  });

  it('allows keeping legitimate identical transactions without reference codes and skipping real duplicates', async () => {
    const testDb = createTestDb();
    const acc = await createAccount({ name: 'Ví tiền mặt' }, testDb);

    // Two identical coffee purchases in the same CSV -> both kept by default unless skipped
    const csv1 = [
      'Ngày,Mô tả,Số tiền',
      '08/04/2026,Cà phê Highlands,-55.000',
      '08/04/2026,Cà phê Highlands,-55.000',
    ].join('\n');
    const a1 = parseAndNormalizeCsv(csv1, { dateFormat: 'DMY' });
    const h1 = await computeFileHash(csv1);
    const plan1 = await prepareImportDedupPlan(
      { accountId: acc.id, fileHash: h1, validRows: a1.validRows },
      testDb
    );
    expect(plan1.suspectedDuplicates).toHaveLength(1);
    expect(plan1.suspectedDuplicates[0].matchKind).toBe('intra_file_match');
    expect(plan1.suspectedDuplicates[0].action).toBe('keep');

    const res1 = await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'coffee1.csv',
        fileHash: h1,
        totalRows: a1.totalDataRows,
        errorCount: 0,
        validRows: a1.validRows,
        decisions: {},
      },
      testDb
    );
    expect(res1.savedCount).toBe(2);

    // Second import with matching transaction -> flagged as db_match (default skip), user overrides to 'keep'
    const csv2 = 'Ngày,Mô tả,Số tiền\n08/04/2026,Cà phê Highlands,-55.000\n';
    const a2 = parseAndNormalizeCsv(csv2, { dateFormat: 'DMY' });
    const h2 = await computeFileHash(csv2);
    const plan2 = await prepareImportDedupPlan(
      { accountId: acc.id, fileHash: h2, validRows: a2.validRows },
      testDb
    );
    expect(plan2.suspectedDuplicates).toHaveLength(1);
    expect(plan2.suspectedDuplicates[0].matchKind).toBe('db_match');
    expect(plan2.suspectedDuplicates[0].action).toBe('skip');

    const res2 = await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'coffee2.csv',
        fileHash: h2,
        totalRows: a2.totalDataRows,
        errorCount: 0,
        validRows: a2.validRows,
        decisions: { [plan2.suspectedDuplicates[0].candidateKey]: 'keep' },
      },
      testDb
    );
    expect(res2.savedCount).toBe(1);
    expect(await testDb.transactions.count()).toBe(3);
  });

  it('undoes only transactions belonging to the selected batch even after manual category edits', async () => {
    const testDb = createTestDb();
    const acc = await createAccount({ name: 'Techcombank' }, testDb);

    const csv1 = 'Ngày,Mô tả,Số tiền\n01/04/2026,Batch 1 Tx,-100.000\n';
    const csv2 = 'Ngày,Mô tả,Số tiền\n02/04/2026,Batch 2 Tx,-200.000\n';

    const a1 = parseAndNormalizeCsv(csv1, { dateFormat: 'DMY' });
    const a2 = parseAndNormalizeCsv(csv2, { dateFormat: 'DMY' });

    const r1 = await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'batch1.csv',
        fileHash: await computeFileHash(csv1),
        totalRows: 1,
        errorCount: 0,
        validRows: a1.validRows,
        decisions: {},
      },
      testDb
    );
    const r2 = await commitImportBatch(
      {
        accountId: acc.id,
        fileName: 'batch2.csv',
        fileHash: await computeFileHash(csv2),
        totalRows: 1,
        errorCount: 0,
        validRows: a2.validRows,
        decisions: {},
      },
      testDb
    );

    // Manually edit category on Batch 1 transaction
    const batch1Txs = await testDb.transactions
      .where('importBatchId')
      .equals(r1.batch!.id)
      .toArray();
    await updateTransactionCategory(batch1Txs[0].id, 'cat-food', testDb);

    expect(await getUndoBatchCount(r1.batch!.id, testDb)).toBe(1);

    const undoRes = await undoImportBatch(r1.batch!.id, testDb);
    expect(undoRes.deletedTransactionCount).toBe(1);

    const remainingTxs = await testDb.transactions.toArray();
    expect(remainingTxs).toHaveLength(1);
    expect(remainingTxs[0].importBatchId).toBe(r2.batch!.id);
    expect(remainingTxs[0].description).toBe('Batch 2 Tx');
    expect(await testDb.importBatches.count()).toBe(1);
  });

  it('rolls back importBatches and transactions atomically if transaction fails mid-write', async () => {
    const testDb = createTestDb();
    const acc = await createAccount({ name: 'Rollback Test' }, testDb);

    // Force a failure when bulkAdd writes to transactions table
    testDb.transactions.hook('creating', () => {
      throw new Error('Simulated mid-transaction failure');
    });

    const csv = 'Ngày,Mô tả,Số tiền\n05/04/2026,Test rollback,-100.000\n';
    const analysis = parseAndNormalizeCsv(csv, { dateFormat: 'DMY' });

    await expect(
      commitImportBatch(
        {
          accountId: acc.id,
          fileName: 'fail.csv',
          fileHash: await computeFileHash(csv),
          totalRows: 1,
          errorCount: 0,
          validRows: analysis.validRows,
          decisions: {},
        },
        testDb
      )
    ).rejects.toThrow();

    expect(await testDb.importBatches.count()).toBe(0);
    expect(await testDb.transactions.count()).toBe(0);
  });
});
