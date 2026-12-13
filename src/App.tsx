import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChartPieSlice,
  Database,
  Info,
  ListBullets,
  UploadSimple,
  Wallet,
} from '@phosphor-icons/react';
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
import type { TransactionFilter } from './domain/types.ts';
import { db, ensureDefaultCategories } from './storage/db.ts';
import { OverviewPage } from './components/OverviewPage.tsx';
import { TransactionsPage } from './components/TransactionsPage.tsx';
import { ImportCsvPage } from './components/ImportCsvPage.tsx';
import { BackupRestorePage } from './components/BackupRestorePage.tsx';

type TabKey = 'overview' | 'transactions' | 'import' | 'backup';
type DataMode = 'local' | 'demo';

const DEFAULT_FILTER: TransactionFilter = {
  month: 'all',
  searchQuery: '',
  dateFrom: '',
  dateTo: '',
  accountId: 'all',
  categoryId: 'all',
  direction: 'all',
  sortBy: 'date',
  sortOrder: 'desc',
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [dataMode, setDataMode] = useState<DataMode>('local');
  const [filter, setFilter] = useState<TransactionFilter>(DEFAULT_FILTER);

  useEffect(() => {
    void ensureDefaultCategories();
  }, []);

  const liveAccounts = useLiveQuery(() => db.accounts.orderBy('createdAt').toArray(), [], []);
  const liveCategories = useLiveQuery(() => db.categories.toArray(), [], DEFAULT_CATEGORIES);
  const liveTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const liveImportBatches = useLiveQuery(
    () => db.importBatches.orderBy('importedAt').reverse().toArray(),
    [],
    []
  );
  const liveRules = useLiveQuery(() => db.rules.orderBy('priority').toArray(), [], []);

  const isDemoMode = dataMode === 'demo';
  const sourceTransactions = isDemoMode ? DEMO_TRANSACTIONS : liveTransactions;
  const sourceAccounts = isDemoMode ? DEMO_ACCOUNTS : liveAccounts;
  const sourceCategories = isDemoMode
    ? DEFAULT_CATEGORIES
    : liveCategories.length > 0
      ? liveCategories
      : DEFAULT_CATEGORIES;

  const availableMonths = useMemo(
    () => getAvailableMonths(sourceTransactions),
    [sourceTransactions]
  );

  const normalizedFilter = useMemo<TransactionFilter>(() => {
    const m = filter.month ?? 'all';
    if (m !== 'all' && availableMonths.length > 0 && !availableMonths.includes(m)) {
      return { ...filter, month: availableMonths[0] };
    }
    return filter;
  }, [filter, availableMonths]);

  const filteredTransactions = useMemo(
    () => filterTransactions(sourceTransactions, normalizedFilter),
    [sourceTransactions, normalizedFilter]
  );

  const summary = useMemo(
    () => computeFinancialSummary(filteredTransactions, sourceCategories),
    [filteredTransactions, sourceCategories]
  );

  function switchToLocalMode() {
    setDataMode('local');
    setFilter(DEFAULT_FILTER);
  }

  function switchToDemoMode() {
    setDataMode('demo');
    setFilter({ ...DEFAULT_FILTER, month: '2026-12' });
  }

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
              onClick={() => (isDemoMode ? switchToLocalMode() : switchToDemoMode())}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-2.5 py-1.5 text-xs font-medium text-[#1A1D1F] hover:bg-[#ECEAE3] lg:hidden"
              aria-pressed={isDemoMode}
            >
              {isDemoMode ? 'Đang xem: Demo' : 'Chế độ: Sổ thật'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Điều hướng chính" className="flex flex-wrap items-center gap-1 sm:gap-1.5">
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
              <button
                type="button"
                onClick={() => setActiveTab('backup')}
                aria-current={activeTab === 'backup' ? 'page' : undefined}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition-colors sm:gap-2 sm:px-3.5 sm:text-sm ${
                  activeTab === 'backup'
                    ? 'bg-[#17191C] text-white'
                    : 'text-[#5C6166] hover:bg-[#F1F0EC] hover:text-[#1A1D1F]'
                }`}
              >
                <Database size={16} className="shrink-0" />
                Sao lưu
              </button>
            </nav>

            <div className="hidden items-center gap-1 rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-1 lg:flex">
              <button
                type="button"
                onClick={switchToLocalMode}
                aria-pressed={!isDemoMode}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  !isDemoMode
                    ? 'border border-[#E4E2DC] bg-white text-[#1A1D1F]'
                    : 'text-[#5C6166] hover:text-[#1A1D1F]'
                }`}
              >
                Sổ của tôi ({liveTransactions.length})
              </button>
              <button
                type="button"
                onClick={switchToDemoMode}
                aria-pressed={isDemoMode}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  isDemoMode
                    ? 'border border-[#E4E2DC] bg-white text-[#1A1D1F]'
                    : 'text-[#5C6166] hover:text-[#1A1D1F]'
                }`}
              >
                Chế độ Demo (30)
              </button>
            </div>
          </div>
        </div>
      </header>

      {isDemoMode && (
        <div
          className="border-b border-[#E5D399] bg-[#FBF6E6] px-4 py-2.5 text-xs text-[#705100]"
          data-testid="demo-mode-banner"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 sm:px-2">
            <span className="inline-flex items-center gap-1.5">
              <Info size={15} weight="bold" />
              <strong>Chế độ Demo riêng biệt:</strong> Dữ liệu mẫu (30 giao dịch) không trộn với dữ liệu bạn đã nhập trong IndexedDB.
            </span>
            <button
              type="button"
              onClick={switchToLocalMode}
              className="cursor-pointer font-semibold underline underline-offset-4 hover:text-[#4D3700]"
            >
              Quay lại Sổ của tôi
            </button>
          </div>
        </div>
      )}

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {activeTab === 'overview' && (
          <OverviewPage
            filter={normalizedFilter}
            onChangeFilter={setFilter}
            onResetFilter={() =>
              setFilter(isDemoMode ? { ...DEFAULT_FILTER, month: '2026-12' } : DEFAULT_FILTER)
            }
            availableMonths={availableMonths}
            summary={summary}
            transactions={filteredTransactions}
            allTransactionsCount={sourceTransactions.length}
            categories={sourceCategories}
            accounts={sourceAccounts}
            isDemoMode={isDemoMode}
            onGoImport={() => {
              if (isDemoMode) switchToLocalMode();
              setActiveTab('import');
            }}
            onGoTransactions={() => setActiveTab('transactions')}
            onToggleDemo={switchToDemoMode}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsPage
            filter={normalizedFilter}
            onChangeFilter={setFilter}
            onResetFilter={() =>
              setFilter(isDemoMode ? { ...DEFAULT_FILTER, month: '2026-12' } : DEFAULT_FILTER)
            }
            availableMonths={availableMonths}
            transactions={filteredTransactions}
            allTransactions={sourceTransactions}
            categories={sourceCategories}
            accounts={sourceAccounts}
            rules={isDemoMode ? [] : liveRules}
            isDemoMode={isDemoMode}
            onGoImport={() => {
              if (isDemoMode) switchToLocalMode();
              setActiveTab('import');
            }}
            onToggleDemo={switchToDemoMode}
          />
        )}

        {activeTab === 'import' && (
          <ImportCsvPage
            accounts={liveAccounts}
            importBatches={liveImportBatches}
            onImportCompleted={() => {
              if (isDemoMode) setDataMode('local');
              setFilter(DEFAULT_FILTER);
            }}
            onGoOverview={() => {
              setDataMode('local');
              setFilter(DEFAULT_FILTER);
              setActiveTab('overview');
            }}
          />
        )}

        {activeTab === 'backup' && (
          <BackupRestorePage
            currentCounts={{
              accounts: liveAccounts.length,
              categories: liveCategories.length,
              transactions: liveTransactions.length,
              importBatches: liveImportBatches.length,
              rules: liveRules.length,
            }}
            onRestored={() => {
              setDataMode('local');
              setFilter(DEFAULT_FILTER);
            }}
          />
        )}
      </main>
    </div>
  );
}

export default App;
