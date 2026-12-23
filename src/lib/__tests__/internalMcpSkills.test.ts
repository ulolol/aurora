import { afterEach, describe, expect, it, vi } from 'vitest';
import { selectInternalSkills } from '../internal/skillsRegistry';
import {
  auditHtmlArtifact,
  getInteractiveBlueprint,
  internalMcpRegistry,
  resolveThemePalette,
} from '../internal/internalMcp';
import {
  auditAndRepairHtmlArtifact,
  extractHtmlFromModelOutput,
  prepareInternalGuidance,
} from '../internal/orchestrator';
import { DEFAULT_SETTINGS } from '../storage';

const VALID_SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sample Interactive Deck</title>
  <style>
    :root { --bg: #111; --text: #fff; }
    body { background: var(--bg); color: var(--text); font-family: sans-serif; margin: 0; }
    .slide { min-height: 100dvh; padding: 2rem; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
    @media print { .nav { display: none; } }
  </style>
</head>
<body>
  <section class="slide"><h1>Interactive Architecture Overview</h1><p>This deck walks through every module with crisp visual clarity and keyboard navigation support.</p></section>
  <section class="slide"><h2>Component Breakdown</h2><p>Each service owns a clear responsibility and communicates over typed contracts.</p></section>
  <script>
    document.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') console.log('next');
      if (e.key === 'ArrowLeft') console.log('prev');
    });
  </script>
