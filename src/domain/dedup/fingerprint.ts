import type { NormalizedCsvRow } from '../csv/parser.ts';
import type { Transaction } from '../types.ts';

export function normalizeDescription(description: string): string {
  return description.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildTransactionFingerprint(
  accountId: string,
  date: string,
  amount: number,
  normalizedDescription: string
): string {
  return `${accountId}|${date}|${amount}|${normalizedDescription}`;
}

/**
 * Computes a deterministic SHA-256 hex digest of file content (using Web Crypto when available,
 * with a synchronous 64-bit FNV-1a fallback if subtle crypto is unavailable in insecure contexts).
 */
export async function computeFileHash(content: string): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(content);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  let h1 = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < content.length; i++) {
    h1 ^= BigInt(content.charCodeAt(i));
    h1 = (h1 * prime) & mask;
  }
  return `fnv64-${h1.toString(16).padStart(16, '0')}`;
}

export type DuplicateResolutionAction = 'skip' | 'keep';

export interface ReferenceConflictItem {
  candidateKey: string;
  incoming: NormalizedCsvRow;
  existing: Transaction;
  reason: string;
  action: DuplicateResolutionAction;
}

export interface SuspectedDuplicateItem {
  candidateKey: string;
  incoming: NormalizedCsvRow;
  matchKind: 'db_match' | 'intra_file_match';
  existing?: Transaction;
  matchedRowNumber?: number;
  action: DuplicateResolutionAction;
}

export interface DeduplicationPlan {
  exactFileDuplicateBatchId?: string;
  readyRows: Array<{ candidateKey: string; row: NormalizedCsvRow }>;
  autoSkippedRefDuplicates: Array<{ incoming: NormalizedCsvRow; existing: Transaction }>;
  referenceConflicts: ReferenceConflictItem[];
  suspectedDuplicates: SuspectedDuplicateItem[];
}

export function makeCandidateKey(row: NormalizedCsvRow): string {
  return `row-${row.rowNumber}`;
}

