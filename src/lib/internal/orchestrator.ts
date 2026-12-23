import { ApiSettings, ChatMode } from '../../types/aurora';
import { AuthExpiredError } from '../auth';
import { streamGeminiText } from '../gemini';
import {
  HtmlArtifactAudit,
  InteractiveBlueprint,
  ResolvedThemePalette,
  internalMcpRegistry,
} from './internalMcp';
import { selectInternalSkills } from './skillsRegistry';

export interface InternalGuidanceBundle {
  theme: ResolvedThemePalette;
  blueprint: InteractiveBlueprint;
  skillIds: string[];
  guidancePromptBlock: string;
}

export async function prepareInternalGuidance(opts: {
  mode: ChatMode;
  prompt: string;
  hasAttachments?: boolean;
  includeQuizzes?: boolean;
  formatHint?: string;
  mood?: string;
  preferredTheme?: string;
}): Promise<InternalGuidanceBundle> {
  const theme = await internalMcpRegistry.callTool<
    { topic: string; mood?: string; preferredTheme?: string },
    ResolvedThemePalette
  >('resolve_theme_palette', {
    topic: opts.prompt,
    mood: opts.mood,
    preferredTheme: opts.preferredTheme,
  });

  const blueprint = await internalMcpRegistry.callTool<
    {
      mode: ChatMode;
      formatHint?: string;
      topic: string;
      includeQuizzes?: boolean;
      hasAttachments?: boolean;
    },
    InteractiveBlueprint
  >('get_interactive_blueprint', {
    mode: opts.mode,
    formatHint: opts.formatHint,
    topic: opts.prompt,
    includeQuizzes: opts.includeQuizzes,
    hasAttachments: opts.hasAttachments,
  });

  const skills = selectInternalSkills({
    mode: opts.mode,
    prompt: opts.prompt,
    hasAttachments: opts.hasAttachments,
    includeQuizzes: opts.includeQuizzes,
    formatHint: `${opts.formatHint || ''} ${blueprint.resolvedFormat}`,
  });

  const themeBlock = [
    `<theme_tokens name="${theme.name}" mode="${theme.isDark ? 'dark' : 'light'}">`,
    `Optional Google Fonts link: <link rel="stylesheet" href="${theme.googleFontsHref}" />`,
    theme.cssTokens,
    '</theme_tokens>',
  ].join('\n');

  const blueprintBlock = [
    `<layout_blueprint format="${blueprint.resolvedFormat}" label="${blueprint.formatLabel}">`,
    'Layout guidance:',
    ...blueprint.layoutNotes.map((n) => `- ${n}`),
    'Recommended interactive widgets:',
    ...blueprint.recommendedWidgets.map((w) => `- ${w}`),
    `Navigation: ${blueprint.navigationSpec}`,
    `Pacing: ${blueprint.pacingNotes}`,
    '</layout_blueprint>',
  ].join('\n');

  return {
    theme,
    blueprint,
    skillIds: skills.selectedIds,
    guidancePromptBlock: [skills.combinedInstructions, themeBlock, blueprintBlock]
      .filter(Boolean)
      .join('\n\n'),
  };
}

export function extractHtmlFromModelOutput(raw: string): {
  html: string;
  summaryMarkdown: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { html: '', summaryMarkdown: '' };
  }

  // Prefer fenced ```html ... ``` block (pick the longest complete block if multiple appear)
  const fenceRegex = /```(?:html|htm)\s*([\s\S]*?)```/gi;
  let bestFence: { html: string; fullMatch: string } | null = null;
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(trimmed)) !== null) {
    const candidate = m[1].trim();
    if (
      candidate.length > (bestFence?.html.length ?? 0) &&
      (candidate.toLowerCase().includes('<html') || candidate.toLowerCase().includes('<!doctype'))
    ) {
      bestFence = { html: candidate, fullMatch: m[0] };
    }
  }

  if (bestFence) {
    const remainder = trimmed.replace(bestFence.fullMatch, '').trim();
    return {
      html: bestFence.html,
      summaryMarkdown: remainder,
    };
  }

  // Raw <!doctype html>...</html> or <html...>...</html>
  const lower = trimmed.toLowerCase();
  const doctypeIdx = lower.indexOf('<!doctype html');
  const htmlOpenIdx = lower.indexOf('<html');
  const startIdx =
    doctypeIdx !== -1
      ? doctypeIdx
      : htmlOpenIdx !== -1
        ? htmlOpenIdx
        : -1;

  if (startIdx !== -1) {
    const htmlCloseIdx = lower.lastIndexOf('</html>');
    if (htmlCloseIdx !== -1 && htmlCloseIdx > startIdx) {
      const endIdx = htmlCloseIdx + '</html>'.length;
      const html = trimmed.slice(startIdx, endIdx).trim();
      const before = trimmed.slice(0, startIdx).trim();
      const after = trimmed.slice(endIdx).trim();
      return {
        html,
        summaryMarkdown: [before, after].filter(Boolean).join('\n\n'),
      };
    }

    // Even if truncated, return from startIdx so validator/repair pass can close it
    const html = trimmed.slice(startIdx).trim();
    return {
      html,
      summaryMarkdown: trimmed.slice(0, startIdx).trim(),
    };
  }

  return { html: '', summaryMarkdown: trimmed };
}

