import {
  ApiSettings,
  Attachment,
  Citation,
  CustomHtmlArtifact,
  InteractivePresentStyle,
  MemoryItem,
  ResearchProgress,
  ResearchStep,
} from '../types/aurora';
import { AttachmentIngestionResult } from './attachmentIngestion';
import {
  SpaceFileContextItem,
  composeSystemInstruction,
  generateGeminiContent,
  streamGeminiText,
} from './gemini';
import { internalMcpRegistry } from './internal/internalMcp';
import {
  auditAndRepairHtmlArtifact,
  extractHtmlFromModelOutput,
  prepareInternalGuidance,
} from './internal/orchestrator';

interface PresentationPlan {
  title?: string;
  subtitle?: string;
  resolvedFormat?: 'slides' | 'course';
  formatLabel?: string;
  themeMood?: string;
  sectionsOutline?: string[];
  interactiveWidgets?: string[];
  summaryHighlights?: string[];
}

function safeParseJson<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export interface InteractivePresentResult {
  artifact: CustomHtmlArtifact;
  summaryMarkdown: string;
  citations: Citation[];
}

export async function runInteractivePresent(opts: {
  query: string;
  attachments: Attachment[];
  settings: ApiSettings;
  presentationStyle?: InteractivePresentStyle;
  includeQuizzes?: boolean;
  customSystemPrompt?: string;
  memories?: MemoryItem[];
  spaceFiles?: SpaceFileContextItem[];
  useServerProxy?: boolean;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
  onDraftChunk?: (markdownSoFar: string) => void;
}): Promise<InteractivePresentResult> {
  const {
    query,
    attachments,
    settings,
    presentationStyle = 'auto',
    includeQuizzes = false,
    customSystemPrompt,
    memories,
    spaceFiles,
    useServerProxy = false,
    signal,
    onProgress,
  } = opts;

  const startTime = Date.now();
  const steps: ResearchStep[] = [];
  let ingestedAttachments: AttachmentIngestionResult | undefined;

  // Stage 1: Extract attached files via internal doc_extractor MCP
  if (attachments.length > 0) {
    const ingestStep: ResearchStep = {
      id: 'ingest-files',
      label: `Reading ${attachments.length} attached file${attachments.length === 1 ? '' : 's'}`,
      detail: attachments.map((a) => a.name).join(', '),
      status: 'running',
    };
    steps.push(ingestStep);

    onProgress({
      engine: 'hydrogen-pipeline',
      phase: 'planning',
      elapsedMs: Date.now() - startTime,
      statusText: `Reading ${attachments.length} attached file${attachments.length === 1 ? '' : 's'} for presentation...`,
      steps: [...steps],
      discoveredSources: [],
    });

    ingestedAttachments = await internalMcpRegistry.callTool<
      { attachments: Attachment[] },
      AttachmentIngestionResult
    >(
      'extract_attachments',
      { attachments },
      {
        settings,
        useServerProxy,
        signal,
        onStatus: (detail) => {
          ingestStep.detail = detail;
          onProgress({
            engine: 'hydrogen-pipeline',
            phase: 'planning',
            elapsedMs: Date.now() - startTime,
            statusText: detail,
            steps: [...steps],
            discoveredSources: [],
          });
        },
      }
    );

    ingestStep.label =
      ingestedAttachments.extractedCount > 0
        ? `Ingested ${ingestedAttachments.extractedCount}/${attachments.length} attached file${attachments.length === 1 ? '' : 's'}`
        : 'Attached files could not be extracted';
    ingestStep.detail = ingestedAttachments.summaryDetail || undefined;
    ingestStep.status = ingestedAttachments.failedCount > 0 ? 'warning' : 'done';
  }

  // Stage 2: Resolve theme, blueprint, and narrative plan via internal MCP + skills
  const planStep: ResearchStep = {
    id: 'plan-present',
    label: 'Designing narrative structure & interactive layout',
    status: 'running',
  };
  steps.push(planStep);

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'planning',
    elapsedMs: Date.now() - startTime,
    statusText: 'Planning dynamic presentation flow, theme, and interactivity...',
    steps: [...steps],
    discoveredSources: [],
  });

  const baseGuidance = await prepareInternalGuidance({
    mode: 'interactive-present',
    prompt: query,
    hasAttachments: Boolean(ingestedAttachments && ingestedAttachments.extractedCount > 0),
    includeQuizzes,
    formatHint: presentationStyle === 'auto' ? undefined : presentationStyle,
  });

  const planRes = await generateGeminiContent({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'low',
    useGoogleSearch: attachments.length === 0,
    responseMimeType: 'application/json',
    signal,
    prompt: `Plan a bespoke, freeflow interactive HTML presentation tailored strictly to this request.
Return valid JSON:
{
  "title": "Compelling concise title",
  "subtitle": "1-sentence subtitle",
  "resolvedFormat": "slides" or "course",
  "formatLabel": "e.g. Interactive Slide Deck or Interactive Learning Course",
  "themeMood": "short visual mood keywords matching the subject",
  "sectionsOutline": ["Section 1", "Section 2", "..."],
  "interactiveWidgets": ["widget 1", "widget 2"],
  "summaryHighlights": ["bullet 1", "bullet 2", "bullet 3"]
}

Style hint: ${presentationStyle}
Include quizzes: ${includeQuizzes ? 'yes' : 'auto'}
User request: ${query}${ingestedAttachments?.plannerContext || ''}`,
  });

  const plan = safeParseJson<PresentationPlan>(planRes.text) || {};
  const resolvedFormat =
    presentationStyle === 'slides' || presentationStyle === 'course'
      ? presentationStyle
      : plan.resolvedFormat === 'course'
        ? 'course'
        : baseGuidance.blueprint.resolvedFormat === 'course'
          ? 'course'
          : 'slides';

  const guidance =
    plan.themeMood || resolvedFormat !== baseGuidance.blueprint.resolvedFormat
      ? await prepareInternalGuidance({
          mode: 'interactive-present',
          prompt: query,
          hasAttachments: Boolean(ingestedAttachments && ingestedAttachments.extractedCount > 0),
          includeQuizzes,
          formatHint: resolvedFormat,
          mood: plan.themeMood,
        })
      : baseGuidance;

  const title =
    plan.title?.trim() ||
    (query.trim().length > 68 ? `${query.trim().slice(0, 65)}...` : query.trim()) ||
    'Interactive Presentation';
  const subtitle =
    plan.subtitle?.trim() || 'Custom interactive HTML presentation built with AuroraAI';
  const formatLabel = plan.formatLabel?.trim() || guidance.blueprint.formatLabel;

  planStep.status = 'done';
  planStep.detail = `${formatLabel} • Theme: ${guidance.theme.name}`;

  // Stage 3: Generate bespoke self-contained HTML5 presentation
  const buildStep: ResearchStep = {
    id: 'build-html',
    label: 'Generating interactive HTML5 presentation',
    status: 'running',
  };
  steps.push(buildStep);

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'synthesizing',
    elapsedMs: Date.now() - startTime,
    statusText: `Building bespoke ${formatLabel} (${guidance.theme.name})...`,
    steps: [...steps],
    discoveredSources: planRes.citations,
  });

  const systemInstruction = composeSystemInstruction({
    baseInstruction: `You are AuroraAI, a master presentation designer and front-end craft engineer. Build extraordinary, zero-dependency, single-file interactive HTML5 presentations tailored to the user's exact topic and attached documents.\n\n${guidance.guidancePromptBlock}`,
    customSystemPrompt,
    memories,
    spaceFiles,
  });

  const docBlock = ingestedAttachments?.promptContext
    ? `\n\n${ingestedAttachments.promptContext}\n\nIMPORTANT: Ground the presentation directly in the <attached_documents> above. Quote, structure, and transform their real contents faithfully. Never claim attached files are inaccessible.`
    : '';

  const citationsBlock =
    planRes.citations.length > 0
      ? `\n\nGrounded web references:\n${planRes.citations.map((c, i) => `[${i + 1}] ${c.title} — ${c.url}`).join('\n')}`
      : '';

  let htmlChars = 0;
  let lastProgressAt = 0;

  const rawOutput = await streamGeminiText({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'low',
    systemInstruction,
    signal,
    prompt: `Create a complete, polished, self-contained HTML5 ${formatLabel} for this request:

"${query}"

Presentation plan:
- Title: ${title}
- Subtitle: ${subtitle}
- Format: ${resolvedFormat} (${formatLabel})
- Outline: ${(plan.sectionsOutline || []).join(' → ') || 'Design the optimal narrative flow automatically'}
- Interactive widgets to include: ${(plan.interactiveWidgets || guidance.blueprint.recommendedWidgets).join(', ')}
- Include quizzes / interactive checks: ${includeQuizzes ? 'Yes — include real interactive graded quizzes/flashcards with explanations.' : 'Only if natural for the topic.'}${docBlock}${citationsBlock}

OUTPUT CONTRACT:
- Return ONLY a single complete HTML5 document starting with \`<!doctype html>\` and ending with \`</html>\` (no markdown commentary outside it).
- Keep CSS, inline SVGs, and vanilla JS clean, tight, and efficient (~15–30 KB total) so the entire document—including all interactive scripts and closing \`</body></html>\`—completes cleanly without verbosity.
- All CSS must be inline inside \`<style>\` using the provided \`:root\` CSS custom property tokens.
- All JavaScript must be inline inside \`<script>\` using vanilla JS (ZERO external CDN \`<script src>\` tags).
- Include crisp inline SVG diagrams/charts/icons where helpful, working interactive controls, keyboard navigation, responsive mobile styles, \`prefers-reduced-motion\`, and \`@media print\`.`,
    onTextChunk: (delta) => {
      htmlChars += delta.length;
      const now = Date.now();
      if (now - lastProgressAt > 900) {
        lastProgressAt = now;
        buildStep.detail = `${(htmlChars / 1024).toFixed(1)} KB generated`;
        onProgress({
          engine: 'hydrogen-pipeline',
          phase: 'synthesizing',
          elapsedMs: now - startTime,
          statusText: `Crafting interactive HTML5 presentation (${(htmlChars / 1024).toFixed(1)} KB)...`,
          steps: [...steps],
          discoveredSources: planRes.citations,
        });
      }
    },
  });

  buildStep.status = 'done';
  buildStep.detail = `${(rawOutput.length / 1024).toFixed(1)} KB generated`;

  // Stage 4: Extract, audit & auto-repair via internal artifact_validator MCP
  const auditStep: ResearchStep = {
    id: 'audit-html',
    label: 'Validating HTML integrity & interactivity',
    status: 'running',
  };
  steps.push(auditStep);

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'structuring',
    elapsedMs: Date.now() - startTime,
    statusText: 'Validating standalone HTML structure, accessibility & navigation...',
    steps: [...steps],
    discoveredSources: planRes.citations,
  });

  const extracted = extractHtmlFromModelOutput(rawOutput);
  if (!extracted.html) {
    throw new Error('Could not generate a valid standalone HTML presentation. Please retry with more detail.');
  }

  const verified = await auditAndRepairHtmlArtifact({
    html: extracted.html,
    kind: 'interactive-present',
    settings,
    useServerProxy,
    signal,
  });

  auditStep.status = verified.audit.passed ? 'done' : 'warning';
  auditStep.detail = verified.repaired
    ? `Auto-repaired • Quality ${verified.audit.score}/100`
    : `Quality ${verified.audit.score}/100`;

  const artifact: CustomHtmlArtifact = {
    id: `pres-${Date.now()}`,
    kind: 'interactive-present',
    title,
    subtitle,
    formatLabel,
    themeName: guidance.theme.name,
    html: verified.html,
    generatedAt: new Date().toISOString(),
    engineLabel: 'AuroraAI InteractivePresent',
    sources: planRes.citations,
    auditScore: verified.audit.score,
    ...(attachments.length > 0
      ? { attachedFileNames: attachments.map((a) => a.name) }
      : {}),
  };

  const highlights = (plan.summaryHighlights || [])
    .filter((h) => typeof h === 'string' && h.trim())
    .slice(0, 5);
  const summaryLines = [
    `### ${title}`,
    subtitle,
    '',
    `- **Format:** ${formatLabel}`,
    `- **Visual theme:** ${guidance.theme.name}`,
    ...(attachments.length > 0
      ? [
          `- **Attached files:** ${attachments.map((a) => `\`${a.name}\``).join(', ')}`,
        ]
      : []),
    ...(highlights.length > 0
      ? ['', '**Included highlights:**', ...highlights.map((h) => `- ${h}`)]
      : []),
  ];

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'done',
    elapsedMs: Date.now() - startTime,
    statusText: 'Interactive presentation ready to view or export.',
    steps: [
      ...steps.map((s) => ({ ...s, status: s.status === 'running' ? ('done' as const) : s.status })),
    ],
    discoveredSources: planRes.citations,
  });

  return {
    artifact,
    summaryMarkdown: extracted.summaryMarkdown || summaryLines.join('\n'),
    citations: planRes.citations,
  };
}
