import {
  ApiSettings,
  Attachment,
  Citation,
  CustomHtmlArtifact,
  CustomResearchStyle,
  DeepResearchEngine,
  MemoryItem,
  ResearchProgress,
} from '../types/aurora';
import { runResearchSynthesis } from './deepResearch';
import {
  SpaceFileContextItem,
  composeSystemInstruction,
  generateGeminiContent,
  streamGeminiText,
} from './gemini';
import {
  auditAndRepairHtmlArtifact,
  extractHtmlFromModelOutput,
  prepareInternalGuidance,
} from './internal/orchestrator';

interface CustomResearchPlan {
  title?: string;
  subtitle?: string;
  resolvedFormat?: 'interactive-app' | 'editorial-dossier' | 'visual-briefing';
  formatLabel?: string;
  themeMood?: string;
  layoutStrategy?: string;
  interactiveComponents?: string[];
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

export interface CustomResearchResult {
  markdown: string;
  citations: Citation[];
  artifact: CustomHtmlArtifact;
}

export async function runCustomResearch(opts: {
  query: string;
  academicFocus: boolean;
  attachments: Attachment[];
  settings: ApiSettings;
  engine?: DeepResearchEngine;
  outputStyle?: CustomResearchStyle;
  customSystemPrompt?: string;
  memories?: MemoryItem[];
  spaceFiles?: SpaceFileContextItem[];
  useServerProxy?: boolean;
  useServerTavilyProxy?: boolean;
  agentTimeoutMs?: number;
  pollIntervalOverrideMs?: number;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
  onDraftChunk?: (markdownSoFar: string) => void;
}): Promise<CustomResearchResult> {
  const {
    query,
    academicFocus,
    attachments,
    settings,
    engine = settings.deepResearchEngine || 'hydrogen-fast',
    outputStyle = 'auto',
    customSystemPrompt,
    memories,
    spaceFiles,
    useServerProxy = false,
    useServerTavilyProxy = false,
    agentTimeoutMs,
    pollIntervalOverrideMs,
    signal,
    onProgress,
    onDraftChunk,
  } = opts;

  // Stages 1–2: Shared research synthesis (includes doc_extractor MCP + Fast Parallel / 45m Agent)
  const researchResult = await runResearchSynthesis({
    query,
    academicFocus,
    attachments,
    settings,
    engine,
    customSystemPrompt,
    memories,
    spaceFiles,
    useServerProxy,
    useServerTavilyProxy,
    agentTimeoutMs,
    pollIntervalOverrideMs,
    signal,
    onProgress,
    onDraftChunk,
  });

  // Stage 3: Adaptive output architecture via internal MCP + skills
  onProgress({
    engine: researchResult.engineKey,
    phase: 'structuring',
    elapsedMs: Date.now() - researchResult.startTime,
    statusText: 'Designing bespoke interactive report layout for your request...',
    steps: [
      {
        id: 'research-done',
        label: `Completed research (${researchResult.citations.length} sources)`,
        status: 'done',
      },
      {
        id: 'design-report',
        label: 'Selecting optimal interactive report format & visual theme',
        status: 'running',
      },
    ],
    discoveredSources: researchResult.citations,
  });

  const hasExtractedDocs = Boolean(
    researchResult.ingestedAttachments &&
      researchResult.ingestedAttachments.extractedCount > 0
  );

  const initialGuidance = await prepareInternalGuidance({
    mode: 'custom-research',
    prompt: query,
    hasAttachments: hasExtractedDocs,
    formatHint: outputStyle === 'auto' ? undefined : outputStyle,
  });

  const planRes = await generateGeminiContent({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'low',
    disableTools: true,
    responseMimeType: 'application/json',
    signal,
    prompt: `Design the ideal standalone interactive HTML report architecture tailored specifically to this user request and researched material.
Return valid JSON:
{
  "title": "Concise executive title",
  "subtitle": "1-sentence subtitle",
  "resolvedFormat": "interactive-app" | "editorial-dossier" | "visual-briefing",
  "formatLabel": "Descriptive name of the bespoke deliverable (e.g. Interactive Q&A Study Workbench, Weighted Framework Matrix, Executive Dossier)",
  "themeMood": "short visual mood keywords matching the topic",
  "layoutStrategy": "1-2 sentences describing the custom layout structure",
  "interactiveComponents": ["component 1", "component 2", "component 3"]
}

Requested output style: ${outputStyle}
User request: ${query}

Researched summary excerpt:
${researchResult.markdown.slice(0, 3500)}`,
  });

  const plan = safeParseJson<CustomResearchPlan>(planRes.text) || {};
  const resolvedFormat =
    outputStyle !== 'auto'
      ? outputStyle
      : plan.resolvedFormat ||
        (initialGuidance.blueprint.resolvedFormat === 'editorial-dossier' ||
        initialGuidance.blueprint.resolvedFormat === 'visual-briefing'
          ? initialGuidance.blueprint.resolvedFormat
          : 'interactive-app');

  const guidance =
    plan.themeMood || resolvedFormat !== initialGuidance.blueprint.resolvedFormat
      ? await prepareInternalGuidance({
          mode: 'custom-research',
          prompt: query,
          hasAttachments: hasExtractedDocs,
          formatHint: resolvedFormat,
          mood: plan.themeMood,
        })
      : initialGuidance;

  const title =
    plan.title?.trim() ||
    (query.trim().length > 72 ? `${query.trim().slice(0, 69)}...` : query.trim()) ||
    'Custom Research Report';
  const subtitle =
    plan.subtitle?.trim() || `Adaptive ${guidance.blueprint.formatLabel}`;
  const formatLabel = plan.formatLabel?.trim() || guidance.blueprint.formatLabel;

  // Stage 4: Freeflow dynamic interactive HTML synthesis strictly grounded in evidence + attached docs
  let htmlChars = 0;
  let lastUpdateAt = 0;

  onProgress({
    engine: researchResult.engineKey,
    phase: 'structuring',
    elapsedMs: Date.now() - researchResult.startTime,
    statusText: `Building bespoke ${formatLabel} (${guidance.theme.name})...`,
    steps: [
      {
        id: 'research-done',
        label: `Completed research (${researchResult.citations.length} sources)`,
        status: 'done',
      },
      {
        id: 'design-report',
        label: `Architecture: ${formatLabel} (${guidance.theme.name})`,
        status: 'done',
      },
      {
        id: 'build-report',
        label: 'Generating standalone interactive HTML deliverable',
        status: 'running',
      },
    ],
    discoveredSources: researchResult.citations,
  });

  const systemInstruction = composeSystemInstruction({
    baseInstruction: `You are AuroraAI, a principal research synthesizer and interactive web artifact designer. Transform the verified research synthesis and any attached documents into a bespoke, self-contained HTML5 deliverable tailored uniquely to the user's request.\n\n${guidance.guidancePromptBlock}`,
    customSystemPrompt,
    memories,
    spaceFiles,
  });

  const sourcesList = researchResult.citations
    .map((s, idx) => `[${idx + 1}] ${s.title} — ${s.url}`)
    .join('\n');

  const docContext = researchResult.ingestedAttachments?.promptContext
    ? `\n\n${researchResult.ingestedAttachments.promptContext}`
    : '';

  const rawHtmlOutput = await streamGeminiText({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'low',
    systemInstruction,
    signal,
    prompt: `Build a complete, self-contained, interactive HTML5 report uniquely shaped around this user request:

User Request: "${query}"

Design Architecture:
- Title: ${title}
- Subtitle: ${subtitle}
- Format: ${formatLabel} (${resolvedFormat})
- Layout Strategy: ${plan.layoutStrategy || guidance.blueprint.pacingNotes}
- Interactive Components: ${(plan.interactiveComponents || guidance.blueprint.recommendedWidgets).join(', ')}

VERIFIED RESEARCH FINDINGS (grounding source):
${researchResult.markdown.slice(0, 42_000)}

VERIFIED CITATIONS:
${sourcesList || 'Cite references from the verified research findings above.'}${docContext}

OUTPUT CONTRACT:
- Return ONLY a complete standalone HTML5 file starting with \`<!doctype html>\` and ending with \`</html>\`.
- Keep CSS, inline SVGs, and vanilla JS clean, tight, and efficient (~15–30 KB total) so the entire document—including all interactive scripts and closing \`</body></html>\`—completes cleanly without verbosity.
- Embed all CSS inside \`<style>\` (using the provided \`:root\` tokens) and all interactivity in inline vanilla \`<script>\`. ZERO external JS CDN \`<script src>\` tags.
- Use ONLY verified facts, numbers, quotes, and URLs from the research findings and attached documents above — never invent numbers or URLs.
- Include working client-side interactivity suited to the format (e.g., instant search/filters, tabs, expandable Q&A/flashcards, sortable tables, interactive SVG charts with hover tooltips, clickable citation links, Print button).
- Include responsive mobile styles, \`prefers-reduced-motion\`, and \`@media print\`.`,
    onTextChunk: (delta) => {
      htmlChars += delta.length;
      const now = Date.now();
      if (now - lastUpdateAt > 900) {
        lastUpdateAt = now;
        onProgress({
          engine: researchResult.engineKey,
          phase: 'structuring',
          elapsedMs: now - researchResult.startTime,
          statusText: `Building ${formatLabel} (${(htmlChars / 1024).toFixed(1)} KB)...`,
          steps: [
            {
              id: 'research-done',
              label: `Completed research (${researchResult.citations.length} sources)`,
              status: 'done',
            },
            {
              id: 'design-report',
              label: `Architecture: ${formatLabel} (${guidance.theme.name})`,
              status: 'done',
            },
            {
              id: 'build-report',
              label: `Generating interactive HTML (${(htmlChars / 1024).toFixed(1)} KB)`,
              status: 'running',
            },
          ],
          discoveredSources: researchResult.citations,
        });
      }
    },
  });

  const extracted = extractHtmlFromModelOutput(rawHtmlOutput);
  if (!extracted.html) {
    throw new Error('Could not generate a valid standalone interactive HTML report.');
  }

  onProgress({
    engine: researchResult.engineKey,
    phase: 'structuring',
    elapsedMs: Date.now() - researchResult.startTime,
    statusText: 'Validating standalone HTML integrity & interactivity...',
    steps: [
      {
        id: 'research-done',
        label: `Completed research (${researchResult.citations.length} sources)`,
        status: 'done',
      },
      {
        id: 'audit-report',
        label: 'Running structural & accessibility checks',
        status: 'running',
      },
    ],
    discoveredSources: researchResult.citations,
  });

  const verified = await auditAndRepairHtmlArtifact({
    html: extracted.html,
    kind: 'custom-research',
    settings,
    useServerProxy,
    signal,
  });

  const artifact: CustomHtmlArtifact = {
    id: `creport-${Date.now()}`,
    kind: 'custom-research',
    title,
    subtitle,
    formatLabel,
    themeName: guidance.theme.name,
    html: verified.html,
    generatedAt: new Date().toISOString(),
    engineLabel: researchResult.engineLabel,
    sources: researchResult.citations,
    auditScore: verified.audit.score,
    ...(attachments.length > 0
      ? { attachedFileNames: attachments.map((a) => a.name) }
      : {}),
  };

  onProgress({
    engine: researchResult.engineKey,
    phase: 'done',
    elapsedMs: Date.now() - researchResult.startTime,
    statusText: 'CustomResearch deliverable ready to view or export.',
    steps: [
      {
        id: 'done-search',
        label: `Synthesized ${researchResult.citations.length} sources`,
        status: 'done',
      },
      {
        id: 'done-html',
        label: `${formatLabel} ready (Quality ${verified.audit.score}/100)`,
        status: 'done',
      },
    ],
    discoveredSources: researchResult.citations,
  });

  return {
    markdown: researchResult.markdown,
    citations: researchResult.citations,
    artifact,
  };
}
