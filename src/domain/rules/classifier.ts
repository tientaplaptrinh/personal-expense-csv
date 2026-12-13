import type { ClassificationRule, Transaction } from '../types.ts';

export interface RuleMatchResult {
  rule: ClassificationRule;
  categoryId: string;
}

export interface CompiledRule {
  rule: ClassificationRule;
  needle: string;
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
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
  });
}

export function prepareCompiledRules(rules: readonly ClassificationRule[]): CompiledRule[] {
  const ordered = sortRulesByPriority(rules);
  const compiled: CompiledRule[] = [];
  for (const rule of ordered) {
    if (!rule.enabled) continue;
    const pattern = rule.pattern.trim();
    if (!pattern) continue;
    compiled.push({
      rule,
      needle: rule.caseSensitive ? pattern : pattern.toLowerCase(),
    });
  }
  return compiled;
}

export function matchWithCompiledRules(
  description: string,
  compiledRules: readonly CompiledRule[],
  preLoweredDescription?: string
): RuleMatchResult | null {
  if (compiledRules.length === 0) return null;
  const lower = preLoweredDescription ?? description.toLowerCase();

  for (let i = 0; i < compiledRules.length; i++) {
    const { rule, needle } = compiledRules[i];
    const haystack = rule.caseSensitive ? description : lower;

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

export function matchTransactionByRules(
  description: string,
  rules: readonly ClassificationRule[]
): RuleMatchResult | null {
  return matchWithCompiledRules(description, prepareCompiledRules(rules));
}

/**
 * Computes which existing transactions would be updated by applying enabled rules retroactively.
 * Transactions whose categorySource === 'manual' are strictly preserved.
 */
export function previewRetroactiveRules(
  transactions: readonly Transaction[],
  rules: readonly ClassificationRule[]
): RetroactiveRulePreview {
  const compiled = prepareCompiledRules(rules);
  const affected: RetroactiveRulePreviewItem[] = [];
  let skippedManualCount = 0;
  let unchangedCount = 0;

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (tx.categorySource === 'manual') {
      skippedManualCount++;
      continue;
    }

    const match = matchWithCompiledRules(tx.description, compiled);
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
