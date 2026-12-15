import { encryptBackup, openBackup } from '../domain/backup/encryption.ts';
import { useAction } from './Ledger.tsx';
import { db } from '../storage/db.ts';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import {
  CheckCircle,
  Database,
  DownloadSimple,
  UploadSimple,
  XCircle,
} from '@phosphor-icons/react';
import {
  BACKUP_SCHEMA_VERSION,
  validateBackupJson,
  type AppBackupPayload,
  type BackupCounts,
} from '../domain/backup/backup.ts';
import {
  exportBackupFromDb,
  restoreBackupAtomically,
} from '../storage/repositories.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface BackupRestorePageProps {
  currentCounts: BackupCounts;
  onRestored?: () => void;
}

export function BackupRestorePage({
  currentCounts,
  onRestored,
}: BackupRestorePageProps) {
  const [restorePassword,setRestorePassword]=useState('');
  const [password,setPassword]=useState('');
  const [confirm,setConfirm]=useState('');
  const {run,busy,alert}=useAction();
  const last=useLiveQuery(()=>db.metadata.get('lastExport'),[]);
  const selection=useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [pendingRestore, setPendingRestore] = useState<{
    payload: AppBackupPayload;
    counts: BackupCounts;
  } | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [banner, setBanner] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  async function handleExportJson() {
    setBanner(null);
    const payload = await exportBackupFromDb();
    if(password!==confirm) throw Error('Mật khẩu xác nhận chưa khớp.');
    const raw=JSON.stringify(payload,null,2);
    const json = password ? await encryptBackup(raw,password) : raw;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-chi-tieu-backup-${password?'encrypted-':''}${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    await db.metadata.put({key:'lastExport',value:Date.now()});
    setBanner({
      kind: 'success',
      message: `Đã xuất bản sao lưu JSON (schema v${payload.schemaVersion}) gồm ${payload.data.transactions.length} giao dịch.`,
    });
  }

  async function handleSelectBackupFile(file: File | undefined) {
    if (!file) return;
    setBanner(null);
    setValidationErrors([]);
    setPendingRestore(null);
    setSelectedFileName(file.name);
    const id=++selection.current;
    if(fileInputRef.current) fileInputRef.current.value='';

    try {
      const text = await openBackup(await file.text(),restorePassword);
      if(id!==selection.current) return;
      const result = validateBackupJson(text);
      if (!result.ok) {
        setValidationErrors(result.errors);
      } else {
        setPendingRestore({
          payload: result.payload,
          counts: result.counts,
        });
      }
    } catch (e) {
      if(id===selection.current) setValidationErrors([e instanceof Error?e.message:'Không thể đọc tệp sao lưu đã chọn.']);
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore || isRestoring) return;
    setIsRestoring(true);
    setBanner(null);
    try {
      const counts = await restoreBackupAtomically(pendingRestore.payload);
      setShowConfirm(false);
      setPendingRestore(null);
      setSelectedFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setBanner({
        kind: 'success',
        message: `Khôi phục thành công: ${counts.accounts} tài khoản, ${counts.transactions} giao dịch, ${counts.categories} danh mục, ${counts.rules} quy tắc, ${counts.importBatches} lần nhập.`,
      });
      onRestored?.();
    } catch (err) {
      setShowConfirm(false);
      setBanner({
        kind: 'error',
        message:
          err instanceof Error
            ? `Khôi phục thất bại (dữ liệu hiện tại được giữ nguyên): ${err.message}`
            : 'Khôi phục thất bại. Dữ liệu hiện tại vẫn được giữ nguyên.',
      });
    } finally {
      setIsRestoring(false);
    }
  }

  return (
    <section aria-labelledby="backup-heading" className="space-y-6">
      <div>
        <h1 id="backup-heading" className="text-2xl font-semibold tracking-tight text-[#1A1D1F]">
          Sao lưu & Khôi phục dữ liệu
        </h1>
        <p className="mt-1 text-sm text-[#5C6166]">
          Xuất toàn bộ dữ liệu IndexedDB thành tệp JSON (schema v{BACKUP_SCHEMA_VERSION}) hoặc khôi phục nguyên tử từ bản sao lưu.
        </p>
      </div>

      {banner && (
        <div
          role="status"
          data-testid="backup-status-banner"
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            banner.kind === 'success'
              ? 'border-[#B8D9C5] bg-[#EAF3EE] text-[#265C41]'
              : 'border-[#E7B7B5] bg-[#FCEEEE] text-[#9A332E]'
          }`}
        >
          {banner.kind === 'success' ? (
            <CheckCircle size={18} className="mt-0.5 shrink-0" weight="fill" />
          ) : (
            <XCircle size={18} className="mt-0.5 shrink-0" weight="fill" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Export */}
        <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] text-[#1A1D1F]">
              <Database size={20} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1A1D1F]">
                Xuất bản sao lưu JSON
              </h2>
              <p className="text-xs text-[#5C6166]">
                Đóng gói tài khoản, giao dịch, danh mục, quy tắc phân loại và lịch sử lần nhập.
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-[#EFECE6] bg-[#FAF9F6] p-3.5 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[#787D82]">Tài khoản</dt>
              <dd className="font-mono-num text-sm font-semibold">{currentCounts.accounts}</dd>
            </div>
            <div>
              <dt className="text-[#787D82]">Giao dịch</dt>
              <dd className="font-mono-num text-sm font-semibold">{currentCounts.transactions}</dd>
            </div>
            <div>
              <dt className="text-[#787D82]">Danh mục</dt>
              <dd className="font-mono-num text-sm font-semibold">{currentCounts.categories}</dd>
            </div>
            <div>
              <dt className="text-[#787D82]">Quy tắc</dt>
              <dd className="font-mono-num text-sm font-semibold">{currentCounts.rules}</dd>
            </div>
            <div>
              <dt className="text-[#787D82]">Lần nhập</dt>
              <dd className="font-mono-num text-sm font-semibold">{currentCounts.importBatches}</dd>
            </div>
            <div><dt>Kế hoạch</dt><dd>{currentCounts.plans??0}</dd></div>
          </dl>
          <p className="hint">{last && typeof last.value==='number'?'Lần yêu cầu xuất gần nhất · '+new Date(last.value).toLocaleString('vi-VN'):'Chưa xuất bản sao trên thiết bị này.'}</p>
          <label className="lock-field">Mật khẩu mã hóa khi xuất (tùy chọn)
            <input type="password" autoComplete="new-password" value={password} onChange={e=>{setPassword(e.target.value);setConfirm('')}}/>
          </label>
          {password && <label className="lock-field">Xác nhận mật khẩu
            <input type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/>
          </label>}
          <p className="hint">{password?'Tối thiểu 10 ký tự. Không thể khôi phục mật khẩu nếu quên.':'Để trống để xuất JSON không mã hóa.'}</p>
          {alert}

          <button
            type="button"
            disabled={busy} onClick={() => void run(handleExportJson)}
            data-testid="export-backup-btn"
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[#17191C] px-4 py-2 text-sm font-medium text-white hover:bg-[#2C3035]"
          >
            <DownloadSimple size={16} />
            Tải bản sao lưu JSON
          </button>
        </div>

        {/* Restore */}
        <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#1A1D1F]">
              Khôi phục từ tệp JSON
            </h2>
            <p className="text-xs text-[#5C6166]">
              Kiểm tra schema, phiên bản, kiểu dữ liệu, ID trùng và tham chiếu trước khi thay thế dữ liệu hiện tại. Nếu có lỗi, dữ liệu đang có luôn được giữ nguyên.
            </p>
          </div>

          <label className="lock-field">Mật khẩu khôi phục (nếu có)
            <input type="password" autoComplete="off" value={restorePassword} onChange={e=>{setRestorePassword(e.target.value);selection.current++;setPendingRestore(null)}}/>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="backup-file-input"
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-4 py-2 text-sm font-medium text-[#1A1D1F] hover:bg-[#EAE7DF]"
            >
              <UploadSimple size={16} />
              Chọn tệp sao lưu (.json)
            </label>
            <input
              ref={fileInputRef}
              id="backup-file-input"
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleSelectBackupFile(e.target.files?.[0])}
              className="sr-only"
            />
            {selectedFileName && (
              <span className="font-mono-num text-xs text-[#5C6166]">{selectedFileName}</span>
            )}
          </div>

          {validationErrors.length > 0 && (
            <div
              role="alert"
              data-testid="backup-validation-errors"
              className="rounded-lg border border-[#E7B7B5] bg-[#FCEEEE] p-3.5 text-xs text-[#9A332E]"
            >
              <p className="font-semibold">Tệp sao lưu không hợp lệ (dữ liệu hiện tại vẫn an toàn):</p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                {validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {pendingRestore && (
            <div
              className="rounded-lg border border-[#E5D399] bg-[#FBF6E6] p-4 space-y-3"
              data-testid="backup-valid-preview"
            >
              <div className="text-xs text-[#705100] space-y-1">
                <p className="text-sm font-semibold">
                  Bản sao lưu hợp lệ (Schema v{pendingRestore.payload.schemaVersion})
                </p>
                <p>
                  Tạo lúc:{' '}
                  <span className="font-mono-num">
                    {new Intl.DateTimeFormat('vi-VN', {
                      dateStyle: 'short',
                      timeStyle: 'medium',
                    }).format(new Date(pendingRestore.payload.exportedAt))}
                  </span>
                </p>
                <p>
                  Bao gồm: <strong>{pendingRestore.counts.accounts}</strong> tài khoản ·{' '}
                  <strong>{pendingRestore.counts.transactions}</strong> giao dịch ·{' '}
                  <strong>{pendingRestore.counts.categories}</strong> danh mục ·{' '}
                  <strong>{pendingRestore.counts.rules}</strong> quy tắc ·{' '}
                  <strong>{pendingRestore.counts.importBatches}</strong> lần nhập · {pendingRestore.counts.plans??0} kế hoạch.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowConfirm(true)}
                data-testid="request-restore-btn"
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[#9A332E] px-4 py-2 text-sm font-medium text-white hover:bg-[#7D2824]"
              >
                Khôi phục và thay thế dữ liệu hiện tại
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={showConfirm}
        title="Xác nhận khôi phục bản sao lưu"
        description={
          pendingRestore
            ? `Thao tác này sẽ thay thế toàn bộ ${currentCounts.transactions} giao dịch hiện có bằng ${pendingRestore.counts.transactions} giao dịch, ${pendingRestore.counts.accounts} tài khoản, ${pendingRestore.counts.rules} quy tắc và ${pendingRestore.counts.importBatches} lần nhập từ bản sao lưu. Tiếp tục?`
            : ''
        }
        confirmLabel="Xác nhận khôi phục"
        destructive
        busy={isRestoring}
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => setShowConfirm(false)}
      />
    </section>
  );
}
