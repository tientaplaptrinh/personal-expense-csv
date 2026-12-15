import { useMemo, useState } from 'react';
import { formatMonthLabel } from '../domain/date.ts';
import { shiftMonth } from '../domain/ledger.ts';
import { formatVnd } from '../domain/money.ts';
import { filterTransactions } from '../domain/reports/analytics.ts';
import type { Transaction, TransactionFilter } from '../domain/types.ts';

export function Trends({
  rows,
  filter,
  onChange,
}: {
  rows: Transaction[];
  filter: TransactionFilter;
  onChange: (f: TransactionFilter) => void;
}) {
  const [period, setPeriod] = useState(6);
  const series = useMemo(() => {
    const matching = filterTransactions(rows, {
      ...filter,
      month: 'all',
      sortBy: 'date',
      sortOrder: 'desc',
    });
    const end =
      filter.month && filter.month !== 'all' ? filter.month : matching[0]?.date.slice(0, 7);
    if (!end) return [];
    const list = Array.from({ length: period }, (_, i) => ({
      month: shiftMonth(end, i - period + 1).slice(0, 7),
      income: 0,
      expense: 0,
      hasRows: false,
    }));
    const map = new Map(list.map((m) => [m.month, m]));
    for (const t of matching) {
      const m = map.get(t.date.slice(0, 7));
      if (!m || t.transferPeer) continue;
      m.hasRows = true;
      if (t.amount > 0) m.income += t.amount;
      else m.expense -= t.amount;
    }
    return list;
  }, [period, rows, filter]);
  const current = series.at(-1);
  const [day, setDay] = useState(0);
  const daily = useMemo(() => {
    if (!current) return [];
    const days = Array<number>(Number(shiftMonth(current.month, 0, 31).slice(-2))).fill(0);
    for (const row of rows) {
      if (!row.date.startsWith(current.month) || row.transferPeer || row.amount >= 0) continue;
      days[Number(row.date.slice(-2)) - 1] -= row.amount;
    }
    return days;
  }, [current, rows]);
  const last = series.at(-2);
  if (!current) return null;
  const max = Math.max(1, ...series.flatMap((m) => [m.income, m.expense]));
  const peak = Math.max(1, ...daily);
  const selectedDay = day > 0 && day <= daily.length ? day : daily.indexOf(peak) + 1;
  const delta = current.expense - (last?.expense ?? 0);
  const rate = current.income
    ? Math.round((100 * (current.income - current.expense)) / current.income)
    : null;
  return (
    <section className="paper ledger stack" aria-label="Phân tích dòng tiền">
      <div className="row">
        <h2>Xu hướng thu chi</h2>
        <div className="segments">
          {[6, 12].map((p) => (
            <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>
              {p} tháng
            </button>
          ))}
        </div>
      </div>
      <div className="chart-grid">
        <div className="min-w-0">
          <div className="legend">
            <span>Thu</span>
            <span>Chi</span>
          </div>
          <div className="bars">
            {series.map((m) => {
              const label =
                formatMonthLabel(m.month) +
                (m.hasRows
                  ? ' · Thu ' + formatVnd(m.income) + ' · Chi ' + formatVnd(m.expense)
                  : ' · Chưa có dữ liệu');
              return (
                <button
                  key={m.month}
                  disabled={!m.hasRows}
                  title={label}
                  aria-label={label}
                  onClick={() => onChange({ ...filter, month: m.month })}
                >
                  <span>
                    <i style={{ height: (100 * m.income) / max + '%' }} />
                    <i style={{ height: (100 * m.expense) / max + '%' }} />
                  </span>
                  {m.month.slice(-2)}
                </button>
              );
            })}
          </div>
          <p className="hint">Chọn cột để xem tháng tương ứng. Các bộ lọc khác vẫn áp dụng.</p>
        </div>
        <div className="insight">
          <span>{formatMonthLabel(current.month)} · Tỷ lệ tiết kiệm</span>
          <strong>{rate === null ? '—' : rate + '%'}</strong>
          <p>
            {!current.hasRows || !last?.hasRows
              ? 'Chưa đủ dữ liệu để so sánh hai tháng liền kề.'
              : delta === 0
                ? 'Mức chi bằng tháng trước.'
                : 'Chi ' +
                  (delta > 0 ? 'tăng ' : 'giảm ') +
                  formatVnd(Math.abs(delta)) +
                  ' so với tháng trước.'}
          </p>
          <small>Tính trên dữ liệu đã ghi, có thể gồm tháng chưa đủ ngày.</small>
        </div>
      </div>
      {current.expense > 0 && (
        <details className="divider">
          <summary className="cursor-pointer font-semibold">
            Lịch chi tiêu · {formatMonthLabel(current.month)}
          </summary>
          <div className="fields mt-4">
            <div className="calendar">
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((label) => (
                <span key={label}>{label}</span>
              ))}
              {daily.map((amount, i) => (
                <button
                  key={i}
                  title={formatVnd(amount)}
                  aria-label={'Ngày ' + (i + 1) + ' · ' + formatVnd(amount)}
                  aria-pressed={selectedDay === i + 1}
                  onClick={() => setDay(i + 1)}
                  style={{
                    gridColumnStart: i
                      ? undefined
                      : ((new Date(current.month + '-01').getUTCDay() + 6) % 7) + 1,
                    background: amount
                      ? 'rgba(194,94,62,' + (0.12 + (0.73 * amount) / peak) + ')'
                      : '#f7f6f3',
                    color: amount / peak > 0.75 ? '#fff' : '#372b29',
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="stack">
              <h3>
                Ngày {selectedDay} · {formatVnd(daily[selectedDay - 1])}
              </h3>
              <p className="hint">
                Màu đậm hơn biểu thị mức chi cao hơn trong tháng. Chọn một ngày để xem số tiền.
              </p>
              <button
                className="link"
                onClick={() => {
                  const date = current.month + '-' + String(selectedDay).padStart(2, '0');
                  onChange({
                    ...filter,
                    month: current.month,
                    dateFrom: date,
                    dateTo: date,
                    direction: 'expense',
                  });
                }}
                disabled={!daily[selectedDay - 1]}
              >
                Lọc khoản chi ngày này
              </button>
            </div>
          </div>
        </details>
      )}
    </section>
  );
}
