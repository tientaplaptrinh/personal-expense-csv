import { buildTransactionFingerprint, normalizeDescription } from '../domain/dedup/fingerprint.ts';
import { isIsoDateString } from '../domain/date.ts';
import { canPair, validPlan } from '../domain/ledger.ts';
import type { Plan, Transaction } from '../domain/types.ts';
import { db } from './db.ts';

type Entry = Pick<Transaction, 'accountId' | 'amount' | 'categoryId' | 'date' | 'description'> & {
  to?: string;
  original?: Transaction;
};

export async function saveEntry(input: Entry, database = db) {
  return database.transaction(
    'rw',
    [database.accounts, database.transactions, database.categories],
    async () => {
      const { accountId, date, amount, categoryId, to, original } = input;
      const description = input.description.trim();
      if (!description || !isIsoDateString(date) || !Number.isSafeInteger(amount) || amount === 0) {
        throw Error('Kiểm tra lại ngày, số tiền và nội dung.');
      }
      if (
        !(await database.accounts.get(accountId)) ||
        (to && (to === accountId || amount > 0 || !(await database.accounts.get(to))))
      ) {
        throw Error('Hãy chọn các ví hợp lệ và khác nhau.');
      }
      if (categoryId && !(await database.categories.get(categoryId)))
        throw Error('Không tìm thấy danh mục.');
      if (original) {
        const row = await database.transactions.get(original.id);
        if (
          !row ||
          row.importBatchId ||
          row.transferPeer ||
          row.updatedAt !== original.updatedAt ||
          to
        ) {
          throw Error('Giao dịch đã thay đổi. Hãy mở lại để chỉnh sửa.');
        }
      }
      const normalizedDescription = normalizeDescription(description);
      const now = new Date().toISOString();
      const first = original?.id ?? crypto.randomUUID();
      const second = to ? crypto.randomUUID() : undefined;
      const entry = (id: string, account: string, value: number, peer?: string): Transaction => ({
        ...original,
        id,
        accountId: account,
        amount: value,
        date,
        description,
        normalizedDescription,
        categoryId: peer ? null : categoryId,
        categorySource: 'manual',
        transferPeer: peer,
        fingerprint: buildTransactionFingerprint(account, date, value, normalizedDescription),
        createdAt: original?.createdAt ?? now,
        updatedAt: now,
      });
      await database.transactions.put(entry(first, accountId, amount, second));
      if (to && second) await database.transactions.add(entry(second, to, -amount, first));
    },
  );
}

export function setPair(a: Transaction, b: Transaction, link: boolean, database = db) {
  return database.transaction('rw', database.transactions, async () => {
    const [x, y] = await database.transactions.bulkGet([a.id, b.id]);
    if (
      !x ||
      !y ||
      !canPair(x, y) ||
      x.updatedAt !== a.updatedAt ||
      y.updatedAt !== b.updatedAt ||
      (link ? x.transferPeer || y.transferPeer : x.transferPeer !== y.id || y.transferPeer !== x.id)
    ) {
      throw Error('Cặp giao dịch không còn hợp lệ.');
    }
    const updatedAt = new Date().toISOString();
    await database.transactions.update(x.id, { transferPeer: link ? y.id : undefined, updatedAt });
    await database.transactions.update(y.id, { transferPeer: link ? x.id : undefined, updatedAt });
  });
}

export function deleteManual(row: Transaction, database = db) {
  return database.transaction('rw', database.transactions, async () => {
    const current = await database.transactions.get(row.id);
    if (!current || current.importBatchId || current.updatedAt !== row.updatedAt)
      throw Error('Không thể xóa giao dịch này.');
    const removed = [current];
    if (current.transferPeer) {
      const peer = await database.transactions.get(current.transferPeer);
      if (!peer || peer.importBatchId || peer.transferPeer !== row.id)
        throw Error('Hãy bỏ ghép trước khi xóa.');
      removed.push(peer);
    }
    await database.transactions.bulkDelete(removed.map((t) => t.id));
    return removed;
  });
}

export function undoDelete(rows: Transaction[], database = db) {
  return database.transaction(
    'rw',
    [database.accounts, database.transactions, database.categories],
    async () => {
      for (const t of rows) {
        if (
          !(await database.accounts.get(t.accountId)) ||
          (t.categoryId && !(await database.categories.get(t.categoryId)))
        ) {
          throw Error('Ví hoặc danh mục không còn tồn tại.');
        }
      }
      await database.transactions.bulkAdd(rows);
    },
  );
}

export async function savePlan(plan: Plan, database = db) {
  return database.transaction('rw', [database.plans, database.categories], async () => {
    if (!validPlan(plan, new Set(await database.categories.toCollection().primaryKeys()))) {
      throw Error('Kiểm tra ngày, số tiền và tiến độ. Số đã hoàn thành không được vượt tổng số.');
    }
    return database.plans.put(plan);
  });
}

export async function copyBudgets(from: string, month: string, database = db) {
  return database.transaction('rw', database.plans, async () => {
    let count = 0;
    for (const p of await database.plans.where('kind').equals('budget').toArray()) {
      if (p.kind !== 'budget' || p.month !== from) continue;
      const id = month + ':' + p.categoryId;
      if (!(await database.plans.get(id))) {
        await database.plans.add({ ...p, id, month });
        count++;
      }
    }
    return count;
  });
}
