import {
  ApiSettings,
  Attachment,
  Citation,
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
} from './gemini';
import { AuthExpiredError } from './auth';
import { extractDomain } from './storage';
import { ACADEMIC_DOMAINS, tavilySearch } from './tavily';

interface InteractionStep {
  type?: string;
  role?: string;
  content?: Array<{
    type?: string;
    text?: string;
    annotations?: Array<{
      url?: string;
      title?: string;
      file_citation?: { uri?: string };
      web_citation?: { uri?: string; title?: string };
    }>;
  }>;
}

interface InteractionResource {
  id?: string;
  status?: string;
  steps?: InteractionStep[];
  outputs?: Array<{
    text?: string;
    annotations?: Array<{ url?: string; title?: string }>;
  }>;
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

function extractInteractionCitations(resource: InteractionResource): Citation[] {
  const citations: Citation[] = [];
  const seen = new Set<string>();

  const pushUrl = (url?: string, title?: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    citations.push({
      url,
      title: title || extractDomain(url),
      domain: extractDomain(url),
    });
  };

  for (const step of resource.steps || []) {
    for (const c of step.content || []) {
      for (const ann of c.annotations || []) {
        pushUrl(
          ann.url || ann.web_citation?.uri || ann.file_citation?.uri,
          ann.title || ann.web_citation?.title
        );
      }
    }
  }

  for (const out of resource.outputs || []) {
    for (const ann of out.annotations || []) {
      pushUrl(ann.url, ann.title);
    }
  }

  return citations;
}

function extractInteractionReportText(resource: InteractionResource): string {
  if (resource.outputs && resource.outputs.length > 0) {
    const outText = resource.outputs
      .map((o) => o.text || '')
      .filter(Boolean)
      .join('\n\n');
    if (outText.trim()) return outText;
  }

  const steps = resource.steps || [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.type === 'thought') continue;
    const text = (s.content || [])
      .map((c) => c.text || '')
      .filter(Boolean)
      .join('\n\n');
    if (text.trim()) return text;
  }

