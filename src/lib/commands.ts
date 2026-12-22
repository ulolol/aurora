import { Conversation, TokenUsage } from '../types/aurora';

export const AUTO_TITLE_MAX_CHARS = 60;
const AUTO_TITLE_USER_SNIPPET_CHARS = 500;
const AUTO_TITLE_ASSISTANT_SNIPPET_CHARS = 700;

export interface FuzzyCommandTarget {
  label: string;
  subtitle?: string;
  keywords?: string[];
}

/**
 * Scores how well `query` matches `target` using case-insensitive fuzzy matching.
 * Returns `1` when query is blank, `0` when there is no match, and higher positive
 * integers for stronger matches (exact > prefix > word boundary > substring > subsequence).
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;

  const t = text.toLowerCase();
  if (!t) return 0;

  if (t === q) {
    return 1000 - Math.min(t.length, 200);
  }

  if (t.startsWith(q)) {
    return 750 - Math.min(t.length - q.length, 200);
  }

  const subIdx = t.indexOf(q);
  if (subIdx !== -1) {
    const prev = t[subIdx - 1] ?? ' ';
    const atWordBoundary = /[\s\-_/.:()[\]]/.test(prev);
    const base = atWordBoundary ? 560 : 380;
    return Math.max(100, base - Math.min(subIdx * 2, 180) - Math.min(t.length, 80));
  }

  // Ordered subsequence match with bonuses for consecutive chars and word starts
  let score = 0;
  let qi = 0;
  let lastMatchIdx = -2;
  let consecutive = 0;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      const prev = ti > 0 ? t[ti - 1] : ' ';
      const isWordStart = ti === 0 || /[\s\-_/.:()[\]]/.test(prev);
      score += 10;
      if (ti === lastMatchIdx + 1) {
        consecutive += 1;
        score += 14 + consecutive * 3;
      } else {
        consecutive = 0;
        if (lastMatchIdx >= 0) {
          score -= Math.min(ti - lastMatchIdx - 1, 8);
        }
      }
      if (isWordStart) score += 12;
      lastMatchIdx = ti;
      qi += 1;
    }
  }

  if (qi < q.length) return 0;
  return Math.max(1, score - Math.min(t.length, 40));
}

export function fuzzyMatchCommand(query: string, target: FuzzyCommandTarget): number {
  const q = query.trim();
  if (!q) return 1;

  let best = fuzzyScore(q, target.label);

  if (target.subtitle) {
    best = Math.max(best, Math.round(fuzzyScore(q, target.subtitle) * 0.45));
  }

  if (target.keywords && target.keywords.length > 0) {
    for (const kw of target.keywords) {
      best = Math.max(best, Math.round(fuzzyScore(q, kw) * 0.6));
    }
  }

  return best;
}

/**
 * Formats a total token count into a compact label (e.g. `420 tok`, `1.4k tok`, `125k tok`).
 */
export function formatTokenCount(total: number): string {
  if (!Number.isFinite(total) || total <= 0) return '0 tok';
  const n = Math.round(total);
  if (n < 1000) return `${n} tok`;
  if (n < 100_000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k tok`;
  }
  if (n < 1_000_000) {
    return `${Math.round(n / 1000)}k tok`;
  }
  return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M tok`;
}

export function formatTokenTooltip(usage: TokenUsage): string {
  const parts = [`Prompt: ${usage.promptTokens.toLocaleString('en-US')}`];
  if (typeof usage.thoughtsTokens === 'number' && usage.thoughtsTokens > 0) {
    parts.push(`Thinking: ${usage.thoughtsTokens.toLocaleString('en-US')}`);
  }
  parts.push(`Output: ${usage.candidatesTokens.toLocaleString('en-US')}`);
  parts.push(`Total: ${usage.totalTokens.toLocaleString('en-US')}`);
  return parts.join(' · ');
}

export function buildAutoTitlePrompt(userText: string, assistantText: string): string {
  const userSnippet = userText.trim().slice(0, AUTO_TITLE_USER_SNIPPET_CHARS);
  const assistantSnippet = assistantText
    .trim()
    .slice(0, AUTO_TITLE_ASSISTANT_SNIPPET_CHARS);

  return [
    'Generate a concise 3 to 6 word title summarizing this conversation.',
    'Rules: return plain text only, no quotes, no markdown, no emojis, no trailing period, and no prefix like "Title:".',
    '',
    `User: ${userSnippet}`,
    assistantSnippet ? `Assistant: ${assistantSnippet}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function cleanGeneratedTitle(raw: string): string {
  const firstLine =
    raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? '';

  if (!firstLine) return '';

  let cleaned = firstLine
    .replace(/^#+\s*/, '')
    .replace(/^(?:title|topic|subject)\s*:\s*/i, '')
    .replace(/[*_`]+/g, '')
    .replace(/^["'“”‘’([{]+/, '')
    .replace(/["'“”‘’)\]}]+$/, '')
    .replace(/\s+/g, ' ')
    .replace(/[.!?,;:]+$/g, '')
    .trim();

  if (cleaned.length > AUTO_TITLE_MAX_CHARS) {
    const sliced = cleaned.slice(0, AUTO_TITLE_MAX_CHARS);
    const lastSpace = sliced.lastIndexOf(' ');
    cleaned = (lastSpace >= 20 ? sliced.slice(0, lastSpace) : sliced)
      .replace(/[.!?,;:]+$/g, '')
      .trim();
  }

  return cleaned;
}

export function shouldApplyAutoTitle(opts: {
  conversation: Pick<Conversation, 'title' | 'manualTitle'> | null | undefined;
  initialTitle: string;
  candidateTitle: string;
}): boolean {
  const { conversation, initialTitle, candidateTitle } = opts;
  if (!conversation) return false;
  if (conversation.manualTitle) return false;
  if (conversation.title !== initialTitle) return false;
  const cleaned = cleanGeneratedTitle(candidateTitle);
  if (!cleaned) return false;
  if (cleaned === conversation.title) return false;
  return true;
}

export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return true;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}
