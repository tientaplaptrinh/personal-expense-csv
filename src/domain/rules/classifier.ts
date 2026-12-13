import type { ClassificationRule, Transaction } from '../types.ts';

export interface RuleMatchResult {
  rule: ClassificationRule;
  categoryId: string;
}

export interface RetroactiveRulePreviewItem {
  transactionId: string;
  date: string;
  description: string;
  amount: number;
  oldCategoryId: string | null;
  newCategoryId: string;
  ruleId: string;
  ruleName: string;
}

export interface RetroactiveRulePreview {
  affected: RetroactiveRulePreviewItem[];
  skippedManualCount: number;
  unchangedCount: number;
}

export function sortRulesByPriority(
  rules: readonly ClassificationRule[]
): ClassificationRule[] {
  return [...rules].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function matchTransactionByRules(
  description: string,
  rules: readonly ClassificationRule[]
): RuleMatchResult | null {
  const ordered = sortRulesByPriority(rules).filter((r) => r.enabled);
  for (const rule of ordered) {
    const pattern = rule.pattern.trim();
    if (!pattern) continue;

    const haystack = rule.caseSensitive ? description : description.toLowerCase();
    const needle = rule.caseSensitive ? pattern : pattern.toLowerCase();

    let matched = false;
    if (rule.matchType === 'exact') {
      matched = haystack.trim() === needle;
    } else if (rule.matchType === 'startsWith') {
      matched = haystack.trimStart().startsWith(needle);
    } else {
      matched = haystack.includes(needle);
    }

    if (matched) {
      return {
        rule,
        categoryId: rule.categoryId,
      };
    }
  }
  return null;
}

/**
 * Computes which existing transactions would be updated by applying enabled rules retroactively.
 * Transactions whose categorySource === 'manual' are strictly preserved.
 */
export function previewRetroactiveRules(
  transactions: readonly Transaction[],
  rules: readonly ClassificationRule[]
): RetroactiveRulePreview {
  const affected: RetroactiveRulePreviewItem[] = [];
  let skippedManualCount = 0;
  let unchangedCount = 0;

  for (const tx of transactions) {
    if (tx.categorySource === 'manual') {
      skippedManualCount++;
      continue;
    }

    const match = matchTransactionByRules(tx.description, rules);
    if (!match || match.categoryId === tx.categoryId) {
      unchangedCount++;
      continue;
    }

    affected.push({
      transactionId: tx.id,
      date: tx.date,
      description: tx.description,
      amount: tx.amount,
      oldCategoryId: tx.categoryId,
      newCategoryId: match.categoryId,
      ruleId: match.rule.id,
      ruleName: match.rule.name,
    });
  }

  return {
    affected,
    skippedManualCount,
    unchangedCount,
  };
}
