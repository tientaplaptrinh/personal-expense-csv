import Dexie, { type Table } from 'dexie';
import type {
  Account,
  Category,
  ClassificationRule,
  ImportBatch,
  Transaction,
} from '../domain/types.ts';
import { DEFAULT_CATEGORIES } from '../demo/fixtures.ts';

export class SoChiTieuDatabase extends Dexie {
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  importBatches!: Table<ImportBatch, string>;
  rules!: Table<ClassificationRule, string>;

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
