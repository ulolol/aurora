import {
  ApiSettings,
  Attachment,
  Citation,
  DeepResearchEngine,
  ReportChart,
  ReportKpi,
  ReportSection,
  ReportTable,
  ReportTimelineItem,
  ResearchProgress,
  ResearchReportData,
  ResearchStep,
} from '../types/aurora';
import {
  GEMINI_API_BASE,
  generateGeminiContent,
  mergeCitations,
  streamGeminiText,
} from './gemini';
import { AuthExpiredError } from './auth';
import { extractDomain } from './storage';
import { ACADEMIC_DOMAINS, tavilySearch } from './tavily';

export interface InteractionAnnotation {
  url?: string;
  uri?: string;
  title?: string;
  file_citation?: { uri?: string; title?: string };
  web_citation?: { uri?: string; url?: string; title?: string };
}

export interface InteractionContentPart {
  type?: string;
  text?: string;
  summary?: Array<{ text?: string }>;
  annotations?: InteractionAnnotation[];
  result?: Array<{ url?: string; title?: string }>;
}

export interface InteractionOutput {
  type?: string;
  role?: string;
  text?: string;
  annotations?: InteractionAnnotation[];
  content?: InteractionContentPart[];
  summary?: Array<{ text?: string }>;
}

export interface InteractionStep {
  type?: string;
  role?: string;
  content?: InteractionContentPart[];
}

export interface InteractionResource {
  id?: string;
  status?: string;
  steps?: InteractionStep[];
  outputs?: InteractionOutput[];
  groundingMetadata?: {
    groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
  };
  error?: { code?: number; message?: string };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createTimeoutSignal(parentSignal: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Sub-query timed out')), timeoutMs);

  const onParentAbort = () => {
    controller.abort(parentSignal?.reason);
  };
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

export function extractInteractionCitations(resource: InteractionResource): Citation[] {
  const citations: Citation[] = [];
  const seen = new Set<string>();

  const pushUrl = (url?: string, title?: string) => {
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) return;
    seen.add(url);
    citations.push({
      url,
      title: title || extractDomain(url),
      domain: extractDomain(url),
    });
  };

  const inspectAnnotations = (anns?: InteractionAnnotation[]) => {
    for (const ann of anns || []) {
      pushUrl(
        ann.url || ann.uri || ann.web_citation?.uri || ann.web_citation?.url || ann.file_citation?.uri,
        ann.title || ann.web_citation?.title || ann.file_citation?.title
      );
    }
  };

  const inspectContentParts = (parts?: InteractionContentPart[]) => {
    for (const c of parts || []) {
      inspectAnnotations(c.annotations);
      if (Array.isArray(c.result)) {
        for (const r of c.result) {
          pushUrl(r.url, r.title);
        }
      }
    }
  };

  for (const out of resource.outputs || []) {
    inspectAnnotations(out.annotations);
    inspectContentParts(out.content);
  }

  for (const step of resource.steps || []) {
    inspectContentParts(step.content);
  }

  for (const chunk of resource.groundingMetadata?.groundingChunks || []) {
    pushUrl(chunk.web?.uri, chunk.web?.title);
  }

  return citations;
}

export function extractInteractionReportText(resource: InteractionResource): string {
  const chunks: string[] = [];

  for (const out of resource.outputs || []) {
    if (out.type === 'thought') continue;
    if (typeof out.text === 'string' && out.text.trim()) {
      chunks.push(out.text.trim());
    }
    if (Array.isArray(out.content)) {
      for (const c of out.content) {
        if (c.type === 'thought') continue;
        if (typeof c.text === 'string' && c.text.trim()) {
          chunks.push(c.text.trim());
        }
      }
    }
  }

  if (chunks.length > 0) {
    return chunks.join('\n\n');
  }

  const steps = resource.steps || [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.type === 'thought') continue;
    const text = (s.content || [])
      .filter((c) => c.type !== 'thought')
      .map((c) => c.text || '')
      .filter(Boolean)
      .join('\n\n');
    if (text.trim()) return text.trim();
  }

