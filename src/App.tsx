import { useMemo, useState } from 'react';
import { ChartPieSlice, ListBullets, UploadSimple, Wallet } from '@phosphor-icons/react';
import {
  DEFAULT_CATEGORIES,
  DEMO_ACCOUNTS,
  DEMO_TRANSACTIONS,
} from './demo/fixtures.ts';
import {
  computeFinancialSummary,
  filterTransactions,
  getAvailableMonths,
} from './domain/reports/analytics.ts';
import { OverviewPage } from './components/OverviewPage.tsx';
import { TransactionsPage } from './components/TransactionsPage.tsx';
import { ImportPlaceholderPage } from './components/ImportPlaceholderPage.tsx';

type TabKey = 'overview' | 'transactions' | 'import';
type DataMode = 'demo' | 'local';

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [dataMode, setDataMode] = useState<DataMode>('demo');
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-12');

  const sourceTransactions = dataMode === 'demo' ? DEMO_TRANSACTIONS : [];
  const sourceAccounts = dataMode === 'demo' ? DEMO_ACCOUNTS : [];
  const availableMonths = useMemo(
    () => getAvailableMonths(sourceTransactions),
    [sourceTransactions]
  );

  const effectiveMonth = useMemo(() => {
    if (availableMonths.length === 0) return 'all';
    if (selectedMonth === 'all' || availableMonths.includes(selectedMonth)) {
      return selectedMonth;
    }
    return availableMonths[0];
  }, [availableMonths, selectedMonth]);

  const filteredTransactions = useMemo(
    () =>
      filterTransactions(sourceTransactions, {
        month: effectiveMonth,
        sortBy: 'date',
        sortOrder: 'desc',
      }),
    [sourceTransactions, effectiveMonth]
  );

  const summary = useMemo(
    () => computeFinancialSummary(filteredTransactions, DEFAULT_CATEGORIES),
    [filteredTransactions]
  );

  return (
    <div className="min-h-screen bg-[#F7F6F3] text-[#1A1D1F]">
      <a href="#main-content" className="skip-link">
        Chuyển đến nội dung chính
      </a>

      <header className="border-b border-[#E4E2DC] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#17191C] text-white">
                <Wallet size={20} weight="bold" />
              </div>
              <div>
                <div className="text-base font-semibold tracking-tight text-[#1A1D1F]">
                  Sổ Chi Tiêu
                </div>
                <div className="text-xs text-[#787D82]">
                  Sao kê ngân hàng · Local-first
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDataMode((prev) => (prev === 'demo' ? 'local' : 'demo'))}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-2.5 py-1.5 text-xs font-medium text-[#1A1D1F] hover:bg-[#ECEAE3] lg:hidden"
              aria-pressed={dataMode === 'demo'}
            >
              {dataMode === 'demo' ? 'Demo (30 GD)' : 'Sổ trống'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Điều hướng chính" className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                aria-current={activeTab === 'overview' ? 'page' : undefined}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-colors sm:gap-2 sm:px-3.5 sm:text-sm ${
                  activeTab === 'overview'
                    ? 'bg-[#17191C] text-white'
                    : 'text-[#5C6166] hover:bg-[#F1F0EC] hover:text-[#1A1D1F]'
                }`}
              >
                <ChartPieSlice size={16} className="shrink-0" />
                Tổng quan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('transactions')}
                aria-current={activeTab === 'transactions' ? 'page' : undefined}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-colors sm:gap-2 sm:px-3.5 sm:text-sm ${
                  activeTab === 'transactions'
                    ? 'bg-[#17191C] text-white'
                    : 'text-[#5C6166] hover:bg-[#F1F0EC] hover:text-[#1A1D1F]'
                }`}
              >
                <ListBullets size={16} className="shrink-0" />
                Giao dịch
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                aria-current={activeTab === 'import' ? 'page' : undefined}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-colors sm:gap-2 sm:px-3.5 sm:text-sm ${
                  activeTab === 'import'
                    ? 'bg-[#17191C] text-white'
                    : 'text-[#5C6166] hover:bg-[#F1F0EC] hover:text-[#1A1D1F]'
                }`}
              >
                <UploadSimple size={16} className="shrink-0" />
                Nhập CSV
              </button>
            </nav>

            <div className="hidden items-center gap-1 rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-1 lg:flex">
              <button
                type="button"
                onClick={() => setDataMode('demo')}
                aria-pressed={dataMode === 'demo'}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  dataMode === 'demo'
                    ? 'bg-white text-[#1A1D1F] border border-[#E4E2DC]'
                    : 'text-[#5C6166] hover:text-[#1A1D1F]'
                }`}
              >
                Dữ liệu mẫu (30)
              </button>
              <button
                type="button"
                onClick={() => setDataMode('local')}
                aria-pressed={dataMode === 'local'}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  dataMode === 'local'
                    ? 'bg-white text-[#1A1D1F] border border-[#E4E2DC]'
                    : 'text-[#5C6166] hover:text-[#1A1D1F]'
                }`}
              >
                Trạng thái trống
              </button>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {activeTab === 'overview' && (
          <OverviewPage
            selectedMonth={effectiveMonth}
            availableMonths={availableMonths}
            onSelectMonth={setSelectedMonth}
            summary={summary}
            transactions={filteredTransactions}
            categories={DEFAULT_CATEGORIES}
            accounts={sourceAccounts}
            isDemoMode={dataMode === 'demo'}
            onGoImport={() => setActiveTab('import')}
            onGoTransactions={() => setActiveTab('transactions')}
            onToggleDemo={() => setDataMode('demo')}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsPage
            selectedMonth={effectiveMonth}
            availableMonths={availableMonths}
            onSelectMonth={setSelectedMonth}
            transactions={filteredTransactions}
            categories={DEFAULT_CATEGORIES}
            accounts={sourceAccounts}
            isDemoMode={dataMode === 'demo'}
            onGoImport={() => setActiveTab('import')}
            onToggleDemo={() => setDataMode('demo')}
          />
        )}

        {activeTab === 'import' && <ImportPlaceholderPage />}
      </main>
    </div>
  );
}

export default App;
