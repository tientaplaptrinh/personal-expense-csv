const viNumberFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

export function assertSafeIntegerAmount(value: number): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Số tiền vượt quá giới hạn số nguyên an toàn hoặc không phải số nguyên: ${value}`);
  }
  return value;
}

export function sumSafeIntegers(values: readonly number[]): number {
  let total = 0;
  for (const val of values) {
    assertSafeIntegerAmount(val);
    total += val;
    assertSafeIntegerAmount(total);
  }
  return total;
}

export interface FormatVndOptions {
  /** Whether to show explicit '+' for positive values. Default false. */
  showPlusSign?: boolean;
  /** Whether to format absolute value (no sign). Default false. */
  absolute?: boolean;
}

export function formatVnd(amount: number, options: FormatVndOptions = {}): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  const absFormatted = viNumberFormatter.format(Math.abs(safe));
  if (options.absolute) {
    return `${absFormatted} VND`;
  }
  if (safe < 0) {
    return `-${absFormatted} VND`;
  }
  if (safe > 0 && options.showPlusSign) {
    return `+${absFormatted} VND`;
  }
  return `${absFormatted} VND`;
}