</body>
</html>`;

describe('Internal MCP + Skills system', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('auto-selects skills by mode and prompt intent while staying silent on plain chat', () => {
    const plainChat = selectInternalSkills({
      mode: 'chat',
      prompt: 'Find QEC papers from 2025',
    });
    expect(plainChat.selectedIds).toEqual([]);
    expect(plainChat.combinedInstructions).toBe('');

    const uiChat = selectInternalSkills({
      mode: 'chat',
      prompt: 'Build an interactive HTML dashboard component with CSS',
    });
    expect(uiChat.selectedIds).toContain('frontend-design');
    expect(uiChat.selectedIds).toContain('impeccable-craft');
    expect(uiChat.combinedInstructions).toContain('Never mention these internal skill names');

    const pres = selectInternalSkills({
      mode: 'interactive-present',
      prompt: 'Create a slide deck from this architecture doc',
      includeQuizzes: true,
    });
    expect(pres.selectedIds).toContain('codebase-to-presentation');
    expect(pres.selectedIds).toContain('interactive-quiz-widgets');
    expect(pres.selectedIds).toContain('design-system-slides');

    const customRes = selectInternalSkills({
      mode: 'custom-research',
      prompt: 'Build an interactive Q&A study guide from my attached PDF',
    });
    expect(customRes.selectedIds).toContain('custom-research-architect');
    expect(customRes.selectedIds).toContain('interactive-quiz-widgets');

    // Honors maxChars budget
    const capped = selectInternalSkills({
      mode: 'interactive-present',
      prompt: 'Interactive course with quizzes',
      maxChars: 2400,
    });
    expect(capped.combinedInstructions.length).toBeLessThanOrEqual(2400);
  });

  it('exposes internal MCP servers and resolves domain themes & blueprints', async () => {
    const servers = internalMcpRegistry.listServers();
    expect(servers).toContain('theme_factory');
    expect(servers).toContain('design_craft');
    expect(servers).toContain('artifact_validator');
    expect(servers).toContain('doc_extractor');
    expect(servers).toContain('web_research');

    const aiTheme = resolveThemePalette({ topic: 'AI GPU cloud architecture benchmarks' });
    expect(aiTheme.id).toBe('tech-innovation');
    expect(aiTheme.isDark).toBe(true);
    expect(aiTheme.cssTokens).toContain('--accent:');

    const climateTheme = resolveThemePalette({ topic: 'Solar sustainability & carbon strategy' });
    expect(climateTheme.id).toBe('forest-canopy');
    expect(climateTheme.isDark).toBe(false);

    const courseBp = getInteractiveBlueprint({
      mode: 'interactive-present',
      formatHint: 'course',
      topic: 'Interactive tutorial',
      includeQuizzes: true,
    });
    expect(courseBp.resolvedFormat).toBe('course');
    expect(courseBp.recommendedWidgets.join(' ')).toContain('quizzes');

    const qaBp = getInteractiveBlueprint({
      mode: 'custom-research',
      topic: 'Interactive Q&A study guide from attached docs',
      hasAttachments: true,
    });
    expect(qaBp.resolvedFormat).toBe('interactive-app');
    expect(qaBp.formatLabel).toContain('Q&A');

    const bundle = await prepareInternalGuidance({
      mode: 'interactive-present',
      prompt: 'Quarterly finance strategy briefing deck',
    });
    expect(bundle.theme.id).toBe('ocean-depths');
    expect(bundle.guidancePromptBlock).toContain('<internal_skills>');
    expect(bundle.guidancePromptBlock).toContain('<theme_tokens');
    expect(bundle.guidancePromptBlock).toContain('<layout_blueprint');
  });

  it('audits HTML artifacts and rejects external CDN scripts or malformed markup', () => {
    const good = auditHtmlArtifact({
      html: VALID_SAMPLE_HTML,
      kind: 'interactive-present',
    });
    expect(good.passed).toBe(true);
    expect(good.score).toBe(100);
    expect(good.criticalIssues).toHaveLength(0);

    const bad = auditHtmlArtifact({
      html: '<html><body><script src="https://cdn.example.com/lib.js"></script><a href="javascript:alert(1)">x</a></body>',
      kind: 'custom-research',
    });
    expect(bad.passed).toBe(false);
    expect(bad.criticalIssues.some((i) => i.includes('external CDN'))).toBe(true);
    expect(bad.criticalIssues.some((i) => i.includes('javascript:'))).toBe(true);
    expect(bad.criticalIssues.some((i) => i.includes('doctype'))).toBe(true);
  });

  it('extracts standalone HTML and runs streaming 1-shot repair via internal artifact_validator MCP', async () => {
    const fenced = extractHtmlFromModelOutput(
      'Here is your deck:\n```html\n' + VALID_SAMPLE_HTML + '\n```'
    );
    expect(fenced.html).toContain('<!doctype html>');
    expect(fenced.summaryMarkdown).toContain('Here is your deck:');

    const encoder = new TextEncoder();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain(':streamGenerateContent');
      const sse =
        `data: ${JSON.stringify({
          candidates: [{ content: { parts: [{ text: VALID_SAMPLE_HTML }] } }],
        })}\n\n` + 'data: [DONE]\n\n';
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(sse));
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const repaired = await auditAndRepairHtmlArtifact({
      html: '<div>Incomplete broken output',
      kind: 'interactive-present',
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      useServerProxy: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(repaired.repaired).toBe(true);
    expect(repaired.audit.passed).toBe(true);
    expect(repaired.html).toContain('</html>');
  });

  it('uses compact tail-continuation stitching on truncated HTML without re-sending the entire document', async () => {
    const filler = '<p>Slide analytical content block for benchmark evaluation.</p>\n'.repeat(400);
    const truncated = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Truncated Deck</title>
  <style>
    body { margin: 0; font-family: sans-serif; }
    @media (prefers-reduced-motion: reduce) { * { transition: none; } }
    @media print { .nav { display: none; } }
  </style>
</head>
<body>
  <section class="slide"><h1>Prefix Marker Alpha</h1>
  ${filler}
  <div class="tail-overlap">Last visible block</div>`;

    expect(truncated.length).toBeGreaterThan(20_000);

    const encoder = new TextEncoder();
    let capturedPrompt = '';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toContain(':streamGenerateContent');
      capturedPrompt = String(init?.body || '');
      const continuation =
        '<div class="tail-overlap">Last visible block</div>\n</section>\n<script>document.addEventListener("keydown", function(e){ if (e.key === "ArrowRight") {} });</script>\n</body>\n</html>';
      const sse =
        `data: ${JSON.stringify({
          candidates: [{ content: { parts: [{ text: continuation }] } }],
        })}\n\n` + 'data: [DONE]\n\n';
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(sse));
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await auditAndRepairHtmlArtifact({
      html: truncated,
      kind: 'interactive-present',
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      useServerProxy: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Prompt only includes the tail snippet, NOT the 25 KB prefix
    expect(capturedPrompt).not.toContain('Prefix Marker Alpha');
    expect(capturedPrompt).toContain('Last visible block');
    expect(result.repaired).toBe(true);
    expect(result.audit.passed).toBe(true);
    expect(result.html).toContain('Prefix Marker Alpha');
    expect(result.html).toContain('</body>');
    expect(result.html).toContain('</html>');
    // Overlap was deduplicated cleanly
    expect(result.html.match(/Last visible block/g)?.length).toBe(1);
  });
});