const TAIL_CONTINUATION_CONTEXT_CHARS = 4_500;

function stripFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:html|htm)?\s*/i, '')
    .replace(/\s*```$/i, '');
}

function stitchHtmlTailContinuation(prefix: string, rawContinuation: string): string {
  const clean = stripFences(rawContinuation);
  if (!clean) return prefix;

  // Deduplicate any accidental overlap between the tail of prefix and start of continuation
  const maxOverlap = Math.min(400, prefix.length, clean.length);
  for (let len = maxOverlap; len >= 16; len--) {
    if (prefix.slice(-len) === clean.slice(0, len)) {
      return prefix + clean.slice(len);
    }
  }
  return `${prefix}\n${clean}`;
}

function isTailTruncatedOnly(html: string, criticalIssues: string[]): boolean {
  const lower = html.toLowerCase();
  const hasGoodOpening =
    (lower.includes('<!doctype html') || /<html\b/i.test(html)) &&
    /<head\b/i.test(html) &&
    /<style\b/i.test(html) &&
    /<body\b/i.test(html);
  if (!hasGoodOpening) return false;

  const hasNonTailIssue = criticalIssues.some(
    (issue) =>
      issue.includes('external CDN') ||
      issue.includes('javascript:') ||
      issue.includes('Missing <!doctype html>') ||
      issue.includes('Missing <head>') ||
      issue.includes('Missing inline <style>')
  );
  if (hasNonTailIssue) return false;

  const missingClose = !/<\/body>/i.test(html) || !/<\/html>/i.test(html);
  const openScripts = (html.match(/<script\b[^>]*>/gi) || []).length;
  const closeScripts = (html.match(/<\/script>/gi) || []).length;
  const openStyles = (html.match(/<style\b[^>]*>/gi) || []).length;
  const closeStyles = (html.match(/<\/style>/gi) || []).length;

  return missingClose || openScripts > closeScripts || openStyles > closeStyles;
}

export async function auditAndRepairHtmlArtifact(opts: {
  html: string;
  kind: 'interactive-present' | 'custom-research';
  settings: ApiSettings;
  useServerProxy: boolean;
  signal?: AbortSignal;
}): Promise<{ html: string; audit: HtmlArtifactAudit; repaired: boolean }> {
  const { html, kind, settings, useServerProxy, signal } = opts;

  const initialAudit = await internalMcpRegistry.callTool<
    { html: string; kind: 'interactive-present' | 'custom-research' },
    HtmlArtifactAudit
  >('audit_html_artifact', { html, kind });

  if (initialAudit.passed) {
    return { html, audit: initialAudit, repaired: false };
  }

  try {
    let candidate = '';

    if (isTailTruncatedOnly(html, initialAudit.criticalIssues)) {
      const tailSnippet = html.slice(-TAIL_CONTINUATION_CONTEXT_CHARS);
      const continuationRaw = await streamGeminiText({
        apiKey: settings.geminiKey,
        useServerProxy,
        model: settings.model,
        thinkingLevel: 'low',
        signal,
        prompt: `The standalone HTML5 document below was cut off right at the end. Continue seamlessly from the EXACT cutoff point—do NOT repeat earlier sections or output markdown fences.

Finish any remaining open elements, add a compact inline \`<script>\` implementing the interactive controls${kind === 'interactive-present' ? ' (slide/section navigation, keyboard arrows/Space, overview/notes toggles)' : ' (filters, tabs, tooltips, search)'}, and close cleanly with \`</body></html>\`.

EXACT END OF CURRENT HTML:
${tailSnippet}`,
      });
      candidate = stitchHtmlTailContinuation(html, continuationRaw);
    } else {
      const repairText = await streamGeminiText({
        apiKey: settings.geminiKey,
        useServerProxy,
        model: settings.model,
        thinkingLevel: 'low',
        signal,
        prompt: `Repair the standalone HTML5 document below so it passes every structural and self-contained check. Preserve ALL content, data, styling, and interactive JavaScript; do NOT truncate or replace content with placeholders.

Critical issues found:
${initialAudit.criticalIssues.map((i) => `- ${i}`).join('\n')}

Repair instructions:
${initialAudit.repairHints.map((h) => `- ${h}`).join('\n')}

Return ONLY the complete repaired HTML document starting with <!doctype html> and ending with </html>.

BROKEN HTML:
${html.slice(0, 48_000)}`,
      });
      const extracted = extractHtmlFromModelOutput(repairText);
      candidate = extracted.html || stripFences(repairText);
    }

    if (!candidate) {
      return { html, audit: initialAudit, repaired: false };
    }

    const repairedAudit = await internalMcpRegistry.callTool<
      { html: string; kind: 'interactive-present' | 'custom-research' },
      HtmlArtifactAudit
    >('audit_html_artifact', { html: candidate, kind });

    if (
      repairedAudit.score >= initialAudit.score ||
      repairedAudit.criticalIssues.length < initialAudit.criticalIssues.length
    ) {
      return { html: candidate, audit: repairedAudit, repaired: true };
    }
    return { html, audit: initialAudit, repaired: false };
  } catch (err) {
    if (
      err instanceof AuthExpiredError ||
      (err instanceof DOMException && err.name === 'AbortError')
    ) {
      throw err;
    }
    return { html, audit: initialAudit, repaired: false };
  }
}
