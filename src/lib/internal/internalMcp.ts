import {
  ApiSettings,
  Attachment,
  ChatMode,
  Citation,
} from '../../types/aurora';
import {
  AttachmentIngestionResult,
  ingestResearchAttachments,
} from '../attachmentIngestion';
import { generateGeminiContent } from '../gemini';
import { tavilySearch } from '../tavily';

export interface InternalMcpContext {
  settings?: ApiSettings;
  useServerProxy?: boolean;
  useServerTavilyProxy?: boolean;
  signal?: AbortSignal;
  onStatus?: (detail: string) => void;
}

export interface InternalMcpTool<TArgs = Record<string, unknown>, TResult = unknown> {
  name: string;
  server: string;
  description: string;
  parametersSchema: Record<string, unknown>;
  execute: (args: TArgs, ctx: InternalMcpContext) => Promise<TResult> | TResult;
}

export interface InternalMcpServer {
  id: string;
  description: string;
  tools: InternalMcpTool[];
}

export interface ResolvedThemePalette {
  id: string;
  name: string;
  isDark: boolean;
  palette: {
    bg: string;
    bgSecondary: string;
    surface: string;
    surfaceElevated: string;
    border: string;
    text: string;
    textMuted: string;
    accent: string;
    accentSecondary: string;
    warm: string;
    success: string;
    danger: string;
  };
  fonts: {
    display: string;
    body: string;
    mono: string;
  };
  googleFontsHref: string;
  cssTokens: string;
}

export interface InteractiveBlueprint {
  resolvedFormat: 'slides' | 'course' | 'interactive-app' | 'editorial-dossier' | 'visual-briefing';
  formatLabel: string;
  layoutNotes: string[];
  recommendedWidgets: string[];
  navigationSpec: string;
  pacingNotes: string;
}

export interface HtmlArtifactAudit {
  passed: boolean;
  score: number;
  criticalIssues: string[];
  warnings: string[];
  repairHints: string[];
  byteLength: number;
}

interface ThemePresetSpec extends Omit<ResolvedThemePalette, 'cssTokens'> {
  keywords: string[];
}

/**
 * Curated theme registry distilled from sct/skills/theme-factory/themes/*.md
 * plus the Warm Editorial default from codebase-to-presentation.
 */
