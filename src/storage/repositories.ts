import {
  createBackupPayload,
  type AppBackupPayload,
  type BackupCounts,
} from '../domain/backup/backup.ts';
import type { NormalizedCsvRow } from '../domain/csv/parser.ts';
import {
  analyzeDuplicates,
  buildTransactionFingerprint,
  normalizeDescription,
  type DeduplicationPlan,
  type DuplicateResolutionAction,
} from '../domain/dedup/fingerprint.ts';
import {
  matchWithCompiledRules,
  prepareCompiledRules,
  previewRetroactiveRules,
  sortRulesByPriority,
} from '../domain/rules/classifier.ts';
import type {
  Account,
  Category,
  ClassificationRule,
  ImportBatch,
  Transaction,
} from '../domain/types.ts';
import { db, ensureDefaultCategories, type SoChiTieuDatabase } from './db.ts';

function generateId(prefix: string): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function createAccount(
  input: { name: string; openingBalance?: number; bankName?: string; accountMask?: string },
  database: SoChiTieuDatabase = db,
): Promise<Account> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Tên tài khoản không được để trống');
  }
  await ensureDefaultCategories(database);

  if (!Number.isSafeInteger(input.openingBalance ?? 0)) throw Error('Số dư không hợp lệ.');
  const account: Account = {
    id: generateId('acc'),
    name: trimmedName,
    openingBalance: input.openingBalance,
    bankName: input.bankName?.trim() || undefined,
    accountMask: input.accountMask?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  await database.accounts.add(account);
  return account;
}

export async function prepareImportDedupPlan(
  params: {
    accountId: string;
    fileHash: string;
    validRows: readonly NormalizedCsvRow[];
  },
  database: SoChiTieuDatabase = db,
): Promise<DeduplicationPlan> {
  const { accountId, fileHash, validRows } = params;
  const [existingBatches, existingTransactions] = await Promise.all([
    database.importBatches.where('[accountId+fileHash]').equals([accountId, fileHash]).toArray(),
    database.transactions.where('accountId').equals(accountId).toArray(),
  ]);

  return analyzeDuplicates({
    accountId,
    validRows,
    existingTransactions,
    exactFileBatchId: existingBatches[0]?.id,
  });
}

export interface CommitImportInput {
  accountId: string;
  fileName: string;
  fileHash: string;
  totalRows: number;
  errorCount: number;
  validRows: readonly NormalizedCsvRow[];
  decisions: Record<string, DuplicateResolutionAction>;
  presetUsed?: string;
}

export interface CommitImportResult {
  status: 'committed' | 'duplicate_file';
  batch?: ImportBatch;
  savedCount: number;
  duplicateSkippedCount: number;
  existingBatchId?: string;
}

const inFlightCommits = new Set<string>();

export async function commitImportBatch(
  input: CommitImportInput,
  database: SoChiTieuDatabase = db,
): Promise<CommitImportResult> {
  const lockKey = `${database.name}:${input.accountId}:${input.fileHash}`;
  if (inFlightCommits.has(lockKey)) {
    throw new Error('Lần nhập này đang được xử lý, vui lòng không bấm xác nhận nhiều lần.');
  }
  inFlightCommits.add(lockKey);

  try {
    await ensureDefaultCategories(database);

    return await database.transaction(
      'rw',
      [database.accounts, database.transactions, database.importBatches, database.rules],
      async () => {
        const account = await database.accounts.get(input.accountId);
        if (!account) {
          throw new Error('Tài khoản được chọn không tồn tại.');
        }

        const existingSameFile = await database.importBatches
          .where('[accountId+fileHash]')
          .equals([input.accountId, input.fileHash])
          .first();

        if (existingSameFile) {
          return {
            status: 'duplicate_file',
            savedCount: 0,
            duplicateSkippedCount: input.validRows.length,
            existingBatchId: existingSameFile.id,
          };
        }

        const existingTransactions = await database.transactions
          .where('accountId')
          .equals(input.accountId)
          .toArray();

        const plan = analyzeDuplicates({
          accountId: input.accountId,
          validRows: input.validRows,
          existingTransactions,
        });

        const rules = await database.rules.toArray();
        const compiledRules = prepareCompiledRules(rules);
        const now = new Date().toISOString();
        const batchId = generateId('batch');
        const batchShort = batchId.slice(-12);

        const rowsToSave: NormalizedCsvRow[] = plan.readyRows.map((item) => item.row);
        let duplicateSkippedCount = plan.autoSkippedRefDuplicates.length;

        for (const conflict of plan.referenceConflicts) {
          const decision = input.decisions[conflict.candidateKey] ?? conflict.action;
          if (decision === 'keep') {
            rowsToSave.push(conflict.incoming);
          } else {
            duplicateSkippedCount++;
          }
        }

        for (const suspect of plan.suspectedDuplicates) {
          const decision = input.decisions[suspect.candidateKey] ?? suspect.action;
          if (decision === 'keep') {
            rowsToSave.push(suspect.incoming);
          } else {
            duplicateSkippedCount++;
          }
        }

        const transactionsToInsert: Transaction[] = new Array(rowsToSave.length);
        for (let i = 0; i < rowsToSave.length; i++) {
          const row = rowsToSave[i];
          const normDesc = normalizeDescription(row.description);
          const match = matchWithCompiledRules(row.description, compiledRules);
          const matchedCategoryId = match ? match.categoryId : null;
          transactionsToInsert[i] = {
            id: `tx-${batchShort}-${i}`,
            accountId: input.accountId,
            date: row.date,
            description: row.description,
            normalizedDescription: normDesc,
            amount: row.amount,
            categoryId: matchedCategoryId,
            categorySource: matchedCategoryId ? 'rule' : 'uncategorized',
            referenceCode: row.referenceCode,
            importBatchId: batchId,
            fingerprint: buildTransactionFingerprint(
              input.accountId,
              row.date,
              row.amount,
              normDesc,
            ),
            createdAt: now,
            updatedAt: now,
          };
        }

        const batch: ImportBatch = {
          id: batchId,
          fileName: input.fileName,
          fileHash: input.fileHash,
          accountId: input.accountId,
          importedAt: now,
          totalRows: input.totalRows,
          savedCount: transactionsToInsert.length,
          errorCount: input.errorCount,
          duplicateSkippedCount,
          presetUsed: input.presetUsed,
        };

        await database.importBatches.add(batch);
        if (transactionsToInsert.length > 0) {
          await database.transactions.bulkAdd(transactionsToInsert);
        }

        return {
          status: 'committed',
          batch,
          savedCount: transactionsToInsert.length,
          duplicateSkippedCount,
        };
      },
    );
  } finally {
    inFlightCommits.delete(lockKey);
  }
}

