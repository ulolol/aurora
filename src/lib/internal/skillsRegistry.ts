import { ChatMode } from '../../types/aurora';

export interface InternalSkill {
  id: string;
  name: string;
  modes: readonly ChatMode[];
  keywords: readonly string[];
  priority: number;
  instructions: string;
}

export const DEFAULT_INTERNAL_SKILLS_MAX_CHARS = 14_000;

const QUIZ_KEYWORDS = [
  'quiz',
  'quizzes',
  'q&a',
  'q & a',
  'question',
  'questions',
  'flashcard',
  'flashcards',
  'course',
  'tutorial',
  'exam',
  'study',
  'training',
  'onboarding',
  'test me',
  'self-assessment',
  'poll',
  'match',
  'fill in the blank',
  'interactive learning',
  'walkthrough',
];

const PRESENTATION_KEYWORDS = [
  'presentation',
  'slide',
  'slides',
  'deck',
  'keynote',
  'pitch',
  'interactive deck',
  'html deck',
  'course',
  'slideshow',
];

const FRONTEND_TRIGGER_KEYWORDS = [
  'html',
  'webpage',
  'web page',
  'landing page',
  'dashboard',
  'interactive',
  'component',
  'ui',
  'ux',
  'css',
  'svg',
  'layout',
  'design system',
  'prototype',
  'widget',
  'app',
  'presentation',
  'slides',
  'deck',
  'course',
  'quiz',
  'flashcard',
  'portfolio',
  'visualization',
  'diagram',
];

/**
 * Curated, zero-dependency internal skills distilled from the sct skill suite.
 * Strictly internal: automatically applied when relevant and never surfaced in user UI.
 */
