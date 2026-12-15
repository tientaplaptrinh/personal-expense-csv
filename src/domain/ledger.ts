import { formatCalendarDate, isIsoDateString } from './date.ts';
import type { Account, Plan, Transaction } from './types.ts';

export function today(date = new Date()) {
  return formatCalendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function shiftMonth(month: string, offset: number, day = 1) {
  const [y, m] = month.split('-').map(Number);
  const end = new Date(Date.UTC(y, m + offset, 0));
  return end.toISOString().slice(0, 8) + String(Math.min(day, end.getUTCDate())).padStart(2, '0');
}

export function parseMoney(raw: string, signed = false) {
  const input = raw.trim().toLowerCase();
  const match = /^(-?)(\d+)(?:[.,](\d+))?(k|tr)$/.exec(input);
  let value: number;
  if (match) {
    const digits = match[4] === 'k' ? 3 : 6;
    if ((match[3]?.length ?? 0) > digits) throw Error('Số tiền phải là số nguyên đồng.');
    value = Number(match[1] + match[2] + (match[3] ?? '').padEnd(digits, '0'));
  } else {
    value = /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(input) ? Number(input.replaceAll('.', '')) : NaN;
  }
  if (!Number.isSafeInteger(value) || (!signed && value <= 0)) {
    throw Error('Nhập số tiền hợp lệ, ví dụ 25000, 25k hoặc 1,5tr.');
  }
  return value;
}

export function balances(accounts: Account[], rows: Transaction[]) {
  const totals = new Map(accounts.map((a) => [a.id, BigInt(a.openingBalance ?? 0)]));
  for (const row of rows)
    totals.set(row.accountId, (totals.get(row.accountId) ?? 0n) + BigInt(row.amount));
  return totals;
}

export function canPair(a: Transaction, b: Transaction) {
  return (
    a.accountId !== b.accountId &&
    a.amount === -b.amount &&
    Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 86400000
  );
}

// Only suggest unique pairs. Never automatically reclassify a bank entry.
export function suggestions(rows: Transaction[]) {
  const byKey = new Map<string, Transaction[]>();
  for (const t of rows) {
    if (t.transferPeer) continue;
    const key = t.date + ':' + t.amount;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(t);
  }
  function counterpart(t: Transaction) {
    let result: Transaction | undefined;
    for (const offset of [0, -1, 1]) {
      const day = new Date(Date.parse(t.date) + offset * 86400000).toISOString().slice(0, 10);
      const bucket = byKey.get(day + ':' + -t.amount);
      if (!bucket?.length) continue;
      if (bucket.length !== 1 || result) return;
      if (bucket[0].accountId !== t.accountId) result = bucket[0];
    }
    return result;
  }
  const pairs: [Transaction, Transaction][] = [];
  for (const a of rows) {
    if (a.transferPeer || a.amount > 0) continue;
    const b = counterpart(a);
    if (b && counterpart(b)?.id === a.id) pairs.push([a, b]);
  }
  return pairs;
}

export function validPlan(p: Partial<Plan>, categories: Set<string>): p is Plan {
  if (
    typeof p.id !== 'string' ||
    !p.id.trim() ||
    !Number.isSafeInteger(p.amount) ||
    !(p.amount! > 0)
  )
    return false;
  if (p.kind === 'budget') {
    return (
      typeof p.month === 'string' &&
      isIsoDateString(p.month + '-01') &&
      !!p.categoryId &&
      categories.has(p.categoryId) &&
      p.id === p.month + ':' + p.categoryId
    );
  }
  if (
    !('name' in p) ||
    typeof p.name !== 'string' ||
    !p.name.trim() ||
    typeof p.due !== 'string' ||
    !isIsoDateString(p.due)
  )
    return false;
  if (p.kind === 'salary' || p.kind === 'bill')
    return Number.isInteger(p.day) && p.day! > 0 && p.day! <= 31;
  return (
    (p.kind === 'goal' || p.kind === 'borrow' || p.kind === 'lend') &&
    Number.isSafeInteger(p.paid) &&
    p.paid! >= 0 &&
    p.paid! <= p.amount!
  );
}

export function budgetStatus(month: string, amount: number, spent: number, date = today()) {
  const current = date.slice(0, 7);
  const days = Number(shiftMonth(month, 0, 31).slice(-2));
  const elapsed = month < current ? days : month > current ? 0 : Number(date.slice(-2));
  const remaining = amount - spent;
  const daily =
    month < current ? null : Math.floor(Math.max(0, remaining) / (days - Math.max(0, elapsed - 1)));
  const projected = month === current ? Math.round((spent * days) / elapsed) : null;
  const ratio = spent / amount;
  const label =
    ratio > 1
      ? 'Vượt hạn mức'
      : ratio === 1
        ? 'Đã hết'
        : ratio >= 0.9
          ? 'Sắp hết'
          : ratio >= 0.8
            ? 'Cần chú ý'
            : 'Trong hạn mức';
  return { daily, remaining, projected, ratio, label };
}

// One occurrence per month, same account, direction, description and amount.
// Keep only the last three recorded months and require a stable billing day.
export function recurringCandidates(rows: Transaction[]) {
  const groups = new Map<string, Map<string, Transaction | null>>();
  for (const t of rows) {
    if (t.transferPeer) continue;
    const key = JSON.stringify([t.accountId, t.normalizedDescription, t.amount]);
    if (!groups.has(key)) groups.set(key, new Map());
    const group = groups.get(key)!;
    const month = t.date.slice(0, 7);
    group.set(month, group.has(month) ? null : t);
  }
  const found: Transaction[] = [];
  for (const group of groups.values()) {
    if (group.size < 3) continue;
    const month = [...group.keys()].sort().at(-1)!;
    const latest = group.get(month);
    if (!latest) continue;
    const day = Number(latest.date.slice(-2));
    if (
      [1, 2].every((offset) => {
        const previous = group.get(shiftMonth(month, -offset).slice(0, 7));
        return previous && Math.abs(Number(previous.date.slice(-2)) - day) <= 3;
      })
    )
      found.push(latest);
  }
  return found.sort((a, b) => b.date.localeCompare(a.date));
}
