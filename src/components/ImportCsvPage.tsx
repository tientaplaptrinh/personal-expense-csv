import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../storage/db.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  CheckCircle,
  ClockCounterClockwise,
  FileCsv,
  Info,
  Plus,
  Trash,
  UploadSimple,
  Warning,
  XCircle,
} from '@phosphor-icons/react';
import {
  type AmountMappingMode,
  type ColumnMapping,
  type CsvAnalysisResult,
  type CsvDelimiterOption,
} from '../domain/csv/parser.ts';
import { parseCsvAsync } from '../domain/csv/workerClient.ts';
import type { DateFormatMode } from '../domain/csv/dateParser.ts';
import type { ThousandSeparatorMode } from '../domain/csv/amountParser.ts';
import {
  type DeduplicationPlan,
  type DuplicateResolutionAction,
} from '../domain/dedup/fingerprint.ts';
import { formatIsoDateDisplay } from '../domain/date.ts';
import { formatVnd } from '../domain/money.ts';
import type { Account, ImportBatch } from '../domain/types.ts';
import {
  commitImportBatch,
  createAccount,
  getUndoBatchCount,
  prepareImportDedupPlan,
  undoImportBatch,
} from '../storage/repositories.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

type PreviewFilter = 'all' | 'valid' | 'error';

const SAMPLE_FILES = [
  { label: 'Mẫu A (Có dấu, BOM, nhiều dòng)', path: '/samples/saoke-kieu-a.csv', fileName: 'saoke-kieu-a.csv' },
  { label: 'Mẫu B (Ghi nợ/Ghi có, Mã GD)', path: '/samples/saoke-kieu-b.csv', fileName: 'saoke-kieu-b.csv' },
  { label: 'Mẫu C (Tab, amount + type)', path: '/samples/saoke-kieu-c.csv', fileName: 'saoke-kieu-c.csv' },
  { label: 'Mẫu có lỗi định dạng', path: '/samples/saoke-co-loi.csv', fileName: 'saoke-co-loi.csv' },
];

interface ImportCsvPageProps {
  accounts: Account[];
  importBatches: ImportBatch[];
  onImportCompleted?: () => void;
  onGoOverview?: () => void;
}

