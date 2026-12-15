import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChartPieSlice,
  Database,
  Info,
  ListBullets,
  UploadSimple,
  Wallet,
  Target,
} from '@phosphor-icons/react';
import { DEFAULT_CATEGORIES, DEMO_ACCOUNTS, DEMO_TRANSACTIONS } from './demo/fixtures.ts';
import {
  computeFinancialSummary,
  filterTransactions,
  getAvailableMonths,
} from './domain/reports/analytics.ts';
import type { Transaction, Plan, TransactionFilter } from './domain/types.ts';
import { db, ensureDefaultCategories } from './storage/db.ts';
import { OverviewPage } from './components/OverviewPage.tsx';
const TransactionsPage = lazy(() =>
  import('./components/TransactionsPage.tsx').then((m) => ({ default: m.TransactionsPage })),
);
const ImportCsvPage = lazy(() =>
  import('./components/ImportCsvPage.tsx').then((m) => ({ default: m.ImportCsvPage })),
);
const BackupRestorePage = lazy(() =>
  import('./components/BackupRestorePage.tsx').then((m) => ({ default: m.BackupRestorePage })),
);

import { EntryDialog, Wallets, useAction } from './components/Ledger.tsx';
import { undoDelete } from './storage/ledger.ts';
const Plans = lazy(() => import('./components/Plans.tsx').then((m) => ({ default: m.Plans })));

const demoPlans: Plan[] = [
  {
    kind: 'budget',
    id: '2026-12:cat-food',
    month: '2026-12',
    categoryId: 'cat-food',
    amount: 1800000,
  },
  {
    kind: 'budget',
    id: '2026-12:cat-shopping',
    month: '2026-12',
    categoryId: 'cat-shopping',
    amount: 2000000,
  },
  {
    kind: 'goal',
    id: 'demo-goal',
    name: 'Quỹ dự phòng',
    amount: 30000000,
    paid: 18000000,
    due: '2027-06-30',
  },
  { kind: 'bill', id: 'demo-bill', name: 'Tiền nhà', amount: 5000000, day: 6, due: '2027-01-06' },
];

type TabKey = 'wallets' | 'plans' | 'overview' | 'transactions' | 'import' | 'backup';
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

  const [editor, setEditor] = useState<Transaction | null>();
  const [deleted, setDeleted] = useState<Transaction[]>([]);
  const [notice, setNotice] = useState('');
  const { busy, run, alert } = useAction();
  const lastExport = useLiveQuery(
    async () => Number((await db.metadata.get('lastExport'))?.value ?? 0),
    [],
  );
  const livePlans = useLiveQuery(() => db.plans.toArray(), [], []);
  const liveAccounts = useLiveQuery(() => db.accounts.orderBy('createdAt').toArray(), [], []);
  const liveCategories = useLiveQuery(() => db.categories.toArray(), [], DEFAULT_CATEGORIES);
  const liveTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const liveImportBatches = useLiveQuery(
    () => db.importBatches.orderBy('importedAt').reverse().toArray(),
    [],
    [],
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
    [sourceTransactions],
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
    [sourceTransactions, normalizedFilter],
  );

  const summary = useMemo(
    () => computeFinancialSummary(filteredTransactions, sourceCategories),
    [filteredTransactions, sourceCategories],
  );

  function switchToLocalMode() {
    setDataMode('local');
    setFilter(DEFAULT_FILTER);
  }

  function switchToDemoMode() {
    setDeleted([]);
    setNotice('');
    setEditor(undefined);
    if (activeTab === 'backup' || activeTab === 'import') setActiveTab('overview');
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
                <div className="text-xs text-[#787D82]">Dữ liệu lưu trên thiết bị</div>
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

          <div className="nav-wrap flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Điều hướng chính" className="tabs">
              {(
                [
                  ['overview', 'Tổng quan', ChartPieSlice],
                  ['transactions', 'Giao dịch', ListBullets],
                  ['wallets', 'Ví', Wallet],
                  ['plans', 'Kế hoạch', Target],
                  ['import', 'Nhập CSV', UploadSimple],
                  ['backup', 'Sao lưu', Database],
                ] as const
              ).map(([tab, label, Icon]) => (
                <button
                  type="button"
                  key={tab}
                  aria-current={activeTab === tab ? 'page' : undefined}
                  className="tab"
                  onClick={() => {
                    if (isDemoMode && (tab === 'backup' || tab === 'import')) switchToLocalMode();
                    setActiveTab(tab);
                  }}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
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
              <strong>Chế độ Demo riêng biệt:</strong> Dữ liệu mẫu (30 giao dịch) không trộn với dữ
              liệu bạn đã nhập trong IndexedDB.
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
        {!isDemoMode && (activeTab === 'overview' || activeTab === 'transactions') && (
          <div className="quick row">
            <span>
              {liveAccounts.length
                ? 'Sổ của tôi · ' + liveAccounts.length + ' ví và tài khoản'
                : 'Bắt đầu với ví tiền mặt hoặc nhập sao kê ngân hàng'}
            </span>
            <button className="primary" onClick={() => setEditor(null)}>
              ＋ Thêm giao dịch
            </button>
          </div>
        )}
        {!isDemoMode &&
          activeTab === 'overview' &&
          (liveTransactions.length > 0 || livePlans.length > 0) &&
          lastExport !== undefined &&
          Date.now() - lastExport > 7 * 86400000 && (
            <p className="hint mb-4">
              Dữ liệu chỉ có trên trình duyệt này.{' '}
              <button className="link" onClick={() => setActiveTab('backup')}>
                Tạo bản sao lưu
              </button>
            </p>
          )}
        {!isDemoMode && notice && (
          <div role="status" className="paper row mb-4">
            {notice}
            {deleted.length > 0 && (
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await undoDelete(deleted);
                    setDeleted([]);
                    setNotice('Đã khôi phục giao dịch.');
                  })
                }
              >
                Hoàn tác
              </button>
            )}
            <button className="link" onClick={() => setNotice('')}>
              Đóng
            </button>
            {alert}
          </div>
        )}
        {!isDemoMode && editor !== undefined && (
          <EntryDialog
            original={editor ?? undefined}
            accounts={liveAccounts}
            rows={liveTransactions}
            categories={sourceCategories}
            close={() => setEditor(undefined)}
            done={(removed) => {
              if (editor === null) setFilter(DEFAULT_FILTER);
              setDeleted(removed ?? []);
              setNotice(removed ? 'Đã xóa giao dịch.' : 'Đã lưu thay đổi.');
              setEditor(undefined);
            }}
          />
        )}
        <Suspense fallback={<p role="status">Đang mở sổ…</p>}>
          {activeTab === 'wallets' && (
            <Wallets
              key={dataMode}
              accounts={sourceAccounts}
              rows={sourceTransactions}
              demo={isDemoMode}
            />
          )}
          {activeTab === 'plans' && (
            <Plans
              key={dataMode}
              plans={isDemoMode ? demoPlans : livePlans}
              categories={sourceCategories}
              rows={sourceTransactions}
              demo={isDemoMode}
            />
          )}
          {activeTab === 'overview' && (
            <OverviewPage
              allRows={sourceTransactions}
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
              key={dataMode}
              onEdit={setEditor}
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
                plans: livePlans.length,
              }}
              onRestored={() => {
                setDeleted([]);
                setNotice('');
                setDataMode('local');
                setFilter(DEFAULT_FILTER);
              }}
            />
          )}
        </Suspense>
      </main>
    </div>
  );
}

export default App;