export async function getUndoBatchCount(
  batchId: string,
  database: SoChiTieuDatabase = db,
): Promise<number> {
  return database.transactions.where('importBatchId').equals(batchId).count();
}

export async function undoImportBatch(
  batchId: string,
  database: SoChiTieuDatabase = db,
): Promise<{ deletedTransactionCount: number }> {
  return database.transaction('rw', [database.transactions, database.importBatches], async () => {
    const batch = await database.importBatches.get(batchId);
    if (!batch) {
      throw new Error('Không tìm thấy lần nhập cần hoàn tác.');
    }
    const rows = await database.transactions.where('importBatchId').equals(batchId).toArray();
    for (const row of rows) {
      if (row.transferPeer)
        await database.transactions.update(row.transferPeer, {
          transferPeer: undefined,
          updatedAt: new Date().toISOString(),
        });
    }
    const deletedTransactionCount = await database.transactions
      .where('importBatchId')
      .equals(batchId)
      .delete();
    await database.importBatches.delete(batchId);
    return { deletedTransactionCount };
  });
}

export async function updateTransactionCategory(
  transactionId: string,
  categoryId: string | null,
  database: SoChiTieuDatabase = db,
): Promise<void> {
  await database.transactions.update(transactionId, {
    categoryId,
    categorySource: categoryId === null ? 'uncategorized' : 'manual',
    updatedAt: new Date().toISOString(),
  });
}

export async function bulkUpdateTransactionsCategory(
  transactionIds: readonly string[],
  categoryId: string | null,
  database: SoChiTieuDatabase = db,
): Promise<number> {
  const now = new Date().toISOString();
  const source = categoryId === null ? 'uncategorized' : 'manual';
  return database.transaction('rw', database.transactions, async () => {
    let updated = 0;
    for (const id of transactionIds) {
      const count = await database.transactions.update(id, {
        categoryId,
        categorySource: source,
        updatedAt: now,
      });
      updated += count;
    }
    return updated;
  });
}

export async function listCategories(database: SoChiTieuDatabase = db): Promise<Category[]> {
  await ensureDefaultCategories(database);
  return database.categories.toArray();
}

export async function createCategory(
  input: { name: string; color?: string; kind?: 'expense' | 'income' | 'both' },
  database: SoChiTieuDatabase = db,
): Promise<Category> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Tên danh mục không được để trống');
  }
  await ensureDefaultCategories(database);
  const category: Category = {
    id: generateId('cat'),
    name,
    color: input.color || '#4B5563',
    kind: input.kind || 'expense',
  };
  await database.categories.add(category);
  return category;
}

export async function createRule(
  input: {
    name?: string;
    pattern: string;
    matchType: ClassificationRule['matchType'];
    caseSensitive?: boolean;
    categoryId: string;
    priority?: number;
  },
  database: SoChiTieuDatabase = db,
): Promise<ClassificationRule> {
  const pattern = input.pattern.trim();
  if (!pattern) {
    throw new Error('Từ khóa quy tắc không được để trống');
  }
  if (!input.categoryId) {
    throw new Error('Phải chọn danh mục áp dụng');
  }

  const existing = await database.rules.toArray();
  const maxPriority = existing.reduce((max, r) => Math.max(max, r.priority), 0);

  const rule: ClassificationRule = {
    id: generateId('rule'),
    name: input.name?.trim() || `Chứa "${pattern}"`,
    pattern,
    matchType: input.matchType,
    caseSensitive: input.caseSensitive ?? false,
    categoryId: input.categoryId,
    priority: input.priority ?? maxPriority + 1,
    enabled: true,
    createdAt: new Date().toISOString(),
  };

  await database.rules.add(rule);
  return rule;
}

