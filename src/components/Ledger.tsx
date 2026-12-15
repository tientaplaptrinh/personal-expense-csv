import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatIsoDateDisplay } from '../domain/date.ts';
import { balances, parseMoney, suggestions, today } from '../domain/ledger.ts';
import { formatVnd } from '../domain/money.ts';
import type { Account, Category, Transaction } from '../domain/types.ts';
import { db } from '../storage/db.ts';
import { deleteManual, saveEntry, setPair } from '../storage/ledger.ts';
import { createAccount } from '../storage/repositories.ts';

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog className="sheet" ref={ref} onCancel={close} aria-labelledby="sheet-title">
      <div className="row">
        <h2 id="sheet-title">{title}</h2>
        <button className="secondary" aria-label="Đóng" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được thay đổi.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return {
    busy,
    run,
    alert: error && (
      <p role="alert" className="warning">
        {error}
      </p>
    ),
  };
}

function AccountForm({ account, done }: { account?: Account; done: (id: string) => void }) {
  const { busy, run, alert } = useAction();
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void run(async () => {
      const name = String(data.get('name')).trim();
      const openingBalance = parseMoney(String(data.get('opening')), true);
      if (!name) throw Error('Hãy nhập tên ví.');
      if (account) {
        if (!(await db.accounts.update(account.id, { name, openingBalance })))
          throw Error('Ví không còn tồn tại.');
        done(account.id);
      } else done((await createAccount({ name, openingBalance })).id);
    });
  }
  return (
    <form onSubmit={save} className="stack">
      <label>
        Tên ví hoặc tài khoản
        <input
          name="name"
          maxLength={80}
          required
          placeholder="Ví tiền mặt"
          defaultValue={account?.name}
        />
      </label>
      <label>
        Số dư đầu kỳ (VND)
        <input name="opening" required defaultValue={account?.openingBalance ?? 0} />
      </label>
      <p className="hint">Số dư ngay trước giao dịch đầu tiên trong sổ. Có thể nhập số âm.</p>
      {alert}
      <button className="primary" disabled={busy}>
        Lưu ví
      </button>
    </form>
  );
}

