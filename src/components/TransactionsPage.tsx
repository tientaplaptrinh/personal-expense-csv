import { useEffect, useMemo, useState } from 'react';
import {
  CaretLeft,
  CaretRight,
  DownloadSimple,
  FunnelSimple,
  Receipt,
  Tag,
} from '@phosphor-icons/react';
import { formatIsoDateDisplay } from '../domain/date.ts';
import { exportTransactionsToCsv } from '../domain/export/csvExport.ts';
import { formatVnd } from '../domain/money.ts';
import { UNCATEGORIZED_LABEL } from '../domain/reports/analytics.ts';
import type {
  Account,
  Category,
  ClassificationRule,
  Transaction,
  TransactionFilter,
} from '../domain/types.ts';
import {
  bulkUpdateTransactionsCategory,
  updateTransactionCategory,
} from '../storage/repositories.ts';
import { EmptyState } from './EmptyState.tsx';
import { RulesPanel } from './RulesPanel.tsx';
import { TransactionFilterBar } from './TransactionFilterBar.tsx';

const PAGE_SIZE = 50;

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  return isMobile;
}

interface TransactionsPageProps {
  onEdit:(row:Transaction)=>void;
  filter: TransactionFilter;
  onChangeFilter: (next: TransactionFilter) => void;
  onResetFilter: () => void;
  availableMonths: string[];
  transactions: Transaction[];
  allTransactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  rules: ClassificationRule[];
  isDemoMode: boolean;
  onGoImport: () => void;
  onToggleDemo?: () => void;
}