const THEME_PRESETS: readonly ThemePresetSpec[] = [
  {
    id: 'warm-editorial',
    name: 'Warm Editorial',
    isDark: false,
    keywords: ['editorial', 'course', 'tutorial', 'education', 'guide', 'book', 'writing', 'policy', 'history', 'q&a', 'study', 'document', 'learning'],
    palette: {
      bg: '#faf8f4',
      bgSecondary: '#f2ede4',
      surface: '#ffffff',
      surfaceElevated: '#f6f2eb',
      border: 'rgba(28, 25, 23, 0.12)',
      text: '#1c1917',
      textMuted: '#57534e',
      accent: '#1e40af',
      accentSecondary: '#c2410c',
      warm: '#b45309',
      success: '#15803d',
      danger: '#b91c1c',
    },
    fonts: {
      display: "'Fraunces', 'Georgia', serif",
      body: "'DM Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:wght@600;700;800&family=JetBrains+Mono:wght@400;500&display=swap',
  },
  {
    id: 'ocean-depths',
    name: 'Ocean Depths',
    isDark: true,
    keywords: ['finance', 'corporate', 'banking', 'consulting', 'enterprise', 'maritime', 'strategy', 'executive', 'quarterly', 'market', 'revenue', 'investor'],
    palette: {
      bg: '#111a28',
      bgSecondary: '#1a2332',
      surface: '#1c283b',
      surfaceElevated: '#233248',
      border: 'rgba(168, 218, 220, 0.18)',
      text: '#f1faee',
      textMuted: '#b7d7da',
      accent: '#2d8b8b',
      accentSecondary: '#a8dadc',
      warm: '#e9c46a',
      success: '#34d399',
      danger: '#fb7185',
    },
    fonts: {
      display: "'Bricolage Grotesque', system-ui, sans-serif",
      body: "'Plus Jakarta Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  },
  {
    id: 'tech-innovation',
    name: 'Tech Innovation',
    isDark: true,
    keywords: ['ai', 'ml', 'software', 'code', 'api', 'architecture', 'engineering', 'cloud', 'security', 'cyber', 'startup', 'saas', 'devops', 'gpu', 'llm', 'data', 'tech', 'system'],
    palette: {
      bg: '#121316',
      bgSecondary: '#1e1e1e',
      surface: '#1a1d24',
      surfaceElevated: '#232833',
      border: 'rgba(255, 255, 255, 0.13)',
      text: '#f8fafc',
      textMuted: '#a6b3c6',
      accent: '#2575ff',
      accentSecondary: '#00e5ff',
      warm: '#ff8a4c',
      success: '#22c55e',
      danger: '#f43f5e',
    },
    fonts: {
      display: "'Space Grotesk', system-ui, sans-serif",
      body: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@500;600;700&display=swap',
  },
  {
    id: 'midnight-galaxy',
    name: 'Midnight Galaxy',
    isDark: true,
    keywords: ['space', 'astronomy', 'gaming', 'entertainment', 'music', 'luxury', 'creative', 'media', 'film', 'quantum', 'nightlife', 'cosmos'],
    palette: {
      bg: '#1d142c',
      bgSecondary: '#2b1e3e',
      surface: '#2f2247',
      surfaceElevated: '#3a2c57',
      border: 'rgba(230, 230, 250, 0.17)',
      text: '#f0efff',
      textMuted: '#c2bce0',
      accent: '#7c82d6',
      accentSecondary: '#c4b5fd',
      warm: '#f4a261',
      success: '#4ade80',
      danger: '#fb7185',
    },
    fonts: {
      display: "'Outfit', system-ui, sans-serif",
      body: "'DM Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Outfit:wght@600;700;800&display=swap',
  },
  {
    id: 'arctic-frost',
    name: 'Arctic Frost',
    isDark: false,
    keywords: ['health', 'medical', 'clinical', 'pharma', 'biotech', 'science', 'clean tech', 'winter', 'academic', 'research', 'physics', 'diagnostics', 'hospital'],
    palette: {
      bg: '#f8fbff',
      bgSecondary: '#e8f1fb',
      surface: '#ffffff',
      surfaceElevated: '#f0f5fc',
      border: 'rgba(74, 111, 165, 0.2)',
      text: '#102138',
      textMuted: '#475b75',
      accent: '#2c5e9e',
      accentSecondary: '#0e7490',
      warm: '#c2410c',
      success: '#0f766e',
      danger: '#be123c',
    },
    fonts: {
      display: "'Plus Jakarta Sans', system-ui, sans-serif",
      body: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap',
  },
  {
    id: 'modern-minimalist',
    name: 'Modern Minimalist',
    isDark: false,
    keywords: ['minimal', 'architecture', 'portfolio', 'legal', 'audit', 'compliance', 'spec', 'rfc', 'benchmark', 'proposal', 'mono', 'clean'],
    palette: {
      bg: '#f7f7f7',
      bgSecondary: '#ececec',
      surface: '#ffffff',
      surfaceElevated: '#f2f3f5',
      border: 'rgba(54, 69, 79, 0.16)',
      text: '#1f2933',
      textMuted: '#52606d',
      accent: '#36454f',
      accentSecondary: '#486581',
      warm: '#b45309',
      success: '#166534',
      danger: '#991b1b',
    },
    fonts: {
      display: "'Instrument Serif', 'Georgia', serif",
      body: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  },
  {
    id: 'forest-canopy',
    name: 'Forest Canopy',
    isDark: false,
    keywords: ['climate', 'energy', 'sustainability', 'esg', 'environment', 'nature', 'carbon', 'battery', 'solar', 'wellness', 'outdoor', 'green'],
    palette: {
      bg: '#f8f8f3',
      bgSecondary: '#edf0e6',
      surface: '#ffffff',
      surfaceElevated: '#f1f3eb',
      border: 'rgba(45, 74, 43, 0.16)',
      text: '#1f331d',
      textMuted: '#4e5d4a',
      accent: '#2d4a2b',
      accentSecondary: '#5f7351',
      warm: '#9a5a18',
      success: '#2d6a4f',
      danger: '#a4262c',
    },
    fonts: {
      display: "'Lora', 'Georgia', serif",
      body: "'DM Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Lora:wght@600;700&display=swap',
  },
  {
    id: 'botanical-garden',
    name: 'Botanical Garden',
    isDark: false,
    keywords: ['food', 'garden', 'agriculture', 'organic', 'culinary', 'farm', 'recipe', 'nutrition', 'biology', 'plant'],
    palette: {
      bg: '#f5f3ed',
      bgSecondary: '#eae6da',
      surface: '#ffffff',
      surfaceElevated: '#f0ece1',
      border: 'rgba(74, 124, 89, 0.18)',
      text: '#233126',
      textMuted: '#536256',
      accent: '#3d6b4b',
      accentSecondary: '#b7472a',
      warm: '#d98a10',
      success: '#2e6f40',
      danger: '#a93226',
    },
    fonts: {
      display: "'Fraunces', 'Georgia', serif",
      body: "'DM Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  },
  {
    id: 'sunset-boulevard',
    name: 'Sunset Boulevard',
    isDark: false,
    keywords: ['marketing', 'brand', 'pitch', 'event', 'travel', 'lifestyle', 'story', 'culture', 'social', 'campaign', 'launch'],
    palette: {
      bg: '#fdf7f2',
      bgSecondary: '#f6e9dc',
      surface: '#ffffff',
      surfaceElevated: '#f9efe6',
      border: 'rgba(38, 70, 83, 0.15)',
      text: '#1f3640',
      textMuted: '#4f636c',
      accent: '#c84b31',
      accentSecondary: '#264653',
      warm: '#d97706',
      success: '#2a7b6f',
      danger: '#b91c1c',
    },
    fonts: {
      display: "'Bricolage Grotesque', system-ui, sans-serif",
      body: "'DM Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    isDark: false,
    keywords: ['hospitality', 'restaurant', 'coffee', 'artisan', 'autumn', 'retail', 'craft', 'commerce', 'tourism'],
    palette: {
      bg: '#f7f1e6',
      bgSecondary: '#ece0cc',
      surface: '#fffcf7',
      surfaceElevated: '#f3e8d8',
      border: 'rgba(74, 64, 58, 0.17)',
      text: '#362d28',
      textMuted: '#665a52',
      accent: '#9a6200',
      accentSecondary: '#a0494f',
      warm: '#c48300',
      success: '#2d6a4f',
      danger: '#9b2226',
    },
    fonts: {
      display: "'Fraunces', 'Georgia', serif",
      body: "'Plus Jakarta Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  },
  {
    id: 'desert-rose',
    name: 'Desert Rose',
    isDark: false,
    keywords: ['fashion', 'beauty', 'interior', 'wedding', 'boutique', 'jewelry', 'art', 'cosmetics', 'editorial design'],
    palette: {
      bg: '#f8f0e9',
      bgSecondary: '#ede0d4',
      surface: '#fffaf6',
      surfaceElevated: '#f4e8de',
      border: 'rgba(93, 46, 70, 0.16)',
      text: '#3e1e2f',
      textMuted: '#6d4a5a',
      accent: '#5d2e46',
      accentSecondary: '#9c6354',
      warm: '#b47468',
      success: '#2d6a4f',
      danger: '#9b2226',
    },
    fonts: {
      display: "'Instrument Serif', 'Georgia', serif",
      body: "'DM Sans', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace",
    },
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500&display=swap',
  },
];

function formatCssTokens(spec: Omit<ResolvedThemePalette, 'cssTokens'>): string {
  const { palette, fonts } = spec;
  return [
    ':root {',
    `  --bg: ${palette.bg};`,
    `  --bg-secondary: ${palette.bgSecondary};`,
    `  --surface: ${palette.surface};`,
    `  --surface-elevated: ${palette.surfaceElevated};`,
    `  --border: ${palette.border};`,
    `  --text: ${palette.text};`,
    `  --muted: ${palette.textMuted};`,
    `  --accent: ${palette.accent};`,
    `  --accent-2: ${palette.accentSecondary};`,
    `  --warm: ${palette.warm};`,
    `  --success: ${palette.success};`,
    `  --danger: ${palette.danger};`,
    `  --font-display: ${fonts.display};`,
    `  --font-body: ${fonts.body};`,
    `  --font-mono: ${fonts.mono};`,
    '}',
  ].join('\n');
}

export function resolveThemePalette(args: {
  topic: string;
  mood?: string;
  preferredTheme?: string;
}): ResolvedThemePalette {
  const haystack = `${args.preferredTheme || ''} ${args.topic} ${args.mood || ''}`.toLowerCase();

  if (args.preferredTheme) {
    const exact = THEME_PRESETS.find(
      (p) =>
        p.id === args.preferredTheme?.toLowerCase() ||
        p.name.toLowerCase() === args.preferredTheme?.toLowerCase()
    );
    if (exact) {
      const { keywords: _k, ...rest } = exact;
      return { ...rest, cssTokens: formatCssTokens(rest) };
    }
  }

  let bestPreset = THEME_PRESETS[0];
  let bestScore = -1;

  for (const preset of THEME_PRESETS) {
    let score = 0;
    for (const kw of preset.keywords) {
      if (haystack.includes(kw)) {
        score += kw.includes(' ') ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestPreset = preset;
    }
  }

  if (bestScore <= 0) {
    // Fallback sensibly based on dark/light preference or default Warm Editorial
    if (haystack.includes('dark') || haystack.includes('obsidian') || haystack.includes('cobalt')) {
      bestPreset = THEME_PRESETS.find((p) => p.id === 'tech-innovation') || THEME_PRESETS[0];
    } else {
      bestPreset = THEME_PRESETS[0];
    }
  }

  const { keywords: _k, ...rest } = bestPreset;
  return { ...rest, cssTokens: formatCssTokens(rest) };
}

export function getInteractiveBlueprint(args: {
  mode: ChatMode;
  formatHint?: string;
  topic: string;
  includeQuizzes?: boolean;
  hasAttachments?: boolean;
}): InteractiveBlueprint {
  const lower = `${args.formatHint || ''} ${args.topic}`.toLowerCase();
  const wantsCourse =
    args.formatHint === 'course' ||
    /\b(course|tutorial|walkthrough|curriculum|onboarding|module|lesson|study guide|teach me)\b/.test(lower);
  const wantsSlides =
    args.formatHint === 'slides' ||
    /\b(slide|slides|deck|keynote|pitch|slideshow|presentation)\b/.test(lower);
  const wantsQaOrQuiz =
    Boolean(args.includeQuizzes) ||
    /\b(quiz|q&a|q & a|flashcard|exam|test|practice|assessment|questions?)\b/.test(lower);

  if (args.mode === 'interactive-present') {
    if (wantsCourse && !wantsSlides) {
      return {
        resolvedFormat: 'course',
        formatLabel: 'Interactive Scroll Course',
        layoutNotes: [
          'Build 5–7 scrollable modules (`min-height: 100dvh`, `scroll-snap-type: y proximity`).',
          'Alternate surface backgrounds (`--bg` / `--bg-secondary`) for clear visual pacing.',
          'Include a fixed reading progress bar, sticky dot/chapter navigation, and expandable deep dives.',
        ],
        recommendedWidgets: [
          'Tabbed code/concept comparisons',
          'Interactive SVG architecture & process diagrams',
          'Expandable "Aha!" insight callouts',
          ...(wantsQaOrQuiz ? ['Graded scenario quizzes & flashcards with live score'] : ['Self-check callout cards']),
        ],
        navigationSpec: 'Smooth scroll navigation, chapter dot rail, reading progress bar, `Print` button, keyboard `ArrowDown`/`ArrowUp` section jumps.',
        pacingNotes: 'Progress from big-picture intuition → core actors → data/process flows → deep dives → synthesis.',
      };
    }

    return {
      resolvedFormat: 'slides',
      formatLabel: 'Interactive HTML Slide Deck',
      layoutNotes: [
        'Build 10–18 crisp, high-impact slides in 3–5 thematic sections with full-viewport `100dvh` frames.',
        'Use varied slide types: Hero Title, Section Divider, Two-Column Comparison, Diagram/Chart, Spotlight, Takeaways, and Closing.',
        'Split dense content onto multiple slides instead of shrinking body typography below readable sizes.',
      ],
      recommendedWidgets: [
        'Progressive build-step reveals (`data-build`)',
        'Interactive inline SVG charts/diagrams with hover tooltips',
        'Clickable detail tabs or toggles inside key slides',
        ...(wantsQaOrQuiz ? ['Interactive quiz checkpoint slide(s) with instant explanation'] : []),
      ],
      navigationSpec: 'ArrowRight/Space/PageDown next, ArrowLeft/PageUp prev, Home/End, G overview grid, S speaker notes, T timer, F fullscreen, 1–9 section jump, Esc close, mobile touch swipe.',
      pacingNotes: 'Follow Duarte Sparkline pacing: alternate tension/context with insight/solution; place visual pattern breaks at ~1/3 and ~2/3.',
    };
  }

  // CustomResearch mode
  if (args.formatHint === 'editorial-dossier' || /\b(rfc|dossier|whitepaper|memo|paper|brief|essay)\b/.test(lower)) {
    return {
      resolvedFormat: 'editorial-dossier',
      formatLabel: 'Editorial Research Dossier',
      layoutNotes: [
        'Editorial reading column (`max-width: 72ch`) paired with sticky left TOC & collapsible right/bottom Sources drawer.',
        'Use crisp typographic hierarchy, inline pull-quotes, numbered citations `[1]`, and wide breakout figures/charts.',
        'Add light/dark reading toggle and Print-to-PDF optimization.',
      ],
      recommendedWidgets: [
        'Interactive inline SVG charts with tooltips',
        'Collapsible evidence/appendix accordions',
        'Searchable citation directory with direct external links',
        ...(args.hasAttachments ? ['Document-grounded cross-reference notes & extracted excerpts'] : []),
      ],
      navigationSpec: 'Sticky scroll-spy TOC, quick section jump, theme toggle, Print button, searchable Sources filter.',
      pacingNotes: 'Lead with executive thesis → key evidence → comparative synthesis → counterarguments/risks → action roadmap.',
    };
  }

  if (args.formatHint === 'visual-briefing' || /\b(visual|timeline|dashboard|atlas|briefing|landscape)\b/.test(lower)) {
    return {
      resolvedFormat: 'visual-briefing',
      formatLabel: 'Interactive Visual Briefing',
      layoutNotes: [
        'Visual-first narrative alternating full-width interactive SVG charts, architecture diagrams, comparison matrices, and crisp commentary.',
        'Keep prose tight and scannable; surface quantitative trends and milestones prominently.',
      ],
      recommendedWidgets: [
        'Filterable multi-series inline SVG visualizations with hover tooltips',
        'Interactive milestone timeline with expandable detail drawer',
        'Sortable/searchable comparative data table',
      ],
      navigationSpec: 'Top sticky section tabs, filter controls, Print view, responsive mobile grid.',
      pacingNotes: 'Open with core visual thesis, drill into quantitative comparisons, conclude with concrete implications.',
    };
  }

  return {
    resolvedFormat: 'interactive-app',
    formatLabel: wantsQaOrQuiz ? 'Interactive Q&A & Study App' : 'Adaptive Interactive Research App',
    layoutNotes: [
      'Design a bespoke interactive HTML workbench uniquely shaped around the user\'s request (tabs, filters, drill-downs, reveal cards, calculators, or explorers).',
      'Avoid forcing a generic static KPI-box dashboard unless the prompt genuinely calls for one.',
      'Ensure clean responsive layout down to mobile widths and a print-friendly view.',
    ],
    recommendedWidgets: wantsQaOrQuiz
      ? [
          'Instant-search & category/difficulty filter bar',
          'Interactive Q&A cards with expand/reveal answers & source citations',
          'Flashcard flip mode & self-test quiz with score tracker',
          'Progress bar persisted in session state',
        ]
      : [
          'View-switcher tabs for different analytical lenses',
          'Sortable/filterable comparison matrix or decision explorer',
          'Interactive inline SVG diagrams & data charts with hover tooltips',
          'Expandable deep-dive accordions & searchable Sources panel',
        ],
    navigationSpec: 'Clean top navigation tabs, keyboard shortcuts for search/modal close, Print/Export support.',
    pacingNotes: 'Make the primary interactive task immediately usable on load above the fold.',
  };
}

export function auditHtmlArtifact(args: {
  html: string;
  kind?: 'interactive-present' | 'custom-research' | 'generic';
}): HtmlArtifactAudit {
  const html = args.html || '';
  const byteLength = html.length;
  const lower = html.toLowerCase();
  const criticalIssues: string[] = [];
  const warnings: string[] = [];
  const repairHints: string[] = [];
  let score = 100;

  if (byteLength < 600) {
    criticalIssues.push('HTML document is too short or incomplete (< 600 chars).');
    repairHints.push('Generate the full standalone HTML5 document with real content, CSS styling, and interactive JS.');
    score -= 45;
  }

  if (!lower.includes('<!doctype html')) {
    criticalIssues.push('Missing <!doctype html> declaration.');
    repairHints.push('Begin the file with `<!doctype html>`.');
    score -= 15;
  }

  if (!/<html\b/i.test(html) || !/<\/html>/i.test(html)) {
    criticalIssues.push('Missing opening <html> or closing </html> tag.');
    repairHints.push('Ensure the document wraps everything cleanly inside `<html lang="en">...</html>`.');
    score -= 25;
  }

  if (!/<head\b/i.test(html) || !/<\/head>/i.test(html)) {
    criticalIssues.push('Missing <head> section.');
    repairHints.push('Add a complete `<head>` containing meta charset, viewport, title, and `<style>`.');
    score -= 15;
  }

  if (!/<body\b/i.test(html) || !/<\/body>/i.test(html)) {
    criticalIssues.push('Missing opening <body> or closing </body> tag.');
    repairHints.push('Ensure all visible markup and scripts live inside `<body>...</body>`.');
    score -= 25;
  }

  if (!/<style\b/i.test(html)) {
    criticalIssues.push('Missing inline <style> block.');
    repairHints.push('Embed complete CSS rules inside an inline `<style>` tag.');
    score -= 20;
  }

  const openScripts = (html.match(/<script\b[^>]*>/gi) || []).length;
  const closeScripts = (html.match(/<\/script>/gi) || []).length;
  if (openScripts !== closeScripts) {
    criticalIssues.push(`Unbalanced <script> tags (${openScripts} open, ${closeScripts} close).`);
    repairHints.push('Close every `<script>` block cleanly with `</script>`.');
    score -= 25;
  }

  const openStyles = (html.match(/<style\b[^>]*>/gi) || []).length;
  const closeStyles = (html.match(/<\/style>/gi) || []).length;
  if (openStyles !== closeStyles) {
    criticalIssues.push(`Unbalanced <style> tags (${openStyles} open, ${closeStyles} close).`);
    repairHints.push('Close every `<style>` block cleanly with `</style>`.');
    score -= 20;
  }

  const externalScripts = html.match(/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi) || [];
  if (externalScripts.length > 0) {
    criticalIssues.push(
      `Contains ${externalScripts.length} external CDN <script src="..."> dependency(ies); artifacts must be self-contained.`
    );
    repairHints.push('Remove all external `<script src="http...">` tags and implement charts/interactions using inline SVG and vanilla JS.');
    score -= 20;
  }

  if (/href\s*=\s*["']\s*javascript:/i.test(html)) {
    criticalIssues.push('Contains unsafe `javascript:` href link.');
    repairHints.push('Replace `javascript:` links with `<button type="button">` elements and `addEventListener`.');
    score -= 15;
  }

  if (!/name\s*=\s*["']viewport["']/i.test(html)) {
    warnings.push('Missing `<meta name="viewport">` tag for mobile responsiveness.');
    score -= 5;
  }

  if (!lower.includes('prefers-reduced-motion')) {
    warnings.push('Missing `@media (prefers-reduced-motion: reduce)` accessibility rule.');
    score -= 4;
  }

  if (!lower.includes('@media print')) {
    warnings.push('Missing `@media print` rules for clean PDF printing.');
    score -= 4;
  }

  if (args.kind === 'interactive-present') {
    const hasKeyboardNav =
      lower.includes('arrowright') ||
      lower.includes('arrowleft') ||
      lower.includes('keydown') ||
      lower.includes('scroll-snap');
    if (!hasKeyboardNav) {
      warnings.push('Presentation lacks detected keyboard navigation (`ArrowRight`/`ArrowLeft`) or scroll-snap.');
      score -= 8;
    }
  }

  const finalScore = Math.max(0, Math.min(100, score));
  return {
    passed: criticalIssues.length === 0,
    score: finalScore,
    criticalIssues,
    warnings,
    repairHints,
    byteLength,
  };
}

export class InternalMcpRegistry {
  private readonly servers = new Map<string, InternalMcpServer>();
  private readonly tools = new Map<string, InternalMcpTool>();

  registerServer(server: InternalMcpServer): void {
    this.servers.set(server.id, server);
    for (const tool of server.tools) {
      this.tools.set(tool.name, tool);
    }
  }

  listServers(): string[] {
    return Array.from(this.servers.keys());
  }

  listTools(): Array<Omit<InternalMcpTool, 'execute'>> {
    return Array.from(this.tools.values()).map(
      ({ execute: _exec, ...meta }) => meta
    );
  }

  async callTool<TArgs = Record<string, unknown>, TResult = unknown>(
    name: string,
    args: TArgs,
    ctx: InternalMcpContext = {}
  ): Promise<TResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Internal MCP tool not found: ${name}`);
    }
    return (await tool.execute(args as Record<string, unknown>, ctx)) as TResult;
  }

  toGeminiFunctionDeclarations(toolNames?: string[]): Array<{
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }> {
    const selected = toolNames
      ? toolNames
          .map((n) => this.tools.get(n))
          .filter((t): t is InternalMcpTool => Boolean(t))
      : Array.from(this.tools.values());

    return selected.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parametersSchema,
    }));
  }
}

export const internalMcpRegistry = new InternalMcpRegistry();

// 1. theme_factory internal MCP server
internalMcpRegistry.registerServer({
  id: 'theme_factory',
  description: 'Resolves subject-appropriate curated palettes and typography tokens.',
  tools: [
    {
      name: 'resolve_theme_palette',
      server: 'theme_factory',
      description: 'Selects a curated visual theme palette and CSS custom property tokens for a topic.',
      parametersSchema: {
        type: 'OBJECT',
        properties: {
          topic: { type: 'STRING' },
          mood: { type: 'STRING' },
          preferredTheme: { type: 'STRING' },
        },
        required: ['topic'],
      },
      execute: (args) =>
        resolveThemePalette({
          topic: String(args.topic || ''),
          mood: typeof args.mood === 'string' ? args.mood : undefined,
          preferredTheme:
            typeof args.preferredTheme === 'string' ? args.preferredTheme : undefined,
        }),
    },
  ],
});

// 2. design_craft internal MCP server
internalMcpRegistry.registerServer({
  id: 'design_craft',
  description: 'Generates tailored layout blueprints and interactive widget recommendations.',
  tools: [
    {
      name: 'get_interactive_blueprint',
      server: 'design_craft',
      description: 'Returns layout, pacing, widget, and keyboard navigation blueprint for an HTML artifact.',
      parametersSchema: {
        type: 'OBJECT',
        properties: {
          mode: { type: 'STRING' },
          formatHint: { type: 'STRING' },
          topic: { type: 'STRING' },
          includeQuizzes: { type: 'BOOLEAN' },
          hasAttachments: { type: 'BOOLEAN' },
        },
        required: ['mode', 'topic'],
      },
      execute: (args) =>
        getInteractiveBlueprint({
          mode: (args.mode as ChatMode) || 'interactive-present',
          formatHint: typeof args.formatHint === 'string' ? args.formatHint : undefined,
          topic: String(args.topic || ''),
          includeQuizzes: Boolean(args.includeQuizzes),
          hasAttachments: Boolean(args.hasAttachments),
        }),
    },
  ],
});

// 3. artifact_validator internal MCP server
internalMcpRegistry.registerServer({
  id: 'artifact_validator',
  description: 'Validates standalone HTML artifacts for structural integrity, zero-CDN isolation, and accessibility.',
  tools: [
    {
      name: 'audit_html_artifact',
      server: 'artifact_validator',
      description: 'Audits generated standalone HTML and reports critical issues, warnings, and repair hints.',
      parametersSchema: {
        type: 'OBJECT',
        properties: {
          html: { type: 'STRING' },
          kind: { type: 'STRING' },
        },
        required: ['html'],
      },
      execute: (args) =>
        auditHtmlArtifact({
          html: String(args.html || ''),
          kind:
            args.kind === 'interactive-present' || args.kind === 'custom-research'
              ? args.kind
              : 'generic',
        }),
    },
  ],
});

// 4. doc_extractor internal MCP server
internalMcpRegistry.registerServer({
  id: 'doc_extractor',
  description: 'Extracts text and structured contents from attached .docx, .pptx, .xlsx, text, and multimodal PDF/media files.',
  tools: [
    {
      name: 'extract_attachments',
      server: 'doc_extractor',
      description: 'Extracts literal document text from attached files for downstream synthesis.',
      parametersSchema: {
        type: 'OBJECT',
        properties: {
          attachments: { type: 'ARRAY', items: { type: 'OBJECT' } },
        },
        required: ['attachments'],
      },
      execute: async (args, ctx): Promise<AttachmentIngestionResult> => {
        if (!ctx.settings) {
          throw new Error('doc_extractor requires settings in InternalMcpContext.');
        }
        return ingestResearchAttachments({
          attachments: Array.isArray(args.attachments) ? (args.attachments as Attachment[]) : [],
          settings: ctx.settings,
          useServerProxy: Boolean(ctx.useServerProxy),
          signal: ctx.signal,
          onStatus: ctx.onStatus,
        });
      },
    },
  ],
});

// 5. web_research internal MCP server
internalMcpRegistry.registerServer({
  id: 'web_research',
  description: 'Performs web or peer-reviewed academic search via Tavily or Gemini Search grounding.',
  tools: [
    {
      name: 'web_search',
      server: 'web_research',
      description: 'Searches web or scholarly sources and returns grounded evidence and citations.',
      parametersSchema: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING' },
          academic: { type: 'BOOLEAN' },
          maxResults: { type: 'NUMBER' },
        },
        required: ['query'],
      },
      execute: async (args, ctx): Promise<{ text: string; citations: Citation[] }> => {
        const query = String(args.query || '').trim();
        const academic = Boolean(args.academic);
        const maxResults = typeof args.maxResults === 'number' ? args.maxResults : 5;
        if (!ctx.settings) {
          throw new Error('web_research requires settings in InternalMcpContext.');
        }
        const canUseTavily =
          academic && (Boolean(ctx.settings.tavilyKey.trim()) || Boolean(ctx.useServerTavilyProxy));

        if (canUseTavily) {
          const res = await tavilySearch(ctx.settings.tavilyKey, query, {
            academic: true,
            maxResults,
            signal: ctx.signal,
            useServerProxy: Boolean(ctx.useServerTavilyProxy && !ctx.settings.tavilyKey.trim()),
          });
          const formatted = res.results
            .map((r) => `- **${r.title}** (${r.url}): ${r.content}`)
            .join('\n');
          return {
            text: `${res.answer || ''}\n${formatted}`.trim(),
            citations: res.citations,
          };
        }

        return generateGeminiContent({
          apiKey: ctx.settings.geminiKey,
          useServerProxy: ctx.useServerProxy,
          model: ctx.settings.model,
          thinkingLevel: 'low',
          useGoogleSearch: true,
          signal: ctx.signal,
          prompt: `Research thoroughly and extract key facts, dates, quantitative figures, and named sources:\n\n${query}`,
        });
      },
    },
  ],
});