interface LedgerProps {
  accounts: Account[];
  rows: Transaction[];
}
export function EntryDialog({
  accounts,
  rows,
  categories,
  original,
  close,
  done,
}: LedgerProps & {
  categories: Category[];
  original?: Transaction;
  close: () => void;
  done: (removed?: Transaction[]) => void;
}) {
  const [kind, setKind] = useState(original && original.amount > 0 ? 'income' : 'expense');
  const [account, setAccount] = useState(original?.accountId ?? accounts[0]?.id ?? '');
  const [creating, setCreating] = useState(!accounts.length);
  const [deleting, setDeleting] = useState(false);
  const [confirmed, setConfirmed] = useState('');
  const { busy, run, alert } = useAction();
  const transfer = kind === 'transfer';
  const peer = original?.transferPeer && rows.find((t) => t.id === original.transferPeer);
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void run(async () => {
      const amount = parseMoney(String(data.get('amount'))) * (kind === 'income' ? 1 : -1);
      const date = String(data.get('date'));
      const description =
        String(data.get('description')).trim() || (transfer ? 'Chuyển nội bộ' : '');
      const to = String(data.get('to') ?? '') || undefined;
      const signature = JSON.stringify([account, date, amount, description, to]);
      if (
        confirmed !== signature &&
        rows.some(
          (t) =>
            t.id !== original?.id &&
            t.date === date &&
            ((t.accountId === account && t.amount === amount) ||
              (t.accountId === to && t.amount === -amount)),
        )
      ) {
        setConfirmed(signature);
        throw Error(
          'Đã có giao dịch cùng ví, ngày và số tiền. Bấm lưu lần nữa nếu đây là khoản khác.',
        );
      }
      await saveEntry({
        accountId: account,
        amount,
        date,
        description,
        categoryId: String(data.get('category') ?? '') || null,
        to,
        original,
      });
      done();
    });
  }
  return (
    <Modal
      title={creating ? 'Tạo ví' : original ? 'Chi tiết giao dịch' : 'Thêm giao dịch'}
      close={close}
    >
      {creating && (
        <AccountForm
          done={(id) => {
            if (!transfer || !account) setAccount(id);
            setCreating(false);
          }}
        />
      )}
      {creating && accounts.length > 0 && (
        <button className="link" onClick={() => setCreating(false)}>
          Quay lại
        </button>
      )}
      {peer || deleting ? (
        <div className="stack">
          <p>
            {original?.description} · {formatVnd(original!.amount)}
          </p>
          {peer && (
            <p>
              Đã ghép với {accounts.find((a) => a.id === peer.accountId)?.name} ·{' '}
              {formatIsoDateDisplay(peer.date)}. Bỏ ghép để chỉnh từng dòng.
            </p>
          )}
          {deleting ? (
            <>
              <p>Xóa {peer ? 'cả hai dòng chuyển tiền' : 'giao dịch này'} khỏi sổ?</p>
              <button
                disabled={busy}
                className="danger"
                onClick={() => run(async () => done(await deleteManual(original!)))}
              >
                Xác nhận xóa
              </button>
            </>
          ) : (
            peer && (
              <button
                disabled={busy}
                className="secondary"
                onClick={() =>
                  run(async () => {
                    await setPair(original!, peer, false);
                    done();
                  })
                }
              >
                Bỏ ghép
              </button>
            )
          )}
        </div>
      ) : (
        <form className="stack" hidden={creating} onSubmit={save}>
          <div className="segments">
            {[
              ['expense', 'Chi tiêu'],
              ['income', 'Thu nhập'],
              ...(!original ? [['transfer', 'Chuyển ví']] : []),
            ].map(([k, l]) => (
              <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {l}
              </button>
            ))}
          </div>
          <label>
            Số tiền (VND)
            <input
              name="amount"
              required
              maxLength={32}
              placeholder="25k, 1,5tr hoặc 25000"
              defaultValue={original && Math.abs(original.amount)}
            />
          </label>
          <div className="fields">
            <label>
              {transfer ? 'Từ ví' : 'Ví giao dịch'}
              <select required value={account} onChange={(e) => setAccount(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {transfer ? (
              <label>
                Đến ví
                <select required name="to">
                  <option value="">Chọn ví nhận</option>
                  {accounts
                    .filter((a) => a.id !== account)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label>
                Danh mục
                <select name="category" key={kind} defaultValue={original?.categoryId ?? ''}>
                  <option value="">Chưa phân loại</option>
                  {categories
                    .filter(
                      (c) => c.kind === 'both' || c.kind === kind || c.id === original?.categoryId,
                    )
                    .map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          <button type="button" className="link" onClick={() => setCreating(true)}>
            ＋ Tạo ví mới
          </button>
          <label>
            Ngày giao dịch
            <input
              type="date"
              name="date"
              min="1900-01-01"
              max="2100-12-31"
              defaultValue={original?.date ?? today()}
              required
            />
          </label>
          <label>
            Nội dung
            <input
              name="description"
              required={!transfer}
              placeholder={transfer ? 'Chuyển nội bộ' : 'Ví dụ, cơm trưa'}
              maxLength={300}
              defaultValue={original?.description}
            />
          </label>
          <button className="primary" disabled={busy}>
            Lưu giao dịch
          </button>
        </form>
      )}
      {original &&
        !creating &&
        !deleting &&
        !original.importBatchId &&
        !(peer && peer.importBatchId) && (
          <button className="link warning" onClick={() => setDeleting(true)}>
            {peer ? 'Xóa cả cặp' : 'Xóa giao dịch'}
          </button>
        )}
      {alert}
    </Modal>
  );
}

export function Wallets({ accounts, rows, demo }: LedgerProps & { demo: boolean }) {
  const [editing, setEditing] = useState<Account | null>();
  const amounts = useMemo(() => balances(accounts, rows), [accounts, rows]);
  const pairs = useMemo(() => suggestions(rows), [rows]);
  const { run, alert, busy } = useAction();
  const [limit, setLimit] = useState(10);
  const total = [...amounts.values()].reduce((a, b) => a + b, 0n);
  return (
    <section className="ledger stack">
      <div className="row">
        <h1>Ví của tôi</h1>
        {!demo && (
          <button className="primary" onClick={() => setEditing(null)}>
            ＋ Tạo ví
          </button>
        )}
      </div>
      <div className="balance">
        <p>Tổng số dư các ví</p>
        <strong>{total.toLocaleString('vi-VN')} ₫</strong>
        <p>Số dư đầu kỳ cộng toàn bộ biến động đã ghi sổ</p>
      </div>
      <div className="fields">
        {accounts.map((a) => (
          <article key={a.id} className="paper">
            <div className="row">
              <h2>{a.name}</h2>
              {!demo && (
                <button className="link" onClick={() => setEditing(a)}>
                  Sửa ví
                </button>
              )}
            </div>
            <strong className="text-xl">{amounts.get(a.id)?.toLocaleString('vi-VN')} ₫</strong>
            <p className="hint">Đầu kỳ · {formatVnd(a.openingBalance ?? 0)}</p>
          </article>
        ))}
      </div>
      <article className="paper stack">
        <h2>Đối chiếu chuyển khoản</h2>
        <p className="hint">
          Hai ví khác nhau, cùng số tiền, ngược chiều và cách nhau tối đa một ngày. Khi ghép, số dư
          từng ví được giữ nguyên và cả hai dòng được loại khỏi thu chi.
        </p>
        {!pairs.length && <p>Không có cặp nào cần xác nhận.</p>}
        {alert}
        {pairs.slice(0, limit).map(([a, b]) => (
          <div key={a.id} className="row divider">
            <div>
              {[a, b].map((t) => (
                <p key={t.id}>
                  {formatIsoDateDisplay(t.date)} ·{' '}
                  {accounts.find((x) => x.id === t.accountId)?.name} · {t.description} ·{' '}
                  {formatVnd(t.amount)}
                </p>
              ))}
            </div>
            {!demo && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => run(() => setPair(a, b, true))}
              >
                Ghép cặp
              </button>
            )}
          </div>
        ))}
        {limit < pairs.length && (
          <button className="link" onClick={() => setLimit(limit + 10)}>
            Xem thêm
          </button>
        )}
      </article>
      {editing !== undefined && (
        <Modal title={editing ? 'Sửa ví' : 'Tạo ví'} close={() => setEditing(undefined)}>
          <AccountForm account={editing ?? undefined} done={() => setEditing(undefined)} />
        </Modal>
      )}
    </section>
  );
}
