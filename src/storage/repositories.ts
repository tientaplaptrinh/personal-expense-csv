import type { NormalizedCsvRow } from '../domain/csv/parser.ts';
import {
  analyzeDuplicates,
  buildTransactionFingerprint,
  normalizeDescription,
  type DeduplicationPlan,
  type DuplicateResolutionAction,
} from '../domain/dedup/fingerprint.ts';
import type {
  Account,
  Category,
  ClassificationRule,
  ImportBatch,
  Transaction,
} from '../domain/types.ts';
import { db, ensureDefaultCategories, type SoChiTieuDatabase } from './db.ts';

function generateId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function createAccount(
  input: { name: string; bankName?: string; accountMask?: string },
  database: SoChiTieuDatabase = db
): Promise<Account> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Tên tài khoản không được để trống');
  }
  await ensureDefaultCategories(database);

  const account: Account = {
    id: generateId('acc'),
    name: trimmedName,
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
  database: SoChiTieuDatabase = db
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

/**
 * Matches a single transaction against enabled rules in ascending priority order.
 * Kept pure/inline-compatible here and will be expanded with UI rule management in Phase 4.
 */
export function matchRuleForDescription(
  description: string,
  rules: readonly ClassificationRule[]
): string | null {
  const sorted = [...rules].filter((r) => r.enabled).sort((a, b) => a.priority - b.priority);
  for (const rule of sorted) {
    const haystack = rule.caseSensitive ? description : description.toLowerCase();
    const needle = rule.caseSensitive ? rule.pattern : rule.pattern.toLowerCase();
    if (!needle) continue;
    if (rule.matchType === 'exact' && haystack.trim() === needle.trim()) {
      return rule.categoryId;
    }
    if (rule.matchType === 'startsWith' && haystack.trimStart().startsWith(needle)) {
      return rule.categoryId;
    }
    if (rule.matchType === 'contains' && haystack.includes(needle)) {
      return rule.categoryId;
    }
  }
  return null;
}

export async function commitImportBatch(
  input: CommitImportInput,
  database: SoChiTieuDatabase = db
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
        const now = new Date().toISOString();
        const batchId = generateId('batch');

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

        const transactionsToInsert: Transaction[] = rowsToSave.map((row) => {
          const normDesc = normalizeDescription(row.description);
          const matchedCategoryId = matchRuleForDescription(row.description, rules);
          return {
            id: generateId('tx'),
            accountId: input.accountId,
            date: row.date,
            description: row.description,
            normalizedDescription: normDesc,
            amount: row.amount,
            categoryId: matchedCategoryId,
            categorySource: matchedCategoryId ? 'rule' : 'uncategorized',
            referenceCode: row.referenceCode,
            importBatchId: batchId,
            fingerprint: buildTransactionFingerprint(input.accountId, row.date, row.amount, normDesc),
            createdAt: now,
            updatedAt: now,
          };
        });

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
      }
    );
  } finally {
    inFlightCommits.delete(lockKey);
  }
}

export async function getUndoBatchCount(
  batchId: string,
  database: SoChiTieuDatabase = db
): Promise<number> {
  return database.transactions.where('importBatchId').equals(batchId).count();
}

export async function undoImportBatch(
  batchId: string,
  database: SoChiTieuDatabase = db
): Promise<{ deletedTransactionCount: number }> {
  return database.transaction('rw', [database.transactions, database.importBatches], async () => {
    const batch = await database.importBatches.get(batchId);
    if (!batch) {
      throw new Error('Không tìm thấy lần nhập cần hoàn tác.');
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
  database: SoChiTieuDatabase = db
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
  database: SoChiTieuDatabase = db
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
