import { ApiSettings, ChatMode } from '../../types/aurora';
import { AuthExpiredError } from '../auth';
import { generateGeminiContent } from '../gemini';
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
    const repairRes = await generateGeminiContent({
      apiKey: settings.geminiKey,
      useServerProxy,
      model: settings.model,
      thinkingLevel: 'low',
      disableTools: true,
      signal,
      prompt: `Repair the standalone HTML5 document below so it passes every structural and self-contained check. Preserve ALL content, data, styling, and interactive JavaScript; do NOT truncate or replace content with placeholders.\n\nCritical issues found:\n${initialAudit.criticalIssues.map((i) => `- ${i}`).join('\n')}\n\nRepair instructions:\n${initialAudit.repairHints.map((h) => `- ${h}`).join('\n')}\n\nReturn ONLY the complete repaired HTML document starting with <!doctype html> and ending with </html>.\n\nBROKEN HTML:\n${html.slice(0, 90_000)}`,
    });

    const extracted = extractHtmlFromModelOutput(repairRes.text);
    const candidate = extracted.html || repairRes.text.trim();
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
