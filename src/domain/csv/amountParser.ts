export type ThousandSeparatorMode = 'auto' | 'dot' | 'comma';

export type ParsedAmountResult =
  | { ok: true; value: number; ambiguous: boolean }
  | { ok: false; message: string };

const CURRENCY_SUFFIX_RE = /\s*(?:VND|VNĐ|đ|₫)\s*$/i;
const MULTI_DOT_GROUPS_RE = /^\d{1,3}(?:\.\d{3}){2,}(?:,0+)?$/;
const MULTI_COMMA_GROUPS_RE = /^\d{1,3}(?:,\d{3}){2,}(?:\.0+)?$/;
const SINGLE_DOT_THREE_RE = /^\d{1,3}\.\d{3}$/;
const SINGLE_COMMA_THREE_RE = /^\d{1,3},\d{3}$/;
const PLAIN_INT_RE = /^\d+$/;
const DOT_THOUSAND_PATTERN_RE = /^\d{1,3}(?:\.\d{3})*(?:,(\d+))?$/;
const COMMA_THOUSAND_PATTERN_RE = /^\d{1,3}(?:,\d{3})*(?:\.(\d+))?$/;
const PLAIN_WITH_DECIMAL_DOT_RE = /^\d+\.(0+)$/;
const PLAIN_WITH_DECIMAL_COMMA_RE = /^\d+,(0+)$/;

function cleanRawAmount(raw: string): { sign: 1 | -1; unsigned: string } | { error: string } {
  let s = raw.trim().replace(CURRENCY_SUFFIX_RE, '').trim();
  if (!s) {
    return { error: 'Số tiền bị trống' };
  }

  let sign: 1 | -1 = 1;
  if (s.startsWith('+') || s.startsWith('-')) {
    sign = s.startsWith('-') ? -1 : 1;
    s = s.slice(1).trim();
  }

  // Remove internal spaces between thousand groups only if not corrupting letters
  s = s.replace(/\s+/g, '');

  if (!s) {
    return { error: `Số tiền không hợp lệ ("${raw}")` };
  }
  if (!/^[0-9.,]+$/.test(s)) {
    return { error: `Số tiền chứa ký tự không hợp lệ ("${raw}")` };
  }
  if (s.startsWith('.') || s.startsWith(',') || s.endsWith('.') || s.endsWith(',')) {
    return { error: `Định dạng số tiền không hợp lệ ("${raw}")` };
  }

  return { sign, unsigned: s };
}

function toSafeSignedInteger(digits: string, sign: 1 | -1, raw: string): ParsedAmountResult {
  const big = BigInt(digits) * BigInt(sign);
  if (big > BigInt(Number.MAX_SAFE_INTEGER) || big < BigInt(Number.MIN_SAFE_INTEGER)) {
    return {
      ok: false,
      message: `Số tiền vượt giới hạn số nguyên an toàn ("${raw}")`,
    };
  }
  return {
    ok: true,
    value: Number(big),
    ambiguous: false,
  };
}

export function inferThousandSeparator(samples: readonly string[]): {
  resolved: 'dot' | 'comma';
  ambiguousExamples: string[];
} {
  let dotScore = 0;
  let commaScore = 0;
  const ambiguousExamples: string[] = [];
  const seen = new Set<string>();

  for (const raw of samples) {
    const cleaned = cleanRawAmount(raw);
    if ('error' in cleaned) continue;
    const u = cleaned.unsigned;

    if (MULTI_DOT_GROUPS_RE.test(u)) {
      dotScore += 3;
    } else if (MULTI_COMMA_GROUPS_RE.test(u)) {
      commaScore += 3;
    } else if (SINGLE_DOT_THREE_RE.test(u)) {
      dotScore += 1;
      if (!seen.has(raw.trim()) && ambiguousExamples.length < 5) {
        seen.add(raw.trim());
        ambiguousExamples.push(raw.trim());
      }
    } else if (SINGLE_COMMA_THREE_RE.test(u)) {
      commaScore += 1;
      if (!seen.has(raw.trim()) && ambiguousExamples.length < 5) {
        seen.add(raw.trim());
        ambiguousExamples.push(raw.trim());
      }
    }
  }

  const resolved = commaScore > dotScore ? 'comma' : 'dot';
  return { resolved, ambiguousExamples };
}

export function parseCsvAmount(
  rawValue: string,
  separatorMode: 'dot' | 'comma'
): ParsedAmountResult {
  const cleaned = cleanRawAmount(rawValue);
  if ('error' in cleaned) {
    return { ok: false, message: cleaned.error };
  }

  const { sign, unsigned } = cleaned;

  if (PLAIN_INT_RE.test(unsigned)) {
    return toSafeSignedInteger(unsigned, sign, rawValue);
  }

  const isAmbiguous =
    SINGLE_DOT_THREE_RE.test(unsigned) || SINGLE_COMMA_THREE_RE.test(unsigned);

  if (separatorMode === 'dot') {
    // Plain digits with comma zero decimals (e.g. 150000,00)
    const plainDec = PLAIN_WITH_DECIMAL_COMMA_RE.exec(unsigned);
    if (plainDec) {
      return toSafeSignedInteger(unsigned.split(',')[0], sign, rawValue);
    }

    const match = DOT_THOUSAND_PATTERN_RE.exec(unsigned);
    if (!match) {
      return {
        ok: false,
        message: `Số tiền "${rawValue}" không khớp quy ước dấu chấm (.) phân cách nghìn`,
      };
    }
    const frac = match[1];
    if (frac && !/^0+$/.test(frac)) {
      return {
        ok: false,
        message: `Số tiền VND phải là số nguyên, không hỗ trợ phần thập phân lẻ ("${rawValue}")`,
      };
    }
    const intDigits = unsigned.split(',')[0].replace(/\./g, '');
    const res = toSafeSignedInteger(intDigits, sign, rawValue);
    return res.ok ? { ...res, ambiguous: isAmbiguous } : res;
  }

  // separatorMode === 'comma'
  const plainDec = PLAIN_WITH_DECIMAL_DOT_RE.exec(unsigned);
  if (plainDec) {
    return toSafeSignedInteger(unsigned.split('.')[0], sign, rawValue);
  }

  const match = COMMA_THOUSAND_PATTERN_RE.exec(unsigned);
  if (!match) {
    return {
      ok: false,
      message: `Số tiền "${rawValue}" không khớp quy ước dấu phẩy (,) phân cách nghìn`,
    };
  }
  const frac = match[1];
  if (frac && !/^0+$/.test(frac)) {
    return {
      ok: false,
      message: `Số tiền VND phải là số nguyên, không hỗ trợ phần thập phân lẻ ("${rawValue}")`,
    };
  }
  const intDigits = unsigned.split('.')[0].replace(/,/g, '');
  const res = toSafeSignedInteger(intDigits, sign, rawValue);
  return res.ok ? { ...res, ambiguous: isAmbiguous } : res;
}
