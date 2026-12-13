export interface BenchmarkStats {
  rowCount: number;
  seed: number;
  validCount: number;
  errorCount: number;
  totalIncome: number;
  totalExpense: number;
  netAmount: number;
}

export function generateDataset(
  rowCount: number,
  seed?: number
): { csvText: string; stats: BenchmarkStats };
