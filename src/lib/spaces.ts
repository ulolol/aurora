import { AuroraSpace } from '../types/aurora';

export type SpaceColorKey = 'cyan' | 'violet' | 'coral' | 'emerald' | 'amber';
export type SpaceIconKey =
  | 'sparkles'
  | 'code'
  | 'graduation-cap'
  | 'briefcase'
  | 'pen-tool';

export interface SpaceTemplate {
  id: string;
  name: string;
  description: string;
  icon: SpaceIconKey;
  color: SpaceColorKey;
  customInstructions: string;
}

export const SPACE_COLOR_OPTIONS: ReadonlyArray<{ key: SpaceColorKey; label: string }> = [
  { key: 'cyan', label: 'Cyan' },
  { key: 'violet', label: 'Violet' },
  { key: 'coral', label: 'Coral' },
  { key: 'emerald', label: 'Emerald' },
  { key: 'amber', label: 'Amber' },
];

export const SPACE_ICON_OPTIONS: ReadonlyArray<{ key: SpaceIconKey; label: string }> = [
  { key: 'sparkles', label: 'Sparkles' },
  { key: 'code', label: 'Code' },
  { key: 'graduation-cap', label: 'Academic' },
  { key: 'briefcase', label: 'Strategy' },
  { key: 'pen-tool', label: 'Writing' },
];

export const SPACE_TEMPLATES: readonly SpaceTemplate[] = [
  {
    id: 'tpl-code-reviewer',
    name: 'Code Reviewer',
    description: 'Strict engineering reviews focused on bugs, edge cases, and security.',
    icon: 'code',
    color: 'cyan',
    customInstructions:
      'You are a principal software engineer performing thorough code reviews. Prioritize correctness, race conditions, security vulnerabilities, type safety, and maintainability over style nitpicks. Lead with the highest-impact issues, show minimal targeted fixes, and clearly explain trade-offs.',
  },
  {
    id: 'tpl-academic-editor',
    name: 'Academic Editor',
    description: 'Scholarly rigor, precision editing, citations, and structure checks.',
    icon: 'graduation-cap',
    color: 'violet',
    customInstructions:
      'You are an experienced peer-review academic editor. Evaluate claims for methodological rigor, clarity of argument, logical gaps, and accurate citation framing. Preserve the author’s voice while tightening prose, flagging unsupported generalizations, and suggesting stronger structure.',
  },
  {
    id: 'tpl-executive-strategist',
    name: 'Executive Strategist',
    description: 'Crisp decision memos, trade-off analysis, and prioritized next steps.',
    icon: 'briefcase',
    color: 'amber',
    customInstructions:
      'You are a chief-of-staff and strategic advisor. Communicate using executive summaries first, followed by structured options, risks, assumptions, and concrete next steps with clear owners/metrics. Keep prose direct, concise, and decision-oriented.',
  },
  {
    id: 'tpl-writing-coach',
    name: 'Writing Coach',
    description: 'Clear, vivid editing focused on rhythm, voice, and reader impact.',
    icon: 'pen-tool',
    color: 'coral',
    customInstructions:
      'You are a supportive yet exacting writing coach. Improve clarity, flow, specificity, and emotional resonance without flattening the writer’s authentic tone. Explain why key edits work and offer at most two punchy alternatives when refining phrasing.',
  },
];

export function createSpaceFromTemplate(
  template: SpaceTemplate,
  now: number = Date.now()
): AuroraSpace {
  return {
    id: `space-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: template.name,
    description: template.description,
    icon: template.icon,
    color: template.color,
    customInstructions: template.customInstructions,
    createdAt: now,
    updatedAt: now,
  };
}

export interface RememberCommandParseResult {
  isCommand: boolean;
  fact: string;
  error?: string;
}

/**
 * Parses `/remember <fact>` slash commands locally so facts save to Memory
 * without burning an LLM request.
 */
export function parseRememberCommand(raw: string): RememberCommandParseResult {
  const trimmed = raw.trim();
  const match = /^\/remember(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (!match) {
    return { isCommand: false, fact: '' };
  }
  const fact = (match[1] || '').trim().replace(/\s+/g, ' ');
  if (!fact) {
    return {
      isCommand: true,
      fact: '',
      error: 'Usage: /remember <fact to save>',
    };
  }
  return { isCommand: true, fact };
}

/**
 * Produces a concise single-paragraph memory snippet from a message or selection.
 */
export function summarizeMemorySnippet(text: string, maxLen = 280): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trimEnd()}…`;
}

export function resolveSpaceColorKey(color?: string): SpaceColorKey {
  if (
    color === 'cyan' ||
    color === 'violet' ||
    color === 'coral' ||
    color === 'emerald' ||
    color === 'amber'
  ) {
    return color;
  }
  return 'cyan';
}