export async function updateRule(
  ruleId: string,
  patch: Partial<
    Pick<
      ClassificationRule,
      'name' | 'pattern' | 'matchType' | 'caseSensitive' | 'categoryId' | 'priority' | 'enabled'
    >
  >,
  database: SoChiTieuDatabase = db,
): Promise<void> {
  await database.rules.update(ruleId, patch);
}

export async function deleteRule(ruleId: string, database: SoChiTieuDatabase = db): Promise<void> {
  await database.rules.delete(ruleId);
}

export async function moveRulePriority(
  ruleId: string,
  direction: 'up' | 'down',
  database: SoChiTieuDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.rules, async () => {
    const ordered = sortRulesByPriority(await database.rules.toArray());
    const idx = ordered.findIndex((r) => r.id === ruleId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= ordered.length) return;

    const copy = [...ordered];
    const tmp = copy[idx];
    copy[idx] = copy[swapIdx];
    copy[swapIdx] = tmp;

    for (let i = 0; i < copy.length; i++) {
      await database.rules.update(copy[i].id, { priority: i + 1 });
    }
  });
}

export async function applyRulesRetroactively(
  database: SoChiTieuDatabase = db,
): Promise<{ updatedCount: number; skippedManualCount: number }> {
  return database.transaction('rw', [database.transactions, database.rules], async () => {
    const [transactions, rules] = await Promise.all([
      database.transactions.toArray(),
      database.rules.toArray(),
    ]);

    const preview = previewRetroactiveRules(transactions, rules);
    const now = new Date().toISOString();

    for (const item of preview.affected) {
      await database.transactions.update(item.transactionId, {
        categoryId: item.newCategoryId,
        categorySource: 'rule',
        updatedAt: now,
      });
    }

    return {
      updatedCount: preview.affected.length,
      skippedManualCount: preview.skippedManualCount,
    };
  });
}

export async function exportBackupFromDb(
  database: SoChiTieuDatabase = db,
): Promise<AppBackupPayload> {
  await ensureDefaultCategories(database);
  return database.transaction(
    'r',
    [
      database.accounts,
      database.categories,
      database.transactions,
      database.importBatches,
      database.rules,
      database.plans,
    ],
    async () => {
      const [accounts, categories, transactions, importBatches, rules, plans] = await Promise.all([
        database.accounts.toArray(),
        database.categories.toArray(),
        database.transactions.toArray(),
        database.importBatches.toArray(),
        database.rules.toArray(),
        database.plans.toArray(),
      ]);

      return createBackupPayload({
        accounts,
        categories,
        transactions,
        importBatches,
        rules,
        plans,
      });
    },
  );
}

export async function restoreBackupAtomically(
  payload: AppBackupPayload,
  database: SoChiTieuDatabase = db,
): Promise<BackupCounts> {
  return database.transaction(
    'rw',
    [
      database.accounts,
      database.categories,
      database.transactions,
      database.importBatches,
      database.rules,
      database.metadata,
      database.plans,
    ],
    async () => {
      await database.metadata.where('key').startsWith('csv:').delete();
      await database.metadata.delete('lastExport');
      await database.plans.clear();
      if (payload.data.plans?.length) await database.plans.bulkAdd(payload.data.plans);
      await database.transactions.clear();
      await database.importBatches.clear();
      await database.rules.clear();
      await database.accounts.clear();
      await database.categories.clear();

      if (payload.data.categories.length > 0) {
        await database.categories.bulkAdd(payload.data.categories);
      }
      if (payload.data.accounts.length > 0) {
        await database.accounts.bulkAdd(payload.data.accounts);
      }
      if (payload.data.importBatches.length > 0) {
        await database.importBatches.bulkAdd(payload.data.importBatches);
      }
      if (payload.data.rules.length > 0) {
        await database.rules.bulkAdd(payload.data.rules);
      }
      if (payload.data.transactions.length > 0) {
        await database.transactions.bulkAdd(payload.data.transactions);
      }

      await database.metadata.put({
        key: 'lastRestore',
        value: {
          restoredAt: new Date().toISOString(),
          sourceExportedAt: payload.exportedAt,
          schemaVersion: payload.schemaVersion,
        },
      });

      return {
        accounts: payload.data.accounts.length,
        categories: payload.data.categories.length,
        transactions: payload.data.transactions.length,
        importBatches: payload.data.importBatches.length,
        rules: payload.data.rules.length,
        plans: payload.data.plans?.length ?? 0,
      };
    },
  );
}
