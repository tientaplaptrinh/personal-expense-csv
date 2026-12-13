import { computeFileHash } from '../dedup/fingerprint.ts';
import {
  parseAndNormalizeCsv,
  type CsvAnalysisResult,
  type CsvParseOptions,
} from './parser.ts';
import type {
  CsvWorkerRequest,
  CsvWorkerResponse,
} from '../../workers/csvParser.worker.ts';

const WORKER_SIZE_THRESHOLD_CHARS = 250_000;

let sharedWorker: Worker | null = null;
let seq = 0;

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('../../workers/csvParser.worker.ts', import.meta.url),
      { type: 'module' }
    );
  }
  return sharedWorker;
}

export async function parseCsvAsync(
  rawCsvText: string,
  options: CsvParseOptions,
  includeHash: boolean
): Promise<{ analysis: CsvAnalysisResult; fileHash?: string }> {
  // Small/medium files parse faster synchronously without Web Worker startup/cloning cost;
  // large CSVs (>250KB) run in Web Worker to keep the UI thread responsive.
  const worker =
    rawCsvText.length > WORKER_SIZE_THRESHOLD_CHARS ? getWorker() : null;

  if (!worker) {
    const analysis = parseAndNormalizeCsv(rawCsvText, options);
    const fileHash = includeHash ? await computeFileHash(rawCsvText) : undefined;
    return { analysis, fileHash };
  }

  const requestId = ++seq;
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<CsvWorkerResponse>) => {
      if (event.data.requestId !== requestId) return;
      cleanup();
      resolve({
        analysis: event.data.analysis,
        fileHash: event.data.fileHash,
      });
    };

    const onError = (err: ErrorEvent) => {
      cleanup();
      reject(new Error(err.message || 'Lỗi Web Worker khi đọc CSV'));
    };

    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    const req: CsvWorkerRequest = {
      requestId,
      rawCsvText,
      options,
      includeHash,
    };
    worker.postMessage(req);
  });
}
