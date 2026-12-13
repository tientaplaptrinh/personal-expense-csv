import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Lightning,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { formatIsoDateDisplay } from '../domain/date.ts';
import { formatVnd } from '../domain/money.ts';
import { UNCATEGORIZED_LABEL } from '../domain/reports/analytics.ts';
import {
  previewRetroactiveRules,
  sortRulesByPriority,
  type RetroactiveRulePreview,
} from '../domain/rules/classifier.ts';
import type { Category, ClassificationRule, Transaction } from '../domain/types.ts';
import {
  applyRulesRetroactively,
  createCategory,
  createRule,
  deleteRule,
  moveRulePriority,
  updateRule,
} from '../storage/repositories.ts';

interface RulesPanelProps {
  rules: ClassificationRule[];
  categories: Category[];
  transactions: Transaction[];
  isDemoMode: boolean;
}

export function RulesPanel({
  rules,
  categories,
  transactions,
  isDemoMode,
}: RulesPanelProps) {
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState('');
  const [matchType, setMatchType] = useState<ClassificationRule['matchType']>('contains');
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ?? 'cat-transport');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [ruleError, setRuleError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [newCatName, setNewCatName] = useState('');
  const [catMessage, setCatMessage] = useState('');

  const [retroPreview, setRetroPreview] = useState<RetroactiveRulePreview | null>(null);
  const [isApplyingRetro, setIsApplyingRetro] = useState(false);

  const orderedRules = useMemo(() => sortRulesByPriority(rules), [rules]);
  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    setRuleError('');
    setStatusMessage('');
    if (isDemoMode) {
      setRuleError('Chế độ Demo chỉ xem. Hãy chuyển sang "Sổ của tôi" để tạo quy tắc.');
      return;
    }
    try {
      await createRule({
        name: name || undefined,
        pattern,
        matchType,
        caseSensitive,
        categoryId,
      });
      setName('');
      setPattern('');
      setRetroPreview(null);
      setStatusMessage('Đã thêm quy tắc mới. Các lần nhập CSV tiếp theo sẽ tự áp dụng.');
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : 'Không thể tạo quy tắc.');
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setCatMessage('');
    if (isDemoMode) return;
    try {
      const created = await createCategory({ name: newCatName });
      setNewCatName('');
      setCategoryId(created.id);
      setCatMessage(`Đã tạo danh mục "${created.name}".`);
    } catch (err) {
      setCatMessage(err instanceof Error ? err.message : 'Không thể tạo danh mục.');
    }
  }

  function handlePreviewRetroactive() {
    setStatusMessage('');
    const preview = previewRetroactiveRules(transactions, rules);
    setRetroPreview(preview);
  }

  async function handleConfirmRetroactive() {
    if (isDemoMode || !retroPreview) return;
    setIsApplyingRetro(true);
    try {
      const res = await applyRulesRetroactively();
      setRetroPreview(null);
      setStatusMessage(
        `Đã cập nhật danh mục cho ${res.updatedCount} giao dịch (giữ nguyên ${res.skippedManualCount} giao dịch đã chỉnh tay).`
      );
    } finally {
      setIsApplyingRetro(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="rules-panel">
      {isDemoMode && (
        <div className="rounded-lg border border-[#E5D399] bg-[#FBF6E6] p-3 text-xs text-[#705100]">
          Bạn đang ở Chế độ Demo. Chuyển về "Sổ của tôi" để tạo quy tắc phân loại và áp dụng lên dữ liệu IndexedDB.
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          data-testid="rules-status-banner"
          className="rounded-lg border border-[#B8D9C5] bg-[#EAF3EE] p-3 text-sm text-[#265C41]"
        >
          {statusMessage}
        </div>
      )}

      {/* Create rule form */}
      <form
        onSubmit={(e) => void handleCreateRule(e)}
        className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-4"
        data-testid="create-rule-form"
      >
        <div>
          <h2 className="text-base font-semibold text-[#1A1D1F]">
            Tạo quy tắc phân loại tự động
          </h2>
          <p className="text-xs text-[#5C6166]">
            Áp dụng tự động khi nhập CSV mới. Quy tắc có số thứ tự ưu tiên nhỏ hơn sẽ được xét trước.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="rule-pattern" className="text-xs font-medium text-[#1A1D1F]">
              Từ khóa mô tả *
            </label>
            <input
              id="rule-pattern"
              type="text"
              required
              placeholder="Ví dụ: GRAB, WINMART..."
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rule-match-type" className="text-xs font-medium text-[#1A1D1F]">
              Điều kiện khớp
            </label>
            <select
              id="rule-match-type"
              value={matchType}
              onChange={(e) => setMatchType(e.target.value as ClassificationRule['matchType'])}
              className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="contains">Chứa từ khóa</option>
              <option value="startsWith">Bắt đầu bằng</option>
              <option value="exact">Khớp chính xác</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rule-category" className="text-xs font-medium text-[#1A1D1F]">
              Gán vào danh mục *
            </label>
            <select
              id="rule-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rule-name" className="text-xs font-medium text-[#5C6166]">
              Tên quy tắc (tùy chọn)
            </label>
            <input
              id="rule-name"
              type="text"
              placeholder="Ví dụ: Đi chuyển Grab"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#5C6166]">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
            />
            Phân biệt chữ hoa / chữ thường
          </label>

          <button
            type="submit"
            disabled={isDemoMode}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#17191C] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#2C3035] disabled:opacity-50"
          >
            <Plus size={15} weight="bold" />
            Thêm quy tắc
          </button>
        </div>

        {ruleError && <p className="text-xs text-[#9A332E]">{ruleError}</p>}
      </form>

      {/* Rules priority list & retroactive runner */}
      <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 border-b border-[#EFECE6] pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1D1F]">
              Danh sách quy tắc theo thứ tự ưu tiên ({orderedRules.length})
            </h3>
            <p className="text-xs text-[#5C6166]">
              Ưu tiên #1 được kiểm tra trước tiên. Giao dịch đã chỉnh danh mục bằng tay luôn được bảo toàn khi chạy hồi tố.
            </p>
          </div>

          <button
            type="button"
            disabled={isDemoMode || orderedRules.length === 0 || transactions.length === 0}
            onClick={handlePreviewRetroactive}
            data-testid="preview-retroactive-btn"
            className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-3.5 py-1.5 text-xs font-semibold text-[#1A1D1F] hover:bg-[#EAE7DF] disabled:opacity-50"
          >
            <Lightning size={15} />
            Xem trước áp dụng hồi tố
          </button>
        </div>

        {orderedRules.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#787D82]">
            Chưa có quy tắc nào. Hãy tạo quy tắc ở biểu mẫu phía trên.
          </p>
        ) : (
          <ul className="divide-y divide-[#EFECE6]">
            {orderedRules.map((rule, index) => {
              const cat = categoryById.get(rule.categoryId);
              return (
                <li
                  key={rule.id}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <span className="font-mono-num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#F1F0EC] text-xs font-semibold text-[#1A1D1F]">
                      #{index + 1}
                    </span>
                    <div className="space-y-0.5 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1A1D1F]">{rule.name}</span>
                        <span className="rounded-full border border-[#E4E2DC] bg-[#F7F6F3] px-2 py-0.5 text-xs font-medium text-[#1A1D1F]">
                          → {cat?.name ?? 'Không rõ'}
                        </span>
                        {!rule.enabled && (
                          <span className="rounded-full bg-[#F1F0EC] px-2 py-0.5 text-xs text-[#787D82]">
                            Đang tắt
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5C6166]">
                        Điều kiện:{' '}
                        <strong>
                          {rule.matchType === 'contains'
                            ? 'Chứa'
                            : rule.matchType === 'startsWith'
                              ? 'Bắt đầu bằng'
                              : 'Khớp chính xác'}
                        </strong>{' '}
                        <code className="rounded bg-[#F1F0EC] px-1.5 py-0.5 font-mono-num">
                          {rule.pattern}
                        </code>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isDemoMode || index === 0}
                      onClick={() => void moveRulePriority(rule.id, 'up')}
                      aria-label={`Tăng ưu tiên ${rule.name}`}
                      className="cursor-pointer rounded border border-[#D6D3CB] bg-white p-1.5 text-[#1A1D1F] hover:bg-[#F7F6F3] disabled:opacity-40"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isDemoMode || index === orderedRules.length - 1}
                      onClick={() => void moveRulePriority(rule.id, 'down')}
                      aria-label={`Giảm ưu tiên ${rule.name}`}
                      className="cursor-pointer rounded border border-[#D6D3CB] bg-white p-1.5 text-[#1A1D1F] hover:bg-[#F7F6F3] disabled:opacity-40"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isDemoMode}
                      onClick={() => void updateRule(rule.id, { enabled: !rule.enabled })}
                      className="cursor-pointer rounded border border-[#D6D3CB] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1D1F] hover:bg-[#F7F6F3]"
                    >
                      {rule.enabled ? 'Tạm tắt' : 'Bật lại'}
                    </button>
                    <button
                      type="button"
                      disabled={isDemoMode}
                      onClick={() => {
                        setRetroPreview(null);
                        void deleteRule(rule.id);
                      }}
                      aria-label={`Xóa quy tắc ${rule.name}`}
                      className="cursor-pointer rounded border border-[#E7B7B5] bg-[#FCEEEE] p-1.5 text-[#9A332E] hover:bg-[#F9DADA]"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Retroactive preview box */}
        {retroPreview && (
          <div
            className="rounded-lg border border-[#E5D399] bg-[#FBF6E6] p-4 space-y-3"
            data-testid="retroactive-preview-panel"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-[#705100]">
                <p className="text-sm font-semibold">
                  Xem trước áp dụng hồi tố: {retroPreview.affected.length} giao dịch sẽ đổi danh mục
                </p>
                <p>
                  Bảo toàn nguyên vẹn {retroPreview.skippedManualCount} giao dịch đã chỉnh tay · Không đổi {retroPreview.unchangedCount} giao dịch.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setRetroPreview(null)}
                  className="cursor-pointer rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-xs font-medium text-[#1A1D1F]"
                >
                  Đóng xem trước
                </button>
                <button
                  type="button"
                  disabled={retroPreview.affected.length === 0 || isApplyingRetro}
                  onClick={() => void handleConfirmRetroactive()}
                  data-testid="confirm-retroactive-btn"
                  className="cursor-pointer rounded-lg bg-[#17191C] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2C3035] disabled:opacity-50"
                >
                  {isApplyingRetro
                    ? 'Đang áp dụng...'
                    : `Xác nhận cập nhật (${retroPreview.affected.length})`}
                </button>
              </div>
            </div>

            {retroPreview.affected.length > 0 && (
              <div className="max-h-60 overflow-y-auto rounded-lg border border-[#E5D399] bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EFECE6] bg-[#FAF9F6] text-[#5C6166]">
                      <th className="px-3 py-2">Ngày</th>
                      <th className="px-3 py-2">Mô tả</th>
                      <th className="px-3 py-2">Số tiền</th>
                      <th className="px-3 py-2">Danh mục cũ → mới</th>
                      <th className="px-3 py-2">Quy tắc</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {retroPreview.affected.map((item) => {
                      const oldName = item.oldCategoryId
                        ? categoryById.get(item.oldCategoryId)?.name ?? UNCATEGORIZED_LABEL
                        : UNCATEGORIZED_LABEL;
                      const newName =
                        categoryById.get(item.newCategoryId)?.name ?? item.newCategoryId;
                      return (
                        <tr key={item.transactionId}>
                          <td className="font-mono-num px-3 py-2 whitespace-nowrap">
                            {formatIsoDateDisplay(item.date)}
                          </td>
                          <td className="px-3 py-2">{item.description}</td>
                          <td className="font-mono-num px-3 py-2 whitespace-nowrap">
                            {formatVnd(item.amount, { showPlusSign: true })}
                          </td>
                          <td className="px-3 py-2">
                            <span className="text-[#787D82]">{oldName}</span> →{' '}
                            <strong className="text-[#1A1D1F]">{newName}</strong>
                          </td>
                          <td className="px-3 py-2 text-[#5C6166]">{item.ruleName}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add custom category helper */}
      {!isDemoMode && (
        <form
          onSubmit={(e) => void handleCreateCategory(e)}
          className="flex flex-wrap items-end gap-3 rounded-xl border border-[#E4E2DC] bg-white p-4"
        >
          <div className="flex flex-col gap-1 flex-1 min-w-[200px]">
            <label htmlFor="new-category-name" className="text-xs font-medium text-[#5C6166]">
              Thêm danh mục tùy chỉnh
            </label>
            <input
              id="new-category-name"
              type="text"
              placeholder="Ví dụ: Sức khỏe, Du lịch..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={!newCatName.trim()}
            className="min-h-[38px] cursor-pointer rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-4 py-1.5 text-xs font-semibold text-[#1A1D1F] hover:bg-[#EAE7DF] disabled:opacity-50"
          >
            Tạo danh mục
          </button>
          {catMessage && <span className="text-xs text-[#265C41]">{catMessage}</span>}
        </form>
      )}
    </div>
  );
}
