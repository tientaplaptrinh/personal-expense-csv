import { ArrowCounterClockwise, MagnifyingGlass } from '@phosphor-icons/react';
import { formatMonthLabel } from '../domain/date.ts';
import { UNCATEGORIZED_LABEL } from '../domain/reports/analytics.ts';
import type { Account, Category, TransactionFilter } from '../domain/types.ts';

interface TransactionFilterBarProps {
  filter: TransactionFilter;
  onChange: (next: TransactionFilter) => void;
  onReset: () => void;
  availableMonths: string[];
  accounts: Account[];
  categories: Category[];
  showSort?: boolean;
  monthSelectId?: string;
}

export function TransactionFilterBar({
  filter,
  onChange,
  onReset,
  availableMonths,
  accounts,
  categories,
  showSort = false,
  monthSelectId = 'filter-month-select',
}: TransactionFilterBarProps) {
  const hasActiveFilter =
    Boolean(filter.searchQuery?.trim()) ||
    Boolean(filter.dateFrom) ||
    Boolean(filter.dateTo) ||
    (filter.accountId && filter.accountId !== 'all') ||
    (filter.categoryId && filter.categoryId !== 'all') ||
    (filter.direction && filter.direction !== 'all') ||
    (filter.month && filter.month !== 'all');

  const sortKey = `${filter.sortBy ?? 'date'}:${filter.sortOrder ?? 'desc'}`;

  return (
    <div
      className="rounded-xl border border-[#E4E2DC] bg-white p-4 space-y-3"
      data-testid="filter-bar"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor={`${monthSelectId}-search`} className="text-xs font-medium text-[#5C6166]">
            Tìm theo mô tả / mã giao dịch
          </label>
          <div className="relative">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#787D82]"
            />
            <input
              id={`${monthSelectId}-search`}
              type="search"
              placeholder="Ví dụ: GRAB, lương, WinMart, FT2604..."
              value={filter.searchQuery ?? ''}
              onChange={(e) => onChange({ ...filter, searchQuery: e.target.value })}
              className="min-h-[38px] w-full rounded-lg border border-[#D6D3CB] bg-white pl-9 pr-3 py-1.5 text-sm text-[#1A1D1F]"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={monthSelectId} className="text-xs font-medium text-[#5C6166]">
            Kỳ báo cáo
          </label>
          <select
            id={monthSelectId}
            value={filter.month ?? 'all'}
            onChange={(e) => onChange({ ...filter, month: e.target.value })}
            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
          >
            <option value="all">
              {availableMonths.length > 0 ? `Tất cả (${availableMonths.length} tháng)` : 'Tất cả thời gian'}
            </option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${monthSelectId}-account`} className="text-xs font-medium text-[#5C6166]">
            Tài khoản
          </label>
          <select
            id={`${monthSelectId}-account`}
            value={filter.accountId ?? 'all'}
            onChange={(e) => onChange({ ...filter, accountId: e.target.value })}
            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
          >
            <option value="all">Tất cả tài khoản</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${monthSelectId}-from`} className="text-xs font-medium text-[#5C6166]">
            Từ ngày
          </label>
          <input
            id={`${monthSelectId}-from`}
            type="date"
            value={filter.dateFrom ?? ''}
            onChange={(e) => onChange({ ...filter, dateFrom: e.target.value })}
            className="font-mono-num min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${monthSelectId}-to`} className="text-xs font-medium text-[#5C6166]">
            Đến ngày
          </label>
          <input
            id={`${monthSelectId}-to`}
            type="date"
            value={filter.dateTo ?? ''}
            onChange={(e) => onChange({ ...filter, dateTo: e.target.value })}
            className="font-mono-num min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${monthSelectId}-cat`} className="text-xs font-medium text-[#5C6166]">
            Danh mục
          </label>
          <select
            id={`${monthSelectId}-cat`}
            value={filter.categoryId ?? 'all'}
            onChange={(e) => onChange({ ...filter, categoryId: e.target.value })}
            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
          >
            <option value="all">Tất cả danh mục</option>
            <option value="uncategorized">{UNCATEGORIZED_LABEL}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${monthSelectId}-dir`} className="text-xs font-medium text-[#5C6166]">
            Chiều thu / chi
          </label>
          <select
            id={`${monthSelectId}-dir`}
            value={filter.direction ?? 'all'}
            onChange={(e) =>
              onChange({
                ...filter,
                direction: e.target.value as TransactionFilter['direction'],
              })
            }
            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
          >
            <option value="all">Tất cả dòng tiền</option>
            <option value="transfer">Chuyển nội bộ</option>
            <option value="income">Chỉ khoản thu (+)</option>
            <option value="expense">Chỉ khoản chi (-)</option>
          </select>
        </div>

        <div className="flex items-end gap-2">
          {showSort && (
            <div className="flex flex-1 flex-col gap-1">
              <label htmlFor={`${monthSelectId}-sort`} className="text-xs font-medium text-[#5C6166]">
                Sắp xếp
              </label>
              <select
                id={`${monthSelectId}-sort`}
                value={sortKey}
                onChange={(e) => {
                  const [sortBy, sortOrder] = e.target.value.split(':') as [
                    'date' | 'amount',
                    'asc' | 'desc',
                  ];
                  onChange({ ...filter, sortBy, sortOrder });
                }}
                className="min-h-[38px] w-full rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm text-[#1A1D1F]"
              >
                <option value="date:desc">Ngày mới nhất</option>
                <option value="date:asc">Ngày cũ nhất</option>
                <option value="amount:desc">Số tiền cao → thấp</option>
                <option value="amount:asc">Số tiền thấp → cao</option>
              </select>
            </div>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-3 py-1.5 text-xs font-medium text-[#1A1D1F] hover:bg-[#EAE7DF]"
              title="Đặt lại tất cả bộ lọc"
            >
              <ArrowCounterClockwise size={14} />
              Xóa lọc
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
