const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isValidCalendarDateParts(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function formatCalendarDate(year: number, month: number, day: number): string {
  if (!isValidCalendarDateParts(year, month, day)) {
    throw new Error(`Ngày không hợp lệ: ${year}-${month}-${day}`);
  }
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function isIsoDateString(value: string): boolean {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return isValidCalendarDateParts(year, month, day);
}

/**
 * Extracts YYYY-MM directly from a YYYY-MM-DD string without creating a local Date,
 * guaranteeing timezone changes cannot shift the month or day.
 */
export function getMonthKey(isoDate: string): string {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) return '';
  return `${match[1]}-${match[2]}`;
}

export function formatIsoDateDisplay(isoDate: string): string {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (monthKey === 'all') return 'Tất cả thời gian';
  const match = MONTH_RE.exec(monthKey);
  if (!match) return monthKey;
  return `Tháng ${Number(match[2])}/${match[1]}`;
}
