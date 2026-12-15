import Dexie, { type Table } from 'dexie';
import type {
  Plan,
  Account,
  Category,
  ClassificationRule,
  ImportBatch,
  Transaction,
} from '../domain/types.ts';
import { DEFAULT_CATEGORIES } from '../demo/fixtures.ts';
import {
  buildTransactionFingerprint,
  normalizeDescription,
} from '../domain/dedup/fingerprint.ts';

export const CURRENT_DB_SCHEMA_VERSION = 4;

export interface SchemaMetadataRecord {
  key: string;
  value: unknown;
}

export class SoChiTieuDatabase extends Dexie {
  plans!: Table<Plan, string>;
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  importBatches!: Table<ImportBatch, string>;
  rules!: Table<ClassificationRule, string>;
  metadata!: Table<SchemaMetadataRecord, string>;

  constructor(name = 'SoChiTieuDB') {
    super(name);

    this.version(1).stores({
      accounts: 'id, name, createdAt',
      categories: 'id, name, kind',
      transactions:
        'id, accountId, date, categoryId, importBatchId, referenceCode, fingerprint, [accountId+referenceCode], [accountId+fingerprint], [accountId+date]',
      importBatches: 'id, accountId, fileHash, importedAt, [accountId+fileHash]',
      rules: 'id, priority, enabled, categoryId',
    });

    this.version(2)
      .stores({
        accounts: 'id, name, createdAt',
        categories: 'id, name, kind',
        transactions:
          'id, accountId, date, categoryId, importBatchId, referenceCode, fingerprint, [accountId+referenceCode], [accountId+fingerprint], [accountId+date], [categorySource+date]',
        importBatches: 'id, accountId, fileHash, importedAt, [accountId+fileHash]',
        rules: 'id, priority, enabled, categoryId',
        metadata: 'key',
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        await tx
          .table('transactions')
          .toCollection()
          .modify((record: Transaction) => {
            if (!record.normalizedDescription && record.description) {
              record.normalizedDescription = normalizeDescription(record.description);
            }
            if (!record.fingerprint && record.accountId && record.date) {
              record.fingerprint = buildTransactionFingerprint(
                record.accountId,
                record.date,
                record.amount,
                record.normalizedDescription || normalizeDescription(record.description || '')
              );
            }
            if (!record.categorySource) {
              record.categorySource = record.categoryId ? 'default' : 'uncategorized';
            }
            if (!record.updatedAt) {
              record.updatedAt = record.createdAt || now;
            }
          });

        await tx.table('metadata').put({
          key: 'schemaInfo',
          value: { version: 2, upgradedAt: now },
        });
      });

    // v3: Drop redundant unused secondary/compound indexes on transactions to optimize bulk IndexedDB writes
    this.version(3)
      .stores({
        accounts: 'id, name, createdAt',
        categories: 'id, name, kind',
        transactions: 'id, accountId, importBatchId, referenceCode',
        importBatches: 'id, accountId, fileHash, importedAt, [accountId+fileHash]',
        rules: 'id, priority, enabled, categoryId',
        metadata: 'key',
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        await tx.table('metadata').put({
          key: 'schemaInfo',
          value: { version: 3, upgradedAt: now },
        });
      });

    this.version(4).stores({ plans: 'id, kind' }).upgrade(async tx => {
      await tx.table('metadata').put({
        key: 'schemaInfo', value: { version: 4, upgradedAt: new Date().toISOString() }
      });
    });
  }
}

export const db = new SoChiTieuDatabase();

let seedPromise: Promise<void> | null = null;

export async function ensureDefaultCategories(database: SoChiTieuDatabase = db): Promise<void> {
  if (database === db && seedPromise) {
    return seedPromise;
  }

  const run = async () => {
    await database.transaction('rw', database.categories, async () => {
      const count = await database.categories.count();
      if (count === 0) {
        await database.categories.bulkPut(DEFAULT_CATEGORIES);
      }
    });
  };

  if (database === db) {
    seedPromise = run().catch((err) => {
      seedPromise = null;
      throw err;
    });
    return seedPromise;
  }

  return run();
}
