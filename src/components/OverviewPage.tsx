import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartBar,
  Scales,
  Tray,
  UploadSimple,
} from '@phosphor-icons/react';
import { formatIsoDateDisplay, formatMonthLabel } from '../domain/date.ts';
import { formatVnd } from '../domain/money.ts';
import type { Account, Category, FinancialSummary, Transaction } from '../domain/types.ts';
import { EmptyState } from './EmptyState.tsx';

interface OverviewPageProps {
  selectedMonth: string;
  availableMonths: string[];
  onSelectMonth: (month: string) => void;
  summary: FinancialSummary;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  isDemoMode: boolean;
  onGoImport: () => void;
  onGoTransactions: () => void;
  onToggleDemo?: () => void;
}

export function OverviewPage({
  selectedMonth,
  availableMonths,
  onSelectMonth,
  summary,
  transactions,
  categories,
  accounts,
  isDemoMode,
  onGoImport,
  onGoTransactions,
  onToggleDemo,
}: OverviewPageProps) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const hasTransactions = transactions.length > 0;
  const maxCategoryAmount = summary.categories.length > 0 ? summary.categories[0].amount : 0;

  return (
    <section aria-labelledby="overview-heading" className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="overview-heading" className="text-2xl font-semibold tracking-tight text-[#1A1D1F]">
            Tổng quan thu chi
          </h1>
          <p className="mt-1 text-sm text-[#5C6166]">
            {isDemoMode
              ? 'Đang xem 30 giao dịch mẫu trải đều trong 3 tháng (bao gồm hoàn tiền dưới dạng thu).'
              : 'Tổng hợp dòng tiền từ dữ liệu lưu cục bộ trên trình duyệt của bạn.'}
          </p>
        </div>

        <div className="flex flex-col gap-1.5 sm:min-w-[220px]">
          <label htmlFor="overview-month-select" className="text-xs font-medium text-[#5C6166]">
            Kỳ báo cáo
          </label>
          <select
            id="overview-month-select"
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

      {!hasTransactions ? (
        <EmptyState
          icon={<Tray size={24} />}
          title="Chưa có giao dịch nào để thống kê"
          description="Sổ chi tiêu cục bộ đang trống. Bạn có thể nhập file CSV sao kê ngân hàng hoặc bật dữ liệu mẫu để khám phá bảng tổng quan."
          actionLabel="Đi tới Nhập CSV"
          onAction={onGoImport}
          secondaryLabel={!isDemoMode && onToggleDemo ? 'Xem dữ liệu mẫu (Demo)' : undefined}
          onSecondaryAction={!isDemoMode ? onToggleDemo : undefined}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <article className="rounded-xl border border-[#E4E2DC] bg-white p-5" data-testid="kpi-income">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-[#5C6166]">
                  Tổng thu
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#EAF3EE] text-[#265C41]">
                  <ArrowDownLeft size={16} weight="bold" />
                </span>
              </div>
              <p className="font-mono-num mt-3 text-2xl font-semibold text-[#265C41]">
                {formatVnd(summary.totalIncome, { showPlusSign: true })}
              </p>
              <p className="mt-1 text-xs text-[#787D82]">
                {summary.incomeCount} giao dịch thu (bao gồm hoàn tiền)
              </p>
            </article>

            <article className="rounded-xl border border-[#E4E2DC] bg-white p-5" data-testid="kpi-expense">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-[#5C6166]">
                  Tổng chi
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#FCEEEE] text-[#9A332E]">
                  <ArrowUpRight size={16} weight="bold" />
                </span>
              </div>
              <p className="font-mono-num mt-3 text-2xl font-semibold text-[#9A332E]">
                {summary.totalExpense > 0
                  ? formatVnd(-summary.totalExpense)
                  : formatVnd(0)}
              </p>
              <p className="mt-1 text-xs text-[#787D82]">
                {summary.expenseCount} giao dịch chi
              </p>
            </article>

            <article className="rounded-xl border border-[#E4E2DC] bg-white p-5" data-testid="kpi-net">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-[#5C6166]">
                  Chênh lệch thu chi
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#F1F0EC] text-[#1A1D1F]">
                  <Scales size={16} weight="bold" />
                </span>
              </div>
              <p
                className={`font-mono-num mt-3 text-2xl font-semibold ${
                  summary.netAmount >= 0 ? 'text-[#1A1D1F]' : 'text-[#9A332E]'
                }`}
              >
                {formatVnd(summary.netAmount, { showPlusSign: summary.netAmount > 0 })}
              </p>
              <p className="mt-1 text-xs text-[#787D82]">
                Tổng cộng {summary.transactionCount} giao dịch trong kỳ
              </p>
            </article>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-3 border-b border-[#EFECE6] pb-4">
                <div className="flex items-center gap-2.5">
                  <ChartBar size={20} className="text-[#5C6166]" />
                  <div>
                    <h2 className="text-base font-semibold text-[#1A1D1F]">
                      Chi tiêu theo danh mục
                    </h2>
                    <p className="text-xs text-[#787D82]">
                      {formatMonthLabel(selectedMonth)} · Đơn vị VND
                    </p>
                  </div>
                </div>
                <span className="font-mono-num text-xs font-medium text-[#5C6166]">
                  {formatVnd(summary.totalExpense, { absolute: true })}
                </span>
              </div>

              {summary.totalExpense === 0 ? (
                <div className="py-10 text-center text-sm text-[#5C6166]" data-testid="zero-expense-state">
                  Không có khoản chi nào trong kỳ đang chọn (Tổng chi = 0 VND).
                </div>
              ) : (
                <ul className="mt-4 space-y-4" aria-label="Biểu đồ chi theo danh mục">
                  {summary.categories.map((item) => {
                    const barWidth =
                      maxCategoryAmount > 0
                        ? Math.max(4, Math.round((item.amount / maxCategoryAmount) * 100))
                        : 0;
                    return (
                      <li key={item.categoryId ?? 'uncategorized'} className="space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                              style={{ backgroundColor: item.color }}
                              aria-hidden="true"
                            />
                            <span className="font-medium text-[#1A1D1F] truncate">
                              {item.categoryName}
                            </span>
                            <span className="text-xs text-[#787D82]">
                              ({item.transactionCount} GD)
                            </span>
                          </div>
                          <div className="font-mono-num flex items-baseline gap-2 text-right">
                            <span className="font-medium text-[#1A1D1F]">
                              {formatVnd(item.amount, { absolute: true })}
                            </span>
                            <span className="w-12 text-xs text-[#787D82]">
                              {item.percentage.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[#F1F0EC]">
                          <div
                            className="h-full rounded-sm transition-all duration-300"
                            style={{
                              width: `${barWidth}%`,
                              backgroundColor: item.color,
                            }}
                            role="img"
                            aria-label={`${item.categoryName}: ${formatVnd(item.amount, { absolute: true })} (${item.percentage}%)`}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 lg:col-span-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-[#EFECE6] pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#1A1D1F]">
                      Giao dịch gần nhất trong kỳ
                    </h2>
                    <p className="text-xs text-[#787D82]">
                      Hiển thị tối đa 5 mục mới nhất
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onGoTransactions}
                    className="cursor-pointer text-xs font-medium text-[#1A1D1F] underline underline-offset-4 hover:text-[#5C6166]"
                  >
                    Xem tất cả
                  </button>
                </div>

                <ul className="divide-y divide-[#EFECE6]">
                  {transactions.slice(0, 5).map((tx) => {
                    const cat = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
                    const acc = accountById.get(tx.accountId);
                    const isIncome = tx.amount > 0;
                    return (
                      <li key={tx.id} className="flex items-start justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1A1D1F]">
                            {tx.description}
                          </p>
                          <p className="mt-0.5 text-xs text-[#787D82]">
                            <span className="font-mono-num">{formatIsoDateDisplay(tx.date)}</span>
                            {' · '}
                            <span>{cat?.name ?? 'Chưa phân loại'}</span>
                            {acc ? ` · ${acc.name}` : ''}
                          </p>
                        </div>
                        <span
                          className={`font-mono-num shrink-0 text-sm font-semibold ${
                            isIncome ? 'text-[#265C41]' : 'text-[#1A1D1F]'
                          }`}
                        >
                          {formatVnd(tx.amount, { showPlusSign: true })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-4 rounded-lg border border-[#EFECE6] bg-[#F7F6F3] p-3 text-xs text-[#5C6166]">
                <div className="flex items-center justify-between gap-2">
                  <span>Sẵn sàng nạp sao kê ngân hàng của bạn?</span>
                  <button
                    type="button"
                    onClick={onGoImport}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[#17191C] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#2C3035]"
                  >
                    <UploadSimple size={14} />
                    Nhập CSV
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
