import { Receipt, UploadSimple } from '@phosphor-icons/react';
import { formatIsoDateDisplay, formatMonthLabel } from '../domain/date.ts';
import { formatVnd } from '../domain/money.ts';
import type { Account, Category, Transaction } from '../domain/types.ts';
import { EmptyState } from './EmptyState.tsx';

interface TransactionsPageProps {
  selectedMonth: string;
  availableMonths: string[];
  onSelectMonth: (month: string) => void;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  isDemoMode: boolean;
  onGoImport: () => void;
  onToggleDemo?: () => void;
}

export function TransactionsPage({
  selectedMonth,
  availableMonths,
  onSelectMonth,
  transactions,
  categories,
  accounts,
  isDemoMode,
  onGoImport,
  onToggleDemo,
}: TransactionsPageProps) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  return (
    <section aria-labelledby="transactions-heading" className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="transactions-heading" className="text-2xl font-semibold tracking-tight text-[#1A1D1F]">
            Danh sách giao dịch
          </h1>
          <p className="mt-1 text-sm text-[#5C6166]">
            {transactions.length} giao dịch ({formatMonthLabel(selectedMonth)}) · Thu dương, chi âm.
          </p>
        </div>

        <div className="flex flex-col gap-1.5 sm:min-w-[220px]">
          <label htmlFor="tx-month-select" className="text-xs font-medium text-[#5C6166]">
            Lọc theo tháng
          </label>
          <select
            id="tx-month-select"
            value={selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-sm font-medium text-[#1A1D1F]"
          >
            {availableMonths.length === 0 ? (
              <option value="all">Chưa có dữ liệu</option>
            ) : (
              <>
                {availableMonths.map((month) => (
                  <option key={month} value={month}>
                    {formatMonthLabel(month)}
                  </option>
                ))}
                <option value="all">Tất cả ({availableMonths.length} tháng)</option>
              </>
            )}
          </select>
        </div>
      </div>

      {transactions.length === 0 ? (
        <EmptyState
          icon={<Receipt size={24} />}
          title="Không có giao dịch nào"
          description="Chưa có giao dịch phù hợp trong chế độ hoặc tháng đang chọn."
          actionLabel="Nhập file CSV"
          onAction={onGoImport}
          secondaryLabel={!isDemoMode && onToggleDemo ? 'Xem dữ liệu mẫu (Demo)' : undefined}
          onSecondaryAction={!isDemoMode ? onToggleDemo : undefined}
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-xl border border-[#E4E2DC] bg-white md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E2DC] bg-[#F7F6F3] text-xs font-semibold uppercase tracking-wider text-[#5C6166]">
                  <th scope="col" className="px-4 py-3 w-32">Ngày</th>
                  <th scope="col" className="px-4 py-3">Mô tả</th>
                  <th scope="col" className="px-4 py-3 w-40">Danh mục</th>
                  <th scope="col" className="px-4 py-3 w-48">Tài khoản</th>
                  <th scope="col" className="px-4 py-3 w-44 text-right">Số tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {transactions.map((tx) => {
                  const cat = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
                  const acc = accountById.get(tx.accountId);
                  const isIncome = tx.amount > 0;
                  return (
                    <tr key={tx.id} className="hover:bg-[#FAF9F6]">
                      <td className="font-mono-num whitespace-nowrap px-4 py-3 text-[#5C6166]">
                        {formatIsoDateDisplay(tx.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#1A1D1F] break-words">
                        {tx.description}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E2DC] bg-[#F7F6F3] px-2.5 py-0.5 text-xs font-medium text-[#1A1D1F]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: cat?.color ?? '#9CA3AF' }}
                            aria-hidden="true"
                          />
                          {cat?.name ?? 'Chưa phân loại'}
                        </span>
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

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden" aria-label="Danh sách giao dịch trên di động">
            {transactions.map((tx) => {
              const cat = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
              const acc = accountById.get(tx.accountId);
              const isIncome = tx.amount > 0;
              return (
                <li
                  key={tx.id}
                  className="rounded-xl border border-[#E4E2DC] bg-white p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-mono-num text-xs text-[#5C6166]">
                      {formatIsoDateDisplay(tx.date)}
                    </span>
                    <span
                      className={`font-mono-num text-sm font-semibold ${
                        isIncome ? 'text-[#265C41]' : 'text-[#9A332E]'
                      }`}
                    >
                      {formatVnd(tx.amount, { showPlusSign: true })}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#1A1D1F] break-words">
                    {tx.description}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#5C6166]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E2DC] bg-[#F7F6F3] px-2.5 py-0.5 font-medium text-[#1A1D1F]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: cat?.color ?? '#9CA3AF' }}
                        aria-hidden="true"
                      />
                      {cat?.name ?? 'Chưa phân loại'}
                    </span>
                    <span className="truncate">{acc?.name ?? tx.accountId}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {!hasEmptyActionHint(transactions.length) && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onGoImport}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D6D3CB] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1D1F] hover:bg-[#F7F6F3] cursor-pointer"
          >
            <UploadSimple size={15} />
            Nhập thêm giao dịch từ CSV
          </button>
        </div>
      )}
    </section>
  );
}

function hasEmptyActionHint(count: number): boolean {
  return count === 0;
}