export function ImportCsvPage({
  accounts,
  importBatches,
  onImportCompleted,
  onGoOverview,
}: ImportCsvPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [showCreateAccount, setShowCreateAccount] = useState<boolean>(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccBank, setNewAccBank] = useState('');
  const [newAccMask, setNewAccMask] = useState('');
  const [accountError, setAccountError] = useState('');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);

  const [fileName, setFileName] = useState<string>('');
  const [rawText, setRawText] = useState<string | null>(null);
  const [rawHadBom, setRawHadBom] = useState<boolean>(false);
  const [fileHash, setFileHash] = useState<string>('');
  const [delimiter, setDelimiter] = useState<CsvDelimiterOption>('auto');
  const [dateFormat, setDateFormat] = useState<DateFormatMode>('DMY');
  const [thousandSeparator, setThousandSeparator] = useState<ThousandSeparatorMode>('auto');
  const [customMapping, setCustomMapping] = useState<ColumnMapping | undefined>(undefined);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [loadError, setLoadError] = useState<string>('');
  const [analysis, setAnalysis] = useState<CsvAnalysisResult | null>(null);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const hashedForTextRef = useRef<string | null>(null);

  const [dedupPlan, setDedupPlan] = useState<DeduplicationPlan | null>(null);
  const [decisions, setDecisions] = useState<Record<string, DuplicateResolutionAction>>({});
  const [isCommitting, setIsCommitting] = useState(false);
  const [commitBanner, setCommitBanner] = useState<{
    kind: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  const [undoTarget, setUndoTarget] = useState<{
    batch: ImportBatch;
    deleteCount: number;
  } | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);

  // Sync default selected account when accounts list loads/changes
  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(accounts[0].id);
    }
  }, [accounts, selectedAccountId]);

  // Run CSV parse & normalization off the main thread in Web Worker with cancellation on rapid changes
  useEffect(() => {
    if (rawText === null) {
      setAnalysis(null);
      setIsParsing(false);
      hashedForTextRef.current = null;
      return;
    }

    let cancelled = false;
    setIsParsing(true);
    const needHash = hashedForTextRef.current !== rawText;

    parseCsvAsync(
      rawText,
      {
        delimiter,
        dateFormat,
        thousandSeparator,
        mapping: customMapping,
        maxPreviewRows: 200,
      },
      needHash
    )
      .then((res) => {
        if (cancelled) return;
        setAnalysis(res.analysis);
        if (res.fileHash) {
          hashedForTextRef.current = rawText;
          setFileHash(res.fileHash);
        }
        setIsParsing(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Không thể phân tích nội dung CSV.');
        setIsParsing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [rawText, delimiter, dateFormat, thousandSeparator, customMapping]);

  // Compute deduplication preview whenever account, file, or parsed valid rows change
  useEffect(() => {
    let cancelled = false;
    if (!analysis || !selectedAccountId || !fileHash || analysis.fileError || analysis.mappingErrors.length > 0) {
      setDedupPlan(null);
      return;
    }

    setDedupPlan(null);
    prepareImportDedupPlan({
      accountId: selectedAccountId,
      fileHash,
      validRows: analysis.validRows,
    })
      .then((plan) => {
        if (cancelled) return;
        setDedupPlan(plan);
        const initial: Record<string, DuplicateResolutionAction> = {};
        for (const c of plan.referenceConflicts) initial[c.candidateKey] = c.action;
        for (const s of plan.suspectedDuplicates) initial[s.candidateKey] = s.action;
        setDecisions(initial);
      })
      .catch(() => {
        if (!cancelled) setDedupPlan(null);
      });

    return () => {
      cancelled = true;
    };
  }, [analysis, selectedAccountId, fileHash, importBatches]);

  const activeMapping = analysis?.appliedMapping;
  const presetKey = 'csv:' + JSON.stringify([selectedAccountId,analysis?.headers,analysis?.detectedDelimiter]);
  const preset = useLiveQuery(async ()=>(await db.metadata.get(presetKey))?.value as
    { mapping:ColumnMapping; dateFormat:DateFormatMode; thousandSeparator:ThousandSeparatorMode } | undefined,[presetKey]);
  const [presetMessage,setPresetMessage]=useState('');
  useEffect(()=>setPresetMessage(''),[presetKey,rawText]);
  async function rememberMapping(){
    try {
      await db.metadata.put({key:presetKey,value:{mapping:activeMapping,dateFormat,thousandSeparator}});
      setPresetMessage('Đã lưu mẫu trên thiết bị cho tài khoản và bộ cột này.');
    }catch{setPresetMessage('Không lưu được mẫu.');}
  }

  async function loadCsvContent(name: string, text: string, detectedRawBom = false) {
    setLoadError('');
    setCommitBanner(null);
    hashedForTextRef.current = null;
    setFileHash('');
    setFileName(name);
    setRawHadBom(detectedRawBom || text.charCodeAt(0) === 0xfeff);
    setRawText(text);
    setDelimiter('auto');
    setCustomMapping(undefined);
    setPreviewFilter('all');
  }

  async function handleFileChange(file: File | undefined) {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const hasUtf8Bom =
        bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
      const text = new TextDecoder('utf-8').decode(bytes);
      await loadCsvContent(file.name, text, hasUtf8Bom);
    } catch {
      setLoadError('Không thể đọc tệp đã chọn. Vui lòng kiểm tra quyền đọc tệp.');
    }
  }

  async function handleLoadSample(samplePath: string, sampleName: string) {
    try {
      const res = await fetch(import.meta.env.BASE_URL + samplePath.replace(/^\//,''));
      if (!res.ok) throw new Error('HTTP error');
      const buffer = await res.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const hasUtf8Bom =
        bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
      const text = new TextDecoder('utf-8').decode(bytes);
      await loadCsvContent(sampleName, text, hasUtf8Bom);
    } catch {
      setLoadError(`Không tải được tệp mẫu ${sampleName}.`);
    }
  }

  function handleResetFile() {
    setFileName('');
    setRawText(null);
    setFileHash('');
    setCustomMapping(undefined);
    setDedupPlan(null);
    setDecisions({});
    setLoadError('');
    setCommitBanner(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function updateMapping(patch: Partial<ColumnMapping>) {
    if (!activeMapping) return;
    setCustomMapping({
      ...activeMapping,
      ...patch,
    });
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    if (isCreatingAccount) return;
    setAccountError('');
    setIsCreatingAccount(true);
    try {
      const acc = await createAccount({
        name: newAccName,
        bankName: newAccBank,
        accountMask: newAccMask,
      });
      setSelectedAccountId(acc.id);
      setNewAccName('');
      setNewAccBank('');
      setNewAccMask('');
      setShowCreateAccount(false);
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'Không thể tạo tài khoản.');
    } finally {
      setIsCreatingAccount(false);
    }
  }

  const plannedSaveCount = useMemo(() => {
    if (!dedupPlan || dedupPlan.exactFileDuplicateBatchId) return 0;
    let count = dedupPlan.readyRows.length;
    for (const c of dedupPlan.referenceConflicts) {
      if ((decisions[c.candidateKey] ?? c.action) === 'keep') count++;
    }
    for (const s of dedupPlan.suspectedDuplicates) {
      if ((decisions[s.candidateKey] ?? s.action) === 'keep') count++;
    }
    return count;
  }, [dedupPlan, decisions]);

  async function handleConfirmImport() {
    if (!analysis || !selectedAccountId || !fileHash || isCommitting) return;
    setIsCommitting(true);
    setCommitBanner(null);
    try {
      const res = await commitImportBatch({
        accountId: selectedAccountId,
        fileName,
        fileHash,
        totalRows: analysis.totalDataRows,
        errorCount: analysis.errorCount,
        validRows: analysis.validRows,
        decisions,
        presetUsed: analysis.appliedMapping.amountMode,
      });

      if (res.status === 'duplicate_file') {
        setCommitBanner({
          kind: 'warning',
          message: 'Tệp CSV này đã được nhập vào tài khoản đang chọn trước đó. Không tạo giao dịch trùng.',
        });
      } else {
        setCommitBanner({
          kind: 'success',
          message: `Đã lưu thành công ${res.savedCount} giao dịch từ "${fileName}" (bỏ qua ${analysis.errorCount} dòng lỗi và ${res.duplicateSkippedCount} dòng trùng).`,
        });
        onImportCompleted?.();
      }
    } catch (err) {
      setCommitBanner({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Lỗi khi lưu giao dịch vào IndexedDB.',
      });
    } finally {
      setIsCommitting(false);
    }
  }

  async function handleRequestUndo(batch: ImportBatch) {
    const deleteCount = await getUndoBatchCount(batch.id);
    setUndoTarget({ batch, deleteCount });
  }

  async function handleConfirmUndo() {
    if (!undoTarget || isUndoing) return;
    setIsUndoing(true);
    try {
      const res = await undoImportBatch(undoTarget.batch.id);
      setCommitBanner({
        kind: 'success',
        message: `Đã hoàn tác lần nhập "${undoTarget.batch.fileName}" và xóa ${res.deletedTransactionCount} giao dịch liên quan.`,
      });
      setUndoTarget(null);
    } catch (err) {
      setCommitBanner({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Không thể hoàn tác lần nhập.',
      });
    } finally {
      setIsUndoing(false);
    }
  }

  const displayedRows = useMemo(() => {
    if (!analysis) return [];
    if (previewFilter === 'error') return analysis.errorPreviewRows;
    if (previewFilter === 'valid') {
      return analysis.previewRows.filter((r) => r.status === 'valid');
    }
    return analysis.previewRows;
  }, [analysis, previewFilter]);

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  return (
    <section aria-labelledby="import-heading" className="space-y-6">
      <div>
        <h1 id="import-heading" className="text-2xl font-semibold tracking-tight text-[#1A1D1F]">
          Nhập sao kê CSV
        </h1>
        <p className="mt-1 text-sm text-[#5C6166]">
          Chọn tài khoản cục bộ, xem trước chuẩn hóa và kiểm tra chống trùng trước khi ghi vào IndexedDB.
        </p>
      </div>

      {commitBanner && (
        <div
          role="status"
          data-testid="import-commit-banner"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${
            commitBanner.kind === 'success'
              ? 'border-[#B8D9C5] bg-[#EAF3EE] text-[#265C41]'
              : commitBanner.kind === 'warning'
                ? 'border-[#E5D399] bg-[#FBF6E6] text-[#705100]'
                : 'border-[#E7B7B5] bg-[#FCEEEE] text-[#9A332E]'
          }`}
        >
          <span>{commitBanner.message}</span>
          {commitBanner.kind === 'success' && onGoOverview && (
            <button
              type="button"
              onClick={onGoOverview}
              className="cursor-pointer rounded-lg bg-[#265C41] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E4A34]"
            >
              Xem Tổng quan
            </button>
          )}
        </div>
      )}

      {/* Step 1: Account & File picker */}
      <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-5">
        {/* Account selection */}
        <div className="space-y-3 border-b border-[#EFECE6] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#1A1D1F]">
                1. Tài khoản nhận giao dịch
              </h2>
              <p className="text-xs text-[#5C6166]">
                Chống trùng tệp và mã giao dịch được kiểm tra riêng trong phạm vi từng tài khoản.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateAccount((prev) => !prev)}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-3 py-1.5 text-xs font-medium text-[#1A1D1F] hover:bg-[#EAE7DF]"
            >
              <Plus size={14} weight="bold" />
              {showCreateAccount ? 'Đóng form' : 'Tạo tài khoản mới'}
            </button>
          </div>

          <div className="flex flex-col gap-1.5 max-w-md">
            <label htmlFor="import-account-select" className="text-xs font-medium text-[#5C6166]">
              Chọn tài khoản cục bộ *
            </label>
            <select
              id="import-account-select"
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="min-h-[40px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-sm text-[#1A1D1F]"
            >
              {accounts.length === 0 ? (
                <option value="">-- Chưa có tài khoản, hãy tạo mới --</option>
              ) : (
                accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {(showCreateAccount || accounts.length === 0) && (
            <form
              onSubmit={(e) => void handleCreateAccount(e)}
              className="grid grid-cols-1 gap-3 rounded-lg border border-[#E4E2DC] bg-[#FAF9F6] p-4 sm:grid-cols-4 sm:items-end"
              data-testid="create-account-form"
            >
              <div className="flex flex-col gap-1 sm:col-span-2">
                <label htmlFor="new-acc-name" className="text-xs font-medium text-[#1A1D1F]">
                  Tên tài khoản *
                </label>
                <input
                  id="new-acc-name"
                  type="text"
                  required
                  placeholder="Ví dụ: Vietcombank ••4821"
                  value={newAccName}
                  onChange={(e) => setNewAccName(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="new-acc-bank" className="text-xs font-medium text-[#5C6166]">
                  Ngân hàng
                </label>
                <input
                  id="new-acc-bank"
                  type="text"
                  placeholder="VCB / TCB..."
                  value={newAccBank}
                  onChange={(e) => setNewAccBank(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="submit"
                  disabled={isCreatingAccount}
                  className="min-h-[38px] cursor-pointer rounded-lg bg-[#17191C] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#2C3035] disabled:opacity-50"
                >
                  {isCreatingAccount ? 'Đang lưu...' : 'Lưu tài khoản'}
                </button>
              </div>
              {accountError && (
                <p className="text-xs text-[#9A332E] sm:col-span-4">{accountError}</p>
              )}
            </form>
          )}
        </div>

        {/* File picker */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] text-[#1A1D1F]">
              <FileCsv size={22} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#1A1D1F]">
                2. Chọn tệp sao kê (.csv)
              </h2>
              <p className="text-xs text-[#5C6166]">
                Hỗ trợ UTF-8 có/không BOM, dấu phẩy, chấm phẩy, tab, LF/CRLF và ô mô tả nhiều dòng.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="csv-file-input"
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[#17191C] px-4 py-2 text-sm font-medium text-white hover:bg-[#2C3035]"
            >
              <UploadSimple size={16} />
              Chọn tệp CSV
            </label>
            <input
              ref={fileInputRef}
              id="csv-file-input"
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="sr-only"
            />
            {rawText !== null && (
              <button
                type="button"
                onClick={handleResetFile}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-xs font-medium text-[#1A1D1F] hover:bg-[#F7F6F3]"
              >
                <Trash size={15} />
                Xóa tệp
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[#EFECE6] pt-3">
          <p className="mb-2 text-xs font-medium text-[#5C6166]">
            Hoặc nạp nhanh các tệp mẫu có sẵn để kiểm tra:
          </p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_FILES.map((sample) => (
              <button
                key={sample.fileName}
                type="button"
                onClick={() => void handleLoadSample(sample.path, sample.fileName)}
                className="cursor-pointer rounded-lg border border-[#D6D3CB] bg-[#F7F6F3] px-3 py-1.5 text-xs font-medium text-[#1A1D1F] hover:bg-[#EAE7DF]"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {loadError && (
          <div role="alert" className="rounded-lg border border-[#E7B7B5] bg-[#FCEEEE] p-3 text-sm text-[#9A332E]">
            {loadError}
          </div>
        )}

        {(isParsing || isCommitting) && (
          <div
            role="status"
            aria-live="polite"
            data-testid="csv-progress-indicator"
            className="flex items-center gap-3 rounded-lg border border-[#D6D3CB] bg-[#FAF9F6] p-3 text-xs font-medium text-[#1A1D1F]"
          >
            <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#1A1D1F] border-t-transparent" />
            <span>
              {isCommitting
                ? `Đang lưu ${plannedSaveCount.toLocaleString('vi-VN')} giao dịch vào IndexedDB...`
                : 'Đang đọc và chuẩn hóa tệp CSV trong luồng nền...'}
            </span>
          </div>
        )}
      </div>

      {analysis && (
        <>
          {analysis.fileError ? (
            <div
              role="alert"
              data-testid="csv-file-error"
              className="flex items-start gap-3 rounded-xl border border-[#E7B7B5] bg-[#FCEEEE] p-4 text-sm text-[#9A332E]"
            >
              <XCircle size={20} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Không thể đọc nội dung tệp {fileName}</p>
                <p className="mt-1">{analysis.fileError}</p>
              </div>
            </div>
          ) : (
            <>
              {/* Step 3: Format & Mapping controls */}
              <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1A1D1F]">
                      3. Định dạng và ánh xạ cột — <span className="font-mono-num">{fileName}</span>
                    </h2>
                    <p className="text-xs text-[#5C6166]">
                      Phát hiện {analysis.headers.length} cột, {analysis.totalDataRows} dòng dữ liệu
                      {analysis.hadBom || rawHadBom ? ' · Có UTF-8 BOM' : ' · UTF-8 không BOM'}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E2DC] bg-[#F7F6F3] px-3 py-1 text-xs font-medium text-[#5C6166]">
                    <Info size={14} /> Bản xem trước chưa lưu vào DB
                  </span>
                </div>

                {selectedAccountId && <div className="row">
                  <button className="link" disabled={isParsing || !!analysis.mappingErrors.length} onClick={rememberMapping}>Lưu mẫu cho tài khoản</button>
                  {preset && <button className="secondary" disabled={isParsing} onClick={()=>{
                    setCustomMapping(preset.mapping);setDateFormat(preset.dateFormat);setThousandSeparator(preset.thousandSeparator);
                    setPresetMessage('Đã áp dụng mẫu. Hãy kiểm tra bản xem trước trước khi nhập.');
                  }}>Áp dụng mẫu đã lưu</button>}
                  <span role="status" className="hint">{presetMessage}</span>
                </div>}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="csv-delimiter" className="text-xs font-medium text-[#5C6166]">
                      Dấu phân cách cột
                    </label>
                    <select
                      id="csv-delimiter"
                      value={delimiter}
                      onChange={(e) => {
                        setDelimiter(e.target.value as CsvDelimiterOption);
                        setCustomMapping(undefined);
                      }}
                      className="min-h-[40px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-sm text-[#1A1D1F]"
                    >
                      <option value="auto">
                        Tự động ({analysis.detectedDelimiter === '\t' ? 'Tab' : analysis.detectedDelimiter})
                      </option>
                      <option value=",">Dấu phẩy (,)</option>
                      <option value=";">Dấu chấm phẩy (;)</option>
                      <option value={'\t'}>Tab (\t)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="csv-date-format" className="text-xs font-medium text-[#5C6166]">
                      Định dạng ngày
                    </label>
                    <select
                      id="csv-date-format"
                      value={dateFormat}
                      onChange={(e) => setDateFormat(e.target.value as DateFormatMode)}
                      className="min-h-[40px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-sm text-[#1A1D1F]"
                    >
                      <option value="DMY">DD/MM/YYYY (Ngày/Tháng/Năm)</option>
                      <option value="MDY">MM/DD/YYYY (Tháng/Ngày/Năm)</option>
                      <option value="YMD">YYYY-MM-DD (Năm-Tháng-Ngày)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="csv-thousand-sep" className="text-xs font-medium text-[#5C6166]">
                      Phân cách hàng nghìn
                    </label>
                    <select
                      id="csv-thousand-sep"
                      value={thousandSeparator}
                      onChange={(e) => setThousandSeparator(e.target.value as ThousandSeparatorMode)}
                      className="min-h-[40px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-sm text-[#1A1D1F]"
                    >
                      <option value="auto">
                        Tự nhận diện ({analysis.resolvedThousandSeparator === 'dot' ? 'Dấu chấm' : 'Dấu phẩy'})
                      </option>
                      <option value="dot">Dấu chấm (1.250.000)</option>
                      <option value="comma">Dấu phẩy (1,250,000)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="csv-amount-mode" className="text-xs font-medium text-[#5C6166]">
                      Kiểu cột số tiền
                    </label>
                    <select
                      id="csv-amount-mode"
                      value={activeMapping?.amountMode ?? 'signed'}
                      onChange={(e) =>
                        updateMapping({ amountMode: e.target.value as AmountMappingMode })
                      }
                      className="min-h-[40px] rounded-lg border border-[#D6D3CB] bg-white px-3 py-2 text-sm text-[#1A1D1F]"
                    >
                      <option value="signed">Số tiền có dấu (+/-)</option>
                      <option value="debit_credit">Hai cột Ghi nợ / Ghi có</option>
                      <option value="amount_with_type">Số tiền + Cột loại (thu/chi)</option>
                    </select>
                  </div>
                </div>

                {activeMapping && (
                  <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#EFECE6] bg-[#FAF9F6] p-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="map-date-col" className="text-xs font-medium text-[#1A1D1F]">
                        Cột Ngày *
                      </label>
                      <select
                        id="map-date-col"
                        value={activeMapping.dateColumn ?? ''}
                        onChange={(e) =>
                          updateMapping({
                            dateColumn: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="">-- Chọn cột --</option>
                        {analysis.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="map-desc-col" className="text-xs font-medium text-[#1A1D1F]">
                        Cột Mô tả *
                      </label>
                      <select
                        id="map-desc-col"
                        value={activeMapping.descriptionColumn ?? ''}
                        onChange={(e) =>
                          updateMapping({
                            descriptionColumn:
                              e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="">-- Chọn cột --</option>
                        {analysis.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    {activeMapping.amountMode === 'signed' && (
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="map-amount-col" className="text-xs font-medium text-[#1A1D1F]">
                          Cột Số tiền *
                        </label>
                        <select
                          id="map-amount-col"
                          value={activeMapping.amountColumn ?? ''}
                          onChange={(e) =>
                            updateMapping({
                              amountColumn:
                                e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="">-- Chọn cột --</option>
                          {analysis.headers.map((h, i) => (
                            <option key={i} value={i}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {activeMapping.amountMode === 'debit_credit' && (
                      <>
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="map-debit-col" className="text-xs font-medium text-[#1A1D1F]">
                            Cột Ghi nợ (Chi) *
                          </label>
                          <select
                            id="map-debit-col"
                            value={activeMapping.debitColumn ?? ''}
                            onChange={(e) =>
                              updateMapping({
                                debitColumn:
                                  e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">-- Chọn cột --</option>
                            {analysis.headers.map((h, i) => (
                              <option key={i} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="map-credit-col" className="text-xs font-medium text-[#1A1D1F]">
                            Cột Ghi có (Thu) *
                          </label>
                          <select
                            id="map-credit-col"
                            value={activeMapping.creditColumn ?? ''}
                            onChange={(e) =>
                              updateMapping({
                                creditColumn:
                                  e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">-- Chọn cột --</option>
                            {analysis.headers.map((h, i) => (
                              <option key={i} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}

                    {activeMapping.amountMode === 'amount_with_type' && (
                      <>
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="map-amount-col" className="text-xs font-medium text-[#1A1D1F]">
                            Cột Số tiền *
                          </label>
                          <select
                            id="map-amount-col"
                            value={activeMapping.amountColumn ?? ''}
                            onChange={(e) =>
                              updateMapping({
                                amountColumn:
                                  e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">-- Chọn cột --</option>
                            {analysis.headers.map((h, i) => (
                              <option key={i} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="map-type-col" className="text-xs font-medium text-[#1A1D1F]">
                            Cột Loại (thu/chi) *
                          </label>
                          <select
                            id="map-type-col"
                            value={activeMapping.typeColumn ?? ''}
                            onChange={(e) =>
                              updateMapping({
                                typeColumn:
                                  e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">-- Chọn cột --</option>
                            {analysis.headers.map((h, i) => (
                              <option key={i} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="map-ref-col" className="text-xs font-medium text-[#5C6166]">
                        Cột Mã giao dịch (tùy chọn)
                      </label>
                      <select
                        id="map-ref-col"
                        value={activeMapping.referenceCodeColumn ?? ''}
                        onChange={(e) =>
                          updateMapping({
                            referenceCodeColumn:
                              e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="min-h-[38px] rounded-lg border border-[#D6D3CB] bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="">-- Không có --</option>
                        {analysis.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {(analysis.ambiguity.hasAmbiguousDates ||
                  analysis.ambiguity.hasAmbiguousThousands) && (
                  <div
                    className="rounded-lg border border-[#E5D399] bg-[#FBF6E6] p-3.5 text-xs text-[#705100] space-y-1"
                    data-testid="csv-ambiguity-banner"
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Warning size={16} />
                      Dữ liệu có giá trị có thể hiểu theo nhiều cách
                    </div>
                    {analysis.ambiguity.hasAmbiguousDates && (
                      <p>
                        Ngày mơ hồ (ví dụ:{' '}
                        <span className="font-mono-num font-semibold">
                          {analysis.ambiguity.ambiguousDateExamples.join(', ')}
                        </span>
                        ) đang được đọc theo{' '}
                        <strong>
                          {dateFormat === 'DMY'
                            ? 'DD/MM/YYYY'
                            : dateFormat === 'MDY'
                              ? 'MM/DD/YYYY'
                              : 'YYYY-MM-DD'}
                        </strong>
                        .
                      </p>
                    )}
                    {analysis.ambiguity.hasAmbiguousThousands && (
                      <p>
                        Số tiền có 1 dấu phân cách 3 chữ số (ví dụ:{' '}
                        <span className="font-mono-num font-semibold">
                          {analysis.ambiguity.ambiguousThousandExamples.join(', ')}
                        </span>
                        ) đang dùng quy ước{' '}
                        <strong>
                          {analysis.resolvedThousandSeparator === 'dot'
                            ? 'Dấu chấm (.) phân cách nghìn'
                            : 'Dấu phẩy (,) phân cách nghìn'}
                        </strong>
                        .
                      </p>
                    )}
                  </div>
                )}

                {analysis.mappingErrors.length > 0 && (
                  <div
                    role="alert"
                    data-testid="csv-mapping-errors"
                    className="rounded-lg border border-[#E7B7B5] bg-[#FCEEEE] p-3.5 text-sm text-[#9A332E]"
                  >
                    <p className="font-semibold">Ánh xạ cột chưa đầy đủ:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                      {analysis.mappingErrors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Step 4: Preview & Dedup & Confirm */}
              {analysis.mappingErrors.length === 0 && (
                <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-[#1A1D1F]">
                        4. Xem trước chuẩn hóa, chống trùng và lưu dữ liệu
                      </h2>
                      <p className="text-xs text-[#5C6166]">
                        Hiển thị {displayedRows.length} / {analysis.totalDataRows} dòng
                        {analysis.totalDataRows > 200 ? ' (giới hạn xem trước 200 dòng đầu)' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-[#EAF3EE] px-2.5 py-1 font-medium text-[#265C41]"
                        data-testid="preview-valid-count"
                      >
                        <CheckCircle size={14} weight="fill" />
                        Hợp lệ: {analysis.validCount}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
                          analysis.errorCount > 0
                            ? 'bg-[#FCEEEE] text-[#9A332E]'
                            : 'bg-[#F1F0EC] text-[#5C6166]'
                        }`}
                        data-testid="preview-error-count"
                      >
                        <XCircle size={14} weight="fill" />
                        Lỗi: {analysis.errorCount}
                      </span>
                    </div>
                  </div>

                  {/* Exact file duplicate block */}
                  {dedupPlan?.exactFileDuplicateBatchId && (
                    <div
                      role="alert"
                      data-testid="duplicate-file-warning"
                      className="rounded-lg border border-[#E7B7B5] bg-[#FCEEEE] p-4 text-sm text-[#9A332E]"
                    >
                      <p className="font-semibold">
                        Tệp "{fileName}" đã được nhập vào tài khoản này trước đó.
                      </p>
                      <p className="mt-1 text-xs">
                        Hệ thống ngăn nhập lại chính xác cùng tệp vào cùng tài khoản để tránh nhân đôi dữ liệu. Bạn có thể chọn tài khoản khác hoặc hoàn tác lần nhập cũ ở mục Lịch sử bên dưới.
                      </p>
                    </div>
                  )}

                  {/* Reference conflicts */}
                  {dedupPlan && dedupPlan.referenceConflicts.length > 0 && (
                    <div
                      className="rounded-lg border border-[#E7B7B5] bg-[#FFF8F8] p-4 space-y-3"
                      data-testid="reference-conflicts-panel"
                    >
                      <div>
                        <h3 className="text-sm font-semibold text-[#9A332E]">
                          Xung đột mã giao dịch ({dedupPlan.referenceConflicts.length})
                        </h3>
                        <p className="text-xs text-[#5C6166]">
                          Các dòng dưới đây trùng mã giao dịch trong tài khoản nhưng khác nội dung, ngày hoặc số tiền. Dữ liệu cũ sẽ không bị ghi đè âm thầm.
                        </p>
                      </div>
                      <ul className="space-y-2.5">
                        {dedupPlan.referenceConflicts.map((conflict) => (
                          <li
                            key={conflict.candidateKey}
                            className="rounded-lg border border-[#E4E2DC] bg-white p-3 text-xs space-y-2"
                          >
                            <div className="font-semibold text-[#9A332E]">
                              Dòng #{conflict.incoming.rowNumber}: {conflict.reason}
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <div className="rounded bg-[#F7F6F3] p-2">
                                <span className="font-semibold text-[#5C6166]">Đã lưu trong sổ:</span>
                                <p className="mt-0.5 text-[#1A1D1F]">
                                  {formatIsoDateDisplay(conflict.existing.date)} · {conflict.existing.description} ·{' '}
                                  <span className="font-mono-num font-semibold">
                                    {formatVnd(conflict.existing.amount, { showPlusSign: true })}
                                  </span>
                                </p>
                              </div>
                              <div className="rounded bg-[#F7F6F3] p-2">
                                <span className="font-semibold text-[#5C6166]">Từ CSV mới:</span>
                                <p className="mt-0.5 text-[#1A1D1F]">
                                  {formatIsoDateDisplay(conflict.incoming.date)} · {conflict.incoming.description} ·{' '}
                                  <span className="font-mono-num font-semibold">
                                    {formatVnd(conflict.incoming.amount, { showPlusSign: true })}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-4 pt-1">
                              <label className="inline-flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="radio"
                                  name={`conflict-${conflict.candidateKey}`}
                                  checked={(decisions[conflict.candidateKey] ?? conflict.action) === 'skip'}
                                  onChange={() =>
                                    setDecisions((d) => ({ ...d, [conflict.candidateKey]: 'skip' }))
                                  }
                                />
                                Bỏ qua dòng mới (giữ dữ liệu cũ)
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="radio"
                                  name={`conflict-${conflict.candidateKey}`}
                                  checked={(decisions[conflict.candidateKey] ?? conflict.action) === 'keep'}
                                  onChange={() =>
                                    setDecisions((d) => ({ ...d, [conflict.candidateKey]: 'keep' }))
                                  }
                                />
                                Giữ cả hai (nhập như giao dịch riêng)
                              </label>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Suspected duplicates (no reference code) */}
                  {dedupPlan && dedupPlan.suspectedDuplicates.length > 0 && (
                    <div
                      className="rounded-lg border border-[#E5D399] bg-[#FBF6E6] p-4 space-y-3"
                      data-testid="suspected-duplicates-panel"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-[#705100]">
                            Giao dịch có thể trùng ({dedupPlan.suspectedDuplicates.length})
                          </h3>
                          <p className="text-xs text-[#705100]">
                            Đối chiếu ngày và số tiền. Giao dịch nhập tay có thể khác mô tả trên sao kê. Chọn bỏ qua nếu khoản này đã được ghi sổ.
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...decisions };
                              for (const s of dedupPlan.suspectedDuplicates) {
                                next[s.candidateKey] = 'keep';
                              }
                              setDecisions(next);
                            }}
                            className="cursor-pointer rounded border border-[#D6D3CB] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1D1F]"
                          >
                            Giữ tất cả
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...decisions };
                              for (const s of dedupPlan.suspectedDuplicates) {
                                next[s.candidateKey] = 'skip';
                              }
                              setDecisions(next);
                            }}
                            className="cursor-pointer rounded border border-[#D6D3CB] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1D1F]"
                          >
                            Bỏ qua tất cả
                          </button>
                        </div>
                      </div>

                      <ul className="space-y-2">
                        {dedupPlan.suspectedDuplicates.map((item) => (
                          <li
                            key={item.candidateKey}
                            className="flex flex-col gap-2 rounded-lg border border-[#E5D399] bg-white p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              <span className="font-semibold text-[#1A1D1F]">
                                Dòng #{item.incoming.rowNumber}: {formatIsoDateDisplay(item.incoming.date)} · {item.incoming.description}
                              </span>{' '}
                              <span className="font-mono-num font-semibold">
                                ({formatVnd(item.incoming.amount, { showPlusSign: true })})
                              </span>
                              <p className="mt-0.5 text-[#5C6166]">
                                {item.matchKind === 'db_match'
                                  ? 'Đối chiếu giao dịch đã lưu · ' + item.existing?.description
                                  : `Giống dòng #${item.matchedRowNumber} trong cùng tệp CSV (mặc định giữ lại).`}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-3">
                              <label className="inline-flex cursor-pointer items-center gap-1">
                                <input
                                  type="radio"
                                  name={`dup-${item.candidateKey}`}
                                  checked={(decisions[item.candidateKey] ?? item.action) === 'keep'}
                                  onChange={() =>
                                    setDecisions((d) => ({ ...d, [item.candidateKey]: 'keep' }))
                                  }
                                />
                                Giữ lại
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1">
                                <input
                                  type="radio"
                                  name={`dup-${item.candidateKey}`}
                                  checked={(decisions[item.candidateKey] ?? item.action) === 'skip'}
                                  onChange={() =>
                                    setDecisions((d) => ({ ...d, [item.candidateKey]: 'skip' }))
                                  }
                                />
                                Bỏ qua
                              </label>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Explicit confirm bar */}
                  {dedupPlan && !dedupPlan.exactFileDuplicateBatchId && (
                    <div className="flex flex-col gap-3 rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-xs text-[#1A1D1F] space-y-0.5" data-testid="commit-plan-summary">
                        <p className="font-semibold text-sm">
                          Sẽ lưu {plannedSaveCount} dòng hợp lệ
                          {analysis.errorCount > 0 ? ` và bỏ qua ${analysis.errorCount} dòng lỗi` : ''}.
                        </p>
                        {dedupPlan.autoSkippedRefDuplicates.length > 0 && (
                          <p className="text-[#5C6166]">
                            Tự động bỏ qua {dedupPlan.autoSkippedRefDuplicates.length} dòng trùng mã giao dịch.
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!selectedAccountId || plannedSaveCount === 0 || isCommitting}
                        onClick={() => void handleConfirmImport()}
                        data-testid="confirm-import-button"
                        className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#17191C] px-5 py-2 text-sm font-medium text-white hover:bg-[#2C3035] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle size={17} />
                        {isCommitting ? 'Đang lưu...' : `Xác nhận lưu (${plannedSaveCount} GD)`}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', `Tất cả (${analysis.totalDataRows})`],
                        ['valid', `Hợp lệ (${analysis.validCount})`],
                        ['error', `Chỉ dòng lỗi (${analysis.errorCount})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPreviewFilter(key)}
                        aria-pressed={previewFilter === key}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
                          previewFilter === key
                            ? 'bg-[#17191C] text-white'
                            : 'border border-[#D6D3CB] bg-white text-[#5C6166] hover:bg-[#F7F6F3]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#E4E2DC]">
                    <table className="w-full border-collapse text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#E4E2DC] bg-[#F7F6F3] text-xs font-semibold text-[#5C6166]">
                          <th scope="col" className="w-16 px-3 py-2.5">Dòng</th>
                          <th scope="col" className="w-28 px-3 py-2.5">Ngày</th>
                          <th scope="col" className="min-w-[200px] px-3 py-2.5">Mô tả</th>
                          <th scope="col" className="w-20 px-3 py-2.5">Chiều</th>
                          <th scope="col" className="w-36 px-3 py-2.5 text-right">Số tiền</th>
                          <th scope="col" className="w-32 px-3 py-2.5">Mã GD</th>
                          <th scope="col" className="min-w-[220px] px-3 py-2.5">Trạng thái / Lỗi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6]">
                        {displayedRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={row.status === 'error' ? 'bg-[#FFF8F8]' : 'hover:bg-[#FAF9F6]'}
                          >
                            <td className="font-mono-num px-3 py-2.5 text-[#5C6166]">
                              #{row.rowNumber}
                            </td>
                            <td className="font-mono-num whitespace-nowrap px-3 py-2.5 text-[#1A1D1F]">
                              {row.date ?? <span className="text-[#9A332E]">—</span>}
                            </td>
                            <td className="whitespace-pre-line break-words px-3 py-2.5 text-[#1A1D1F]">
                              {row.description ?? <span className="text-[#9A332E]">(Trống)</span>}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.direction ? (
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                    row.direction === 'income'
                                      ? 'bg-[#EAF3EE] text-[#265C41]'
                                      : 'bg-[#FCEEEE] text-[#9A332E]'
                                  }`}
                                >
                                  {row.direction === 'income' ? 'Thu' : 'Chi'}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td
                              className={`font-mono-num whitespace-nowrap px-3 py-2.5 text-right font-semibold ${
                                row.amount !== undefined && row.amount > 0
                                  ? 'text-[#265C41]'
                                  : row.amount !== undefined && row.amount < 0
                                    ? 'text-[#9A332E]'
                                    : 'text-[#5C6166]'
                              }`}
                            >
                              {row.amount !== undefined
                                ? formatVnd(row.amount, { showPlusSign: true })
                                : '—'}
                            </td>
                            <td className="font-mono-num px-3 py-2.5 text-xs text-[#5C6166]">
                              {row.referenceCode ?? '—'}
                            </td>
                            <td className="px-3 py-2.5 text-xs">
                              {row.status === 'valid' ? (
                                <span className="font-medium text-[#265C41]">Hợp lệ</span>
                              ) : (
                                <ul className="space-y-0.5 text-[#9A332E]">
                                  {row.errors.map((err, idx) => (
                                    <li key={idx}>
                                      <strong>{err.field}:</strong> {err.message}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Import History & Undo */}
      <div className="rounded-xl border border-[#E4E2DC] bg-white p-5 space-y-4" data-testid="import-history-panel">
        <div className="flex items-center gap-2 border-b border-[#EFECE6] pb-3">
          <ClockCounterClockwise size={18} className="text-[#5C6166]" />
          <div>
            <h2 className="text-sm font-semibold text-[#1A1D1F]">
              Lịch sử nhập CSV ({importBatches.length})
            </h2>
            <p className="text-xs text-[#5C6166]">
              Hoàn tác sẽ xóa chính xác các giao dịch thuộc lần nhập đó (bao gồm giao dịch đã chỉnh danh mục).
            </p>
          </div>
        </div>

        {importBatches.length === 0 ? (
          <p className="py-4 text-center text-sm text-[#787D82]">
            Chưa có lần nhập CSV nào được lưu trong IndexedDB.
          </p>
        ) : (
          <ul className="divide-y divide-[#EFECE6]">
            {importBatches.map((batch) => {
              const acc = accountMap.get(batch.accountId);
              const timeStr = new Intl.DateTimeFormat('vi-VN', {
                dateStyle: 'short',
                timeStyle: 'short',
              }).format(new Date(batch.importedAt));

              return (
                <li
                  key={batch.id}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-semibold text-[#1A1D1F]">
                      {batch.fileName}
                    </p>
                    <p className="text-xs text-[#5C6166]">
                      Tài khoản: <strong>{acc?.name ?? batch.accountId}</strong> · Lúc{' '}
                      <span className="font-mono-num">{timeStr}</span>
                    </p>
                    <p className="text-xs text-[#5C6166]">
                      Đã lưu <strong className="text-[#265C41]">{batch.savedCount}</strong> · Lỗi{' '}
                      <strong className="text-[#9A332E]">{batch.errorCount}</strong> · Bỏ qua trùng{' '}
                      <strong>{batch.duplicateSkippedCount}</strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleRequestUndo(batch)}
                    className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7B7B5] bg-[#FCEEEE] px-3 py-1.5 text-xs font-medium text-[#9A332E] hover:bg-[#F9DADA]"
                  >
                    <ArrowCounterClockwise size={15} />
                    Hoàn tác
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={undoTarget !== null}
        title="Xác nhận hoàn tác lần nhập"
        description={
          undoTarget
            ? `Thao tác này sẽ xóa ${undoTarget.deleteCount} giao dịch thuộc tệp "${undoTarget.batch.fileName}" (kể cả giao dịch đã sửa danh mục sau khi nhập). Bạn có chắc chắn muốn tiếp tục?`
            : ''
        }
        confirmLabel={`Xóa ${undoTarget?.deleteCount ?? 0} giao dịch`}
        destructive
        busy={isUndoing}
        onConfirm={() => void handleConfirmUndo()}
        onCancel={() => setUndoTarget(null)}
      />
    </section>
  );
}
