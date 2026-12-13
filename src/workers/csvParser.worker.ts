import {
  parseAndNormalizeCsv,
  type CsvAnalysisResult,
  type CsvParseOptions,
} from '../domain/csv/parser.ts';
import { computeFileHash } from '../domain/dedup/fingerprint.ts';

export interface CsvWorkerRequest {
  requestId: number;
  rawCsvText: string;
  options: CsvParseOptions;
  includeHash: boolean;
}

export interface CsvWorkerResponse {
  requestId: number;
  analysis: CsvAnalysisResult;
  fileHash?: string;
}

self.onmessage = async (event: MessageEvent<CsvWorkerRequest>) => {
  const { requestId, rawCsvText, options, includeHash } = event.data;
  const analysis = parseAndNormalizeCsv(rawCsvText, options);
  const fileHash = includeHash ? await computeFileHash(rawCsvText) : undefined;
  const response: CsvWorkerResponse = {
    requestId,
    analysis,
    fileHash,
  };
  self.postMessage(response);
};
