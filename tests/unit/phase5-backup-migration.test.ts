import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../src/demo/fixtures.ts';
import {
  BACKUP_SCHEMA_VERSION,
  validateBackupJson,
} from '../../src/domain/backup/backup.ts';
import { SoChiTieuDatabase } from '../../src/storage/db.ts';
import {
  createAccount,
  createRule,
  exportBackupFromDb,
  restoreBackupAtomically,
  undoImportBatch,
} from '../../src/storage/repositories.ts';

const createdDbs: Dexie[] = [];

function nextDbName(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

afterEach(async () => {
  while (createdDbs.length > 0) {
    const db = createdDbs.pop()!;
    db.close();
    await db.delete();
  }
});

describe('Phase 5: Backup, Validation, Atomic Restore & Schema Migration', () => {
  it('exports full JSON backup with schemaVersion & timestamp and validates strict rules', async () => {
    const db = new SoChiTieuDatabase(nextDbName('TestBackup'));
    createdDbs.push(db);

    const acc = await createAccount({ name: 'VCB Backup' }, db);
    await createRule(
      { pattern: 'GRAB', matchType: 'contains', categoryId: 'cat-transport' },
      db
    );
    await db.importBatches.add({
      id: 'batch-1',
      fileName: 'b.csv',
      fileHash: 'hash-b',
      accountId: acc.id,
      importedAt: '2026-04-10T10:00:00.000Z',
      totalRows: 1,
      savedCount: 1,
      errorCount: 0,
      duplicateSkippedCount: 0,
    });
    await db.transactions.add({
      id: 'tx-1',
      accountId: acc.id,
      date: '2026-04-05',
      description: 'GRAB CAR',
      normalizedDescription: 'grab car',
      amount: -120000,
      categoryId: 'cat-shopping',
      categorySource: 'manual',
      importBatchId: 'batch-1',
      fingerprint: `${acc.id}|2026-04-05|-120000|grab car`,
      createdAt: '2026-04-10T10:00:00.000Z',
      updatedAt: '2026-04-10T10:05:00.000Z',
    });

    const payload = await exportBackupFromDb(db);
    expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(Date.parse(payload.exportedAt)).not.toBeNaN();
    expect(payload.data.accounts).toHaveLength(1);
    expect(payload.data.transactions).toHaveLength(1);
    expect(payload.data.rules).toHaveLength(1);
    expect(payload.data.importBatches).toHaveLength(1);

    const valid = validateBackupJson(JSON.stringify(payload));
    expect(valid.ok).toBe(true);

    // Reject broken JSON
    expect(validateBackupJson('{broken').ok).toBe(false);

    // Reject unsupported version
    const badVersion = { ...payload, schemaVersion: 99 };
    const badVerRes = validateBackupJson(JSON.stringify(badVersion));
    expect(badVerRes.ok).toBe(false);

    // Reject duplicate ID
    const dupId = {
      ...payload,
      data: {
        ...payload.data,
        accounts: [acc, acc],
      },
    };
    const dupRes = validateBackupJson(JSON.stringify(dupId));
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) expect(dupRes.errors.some((e) => e.includes('Trùng ID'))).toBe(true);

    // Reject missing reference (transaction pointing to non-existent category)
    const missingRef = {
      ...payload,
      data: {
        ...payload.data,
        transactions: [
          {
            ...payload.data.transactions[0],
            categoryId: 'cat-missing-999',
          },
        ],
      },
    };
    const refRes = validateBackupJson(JSON.stringify(missingRef));
    expect(refRes.ok).toBe(false);
    if (!refRes.ok) expect(refRes.errors.some((e) => e.includes('danh mục thiếu'))).toBe(true);
  });

  it('restores backup atomically and preserves existing data if mid-restore write fails', async () => {
    const sourceDb = new SoChiTieuDatabase(nextDbName('TestRestoreSrc'));
    const targetDb = new SoChiTieuDatabase(nextDbName('TestRestoreDst'));
    createdDbs.push(sourceDb, targetDb);

    const srcAcc = await createAccount({ name: 'Source VCB' }, sourceDb);
    await sourceDb.transactions.add({
      id: 'src-tx-1',
      accountId: srcAcc.id,
      date: '2026-04-01',
      description: 'Source income',
      normalizedDescription: 'source income',
      amount: 5000000,
      categoryId: 'cat-salary',
      categorySource: 'default',
      fingerprint: 'fp-src',
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
    });
    const backup = await exportBackupFromDb(sourceDb);

    // Seed targetDb with existing data
    const dstAcc = await createAccount({ name: 'Existing Keep' }, targetDb);
    await targetDb.transactions.add({
      id: 'dst-tx-keep',
      accountId: dstAcc.id,
      date: '2026-04-02',
      description: 'Existing Must Stay On Error',
      normalizedDescription: 'existing must stay on error',
      amount: -99000,
      categoryId: 'cat-food',
      categorySource: 'manual',
      fingerprint: 'fp-dst',
      createdAt: '2026-04-02T00:00:00Z',
      updatedAt: '2026-04-02T00:00:00Z',
    });

    // Simulate failure during bulkAdd of transactions AFTER clear()
    const failingHook = () => {
      throw new Error('Simulated disk write failure during restore');
    };
    targetDb.transactions.hook('creating', failingHook);

    await expect(restoreBackupAtomically(backup, targetDb)).rejects.toThrow('Simulated disk write failure');
    targetDb.transactions.hook('creating').unsubscribe(failingHook);

    // Verify existing targetDb data remained 100% intact after rollback!
    const keptAccounts = await targetDb.accounts.toArray();
    const keptTxs = await targetDb.transactions.toArray();
    expect(keptAccounts).toHaveLength(1);
    expect(keptAccounts[0].name).toBe('Existing Keep');
    expect(keptTxs).toHaveLength(1);
    expect(keptTxs[0].id).toBe('dst-tx-keep');

    // Now succeed cleanly without hook
    const counts = await restoreBackupAtomically(backup, targetDb);
    expect(counts.transactions).toBe(1);
    const restoredTxs = await targetDb.transactions.toArray();
    expect(restoredTxs[0].id).toBe('src-tx-1');
  });

  it('migrates v1 IndexedDB fixture to v2 preserving transactions, manual categories, and importBatch links', async () => {
    const dbName = nextDbName('TestMigrationV1toV2');

    // 1. Open genuine v1 schema database matching Phase 3
    const legacyV1 = new Dexie(dbName);
    legacyV1.version(1).stores({
      accounts: 'id, name, createdAt',
      categories: 'id, name, kind',
      transactions:
        'id, accountId, date, categoryId, importBatchId, referenceCode, fingerprint, [accountId+referenceCode], [accountId+fingerprint], [accountId+date]',
      importBatches: 'id, accountId, fileHash, importedAt, [accountId+fileHash]',
      rules: 'id, priority, enabled, categoryId',
    });

    await legacyV1.open();
    await legacyV1.table('categories').bulkPut(DEFAULT_CATEGORIES);
    await legacyV1.table('accounts').add({
      id: 'v1-acc',
      name: 'V1 Account',
      createdAt: '2026-03-01T00:00:00.000Z',
    });
    await legacyV1.table('importBatches').add({
      id: 'v1-batch',
      fileName: 'legacy-v1.csv',
      fileHash: 'v1-hash',
      accountId: 'v1-acc',
      importedAt: '2026-03-05T00:00:00.000Z',
      totalRows: 2,
      savedCount: 2,
      errorCount: 0,
      duplicateSkippedCount: 0,
    });
    await legacyV1.table('transactions').bulkAdd([
      {
        id: 'v1-tx-manual',
        accountId: 'v1-acc',
        date: '2026-03-02',
        description: 'Manual Edited In V1',
        normalizedDescription: 'manual edited in v1',
        amount: -250000,
        categoryId: 'cat-shopping',
        categorySource: 'manual',
        importBatchId: 'v1-batch',
        fingerprint: 'v1-acc|2026-03-02|-250000|manual edited in v1',
        createdAt: '2026-03-05T00:00:00.000Z',
        updatedAt: '2026-03-06T00:00:00.000Z',
      },
      {
        id: 'v1-tx-minimal',
        accountId: 'v1-acc',
        date: '2026-03-03',
        description: 'Minimal Legacy Row',
        amount: 1000000,
        categoryId: 'cat-salary',
        importBatchId: 'v1-batch',
        createdAt: '2026-03-05T00:00:00.000Z',
      },
    ]);
    legacyV1.close();

    // 2. Open with current SoChiTieuDatabase (v2) to trigger .upgrade()
    const upgraded = new SoChiTieuDatabase(dbName);
    createdDbs.push(upgraded);
    await upgraded.open();

    const schemaInfo = await upgraded.metadata.get('schemaInfo');
    expect((schemaInfo?.value as { version: number }).version).toBe(4);

    const manualTx = await upgraded.transactions.get('v1-tx-manual');
    expect(manualTx).toMatchObject({
      categoryId: 'cat-shopping',
      categorySource: 'manual',
      importBatchId: 'v1-batch',
      amount: -250000,
    });

    const minimalTx = await upgraded.transactions.get('v1-tx-minimal');
    expect(minimalTx?.normalizedDescription).toBe('minimal legacy row');
    expect(minimalTx?.fingerprint).toBe('v1-acc|2026-03-03|1000000|minimal legacy row');
    expect(minimalTx?.importBatchId).toBe('v1-batch');

    // Undo batch link still deletes both migrated v1 transactions cleanly
    const undoRes = await undoImportBatch('v1-batch', upgraded);
    expect(undoRes.deletedTransactionCount).toBe(2);
    expect(await upgraded.transactions.count()).toBe(0);
  });
});