  return '';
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
 */
async function runNativeInteractionsResearch(opts: {
  query: string;
  academicFocus: boolean;
  attachments: Attachment[];
  settings: ApiSettings;
  useServerProxy: boolean;
  startTime: number;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
}): Promise<{ markdown: string; citations: Citation[]; engineLabel: string }> {
  const {
    query,
    academicFocus,
    attachments,
    settings,
    useServerProxy,
    startTime,
    signal,
    onProgress,
  } = opts;

  const attachmentHint =
    attachments.length > 0
      ? `\n\nUser attached context files: ${attachments.map((a) => a.name).join(', ')}.`
      : '';

  const enrichedPrompt = academicFocus
    ? `${query}${attachmentHint}\n\nFocus deeply on peer-reviewed research, preprints, benchmarks, and authoritative academic sources (${ACADEMIC_DOMAINS.slice(0, 10).join(', ')}). Include concrete quantitative metrics, dates, comparisons, and full inline citations.`
    : `${query}${attachmentHint}\n\nConduct an exhaustive multi-source investigation. Include concrete quantitative metrics, comparative figures, timeline milestones, and verified citations so the findings can be visualized with charts and tables.`;

  const steps: ResearchStep[] = [
    {
      id: 'init',
      label: `Launching ${settings.deepResearchAgent}`,
      detail: 'Submitting autonomous background research job',
      status: 'running',
    },
  ];

  onProgress({
    engine: 'interactions',
    phase: 'planning',
    elapsedMs: Date.now() - startTime,
    statusText: 'Starting Gemini Deep Research Agent...',
    steps: [...steps],
    discoveredSources: [],
  });

  const interactionPayload = {
    agent: settings.deepResearchAgent,
    input: enrichedPrompt,
    background: true,
  };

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

  const created = (await createRes.json()) as InteractionResource;
  if (!created.id) {
    throw new Error('Interactions API returned no interaction ID.');
  }

  steps[0].status = 'done';
  let discoveredSources: Citation[] = [];
  const maxPolls = 90; // up to ~6 minutes

  for (let i = 0; i < maxPolls; i++) {
    await sleep(4000, signal);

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
    const foundCitations = extractInteractionCitations(interaction);
    if (foundCitations.length > 0) {
      discoveredSources = mergeCitations(discoveredSources, foundCitations);
    }

    const remoteSteps = (interaction.steps || []).slice(-6).map((s, idx) => {
      const snippet = (s.content || [])
        .map((c) => c.text || '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 110);
      return {
        id: `remote-${idx}`,
        label: s.type === 'thought' ? 'Analyzing evidence' : 'Research step',
        detail: snippet || undefined,
        status: 'done' as const,
      };
    });

    if (interaction.status === 'completed') {
      const markdown = extractInteractionReportText(interaction);
      if (!markdown.trim()) {
        throw new Error('Deep Research completed with an empty report.');
      }
      const mdCitations = extractUrlsFromMarkdown(markdown);
      discoveredSources = mergeCitations(discoveredSources, mdCitations);

      onProgress({
        engine: 'interactions',
        phase: 'structuring',
        elapsedMs: Date.now() - startTime,
        statusText: 'Structuring report metrics, charts, and visual artifacts...',
        steps: [
          ...steps,
          ...remoteSteps,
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
        engineLabel: `Gemini Deep Research (${settings.deepResearchAgent})`,
      };
    }

    if (interaction.status === 'failed' || interaction.status === 'cancelled') {
      throw new Error(
        interaction.error?.message || `Deep Research ${interaction.status}`
      );
    }

    onProgress({
      engine: 'interactions',
      phase: 'searching',
      elapsedMs: Date.now() - startTime,
      statusText: `Deep Research agent investigating (${discoveredSources.length} sources found)...`,
      steps: [
        ...steps,
        ...remoteSteps,
        {
          id: 'active-poll',
          label: 'Synthesizing multi-source evidence...',
          status: 'running',
        },
      ],
      discoveredSources,
    });
  }

  throw new Error('Deep Research timed out before completion.');
}

/**
 * Multi-step Gemini 4 Hydrogen Autonomous Research Pipeline.
 * Used as a fallback if Interactions API is unavailable/rate-limited, or when
 * Academic Search + Tavily key is explicitly active.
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
  } = opts;

  const steps: ResearchStep[] = [];
  if (fallbackReason) {
    steps.push({
      id: 'switch',
      label: 'Switched to Aurora Hydrogen Research Pipeline',
      detail: fallbackReason,
      status: 'warning',
    });
  }

  steps.push({
    id: 'plan',
    label: 'Decomposing research question into sub-queries',
    status: 'running',
  });

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'planning',
    elapsedMs: Date.now() - startTime,
    statusText: 'Planning multi-step research angles with Gemini 4 Hydrogen...',
    steps: [...steps],
    discoveredSources: [],
  });

  const planRes = await generateGeminiContent({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'medium',
    responseMimeType: 'application/json',
    signal,
    prompt: `Break down this research request into 4 focused, complementary search sub-questions (covering overview, quantitative data/benchmarks, recent developments, and trade-offs/risks).\nReturn JSON: {"subQuestions": ["..."]}\n\nRequest: ${query}`,
  });

  const planJson = safeParseJson<{ subQuestions?: string[] }>(planRes.text);
  const subQuestions =
    planJson?.subQuestions?.filter((q) => typeof q === 'string' && q.trim()).slice(0, 5) || [
      query,
      `${query} statistics benchmarks market data`,
      `${query} recent advances challenges comparison`,
    ];

  steps[steps.length - 1].status = 'done';
  steps[steps.length - 1].detail = `${subQuestions.length} targeted angles planned`;

  let discoveredSources: Citation[] = [];
  const evidenceBlocks: string[] = [];

  const useTavily = academicFocus && (Boolean(settings.tavilyKey.trim()) || useServerTavilyProxy);

  for (let i = 0; i < subQuestions.length; i++) {
    const sq = subQuestions[i];
    const stepId = `sq-${i}`;
    steps.push({
      id: stepId,
      label: `Investigating: ${sq.slice(0, 72)}${sq.length > 72 ? '…' : ''}`,
      status: 'running',
    });

    onProgress({
      engine: 'hydrogen-pipeline',
      phase: 'searching',
      elapsedMs: Date.now() - startTime,
      statusText: `Gathering evidence (${i + 1}/${subQuestions.length})...`,
      steps: [...steps],
      discoveredSources: [...discoveredSources],
    });

    if (useTavily) {
      const tavilyRes = await tavilySearch(settings.tavilyKey, sq, {
        academic: true,
        maxResults: 5,
        signal,
        useServerProxy: useServerTavilyProxy && !settings.tavilyKey.trim(),
      });
      discoveredSources = mergeCitations(discoveredSources, tavilyRes.citations);
      const formatted = tavilyRes.results
        .map((r) => `- **${r.title}** (${r.url}): ${r.content}`)
        .join('\n');
      evidenceBlocks.push(`### Angle: ${sq}\n${tavilyRes.answer || ''}\n${formatted}`);
    } else {
      const searchRes = await generateGeminiContent({
        apiKey: settings.geminiKey,
        useServerProxy,
        model: settings.model,
        thinkingLevel: 'medium',
        useGoogleSearch: true,
        signal,
        systemInstruction: academicFocus
          ? `Prioritize peer-reviewed academic literature (${ACADEMIC_DOMAINS.slice(0, 8).join(', ')}). Report concrete numbers, years, benchmarks, and exact source details.`
          : 'Gather factual, quantitative, and up-to-date evidence using Google Search. Include concrete figures, dates, comparisons, and named sources.',
        prompt: `Research this sub-question thoroughly and extract key facts, figures, comparisons, and named sources:\n\n${sq}`,
      });
      discoveredSources = mergeCitations(discoveredSources, searchRes.citations);
      evidenceBlocks.push(`### Angle: ${sq}\n${searchRes.text}`);
    }

    steps[steps.length - 1].status = 'done';
  }

  steps.push({
    id: 'synthesize',
    label: 'Synthesizing comprehensive Deep Research report',
    status: 'running',
  });

  onProgress({
    engine: 'hydrogen-pipeline',
    phase: 'synthesizing',
    elapsedMs: Date.now() - startTime,
    statusText: 'Synthesizing cited deep research report with Gemini 4 Hydrogen...',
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

  const synthRes = await generateGeminiContent({
    apiKey: settings.geminiKey,
    useServerProxy,
    model: settings.model,
    thinkingLevel: 'high',
    signal,
    prompt: `Write an authoritative, exhaustive, well-structured Deep Research report in Markdown answering the user's request.\n\nUser Request: ${query}${attachmentContext}\n\nVerified Evidence Gathered:\n${evidenceBlocks.join('\n\n')}\n\nSource Directory:\n${sourcesDirectory || 'Cite authoritative references inline.'}\n\nRequirements:\n- Include an Executive Summary, detailed analytical sections with headings, comparative tables where helpful, quantitative metrics, timeline milestones if applicable, and Key Takeaways.\n- Cite sources inline using markdown links [Title](url) from the Source Directory where relevant.`,
  });

  steps[steps.length - 1].status = 'done';

  const mdCitations = extractUrlsFromMarkdown(synthRes.text);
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
    markdown: synthRes.text,
    citations: discoveredSources,
    engineLabel: useTavily
      ? `${settings.model} + Academic Tavily Engine`
      : `${settings.model} Multi-Step Research`,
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
      { label: 'Engine', value: 'Hydrogen', note: engineLabel },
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
      thinkingLevel: 'medium',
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
  useServerProxy?: boolean;
  useServerTavilyProxy?: boolean;
  signal?: AbortSignal;
  onProgress: (progress: ResearchProgress) => void;
}): Promise<ResearchReportData> {
  const {
    query,
    academicFocus,
    attachments,
    settings,
    useServerProxy = false,
    useServerTavilyProxy = false,
    signal,
    onProgress,
  } = opts;
  const startTime = Date.now();

  let researchResult: { markdown: string; citations: Citation[]; engineLabel: string };

  const preferTavilyAcademic =
    academicFocus && (Boolean(settings.tavilyKey.trim()) || useServerTavilyProxy);

  if (preferTavilyAcademic) {
    researchResult = await runHydrogenResearchPipeline({
      query,
      academicFocus,
      attachments,
      settings,
      useServerProxy,
      useServerTavilyProxy,
      startTime,
      signal,
      onProgress,
    });
  } else {
    try {
      researchResult = await runNativeInteractionsResearch({
        query,
        academicFocus,
        attachments,
        settings,
        useServerProxy,
        startTime,
        signal,
        onProgress,
      });
    } catch (err) {
      if (err instanceof AuthExpiredError || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      const reason =
        err instanceof Error ? err.message.slice(0, 120) : 'Interactions endpoint unavailable';
      researchResult = await runHydrogenResearchPipeline({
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
      });
    }
  }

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
    engine: preferTavilyAcademic ? 'hydrogen-pipeline' : 'interactions',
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