export function analyzeDuplicates(params: {
  accountId: string;
  validRows: readonly NormalizedCsvRow[];
  existingTransactions: readonly Transaction[];
  exactFileBatchId?: string;
}): DeduplicationPlan {
  const { accountId, validRows, existingTransactions, exactFileBatchId } = params;

  if (exactFileBatchId) {
    return {
      exactFileDuplicateBatchId: exactFileBatchId,
      readyRows: [],
      autoSkippedRefDuplicates: [],
      referenceConflicts: [],
      suspectedDuplicates: [],
    };
  }

  const manualRows = new Map<string, Transaction>();
  const existingByRef = new Map<string, Transaction>();
  const existingByFingerprint = new Map<string, Transaction>();

  for (const tx of existingTransactions) {
    if (tx.accountId !== accountId) continue;
    if (!tx.importBatchId && !tx.referenceCode) manualRows.set(tx.date + ":" + tx.amount, tx);
    if (tx.referenceCode) {
      existingByRef.set(tx.referenceCode.trim(), tx);
    }
    if (!existingByFingerprint.has(tx.fingerprint)) {
      existingByFingerprint.set(tx.fingerprint, tx);
    }
  }

  const seenRefsInFile = new Map<string, NormalizedCsvRow>();
  const seenFingerprintsInFile = new Map<string, NormalizedCsvRow>();

  const readyRows: Array<{ candidateKey: string; row: NormalizedCsvRow }> = [];
  const autoSkippedRefDuplicates: Array<{ incoming: NormalizedCsvRow; existing: Transaction }> = [];
  const referenceConflicts: ReferenceConflictItem[] = [];
  const suspectedDuplicates: SuspectedDuplicateItem[] = [];

  for (const row of validRows) {
    const candidateKey = makeCandidateKey(row);
    const normDesc = normalizeDescription(row.description);
    const fp = buildTransactionFingerprint(accountId, row.date, row.amount, normDesc);
    const ref = row.referenceCode?.trim();

    if (ref) {
      const existing = existingByRef.get(ref);
      if (existing) {
        const sameContent =
          existing.amount === row.amount &&
          existing.normalizedDescription === normDesc &&
          existing.date === row.date;

        if (sameContent) {
          autoSkippedRefDuplicates.push({ incoming: row, existing });
        } else {
          referenceConflicts.push({
            candidateKey,
            incoming: row,
            existing,
            reason: buildConflictReason(existing, row, normDesc),
            action: 'skip',
          });
        }
        continue;
      }

      const inFileDup = seenRefsInFile.get(ref);
      if (inFileDup) {
        const sameContent =
          inFileDup.amount === row.amount &&
          normalizeDescription(inFileDup.description) === normDesc &&
          inFileDup.date === row.date;
        const syntheticExisting: Transaction = {
          id: `file-row-${inFileDup.rowNumber}`,
          accountId,
          date: inFileDup.date,
          description: inFileDup.description,
          normalizedDescription: normalizeDescription(inFileDup.description),
          amount: inFileDup.amount,
          categoryId: null,
          categorySource: 'uncategorized',
          referenceCode: ref,
          fingerprint: buildTransactionFingerprint(
            accountId,
            inFileDup.date,
            inFileDup.amount,
            normalizeDescription(inFileDup.description)
          ),
          createdAt: '',
          updatedAt: '',
        };
        if (sameContent) {
          autoSkippedRefDuplicates.push({ incoming: row, existing: syntheticExisting });
        } else {
          referenceConflicts.push({
            candidateKey,
            incoming: row,
            existing: syntheticExisting,
            reason: `Trùng mã giao dịch "${ref}" ngay trong tệp (dòng #${inFileDup.rowNumber}) nhưng khác nội dung/số tiền/ngày`,
            action: 'skip',
          });
        }
        continue;
      }

      seenRefsInFile.set(ref, row);
      const manual = manualRows.get(row.date + ":" + row.amount);
      if (manual) {
        suspectedDuplicates.push({ candidateKey, incoming: row, matchKind: 'db_match', existing: manual, action: 'keep' });
        continue;
      }
      readyRows.push({ candidateKey, row });
      continue;
    }

    // No referenceCode: check fingerprint against DB first, then intra-file
    const dbMatch = existingByFingerprint.get(fp) ?? manualRows.get(row.date + ":" + row.amount);
    if (dbMatch) {
      suspectedDuplicates.push({
        candidateKey,
        incoming: row,
        matchKind: 'db_match',
        existing: dbMatch,
        action: dbMatch.fingerprint === fp ? 'skip' : 'keep',
      });
      continue;
    }

    const fileMatch = seenFingerprintsInFile.get(fp);
    if (fileMatch) {
      // Keep legitimate identical transactions by default while letting user inspect & skip if unintended
      suspectedDuplicates.push({
        candidateKey,
        incoming: row,
        matchKind: 'intra_file_match',
        matchedRowNumber: fileMatch.rowNumber,
        action: 'keep',
      });
      continue;
    }

    seenFingerprintsInFile.set(fp, row);
    readyRows.push({ candidateKey, row });
  }

  return {
    readyRows,
    autoSkippedRefDuplicates,
    referenceConflicts,
    suspectedDuplicates,
  };
}

function buildConflictReason(
  existing: Transaction,
  incoming: NormalizedCsvRow,
  incomingNormDesc: string
): string {
  const diffs: string[] = [];
  if (existing.amount !== incoming.amount) diffs.push('số tiền');
  if (existing.normalizedDescription !== incomingNormDesc) diffs.push('nội dung');
  if (existing.date !== incoming.date) diffs.push('ngày');
  return `Trùng mã giao dịch "${incoming.referenceCode}" nhưng khác ${diffs.join(', ')}`;
}