export function TransactionsPage({
  onEdit,
  filter,
  onChangeFilter,
  onResetFilter,
  availableMonths,
  transactions,
  allTransactions,
  categories,
  accounts,
  rules,
  isDemoMode,
  onGoImport,
  onToggleDemo,
}: TransactionsPageProps) {
  function editButton(tx:Transaction) {
    return !isDemoMode && (!tx.importBatchId || tx.transferPeer) &&
      <button className="link block" onClick={()=>onEdit(tx)}>{tx.transferPeer?'Chuyển nội bộ · Chi tiết':'Sửa'}</button>;
  }
  const isMobile = useIsMobileViewport();
  const [subTab, setSubTab] = useState<'list' | 'rules'>('list');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  // CRITICAL: prune hidden selections whenever filtered transactions change so hidden rows cannot be bulk-edited
  useEffect(() => {
    const visibleIdSet = new Set(transactions.map((t) => t.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIdSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [transactions]);

  const totalPages = Math.max(1, Math.ceil(transactions.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const pagedTransactions = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return transactions.slice(start, start + PAGE_SIZE);
  }, [transactions, currentPage]);

  const allFilteredSelected =
    transactions.length > 0 && selectedIds.size === transactions.length;

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(transactions.map((t) => t.id)));
    }
  }

  async function handleInlineCategoryChange(txId: string, value: string) {
    if (isDemoMode) return;
    const catId = value === 'uncategorized' ? null : value;
    await updateTransactionCategory(txId, catId);
    setFeedbackMsg('Đã cập nhật danh mục giao dịch (được đánh dấu chỉnh tay).');
  }

  async function handleBulkApply() {
    if (isDemoMode || selectedIds.size === 0 || !bulkCategoryId) return;
    const catId = bulkCategoryId === 'uncategorized' ? null : bulkCategoryId;
    const count = await bulkUpdateTransactionsCategory(Array.from(selectedIds), catId);
    setSelectedIds(new Set());
    setFeedbackMsg(`Đã cập nhật danh mục cho ${count} giao dịch đã chọn.`);
  }

  function handleExportCsv() {
    const csvContent = exportTransactionsToCsv(transactions, accounts, categories);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-chi-tieu-xuat-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="transactions-heading" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="transactions-heading" className="text-2xl font-semibold tracking-tight text-[#1A1D1F]">
            Giao dịch & Phân loại
          </h1>
          <p className="mt-1 text-sm text-[#5C6166]">
            {transactions.length} / {allTransactions.length} giao dịch khớp bộ lọc · Thu dương, chi âm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E4E2DC] bg-white p-1">
            <button
              type="button"
              onClick={() => setSubTab('list')}
              aria-pressed={subTab === 'list'}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium ${
                subTab === 'list'
                  ? 'bg-[#17191C] text-white'
                  : 'text-[#5C6166] hover:text-[#1A1D1F]'
              }`}
            >
              Danh sách ({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('rules')}
              aria-pressed={subTab === 'rules'}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium ${
                subTab === 'rules'
                  ? 'bg-[#17191C] text-white'
                  : 'text-[#5C6166] hover:text-[#1A1D1F]'
              }`}
            >
              <Tag size={14} />
              Quy tắc ({rules.length})
            </button>
          </div>

          {subTab === 'list' && transactions.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="export-csv-button"
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1D1F] hover:bg-[#F7F6F3]"
            >
              <DownloadSimple size={15} />
              Xuất CSV ({transactions.length})
            </button>
          )}
        </div>
      </div>

      {subTab === 'rules' ? (
        <RulesPanel
          rules={rules}
          categories={categories}
          transactions={allTransactions}
          isDemoMode={isDemoMode}
        />
      ) : (
        <>
          {allTransactions.length > 0 && (
            <TransactionFilterBar
              filter={filter}
              onChange={onChangeFilter}
              onReset={onResetFilter}
              availableMonths={availableMonths}
              accounts={accounts}
              categories={categories}
              showSort
              monthSelectId="tx-month-select"
            />
          )}

          {feedbackMsg && (
            <div
              role="status"
              className="flex items-center justify-between rounded-lg border border-[#B8D9C5] bg-[#EAF3EE] px-3.5 py-2.5 text-xs font-medium text-[#265C41]"
            >
              <span>{feedbackMsg}</span>
              <button
                type="button"
                onClick={() => setFeedbackMsg('')}
                className="cursor-pointer underline"
              >
                Ẩn
              </button>
            </div>
          )}

          {/* Bulk selection bar */}
          {!isDemoMode && selectedIds.size > 0 && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#17191C] bg-white px-4 py-3"
              data-testid="bulk-action-bar"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1D1F]">
                <FunnelSimple size={16} />
                <span>Đã chọn {selectedIds.size} giao dịch</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="bulk-category-select" className="sr-only">
                  Chọn danh mục áp dụng hàng loạt
                </label>
                <select
                  id="bulk-category-select"
                  value={bulkCategoryId}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  className="min-h-[36px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1 text-xs font-medium"
                >
                  <option value="">-- Chọn danh mục hàng loạt --</option>
                  <option value="uncategorized">{UNCATEGORIZED_LABEL}</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkCategoryId}
                  onClick={() => void handleBulkApply()}
                  data-testid="bulk-apply-btn"
                  className="min-h-[36px] cursor-pointer rounded-lg bg-[#17191C] px-3 py-1 text-xs font-medium text-white hover:bg-[#2C3035] disabled:opacity-50"
                >
                  Áp dụng ({selectedIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="min-h-[36px] cursor-pointer rounded-lg border border-[#D6D3CB] bg-white px-3 py-1 text-xs font-medium text-[#5C6166] hover:bg-[#F7F6F3]"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
          )}

          {transactions.length === 0 ? (
            <EmptyState
              icon={<Receipt size={24} />}
              title={
                allTransactions.length === 0
                  ? 'Không có giao dịch nào'
                  : 'Không tìm thấy giao dịch khớp bộ lọc'
              }
              description={
                allTransactions.length === 0
                  ? 'Chưa có giao dịch nào được lưu trong chế độ hiện tại.'
                  : 'Hãy thay đổi từ khóa, khoảng ngày hoặc xóa bộ lọc để xem toàn bộ giao dịch.'
              }
              actionLabel={allTransactions.length === 0 ? 'Nhập file CSV' : 'Xóa bộ lọc'}
              onAction={allTransactions.length === 0 ? onGoImport : onResetFilter}
              secondaryLabel={
                allTransactions.length === 0 && !isDemoMode && onToggleDemo
                  ? 'Xem dữ liệu mẫu (Demo)'
                  : undefined
              }
              onSecondaryAction={
                allTransactions.length === 0 && !isDemoMode ? onToggleDemo : undefined
              }
            />
          ) : (
            <>
              {!isMobile ? (
                <div className="overflow-hidden rounded-xl border border-[#E4E2DC] bg-white">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E4E2DC] bg-[#F7F6F3] text-xs font-semibold uppercase tracking-wider text-[#5C6166]">
                        {!isDemoMode && (
                          <th scope="col" className="w-10 px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label="Chọn tất cả giao dịch đang lọc"
                              checked={allFilteredSelected}
                              onChange={toggleAllFiltered}
                            />
                          </th>
                        )}
                        <th scope="col" className="w-28 px-4 py-3">Ngày</th>
                        <th scope="col" className="px-4 py-3">Mô tả</th>
                        <th scope="col" className="w-48 px-4 py-3">Danh mục</th>
                        <th scope="col" className="w-44 px-4 py-3">Tài khoản</th>
                        <th scope="col" className="w-40 px-4 py-3 text-right">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6]">
                      {pagedTransactions.map((tx) => {
                        const cat = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
                        const acc = accountById.get(tx.accountId);
                        const isIncome = tx.amount > 0;
                        const checked = selectedIds.has(tx.id);
                        return (
                          <tr
                            key={tx.id}
                            className={checked ? 'bg-[#F7F6F3]' : 'hover:bg-[#FAF9F6]'}
                          >
                            {!isDemoMode && (
                              <td className="px-3 py-3 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`Chọn giao dịch ${tx.description}`}
                                  checked={checked}
                                  onChange={() => toggleOne(tx.id)}
                                />
                              </td>
                            )}
                            <td className="font-mono-num whitespace-nowrap px-4 py-3 text-[#5C6166]">
                              {formatIsoDateDisplay(tx.date)}
                            </td>
                            <td className="px-4 py-3 font-medium text-[#1A1D1F] whitespace-pre-line [overflow-wrap:anywhere]">
                              <div>{tx.description}</div>{editButton(tx)}
                              {tx.referenceCode && (
                                <div className="font-mono-num mt-0.5 text-xs font-normal text-[#787D82]">
                                  Mã GD: {tx.referenceCode}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {isDemoMode ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E2DC] bg-[#F7F6F3] px-2.5 py-0.5 text-xs font-medium text-[#1A1D1F]">
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: cat?.color ?? '#9CA3AF' }}
                                    aria-hidden="true"
                                  />
                                  {cat?.name ?? UNCATEGORIZED_LABEL}
                                </span>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: cat?.color ?? '#9CA3AF' }}
                                    aria-hidden="true"
                                  />
                                  <select
                                    aria-label={`Danh mục cho ${tx.description}`}
                                    value={tx.categoryId ?? 'uncategorized'}
                                    onChange={(e) =>
                                      void handleInlineCategoryChange(tx.id, e.target.value)
                                    }
                                    className="min-h-[34px] w-full rounded-lg border border-[#D6D3CB] bg-white px-2 py-1 text-xs font-medium text-[#1A1D1F]"
                                  >
                                    <option value="uncategorized">{UNCATEGORIZED_LABEL}</option>
                                    {categories.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[#5C6166]">
                              {acc?.name ?? tx.accountId}
                            </td>
                            <td
                              className={`font-mono-num whitespace-nowrap px-4 py-3 text-right font-semibold ${
                                isIncome ? 'text-[#265C41]' : 'text-[#9A332E]'
                              }`}
                            >
                              {formatVnd(tx.amount, { showPlusSign: true })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="space-y-3" aria-label="Danh sách giao dịch trên di động">
                  {pagedTransactions.map((tx) => {
                    const cat = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
                    const acc = accountById.get(tx.accountId);
                    const isIncome = tx.amount > 0;
                    return (
                      <li
                        key={tx.id}
                        className="min-w-0 space-y-2 rounded-xl border border-[#E4E2DC] bg-white p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            {!isDemoMode && (
                              <input
                                type="checkbox"
                                aria-label={`Chọn giao dịch ${tx.description}`}
                                checked={selectedIds.has(tx.id)}
                                onChange={() => toggleOne(tx.id)}
                              />
                            )}
                            <span className="font-mono-num text-xs text-[#5C6166]">
                              {formatIsoDateDisplay(tx.date)}
                            </span>
                          </div>
                          <span
                            className={`font-mono-num text-sm font-semibold ${
                              isIncome ? 'text-[#265C41]' : 'text-[#9A332E]'
                            }`}
                          >
                            {formatVnd(tx.amount, { showPlusSign: true })}
                          </span>
                        </div>
                        <p className="whitespace-pre-line [overflow-wrap:anywhere] text-sm font-medium text-[#1A1D1F]">
                          {tx.description}
                        </p>{editButton(tx)}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#5C6166]">
                          {isDemoMode ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E2DC] bg-[#F7F6F3] px-2.5 py-0.5 font-medium text-[#1A1D1F]">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: cat?.color ?? '#9CA3AF' }}
                                aria-hidden="true"
                              />
                              {cat?.name ?? UNCATEGORIZED_LABEL}
                            </span>
                          ) : (
                            <select
                              aria-label={`Danh mục cho ${tx.description}`}
                              value={tx.categoryId ?? 'uncategorized'}
                              onChange={(e) =>
                                void handleInlineCategoryChange(tx.id, e.target.value)
                              }
                              className="min-h-[34px] rounded-lg border border-[#D6D3CB] bg-white px-2 py-1 text-xs font-medium text-[#1A1D1F]"
                            >
                              <option value="uncategorized">{UNCATEGORIZED_LABEL}</option>
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          )}
                          <span className="truncate">{acc?.name ?? tx.accountId}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between rounded-xl border border-[#E4E2DC] bg-white px-4 py-2.5 text-xs text-[#5C6166]">
                  <span>
                    Trang <strong>{currentPage}</strong> / {totalPages} ({transactions.length} giao dịch)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D6D3CB] px-2.5 py-1 font-medium text-[#1A1D1F] disabled:opacity-40"
                    >
                      <CaretLeft size={14} /> Trước
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D6D3CB] px-2.5 py-1 font-medium text-[#1A1D1F] disabled:opacity-40"
                    >
                      Sau <CaretRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