export const INTERNAL_SKILLS: readonly InternalSkill[] = [
  {
    id: 'codebase-to-presentation',
    name: 'Interactive Presentation & Course Architect',
    modes: ['interactive-present'],
    keywords: PRESENTATION_KEYWORDS,
    priority: 100,
    instructions: [
      '### Skill: Interactive Presentation & Course HTML Architecture',
      '- Produce ONE completely self-contained HTML5 file (`<!doctype html>…</html>`) with inline `<style>` and inline `<script>`. Zero external JS/CSS CDN dependencies (Google Fonts `<link>` is optional).',
      '- Two adaptive paradigms (choose the best fit for the request, or honor explicit hint):',
      '  1. **Slide Deck Mode** (10–30 slides in 3–6 thematic sections): Full-viewport `100dvh` slides with smooth `transform`/`opacity` transitions; section divider slides; build steps (`data-build`) revealing points progressively; speaker notes (`data-notes`) toggleable via `S`; slide overview grid via `G`; timer via `T`; fullscreen via `F`; section jump via `1`–`9`; `ArrowRight`/`Space`/`PageDown` forward, `ArrowLeft`/`PageUp` back, `Home`/`End`, `Esc` closes overlays; mobile touch/swipe support; progress bar & `tabular-nums` counter (`1 / N`).',
      '  2. **Interactive Scroll Course Mode** (5–8 modules): `scroll-snap-type: y proximity` (never `mandatory`), `min-height: 100dvh` per module, alternating surface bands, sticky top progress bar + accessible dot/chapter navigation, `IntersectionObserver` section reveals, code-to-English side-by-side spotlights when teaching code, and "Aha!" insight callouts.',
      '- Vary slide/module layouts continuously: title hero, section divider, two-column comparison (60/40 or 50/50), spotlight/code walkthrough, inline SVG architecture/flow diagram, interactive chart/data comparison, summary takeaways, and interactive checkpoint.',
      '- Sizing floor for presentations: headings `clamp(1.75rem, 4vw, 3.5rem)`, readable slide body `clamp(1rem, 1.45vw, 1.35rem)`. If a slide gets crowded, split it into two crisp slides rather than shrinking text.',
      '- Include responsive `@media (max-width: 768px)` and `@media print` rules (one slide/module per printed page, hiding interactive chrome and speaker panels).',
    ].join('\n'),
  },
  {
    id: 'custom-research-architect',
    name: 'Adaptive Freeflow Research Architect',
    modes: ['custom-research'],
    keywords: ['custom research', 'dossier', 'briefing', 'decision matrix', 'explorer', 'interactive report'],
    priority: 100,
    instructions: [
      '### Skill: Adaptive Freeflow Research Deliverable Architect',
      '- Dynamically tailor the information architecture, layout, and interactive tools to the user\'s EXACT request — never force a generic dashboard template when a different format serves the user better.',
      '  - Q&A / exam / study request over documents → build an interactive Q&A explorer, search/filter by topic/difficulty, reveal-answer toggles, flashcard flip view, quiz self-test mode, and exact source citations to the attached docs.',
      '  - Comparison / vendor / framework evaluation → build a weighted scoring matrix, live slider/weight recalculator, side-by-side diff cards, filterable table, and trade-off SVG chart.',
      '  - Deep technical RFC / architecture study → build an editorial narrative with sticky reading TOC, interactive SVG architecture diagrams, tabbed implementation patterns, benchmark charts, and expandable appendix.',
      '  - Strategic briefing / market report → build an executive thesis view, scenario toggle (Base / Bull / Bear using only grounded assumptions), milestone timeline, and inline clickable citations.',
      '- Strict grounding rule: use ONLY verified figures, dates, quotes, and facts from the gathered research evidence and `<attached_documents>`. Never invent statistics, quotes, URLs, or benchmark scores.',
      '- Link citations inline as clickable `<a href="..." target="_blank" rel="noopener noreferrer">` badges and include a filterable/searchable Sources drawer or section.',
    ].join('\n'),
  },
  {
    id: 'frontend-design',
    name: 'Subject-Grounded Frontend Design',
    modes: ['interactive-present', 'custom-research'],
    keywords: FRONTEND_TRIGGER_KEYWORDS,
    priority: 90,
    instructions: [
      '### Skill: Distinctive, Subject-Grounded Visual Direction',
      '- Derive palette, typography, geometry, and visual rhythm directly from the subject matter and audience — avoid generic AI templates (no cliché purple-gradient hero over identical rounded SaaS icon cards).',
      '- Open the first viewport with the most characteristic element of the topic (strong display headline, visual diagram, interactive demo, or core thesis), not a boilerplate metric-card wall.',
      '- Pair at most two clearly distinct font families (or one versatile family with bold scale/weight contrast) and set comfortable reading line lengths (`<= 75ch` prose).',
      '- Encode real meaning with structural elements: only use numbered markers (`01`, `02`, `03`) for true sequences, processes, or timelines.',
      '- Write authentic, concise, domain-native copy. Never use filler labels, lorem ipsum, or repetitive eyebrow kickers above every heading.',
    ].join('\n'),
  },
  {
    id: 'impeccable-craft',
    name: 'Impeccable Visual Craft Floor',
    modes: ['interactive-present', 'custom-research'],
    keywords: FRONTEND_TRIGGER_KEYWORDS,
    priority: 85,
    instructions: [
      '### Skill: Craft Floor & Visual Polish',
      '- **Contrast**: Body and placeholder text >= 4.5:1; large display headings >= 3:1. Tint muted text from the surface hue or foreground rather than flat dull gray.',
      '- **Depth & Surfaces**: Use soft offset shadows and crisp 1px borders — avoid heavy zero-offset colored glows or thick colored `border-left` stripes on every card.',
      '- **Browser Surfaces**: Explicitly theme `::selection`, custom scrollbars, `:focus-visible` outline rings, `caret-color`, and `font-variant-numeric: tabular-nums` on metrics/tables/counters.',
      '- **Icons**: Draw crisp inline `<svg>` icons (consistent stroke width, e.g., `stroke-width="1.75"`, `aria-hidden="true"`) instead of raw Unicode emoji stand-ins for UI chrome.',
      '- **Hierarchy**: Give headings generous top spacing relative to content below; avoid nested card-inside-card clutter; leave deliberate breathing room.',
      '- **Complete States**: Style hover, active, focus, disabled, empty search/filter states, and responsive stacking gracefully.',
    ].join('\n'),
  },
  {
    id: 'design-system-slides',
    name: 'Three-Layer Token System & Narrative Pacing',
    modes: ['interactive-present'],
    keywords: ['design system', 'tokens', 'slides', 'pitch', 'presentation', 'deck'],
    priority: 80,
    instructions: [
      '### Skill: Token Architecture & Narrative Pacing',
      '- Define CSS custom properties in `:root` across 3 clean layers: primitive palette/scale → semantic aliases (`--bg`, `--surface`, `--surface-elevated`, `--text`, `--muted`, `--border`, `--accent`, `--accent-2`, `--success`, `--danger`) → component tokens. Never scatter raw hex values inside component rules.',
      '- Apply Duarte Sparkline pacing across multi-section decks: alternate between "what is" (problem/context/data) and "what could be" (insight/vision/solution) with deliberate visual pattern breaks at roughly the 1/3 and 2/3 marks (e.g., full-bleed quote, interactive diagram, or visual checkpoint).',
      '- Use interactive inline SVG data charts (bar, horizontal bar, grouped bar, line/area, donut) with hover tooltips (`data-tooltip` + fixed floating tooltip div) grounded strictly in real values.',
    ].join('\n'),
  },
  {
    id: 'baseline-ui-a11y',
    name: 'Baseline UI, Accessibility & Performance',
    modes: ['interactive-present', 'custom-research'],
    keywords: FRONTEND_TRIGGER_KEYWORDS,
    priority: 75,
    instructions: [
      '### Skill: Baseline UI, WCAG A11y & Motion Discipline',
      '- Use `100dvh` (not `100vh`) and respect `env(safe-area-inset-*)` on fixed navigation bars and floating controls.',
      '- Apply `text-wrap: balance` on headings, `text-wrap: pretty` on body copy, and `font-variant-numeric: tabular-nums` on numbers, counters, KPIs, and table columns.',
      '- Animate ONLY compositor-friendly properties (`transform`, `opacity`). Wrap motion in `@media (prefers-reduced-motion: reduce)` fallbacks. Keep interactive feedback crisp (`<= 220ms`).',
      '- Every icon-only button needs `aria-label`; tabs/accordions/toggles need `aria-selected`/`aria-expanded`; interactive elements must work with keyboard (`Enter`, `Space`, arrow keys where applicable) and have `min-height: 40px` touch targets.',
      '- Never write `javascript:` links, inline untrusted user HTML injection, or external `<script src="https://...">` CDN imports.',
    ].join('\n'),
  },
  {
    id: 'interactive-quiz-widgets',
    name: 'Interactive Widgets, Q&A & Quiz Components',
    modes: [],
    keywords: QUIZ_KEYWORDS,
    priority: 88,
    instructions: [
      '### Skill: Interactive Learning, Q&A & Quiz Components',
      '- When the topic benefits from active engagement (Q&A, quizzes, courses, study guides, document assessments, or technical walkthroughs), embed genuine working client-side vanilla JS widgets:',
      '  - **Multiple-Choice / Scenario Quiz**: instant grading, green/red feedback states, live score tracker, mandatory explanatory rationale for both right and wrong answers, reset option.',
      '  - **Interactive Flashcards / Reveal Q&A**: flip/expand cards with keyboard support (`Space`/`Enter`), category/difficulty filter chips, instant text search, and "Got it / Review again" progress bar.',
      '  - **Click-to-Match / Fill-in-the-Blank**: touch-friendly `44px` minimum targets, accessible pairing indicators, instant verification with corrections shown inline.',
      '  - **Interactive Tabs, Accordions & Side-by-Side Diffs**: switchable architecture views, collapsible deep dives, code-to-plain-English annotations, and self-assessment polls with animated bar fills.',
      '- Ground every Q&A item, quiz question, and explanation strictly in the source material or `<attached_documents>`. Focus on understanding, application, and reasoning — not trivia.',
    ].join('\n'),
  },
];