  return '';
}

function extractInteractionThoughts(resource: InteractionResource): string[] {
  const notes: string[] = [];

  for (const out of resource.outputs || []) {
    if (out.type === 'thought') {
      if (typeof out.text === 'string' && out.text.trim()) {
        notes.push(out.text.trim());
      }
      for (const s of out.summary || []) {
        if (s.text?.trim()) notes.push(s.text.trim());
      }
    }
    for (const c of out.content || []) {
      if (c.type === 'thought') {
        if (typeof c.text === 'string' && c.text.trim()) notes.push(c.text.trim());
        for (const s of c.summary || []) {
          if (s.text?.trim()) notes.push(s.text.trim());
        }
      }
    }
  }

  for (const step of resource.steps || []) {
    if (step.type === 'thought' || step.type === 'tool_call') {
      const snippet = (step.content || [])
        .map((c) => c.text || '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (snippet) notes.push(snippet);
    }
  }

  return notes.slice(-6).map((n) => (n.length > 140 ? `${n.slice(0, 137)}...` : n));
}

function extractUrlsFromMarkdown(markdown: string): Citation[] {
  const regex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const citations: Citation[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const [, title, url] = match;
    if (!seen.has(url)) {
      seen.add(url);
      citations.push({
        title: title.slice(0, 120),
        url,
        domain: extractDomain(url),
      });
    }
  }
  return citations;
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
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Runs native Gemini Deep Research via the Interactions API (`background=true`).
 * Note: Creation errors fall back immediately to `hydrogen-fast`; polling timeouts
 * report clearly instead of restarting a multi-minute run from scratch.
 */
async function runNativeInteractionsResearch(opts: {
  query: string;
  academicFocus: boolean;
  attachments: Attachment[];
  settings: ApiSettings;
  useServerProxy: boolean;
  useServerTavilyProxy: boolean;
  startTime: number;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
  onDraftChunk?: (markdownSoFar: string) => void;
}): Promise<{ markdown: string; citations: Citation[]; engineLabel: string }> {
  const {
    query,
    academicFocus,
    attachments,
    settings,
    useServerProxy,
    useServerTavilyProxy,
    startTime,
    signal,
    onProgress,
    onDraftChunk,
  } = opts;

  const attachmentHint =
    attachments.length > 0
      ? `\n\nUser attached context files: ${attachments.map((a) => a.name).join(', ')}.`
      : '';

  const enrichedPrompt = academicFocus
    ? `${query}${attachmentHint}\n\nFocus deeply on peer-reviewed research, preprints, benchmarks, and authoritative academic sources (${ACADEMIC_DOMAINS.slice(0, 10).join(', ')}). Include concrete quantitative metrics, dates, comparisons, and full inline citations.`
    : `${query}${attachmentHint}\n\nConduct an exhaustive multi-source investigation. Include concrete quantitative metrics, comparative figures, timeline milestones, and verified citations so the findings can be visualized with charts and tables.`;

  const initStep: ResearchStep = {
    id: 'init',
    label: 'Launching AuroraAI Deep Research Agent',
    detail: 'Submitting autonomous background research job',
    status: 'running',
  };

  onProgress({
    engine: 'interactions',
    phase: 'planning',
    elapsedMs: Date.now() - startTime,
    statusText: 'Starting AuroraAI Deep Research Agent...',
    steps: [initStep],
    discoveredSources: [],
  });

  const interactionPayload = {
    agent: settings.deepResearchAgent,
    input: enrichedPrompt,
    background: true,
    agent_config: {
      type: 'deep-research',
      thinking_summaries: 'auto',
      visualization: 'auto',
      collaborative_planning: false,
    },
  };

  let created: InteractionResource;
  try {
    const createRes = useServerProxy
      ? await fetch('/api/proxy', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'interactions-create',
            payload: interactionPayload,
          }),
          signal,
        })
      : await fetch(`${GEMINI_API_BASE}/interactions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': settings.geminiKey,
          },
          body: JSON.stringify(interactionPayload),
          signal,
        });

    if (useServerProxy && createRes.status === 401) {
      throw new AuthExpiredError();
    }

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => createRes.statusText);
      throw new Error(`Interactions API ${createRes.status}: ${errText}`);
    }

    created = (await createRes.json()) as InteractionResource;
    if (!created.id) {
      throw new Error('Interactions API returned no interaction ID.');
    }
  } catch (err) {
    if (err instanceof AuthExpiredError || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    const reason =
      err instanceof Error ? err.message.slice(0, 120) : 'Interactions endpoint unavailable';
    return runHydrogenResearchPipeline({
      query,
      academicFocus,
      attachments,
      settings,
      useServerProxy,
      useServerTavilyProxy,
      startTime,
      fallbackReason: reason,
      signal,
      onProgress,
      onDraftChunk,
    });
  }

  initStep.status = 'done';
  let discoveredSources: Citation[] = extractInteractionCitations(created);

  const checkCompletion = (interaction: InteractionResource) => {
    const foundCitations = extractInteractionCitations(interaction);
    if (foundCitations.length > 0) {
      discoveredSources = mergeCitations(discoveredSources, foundCitations);
    }

    if (interaction.status === 'completed') {
      const markdown = extractInteractionReportText(interaction);
      if (!markdown.trim()) {
        throw new Error('Deep Research agent completed with an empty output.');
      }
      const mdCitations = extractUrlsFromMarkdown(markdown);
      discoveredSources = mergeCitations(discoveredSources, mdCitations);

      onProgress({
        engine: 'interactions',
        phase: 'structuring',
        elapsedMs: Date.now() - startTime,
        statusText: 'Structuring report metrics, charts, and visual artifacts...',
        steps: [
          initStep,
          {
            id: 'agent-done',
            label: `Agent completed synthesis (${discoveredSources.length} citations)`,
            status: 'done',
          },
          {
            id: 'compile',
            label: 'Extracting quantitative charts & structured sections',
            status: 'running',
          },
        ],
        discoveredSources,
      });

      return {
        markdown,
        citations: discoveredSources,
        engineLabel: 'AuroraAI Deep Research Agent',
      };
    }

    if (interaction.status === 'failed' || interaction.status === 'cancelled') {
      throw new Error(
        interaction.error?.message || `Deep Research ${interaction.status}`
      );
    }

    return null;
  };

  const immediateDone = checkCompletion(created);
  if (immediateDone) return immediateDone;

  // Poll up to ~8 minutes (12 * 5s = 60s, then 52 * 8s = 416s)
  const maxPolls = 64;
  for (let i = 0; i < maxPolls; i++) {
    await sleep(i < 12 ? 5000 : 8000, signal);

    const pollRes = useServerProxy
      ? await fetch('/api/proxy', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'interactions-get',
            interactionId: created.id,
          }),
          signal,
        })
      : await fetch(
          `${GEMINI_API_BASE}/interactions/${encodeURIComponent(created.id)}`,
          {
            headers: { 'x-goog-api-key': settings.geminiKey },
            signal,
          }
        );

    if (useServerProxy && pollRes.status === 401) {
      throw new AuthExpiredError();
    }

    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => pollRes.statusText);
      throw new Error(`Interactions poll ${pollRes.status}: ${errText}`);
    }

    const interaction = (await pollRes.json()) as InteractionResource;
    const completed = checkCompletion(interaction);
    if (completed) return completed;

    const thoughtNotes = extractInteractionThoughts(interaction);
    const thoughtSteps: ResearchStep[] = thoughtNotes.map((note, idx) => ({
      id: `thought-${idx}`,
      label: note,
      status: 'done',
    }));

    onProgress({
      engine: 'interactions',
      phase: 'searching',
      elapsedMs: Date.now() - startTime,
      statusText:
        discoveredSources.length > 0
          ? `Deep Research agent investigating (${discoveredSources.length} sources found)...`
          : 'AuroraAI Deep Research agent browsing & reading sources (typically 2–6 min)...',
      steps: [
        initStep,
        ...thoughtSteps,
        {
          id: 'active-poll',
          label: 'Autonomous multi-step web research in progress...',
          status: 'running',
        },
      ],
      discoveredSources,
    });
  }

  throw new Error(
    'AuroraAI Deep Research Agent timed out after 8 minutes. Try the Fast Parallel engine in the composer for ~45s research with live sources.'
  );
}

/**
 * Fast Parallel Gemini Helium Autonomous Research Pipeline.
 * Plans 4 angles, searches all 4 in parallel (showing live source count climb),
 * streams synthesis live, and compiles structured charts/KPIs.
 */
async function runHydrogenResearchPipeline(opts: {
  query: string;
  academicFocus: boolean;
  attachments: Attachment[];
  settings: ApiSettings;
  useServerProxy: boolean;
  useServerTavilyProxy: boolean;
  startTime: number;
  fallbackReason?: string;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
  onDraftChunk?: (markdownSoFar: string) => void;
}): Promise<{ markdown: string; citations: Citation[]; engineLabel: string }> {
  const {
    query,
    academicFocus,
    attachments,
    settings,
    useServerProxy,
    useServerTavilyProxy,
    startTime,
    fallbackReason,
    signal,
    onProgress,
    onDraftChunk,
  } = opts;

  const steps: ResearchStep[] = [];
  if (fallbackReason) {
    steps.push({
      id: 'switch',
      label: 'Switched to AuroraAI Fast Parallel Research',
      detail: fallbackReason,
      status: 'warning',
    });
  }

  const planStep: ResearchStep = {
    id: 'plan',
    label: 'Planning targeted research sub-queries',
    status: 'running',
  };
  steps.push(planStep);

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'planning',
    elapsedMs: Date.now() - startTime,
    statusText: 'Planning parallel research angles with AuroraAI...',
    steps: [...steps],
    discoveredSources: [],
  });

  const planRes = await generateGeminiContent({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'low',
    responseMimeType: 'application/json',
    signal,
    prompt: `Break down this research request into 4 focused, complementary search sub-questions (covering core landscape, quantitative benchmarks/numbers, recent 2025-2026 developments, and challenges/comparisons).\nReturn JSON: {"subQuestions": ["..."]}\n\nRequest: ${query}`,
  });

  const planJson = safeParseJson<{ subQuestions?: string[] }>(planRes.text);
  const subQuestions =
    planJson?.subQuestions
      ?.filter((q) => typeof q === 'string' && q.trim())
      .slice(0, 4) || [
      query,
      `${query} quantitative data benchmarks market size`,
      `${query} recent developments 2025 2026`,
      `${query} comparison limitations outlook`,
    ];

  planStep.status = 'done';
  planStep.detail = `${subQuestions.length} parallel angles queued`;

  let discoveredSources: Citation[] = [];
  const evidenceBlocks: string[] = new Array(subQuestions.length).fill('');
  const useTavily =
    academicFocus && (Boolean(settings.tavilyKey.trim()) || useServerTavilyProxy);

  const subSteps: ResearchStep[] = subQuestions.map((sq, i) => ({
    id: `sq-${i}`,
    label: `Researching: ${sq.slice(0, 74)}${sq.length > 74 ? '…' : ''}`,
    status: 'running',
  }));
  steps.push(...subSteps);

  let completedQueries = 0;

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'searching',
    elapsedMs: Date.now() - startTime,
    statusText: `Searching ${subQuestions.length} angles in parallel...`,
    steps: [...steps],
    discoveredSources: [],
  });

  const settled = await Promise.allSettled(
    subQuestions.map(async (sq, i) => {
      const { signal: subSignal, cleanup } = createTimeoutSignal(signal, 45000);
      try {
        if (useTavily) {
          const tavilyRes = await tavilySearch(settings.tavilyKey, sq, {
            academic: true,
            maxResults: 5,
            signal: subSignal,
            useServerProxy: useServerTavilyProxy && !settings.tavilyKey.trim(),
          });
          discoveredSources = mergeCitations(discoveredSources, tavilyRes.citations);
          const formatted = tavilyRes.results
            .map((r) => `- **${r.title}** (${r.url}): ${r.content}`)
            .join('\n');
          evidenceBlocks[i] = `### Angle: ${sq}\n${tavilyRes.answer || ''}\n${formatted}`;
          subSteps[i].detail = `${tavilyRes.citations.length} academic sources`;
        } else {
          const searchRes = await generateGeminiContent({
            apiKey: settings.geminiKey,
            useServerProxy,
            model: settings.model,
            thinkingLevel: 'low',
            useGoogleSearch: true,
            signal: subSignal,
            systemInstruction: academicFocus
              ? `Prioritize peer-reviewed academic literature (${ACADEMIC_DOMAINS.slice(0, 8).join(', ')}). Report concrete numbers, years, benchmarks, and exact source details.`
              : 'Gather factual, quantitative, and up-to-date evidence using Google Search. Include concrete figures, dates, comparisons, and named sources.',
            prompt: `Research this sub-question thoroughly and extract key facts, figures, comparisons, and named sources:\n\n${sq}`,
          });
          discoveredSources = mergeCitations(discoveredSources, searchRes.citations);
          evidenceBlocks[i] = `### Angle: ${sq}\n${searchRes.text}`;
          subSteps[i].detail =
            searchRes.citations.length > 0
              ? `${searchRes.citations.length} web sources`
              : 'Grounded notes extracted';
        }
        subSteps[i].status = 'done';
      } catch (err) {
        if (err instanceof AuthExpiredError || (signal?.aborted)) {
          throw err;
        }
        subSteps[i].status = 'warning';
        subSteps[i].detail = err instanceof Error ? err.message.slice(0, 60) : 'Partial timeout';
      } finally {
        cleanup();
        completedQueries += 1;
        if (!signal?.aborted) {
          onProgress({
            engine: 'hydrogen-pipeline',
            phase: 'searching',
            elapsedMs: Date.now() - startTime,
            statusText: `Gathered evidence from ${completedQueries}/${subQuestions.length} angles (${discoveredSources.length} sources)...`,
            steps: [...steps],
            discoveredSources: [...discoveredSources],
          });
        }
      }
    })
  );

  for (const r of settled) {
    if (r.status === 'rejected') {
      throw r.reason;
    }
  }

  const validEvidence = evidenceBlocks.filter(Boolean);
  if (validEvidence.length === 0) {
    throw new Error('All parallel research queries failed to gather evidence. Please check your API key and connection.');
  }

  const synthStep: ResearchStep = {
    id: 'synthesize',
    label: 'Streaming comprehensive Deep Research report',
    status: 'running',
  };
  steps.push(synthStep);

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'synthesizing',
    elapsedMs: Date.now() - startTime,
    statusText: `Synthesizing report from ${discoveredSources.length} sources...`,
    steps: [...steps],
    discoveredSources: [...discoveredSources],
  });

  const attachmentContext =
    attachments.length > 0
      ? `\nAttached user files: ${attachments.map((a) => `${a.name} (${a.mimeType})`).join(', ')}.`
      : '';

  const sourcesDirectory = discoveredSources
    .map((s, idx) => `[${idx + 1}] ${s.title} — ${s.url}`)
    .join('\n');

  let draftSoFar = '';
  const synthText = await streamGeminiText({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'medium',
    signal,
    prompt: `Write an authoritative, exhaustive, well-structured Deep Research report in Markdown answering the user's request.\n\nUser Request: ${query}${attachmentContext}\n\nVerified Evidence Gathered:\n${validEvidence.join('\n\n')}\n\nSource Directory:\n${sourcesDirectory || 'Cite authoritative references inline.'}\n\nRequirements:\n- Include an Executive Summary, detailed analytical sections with headings, comparative tables where helpful, quantitative metrics, timeline milestones if applicable, and Key Takeaways.\n- Cite sources inline using markdown links [Title](url) from the Source Directory where relevant.\n- Where it genuinely clarifies the report, you may embed a concise \`\`\`mermaid flowchart/architecture diagram (always quote labels with parentheses/colons) or an \`\`\`aurora-chart JSON block strictly grounded in verified numbers from the evidence above.`,
    onTextChunk: (delta) => {
      draftSoFar += delta;
      onDraftChunk?.(draftSoFar);
    },
  });

  synthStep.status = 'done';

  const mdCitations = extractUrlsFromMarkdown(synthText);
  discoveredSources = mergeCitations(discoveredSources, mdCitations);

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'structuring',
    elapsedMs: Date.now() - startTime,
    statusText: 'Extracting data-backed charts, KPIs & interactive visual blocks...',
    steps: [
      ...steps,
      {
        id: 'extract',
        label: 'Building interactive charts, tables & slide layout data',
        status: 'running',
      },
    ],
    discoveredSources: [...discoveredSources],
  });

  return {
    markdown: synthText,
    citations: discoveredSources,
    engineLabel: useTavily
      ? 'AuroraAI + Academic Tavily (Parallel)'
      : 'AuroraAI Fast Parallel Research',
  };
}

