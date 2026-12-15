import { canPair, validPlan } from '../ledger.ts';
import { isIsoDateString } from '../date.ts';
import { buildTransactionFingerprint, normalizeDescription } from '../dedup/fingerprint.ts';
import type {
  Account,
  Plan,
  Category,
  ClassificationRule,
  ImportBatch,
  Transaction,
} from '../types.ts';

export const BACKUP_SCHEMA_VERSION = 3;
export const SUPPORTED_BACKUP_VERSIONS = new Set([1, 2, 3]);

export interface AppBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  appName: 'so-chi-tieu-csv';
  data: {
    plans?: Plan[];
    accounts: Account[];
    categories: Category[];
    transactions: Transaction[];
    importBatches: ImportBatch[];
    rules: ClassificationRule[];
  };
}

export interface BackupCounts {
  plans?: number;
  accounts: number;
  categories: number;
  transactions: number;
  importBatches: number;
  rules: number;
}

export type BackupValidationResult =
  { ok: true; payload: AppBackupPayload; counts: BackupCounts } | { ok: false; errors: string[] };

export function createBackupPayload(data: AppBackupPayload['data']): AppBackupPayload {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    appName: 'so-chi-tieu-csv',
    data: {
      plans: data.plans ?? [],
      accounts: data.accounts,
      categories: data.categories,
      transactions: data.transactions,
      importBatches: data.importBatches,
      rules: data.rules,
    },
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

export function validateBackupJson(rawText: string): BackupValidationResult {
  const errors: string[] = [];
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errors: ['Tệp JSON không hợp lệ hoặc bị hỏng cú pháp.'] };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, errors: ['Cấu trúc gốc của bản sao lưu phải là một đối tượng JSON.'] };
  }

  const schemaVersion = parsed.schemaVersion;
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(schemaVersion) ||
    !SUPPORTED_BACKUP_VERSIONS.has(schemaVersion)
  ) {
    errors.push(
      `Phiên bản schema không được hỗ trợ (${String(schemaVersion)}). Hỗ trợ: ${Array.from(SUPPORTED_BACKUP_VERSIONS).join(', ')}.`,
    );
  }

  if (!isNonEmptyString(parsed.exportedAt) || Number.isNaN(Date.parse(parsed.exportedAt))) {
    errors.push('Thiếu hoặc sai định dạng thời điểm tạo (exportedAt).');
  }

  if (!isPlainObject(parsed.data)) {
    errors.push('Thiếu trường "data" trong bản sao lưu.');
    return { ok: false, errors };
  }

  const data = parsed.data;
  const requiredTables = [
    'accounts',
    'categories',
    'transactions',
    'importBatches',
    'rules',
  ] as const;
  for (const key of requiredTables) {
    if (!Array.isArray(data[key])) {
      errors.push(`Trường "data.${key}" phải là một mảng.`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const rawAccounts = data.accounts as unknown[];
  const rawCategories = data.categories as unknown[];
  const rawTransactions = data.transactions as unknown[];
  const rawBatches = data.importBatches as unknown[];
  const rawRules = data.rules as unknown[];

  const accountIds = new Set<string>();
  const accounts: Account[] = [];
  rawAccounts.forEach((item, idx) => {
    if (!isPlainObject(item) || !isNonEmptyString(item.id) || !isNonEmptyString(item.name)) {
      errors.push(`accounts[${idx}]: thiếu id hoặc name hợp lệ.`);
      return;
    }
    if (accountIds.has(item.id)) {
      errors.push(`Trùng ID tài khoản: "${item.id}".`);
      return;
    }
    if (item.openingBalance !== undefined && !Number.isSafeInteger(item.openingBalance)) {
      errors.push('Số dư đầu kỳ không hợp lệ.');
    }
    accountIds.add(item.id);
    accounts.push({
      id: item.id,
      name: item.name,
      openingBalance: item.openingBalance as number | undefined,
      bankName: typeof item.bankName === 'string' ? item.bankName : undefined,
      accountMask: typeof item.accountMask === 'string' ? item.accountMask : undefined,
      createdAt: isNonEmptyString(item.createdAt) ? item.createdAt : new Date().toISOString(),
    });
  });

  const categoryIds = new Set<string>();
  const categories: Category[] = [];
  rawCategories.forEach((item, idx) => {
    if (!isPlainObject(item) || !isNonEmptyString(item.id) || !isNonEmptyString(item.name)) {
      errors.push(`categories[${idx}]: thiếu id hoặc name hợp lệ.`);
      return;
    }
    if (item.kind !== 'expense' && item.kind !== 'income' && item.kind !== 'both') {
      errors.push(`categories[${idx}]: kind không hợp lệ (${String(item.kind)}).`);
      return;
    }
    if (categoryIds.has(item.id)) {
      errors.push(`Trùng ID danh mục: "${item.id}".`);
      return;
    }
    categoryIds.add(item.id);
    categories.push({
      id: item.id,
      name: item.name,
      color: isNonEmptyString(item.color) ? item.color : '#4B5563',
      kind: item.kind,
      isSystem: typeof item.isSystem === 'boolean' ? item.isSystem : undefined,
    });
  });

  const batchIds = new Set<string>();
  const importBatches: ImportBatch[] = [];
  rawBatches.forEach((item, idx) => {
    if (
      !isPlainObject(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.fileName) ||
      !isNonEmptyString(item.fileHash) ||
      !isNonEmptyString(item.accountId) ||
      !isNonEmptyString(item.importedAt)
    ) {
      errors.push(`importBatches[${idx}]: thiếu trường bắt buộc.`);
      return;
    }
    if (
      typeof item.totalRows !== 'number' ||
      typeof item.savedCount !== 'number' ||
      typeof item.errorCount !== 'number' ||
      typeof item.duplicateSkippedCount !== 'number'
    ) {
      errors.push(`importBatches[${idx}]: các bộ đếm dòng phải là số.`);
      return;
    }
    if (batchIds.has(item.id)) {
      errors.push(`Trùng ID lần nhập: "${item.id}".`);
      return;
    }
    if (!accountIds.has(item.accountId)) {
      errors.push(
        `importBatches[${idx}] ("${item.id}") tham chiếu tới tài khoản không tồn tại: "${item.accountId}".`,
      );
    }
    batchIds.add(item.id);
    importBatches.push({
      id: item.id,
      fileName: item.fileName,
      fileHash: item.fileHash,
      accountId: item.accountId,
      importedAt: item.importedAt,
      totalRows: item.totalRows,
      savedCount: item.savedCount,
      errorCount: item.errorCount,
      duplicateSkippedCount: item.duplicateSkippedCount,
      presetUsed: typeof item.presetUsed === 'string' ? item.presetUsed : undefined,
    });
  });

  const ruleIds = new Set<string>();
  const rules: ClassificationRule[] = [];
  rawRules.forEach((item, idx) => {
    if (
      !isPlainObject(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.pattern) ||
      !isNonEmptyString(item.categoryId)
    ) {
      errors.push(`rules[${idx}]: thiếu id, pattern hoặc categoryId.`);
      return;
    }
    if (
      item.matchType !== 'contains' &&
      item.matchType !== 'startsWith' &&
      item.matchType !== 'exact'
    ) {
      errors.push(`rules[${idx}]: matchType không hợp lệ.`);
      return;
    }
    if (typeof item.priority !== 'number' || !Number.isFinite(item.priority)) {
      errors.push(`rules[${idx}]: priority phải là số.`);
      return;
    }
    if (typeof item.enabled !== 'boolean') {
      errors.push(`rules[${idx}]: enabled phải là boolean.`);
      return;
    }
    if (ruleIds.has(item.id)) {
      errors.push(`Trùng ID quy tắc: "${item.id}".`);
      return;
    }
    if (!categoryIds.has(item.categoryId)) {
      errors.push(
        `rules[${idx}] ("${item.id}") tham chiếu tới danh mục không tồn tại: "${item.categoryId}".`,
      );
    }
    ruleIds.add(item.id);
    rules.push({
      id: item.id,
      name: isNonEmptyString(item.name) ? item.name : item.pattern,
      pattern: item.pattern,
      matchType: item.matchType,
      caseSensitive: typeof item.caseSensitive === 'boolean' ? item.caseSensitive : false,
      categoryId: item.categoryId,
      priority: item.priority,
      enabled: item.enabled,
      createdAt: isNonEmptyString(item.createdAt) ? item.createdAt : new Date().toISOString(),
    });
  });

  const txIds = new Set<string>();
  const transactions: Transaction[] = [];
  const validSources = new Set(['default', 'rule', 'manual', 'uncategorized']);
  rawTransactions.forEach((item, idx) => {
    if (
      !isPlainObject(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.accountId) ||
      !isNonEmptyString(item.date) ||
      !isNonEmptyString(item.description)
    ) {
      errors.push(`transactions[${idx}]: thiếu id, accountId, date hoặc description.`);
      return;
    }
    if (!isIsoDateString(item.date)) {
      errors.push(
        `transactions[${idx}] ("${item.id}"): ngày "${item.date}" không hợp lệ YYYY-MM-DD.`,
      );
      return;
    }
    if (
      typeof item.amount !== 'number' ||
      !Number.isSafeInteger(item.amount) ||
      item.amount === 0
    ) {
      errors.push(`transactions[${idx}] ("${item.id}"): số tiền phải là số nguyên an toàn khác 0.`);
      return;
    }
    if (item.categoryId !== null && !isNonEmptyString(item.categoryId)) {
      errors.push(`transactions[${idx}] ("${item.id}"): categoryId phải là chuỗi hoặc null.`);
      return;
    }
    if (txIds.has(item.id)) {
      errors.push(`Trùng ID giao dịch: "${item.id}".`);
      return;
    }
    if (!accountIds.has(item.accountId)) {
      errors.push(
        `transactions[${idx}] ("${item.id}") tham chiếu tới tài khoản thiếu: "${item.accountId}".`,
      );
    }
    if (item.categoryId !== null && !categoryIds.has(item.categoryId)) {
      errors.push(
        `transactions[${idx}] ("${item.id}") tham chiếu tới danh mục thiếu: "${item.categoryId}".`,
      );
    }
    if (item.importBatchId !== undefined) {
      if (!isNonEmptyString(item.importBatchId) || !batchIds.has(item.importBatchId)) {
        errors.push(
          `transactions[${idx}] ("${item.id}") tham chiếu tới lần nhập thiếu: "${String(item.importBatchId)}".`,
        );
      }
    }

    if (item.transferPeer !== undefined && !isNonEmptyString(item.transferPeer))
      errors.push('Mã ghép không hợp lệ.');
    txIds.add(item.id);
    const normDesc = isNonEmptyString(item.normalizedDescription)
      ? item.normalizedDescription
      : normalizeDescription(item.description);
    const source =
      typeof item.categorySource === 'string' && validSources.has(item.categorySource)
        ? (item.categorySource as Transaction['categorySource'])
        : item.categoryId
          ? 'default'
          : 'uncategorized';

    transactions.push({
      id: item.id,
      accountId: item.accountId,
      date: item.date,
      description: item.description,
      normalizedDescription: normDesc,
      amount: item.amount,
      transferPeer: item.transferPeer as string | undefined,
      categoryId: item.categoryId as string | null,
      categorySource: source,
      referenceCode: isNonEmptyString(item.referenceCode) ? item.referenceCode : undefined,
      importBatchId: isNonEmptyString(item.importBatchId) ? item.importBatchId : undefined,
      fingerprint: isNonEmptyString(item.fingerprint)
        ? item.fingerprint
        : buildTransactionFingerprint(item.accountId, item.date, item.amount, normDesc),
      createdAt: isNonEmptyString(item.createdAt) ? item.createdAt : new Date().toISOString(),
      updatedAt: isNonEmptyString(item.updatedAt) ? item.updatedAt : new Date().toISOString(),
    });
  });

  const byId = new Map(transactions.map((t) => [t.id, t]));
  for (const t of transactions) {
    if (!t.transferPeer) continue;
    const peer = byId.get(t.transferPeer);
    if (!peer || peer.transferPeer !== t.id || !canPair(t, peer))
      errors.push('Cặp chuyển nội bộ không hợp lệ.');
  }
  const plans: Plan[] = [];
  const planIds = new Set<string>();
  if (schemaVersion === 3 && !Array.isArray(data.plans)) errors.push('Thiếu bảng kế hoạch.');
  if (Array.isArray(data.plans)) {
    for (const p of data.plans) {
      if (!isPlainObject(p) || !validPlan(p, categoryIds) || planIds.has(p.id)) {
        errors.push('Kế hoạch bị trùng hoặc không hợp lệ.');
        continue;
      }
      plans.push(p);
      planIds.add(p.id);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, 20) };
  }

  return {
    ok: true,
    payload: {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: parsed.exportedAt as string,
      appName: 'so-chi-tieu-csv',
      data: {
        accounts,
        plans,
        categories,
        transactions,
        importBatches,
        rules,
      },
    },
    counts: {
      accounts: accounts.length,
      plans: plans.length,
      categories: categories.length,
      transactions: transactions.length,
      importBatches: importBatches.length,
      rules: rules.length,
    },
  };
}
