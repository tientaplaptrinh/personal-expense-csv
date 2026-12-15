import { useMemo, useState, type FormEvent } from 'react';
import { formatIsoDateDisplay } from '../domain/date.ts';
import {
  budgetStatus,
  recurringCandidates,
  parseMoney,
  shiftMonth,
  today,
} from '../domain/ledger.ts';
import { formatVnd } from '../domain/money.ts';
import type { Category, Plan, Transaction } from '../domain/types.ts';
import { db } from '../storage/db.ts';
import { copyBudgets, savePlan } from '../storage/ledger.ts';
import { Modal, useAction } from './Ledger.tsx';

const labels = {
  budget: 'Ngân sách',
  goal: 'Tiết kiệm',
  borrow: 'Đi vay',
  lend: 'Cho vay',
  bill: 'Chi định kỳ',
  salary: 'Thu định kỳ',
};
type Kind = Plan['kind'];
type Props = { plans: Plan[]; rows: Transaction[]; categories: Category[]; demo: boolean };

function PlanEditor({
  existing,
  month,
  categories,
  plans,
  close,
}: Pick<Props, 'categories' | 'plans'> & { existing?: Plan; month: string; close: () => void }) {
  const [kind, setKind] = useState<Kind>(existing?.kind ?? 'budget');
  const [deleting, setDeleting] = useState(false);
  const { busy, run, alert } = useAction();
  const recurring = kind === 'salary' || kind === 'bill';
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    void run(async () => {
      const amount = parseMoney(field('amount'));
      if (kind === 'budget') {
        const categoryId = field('category');
        const id = month + ':' + categoryId;
        if (!existing && plans.some((p) => p.id === id))
          throw Error('Đã có hạn mức cho danh mục này. Hãy chọn Sửa.');
        await savePlan({ kind, id, month, categoryId, amount });
      } else {
        const base = {
          name: field('name'),
          id: existing?.id ?? crypto.randomUUID(),
          due: field('due'),
          amount,
        };
        if (kind === 'salary' || kind === 'bill') {
          const day =
            existing && 'day' in existing && existing.due === base.due
              ? existing.day
              : Number(base.due.slice(-2));
          await savePlan({ ...base, kind, day });
        } else await savePlan({ ...base, kind, paid: parseMoney(field('paid'), true) });
      }
      close();
    });
  }
  return (
    <Modal
      title={existing && plans.some((p) => p.id === existing.id) ? 'Sửa kế hoạch' : 'Thêm kế hoạch'}
      close={close}
    >
      <form className="stack" onSubmit={submit}>
        <label>
          Loại kế hoạch
          <select
            value={kind}
            disabled={!!existing}
            onChange={(e) => setKind(e.target.value as Kind)}
          >
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {kind === 'budget' ? (
          <label>
            Danh mục · {month}
            <select
              required
              name="category"
              defaultValue={existing?.kind === 'budget' ? existing.categoryId : ''}
            >
              <option value="">Chọn danh mục chi</option>
              {categories
                .filter(
                  (c) =>
                    c.kind !== 'income' &&
                    (existing?.kind !== 'budget' || c.id === existing.categoryId),
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <>
            <label>
              Tên kế hoạch hoặc đối tác
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={existing && 'name' in existing ? existing.name : ''}
              />
            </label>
            <label>
              {recurring ? 'Ngày đến hạn tiếp theo' : 'Ngày mục tiêu hoặc hạn trả'}
              <input
                name="due"
                required
                type="date"
                min="1900-01-01"
                max="2100-12-31"
                defaultValue={existing && 'due' in existing ? existing.due : today()}
              />
            </label>
          </>
        )}
        <label>
          {kind === 'budget' ? 'Hạn mức' : recurring ? 'Số tiền mỗi tháng' : 'Tổng số tiền'} (VND)
          <input required name="amount" placeholder="Ví dụ 3tr" defaultValue={existing?.amount} />
        </label>
        {kind !== 'budget' && !recurring && (
          <label>
            {kind === 'goal' ? 'Đã tiết kiệm' : kind === 'lend' ? 'Đã thu hồi' : 'Đã trả'} (VND)
            <input
              name="paid"
              required
              defaultValue={existing && 'paid' in existing ? existing.paid : 0}
            />
          </label>
        )}
        {kind !== 'budget' && (
          <p className="hint">Theo dõi riêng, không tự ghi giao dịch vào ví.</p>
        )}
        {alert}
        <button className="primary" disabled={busy}>
          Lưu kế hoạch
        </button>
        {existing && plans.some((p) => p.id === existing.id) && (
          <button
            type="button"
            className="link warning"
            disabled={busy}
            onClick={() =>
              deleting
                ? run(async () => {
                    await db.plans.delete(existing.id);
                    close();
                  })
                : setDeleting(true)
            }
          >
            {deleting ? 'Xác nhận xóa' : 'Xóa kế hoạch'}
          </button>
        )}
      </form>
    </Modal>
  );
}

export function Plans({ plans, rows, categories, demo }: Props) {
  const [month, setMonth] = useState(demo ? '2026-12' : today().slice(0, 7));
  const [editing, setEditing] = useState<Plan | null>();
  const [message, setMessage] = useState('');
  const { busy, run, alert } = useAction();
  const spent = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of rows)
      if (t.date.startsWith(month) && !t.transferPeer && t.amount < 0) {
        const key = t.categoryId ?? '';
        map.set(key, (map.get(key) ?? 0) - t.amount);
      }
    return map;
  }, [month, rows]);
  const budgets = plans.filter((p) => p.kind === 'budget' && p.month === month) as Extract<
    Plan,
    { kind: 'budget' }
  >[];
  const other = plans.filter((p) => p.kind !== 'budget').sort((a, b) => a.due.localeCompare(b.due));
  const candidates = useMemo(
    () =>
      recurringCandidates(rows).filter(
        (t) =>
          !plans.some(
            (p) =>
              p.kind === (t.amount > 0 ? 'salary' : 'bill') &&
              'name' in p &&
              p.name === t.description,
          ),
      ),
    [rows, plans],
  );
  const limit = budgets.reduce((v, p) => v + p.amount, 0);
  const used = budgets.reduce((v, p) => v + (spent.get(p.categoryId) ?? 0), 0);
  const uncovered = [...spent.values()].reduce((a, b) => a + b, 0) - used;
  const edit = (p: Plan) =>
    !demo && (
      <button className="link" onClick={() => setEditing(p)}>
        Sửa
      </button>
    );
  return (
    <section className="stack ledger">
      <div className="row">
        <h1>Kế hoạch tài chính</h1>
        {!demo && (
          <button className="primary" onClick={() => setEditing(null)}>
            ＋ Thêm kế hoạch
          </button>
        )}
      </div>
      <div className="paper stack">
        <div className="row">
          <h2>Ngân sách tháng</h2>
          <input
            type="month"
            aria-label="Tháng ngân sách"
            value={month}
            min="1900-01"
            max="2100-12"
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) {
                setMonth(e.target.value);
                setMessage('');
              }
            }}
          />
          {!demo && (
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const count = await copyBudgets(shiftMonth(month, -1).slice(0, 7), month);
                  setMessage(
                    count
                      ? 'Đã sao chép ' + count + ' hạn mức.'
                      : 'Không có hạn mức mới để sao chép.',
                  );
                })
              }
            >
              Sao chép tháng trước
            </button>
          )}
        </div>
        {message && <p role="status">{message}</p>}
        {alert}
        {limit > 0 ? (
          <p>
            Đã dùng <strong>{formatVnd(used)}</strong> trên {formatVnd(limit)} trong các danh mục có
            ngân sách.
          </p>
        ) : (
          <p>Chưa có hạn mức. Chọn Thêm kế hoạch để đặt ngân sách cho từng danh mục.</p>
        )}
        {uncovered > 0 && (
          <p className="hint">Chi ngoài các danh mục có hạn mức · {formatVnd(uncovered)}</p>
        )}
        {budgets.map((p) => {
          const spentHere = spent.get(p.categoryId) ?? 0;
          const { ratio, remaining, label, daily, projected } = budgetStatus(
            month,
            p.amount,
            spentHere,
          );
          return (
            <div key={p.id} className="divider stack" data-testid="budget-row">
              <div className="row">
                <h3>{categories.find((c) => c.id === p.categoryId)?.name}</h3>
                <span>
                  {formatVnd(spentHere)} / {formatVnd(p.amount)}
                </span>
                {edit(p)}
              </div>
              <progress
                aria-label="Tỷ lệ đã chi"
                className={ratio >= 1 ? 'red' : ratio >= 0.8 ? 'amber' : ''}
                value={Math.min(1, ratio)}
                max={1}
              />
              <div className="row">
                <strong className={ratio >= 1 ? 'warning' : ''}>
                  {Math.floor(ratio * 100)}% · {label}
                </strong>
                <span>
                  {remaining < 0 ? 'Vượt ' : 'Còn '}
                  {formatVnd(Math.abs(remaining))}
                  {daily !== null && remaining > 0 ? ' · ' + formatVnd(daily) + '/ngày' : ''}
                </span>
              </div>
              {projected !== null && (
                <p className="hint">
                  Ước tính cuối tháng theo mức chi trung bình đến hôm nay · {formatVnd(projected)}
                  {projected > p.amount ? ' (vượt ' + formatVnd(projected - p.amount) + ')' : ''}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <h2>Tiết kiệm, công nợ và lịch định kỳ</h2>
      {!demo && candidates.length > 0 && (
        <article className="paper stack">
          <h3>Gợi ý lịch hàng tháng</h3>
          <p className="hint">
            Cùng ví, nội dung và số tiền trong 3 tháng liên tiếp, ngày giao dịch lệch tối đa 3 ngày.
            Chỉ tạo lịch khi bạn lưu.
          </p>
          {candidates.slice(0, 10).map((t) => (
            <div className="row" key={t.id}>
              <span>
                {t.description} · {formatVnd(t.amount)} · {formatIsoDateDisplay(t.date)}
              </span>
              <button
                className="link"
                onClick={() => {
                  const day = Number(t.date.slice(-2));
                  setEditing({
                    id: crypto.randomUUID(),
                    kind: t.amount > 0 ? 'salary' : 'bill',
                    name: t.description,
                    amount: Math.abs(t.amount),
                    day,
                    due: shiftMonth(t.date.slice(0, 7), 1, day),
                  });
                }}
              >
                Xem gợi ý
              </button>
            </div>
          ))}
        </article>
      )}
      {!other.length && (
        <p className="hint">
          Đặt mục tiêu, ghi số nợ đã trả hoặc theo dõi ngày nhận lương, đóng tiền nhà mỗi tháng.
        </p>
      )}
      <div className="fields">
        {other.map((p) => {
          const complete = 'paid' in p && p.amount === p.paid;
          return (
            <article className="paper stack" key={p.id}>
              <div className="row">
                <span className="hint">{labels[p.kind]}</span>
                {edit(p)}
              </div>
              <h3>{p.name}</h3>
              <p>
                {formatVnd(p.amount)} ·{' '}
                <span className={!complete && p.due < today() ? 'warning' : ''}>
                  {complete ? 'Hoàn thành' : formatIsoDateDisplay(p.due)}
                </span>
              </p>
              {'paid' in p ? (
                <>
                  <progress aria-label="Tiến độ" value={p.paid} max={p.amount} />
                  <p>Còn lại {formatVnd(p.amount - p.paid)}</p>
                </>
              ) : (
                !demo && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await savePlan({ ...p, due: shiftMonth(p.due.slice(0, 7), 1, p.day) });
                      })
                    }
                  >
                    Đã {p.kind === 'bill' ? 'chi' : 'nhận'} · Chuyển kỳ sau
                  </button>
                )
              )}
            </article>
          );
        })}
      </div>
      {editing !== undefined && (
        <PlanEditor
          plans={plans}
          categories={categories}
          month={month}
          existing={editing ?? undefined}
          close={() => setEditing(undefined)}
        />
      )}
    </section>
  );
}