interface RawStructuredPayload {
  title?: string;
  subtitle?: string;
  executiveSummary?: string;
  kpis?: ReportKpi[];
  sections?: ReportSection[];
  charts?: ReportChart[];
  tables?: ReportTable[];
  timeline?: ReportTimelineItem[];
  keyTakeaways?: string[];
}

function buildFallbackReportData(
  query: string,
  markdown: string,
  citations: Citation[],
  engineLabel: string
): ResearchReportData {
  const headings = markdown.split(/\n(?=##\s+)/);
  const sections: ReportSection[] = headings
    .slice(0, 6)
    .map((chunk, idx) => {
      const lines = chunk.trim().split('\n');
      const heading = lines[0].replace(/^#+\s*/, '').trim() || `Section ${idx + 1}`;
      const body = lines.slice(1).join('\n').trim();
      const bullets = lines
        .filter((l) => /^\s*[-*]\s+/.test(l))
        .map((l) => l.replace(/^\s*[-*]\s+/, '').trim())
        .slice(0, 5);
      return {
        id: `sec-${idx + 1}`,
        heading,
        summary: body.replace(/[#*`]/g, '').slice(0, 260) || heading,
        bullets: bullets.length > 0 ? bullets : [body.replace(/[#*`]/g, '').slice(0, 180) || heading],
        bodyMarkdown: body,
      };
    });

  return {
    id: `rep-${Date.now()}`,
    query,
    title: query.length > 72 ? `${query.slice(0, 69)}...` : query,
    subtitle: 'Aurora Deep Research Intelligence Report',
    generatedAt: new Date().toISOString(),
    engineLabel,
    executiveSummary:
      markdown.replace(/[#*`]/g, '').slice(0, 420) || 'Deep research completed.',
    kpis: [
      { label: 'Verified Sources', value: String(citations.length || 1), note: 'Citations analyzed' },
      { label: 'Report Sections', value: String(sections.length), note: 'Structured chapters' },
      { label: 'Engine', value: 'AuroraAI', note: engineLabel },
    ],
    sections,
    charts: [],
    tables: [],
    timeline: [],
    keyTakeaways: sections.slice(0, 4).map((s) => s.summary.slice(0, 140)),
    sources: citations,
    rawMarkdown: markdown,
  };
}

function validateCharts(charts: ReportChart[] | undefined): ReportChart[] {
  if (!Array.isArray(charts)) return [];
  return charts
    .filter((c) => c && Array.isArray(c.labels) && c.labels.length > 0 && Array.isArray(c.series) && c.series.length > 0)
    .map((c, idx) => {
      const validSeries = c.series
        .filter((s) => s && Array.isArray(s.values) && s.values.some((v) => typeof v === 'number' && Number.isFinite(v)))
        .map((s) => ({
          name: String(s.name || 'Series'),
          values: c.labels.map((_, li) => {
            const v = Number(s.values[li]);
            return Number.isFinite(v) ? v : 0;
          }),
          color: s.color,
        }));
      return {
        id: c.id || `chart-${idx + 1}`,
        title: String(c.title || `Chart ${idx + 1}`),
        subtitle: c.subtitle ? String(c.subtitle) : undefined,
        type: (['bar', 'horizontal-bar', 'line', 'donut', 'grouped-bar'].includes(c.type)
          ? c.type
          : 'bar') as ReportChart['type'],
        unit: c.unit ? String(c.unit) : undefined,
        labels: c.labels.map((l) => String(l)),
        series: validSeries,
        sourceNote: c.sourceNote ? String(c.sourceNote) : undefined,
      };
    })
    .filter((c) => c.series.length > 0)
    .slice(0, 5);
}

/**
 * Extracts structured KPIs, charts, tables, timeline, and sections from the
 * synthesized markdown report without fabricating quantitative numbers.
 */
async function structureReportData(opts: {
  query: string;
  markdown: string;
  citations: Citation[];
  engineLabel: string;
  settings: ApiSettings;
  useServerProxy: boolean;
  signal?: AbortSignal;
}): Promise<ResearchReportData> {
  const { query, markdown, citations, engineLabel, settings, useServerProxy, signal } = opts;

  const schemaPrompt = `Convert the following Deep Research Markdown report into clean structured JSON for an interactive dashboard, HTML slide deck, and PDF report.

STRICT GROUNDING RULES:
- Use ONLY numbers, statistics, percentages, dates, and facts explicitly present in the report text below. Do NOT invent or fabricate numbers.
- Generate 2 to 4 charts (types: "bar", "horizontal-bar", "line", "donut", "grouped-bar") ONLY from real quantitative figures or clearly quantified comparisons/distributions present in the report. If only 1 quantitative dataset exists, generate 1 chart rather than inventing fake numbers.
- Keep section summaries crisp and bullets scannable (max 4 bullets per section, 4-6 sections total).

Return valid JSON matching this exact shape:
{
  "title": "Concise executive title",
  "subtitle": "1-sentence subtitle",
  "executiveSummary": "2-4 sentence executive summary",
  "kpis": [{"label": "Metric Name", "value": "Exact Value", "delta": "optional change", "note": "short context"}],
  "sections": [{"id": "sec-1", "heading": "Section Title", "summary": "2-3 sentence summary", "bullets": ["point 1", "point 2"], "callout": "optional key insight"}],
  "charts": [{"id": "chart-1", "title": "Chart Title", "subtitle": "context", "type": "bar", "unit": "% or $B etc", "labels": ["A", "B"], "series": [{"name": "Series 1", "values": [10, 20]}], "sourceNote": "source"}],
  "tables": [{"title": "Comparison Table", "headers": ["Col 1", "Col 2"], "rows": [["v1", "v2"]]}],
  "timeline": [{"date": "2025", "title": "Milestone", "detail": "Short detail"}],
  "keyTakeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"]
}

REPORT MARKDOWN:
${markdown.slice(0, 32000)}`;

  try {
    const res = await generateGeminiContent({
      apiKey: settings.geminiKey,
      useServerProxy,
      model: settings.model,
      thinkingLevel: 'low',
      responseMimeType: 'application/json',
      signal,
      prompt: schemaPrompt,
    });

    const parsed = safeParseJson<RawStructuredPayload>(res.text);
    if (!parsed || !parsed.title) {
      return buildFallbackReportData(query, markdown, citations, engineLabel);
    }

    return {
      id: `rep-${Date.now()}`,
      query,
      title: String(parsed.title),
      subtitle: String(parsed.subtitle || 'Aurora Deep Research Report'),
      generatedAt: new Date().toISOString(),
      engineLabel,
      executiveSummary: String(parsed.executiveSummary || ''),
      kpis: Array.isArray(parsed.kpis) ? parsed.kpis.slice(0, 6) : [],
      sections: Array.isArray(parsed.sections) && parsed.sections.length > 0
        ? parsed.sections.slice(0, 8)
        : buildFallbackReportData(query, markdown, citations, engineLabel).sections,
      charts: validateCharts(parsed.charts),
      tables: Array.isArray(parsed.tables)
        ? parsed.tables.filter((t) => t.headers?.length && t.rows?.length).slice(0, 4)
        : [],
      timeline: Array.isArray(parsed.timeline) ? parsed.timeline.slice(0, 8) : [],
      keyTakeaways: Array.isArray(parsed.keyTakeaways)
        ? parsed.keyTakeaways.slice(0, 6)
        : [],
      sources: citations,
      rawMarkdown: markdown,
    };
  } catch (err) {
    if (err instanceof AuthExpiredError || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    return buildFallbackReportData(query, markdown, citations, engineLabel);
  }
}

export async function runDeepResearch(opts: {
  query: string;
  academicFocus: boolean;
  attachments: Attachment[];
  settings: ApiSettings;
  engine?: DeepResearchEngine;
  useServerProxy?: boolean;
  useServerTavilyProxy?: boolean;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
  onDraftChunk?: (markdownSoFar: string) => void;
}): Promise<ResearchReportData> {
  const {
    query,
    academicFocus,
    attachments,
    settings,
    engine = settings.deepResearchEngine || 'hydrogen-fast',
    useServerProxy = false,
    useServerTavilyProxy = false,
    signal,
    onProgress,
    onDraftChunk,
  } = opts;
  const startTime = Date.now();

  const preferTavilyAcademic =
    academicFocus && (Boolean(settings.tavilyKey.trim()) || useServerTavilyProxy);

  const useHydrogenPipeline = engine === 'hydrogen-fast' || preferTavilyAcademic;

  const researchResult = useHydrogenPipeline
    ? await runHydrogenResearchPipeline({
        query,
        academicFocus,
        attachments,
        settings,
        useServerProxy,
        useServerTavilyProxy,
        startTime,
        signal,
        onProgress,
        onDraftChunk,
      })
    : await runNativeInteractionsResearch({
        query,
        academicFocus,
        attachments,
        settings,
        useServerProxy,
        useServerTavilyProxy,
        startTime,
        signal,
        onProgress,
        onDraftChunk,
      });

  const reportData = await structureReportData({
    query,
    markdown: researchResult.markdown,
    citations: researchResult.citations,
    engineLabel: researchResult.engineLabel,
    settings,
    useServerProxy,
    signal,
  });

  onProgress({
    engine: useHydrogenPipeline ? 'hydrogen-pipeline' : 'interactions',
    phase: 'done',
    elapsedMs: Date.now() - startTime,
    statusText: 'Deep Research complete — ready to view or export.',
    steps: [
      { id: 'done-search', label: `Analyzed ${reportData.sources.length} sources`, status: 'done' },
      { id: 'done-charts', label: `Compiled ${reportData.charts.length} charts & ${reportData.sections.length} sections`, status: 'done' },
    ],
    discoveredSources: reportData.sources,
  });

  return reportData;
}