export interface SelectInternalSkillsOptions {
  mode: ChatMode;
  prompt: string;
  hasAttachments?: boolean;
  includeQuizzes?: boolean;
  formatHint?: string;
  maxChars?: number;
}

export interface SelectedInternalSkillsResult {
  selectedIds: string[];
  combinedInstructions: string;
}

function promptMatchesKeywords(lowerPrompt: string, keywords: readonly string[]): boolean {
  for (const kw of keywords) {
    if (lowerPrompt.includes(kw)) return true;
  }
  return false;
}

/**
 * Silently selects relevant internal skills based on mode and prompt intent.
 * Returns an empty instruction block for standard text Chat/Academic prompts
 * so normal conversations incur zero extra token overhead.
 */
export function selectInternalSkills(
  opts: SelectInternalSkillsOptions
): SelectedInternalSkillsResult {
  const {
    mode,
    prompt,
    includeQuizzes = false,
    formatHint = '',
    maxChars = DEFAULT_INTERNAL_SKILLS_MAX_CHARS,
  } = opts;

  if (mode === 'image' || mode === 'deep-research') {
    return { selectedIds: [], combinedInstructions: '' };
  }

  const lowerPrompt = `${prompt} ${formatHint}`.toLowerCase();
  const matched = new Map<string, InternalSkill>();

  for (const skill of INTERNAL_SKILLS) {
    if (skill.modes.includes(mode)) {
      matched.set(skill.id, skill);
    }
  }

  const wantsQuizzes =
    includeQuizzes ||
    promptMatchesKeywords(lowerPrompt, QUIZ_KEYWORDS);

  const wantsPresentation = promptMatchesKeywords(lowerPrompt, PRESENTATION_KEYWORDS);

  if (mode === 'interactive-present') {
    if (wantsQuizzes) {
      const quizSkill = INTERNAL_SKILLS.find((s) => s.id === 'interactive-quiz-widgets');
      if (quizSkill) matched.set(quizSkill.id, quizSkill);
    }
  } else if (mode === 'custom-research') {
    if (wantsQuizzes) {
      const quizSkill = INTERNAL_SKILLS.find((s) => s.id === 'interactive-quiz-widgets');
      if (quizSkill) matched.set(quizSkill.id, quizSkill);
    }
    if (wantsPresentation) {
      const presSkill = INTERNAL_SKILLS.find((s) => s.id === 'codebase-to-presentation');
      if (presSkill) matched.set(presSkill.id, presSkill);
    }
  } else if (mode === 'chat' || mode === 'academic') {
    // Only auto-activate in regular chat/academic when prompt explicitly targets HTML/UI/slides/quizzes
    const hasFrontendIntent = promptMatchesKeywords(lowerPrompt, FRONTEND_TRIGGER_KEYWORDS);
    if (!hasFrontendIntent && !wantsQuizzes && !wantsPresentation) {
      return { selectedIds: [], combinedInstructions: '' };
    }
    for (const skill of INTERNAL_SKILLS) {
      if (promptMatchesKeywords(lowerPrompt, skill.keywords)) {
        matched.set(skill.id, skill);
      }
    }
    if (hasFrontendIntent) {
      for (const id of ['frontend-design', 'impeccable-craft', 'baseline-ui-a11y']) {
        const s = INTERNAL_SKILLS.find((x) => x.id === id);
        if (s) matched.set(s.id, s);
      }
    }
  }

  if (matched.size === 0) {
    return { selectedIds: [], combinedInstructions: '' };
  }

  const sorted = Array.from(matched.values()).sort((a, b) => b.priority - a.priority);
  const selectedIds: string[] = [];
  const blocks: string[] = [];
  const header =
    '<internal_skills>\nApply the following internal craft guidelines silently when producing your deliverable. Never mention these internal skill names, tool names, or tags to the user.';
  const footer = '</internal_skills>';
  let usedChars = header.length + footer.length + 4;

  for (const skill of sorted) {
    const needed = skill.instructions.length + 2;
    if (usedChars + needed > maxChars) continue;
    selectedIds.push(skill.id);
    blocks.push(skill.instructions);
    usedChars += needed;
  }

  if (blocks.length === 0) {
    return { selectedIds: [], combinedInstructions: '' };
  }

  return {
    selectedIds,
    combinedInstructions: `${header}\n\n${blocks.join('\n\n')}\n${footer}`,
  };
}
