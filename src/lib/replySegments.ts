import {
  ChartSeries,
  ImageAspectRatio,
  InlineChartSpec,
  InlineChartType,
  InlineImageSpec,
  ScatterPoint,
  ScatterSeries,
} from '../types/aurora';
import { VALID_IMAGE_ASPECT_RATIOS } from './storage';

const MAX_CHART_LABELS = 50;
const MAX_CHART_SERIES = 12;
const MAX_SCATTER_POINTS = 500;

export type ReplySegment =
  | { type: 'markdown'; id: string; content: string }
  | { type: 'mermaid'; id: string; code: string; isComplete: boolean }
  | {
      type: 'chart';
      id: string;
      rawJson: string;
      spec?: InlineChartSpec;
      parseError?: string;
      isComplete: boolean;
    }
  | {
      type: 'image';
      id: string;
      imageKey: string;
      rawJson: string;
      spec?: InlineImageSpec;
      parseError?: string;
      isComplete: boolean;
    };

export interface ImageDirective {
  imageKey: string;
  spec: InlineImageSpec;
}

const VALID_CHART_TYPES = new Set<InlineChartType>([
  'bar',
  'horizontal-bar',
  'grouped-bar',
  'line',
  'area',
  'donut',
  'pie',
  'radar',
  'scatter',
]);

function normalizeChartType(raw: unknown): InlineChartType {
  const key = String(raw || 'bar').trim().toLowerCase();
  if (key === 'doughnut') return 'donut';
  if (key === 'horizontalbar' || key === 'horizontal_bar' || key === 'hbar') {
    return 'horizontal-bar';
  }
  if (key === 'groupedbar' || key === 'grouped_bar') {
    return 'grouped-bar';
  }
  if (VALID_CHART_TYPES.has(key as InlineChartType)) {
    return key as InlineChartType;
  }
  return 'bar';
}

function stripJsonCommentsAndTrailingCommas(raw: string): string {
  return raw.trim().replace(/,\s*([}\]])/g, '$1');
}

function parseChartSpec(rawJson: string): {
  spec?: InlineChartSpec;
  parseError?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonCommentsAndTrailingCommas(rawJson));
  } catch (err) {
    return {
      parseError: err instanceof Error ? err.message : 'Invalid chart JSON',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { parseError: 'Chart specification must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const type = normalizeChartType(obj.type);
  const title = String(obj.title || 'Data Chart').trim().slice(0, 120);
  const subtitle =
    typeof obj.subtitle === 'string' && obj.subtitle.trim()
      ? obj.subtitle.trim().slice(0, 200)
      : undefined;
  const unit =
    typeof obj.unit === 'string' && obj.unit.trim()
      ? obj.unit.trim().slice(0, 32)
      : undefined;
  const sourceNote =
    typeof obj.sourceNote === 'string' && obj.sourceNote.trim()
      ? obj.sourceNote.trim().slice(0, 240)
      : undefined;

  if (type === 'scatter') {
    const rawSeries = Array.isArray(obj.points)
      ? obj.points
      : Array.isArray(obj.series)
        ? obj.series
        : [];
    const points: ScatterSeries[] = [];
    for (const s of rawSeries.slice(0, MAX_CHART_SERIES)) {
      if (!s || typeof s !== 'object') continue;
      const sObj = s as Record<string, unknown>;
      const rawData = Array.isArray(sObj.data)
        ? sObj.data
        : Array.isArray(sObj.points)
          ? sObj.points
          : [];
      const data: ScatterPoint[] = [];
      for (const pt of rawData.slice(0, MAX_SCATTER_POINTS)) {
        if (!pt || typeof pt !== 'object') continue;
        const pObj = pt as Record<string, unknown>;
        const x = Number(pObj.x);
        const y = Number(pObj.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        data.push({
          x,
          y,
          ...(typeof pObj.label === 'string' && pObj.label.trim()
            ? { label: pObj.label.trim().slice(0, 60) }
            : {}),
        });
      }
      if (data.length > 0) {
        points.push({
          name: String(sObj.name || `Series ${points.length + 1}`).trim().slice(0, 60),
          ...(typeof sObj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(sObj.color.trim())
            ? { color: sObj.color.trim() }
            : {}),
          data,
        });
      }
    }
    if (points.length === 0) {
      return { parseError: 'Scatter chart requires non-empty numeric "points" data.' };
    }
    return { spec: { type, title, subtitle, unit, points, sourceNote } };
  }

  const labels = Array.isArray(obj.labels)
    ? obj.labels.slice(0, MAX_CHART_LABELS).map((l) => String(l ?? '').trim().slice(0, 60))
    : [];

  if (labels.length === 0) {
    return { parseError: 'Chart requires a non-empty "labels" array.' };
  }

  const rawSeries = Array.isArray(obj.series) ? obj.series : [];
  const series: ChartSeries[] = [];
  for (const s of rawSeries.slice(0, MAX_CHART_SERIES)) {
    if (!s || typeof s !== 'object') continue;
    const sObj = s as Record<string, unknown>;
    if (!Array.isArray(sObj.values)) continue;
    const values = labels.map((_, idx) => {
      const num = Number(sObj.values instanceof Array ? sObj.values[idx] : NaN);
      return Number.isFinite(num) ? num : 0;
    });
    const hasValidValue = sObj.values
      .slice(0, labels.length)
      .some((v) => typeof v === 'number' ? Number.isFinite(v) : Number.isFinite(Number(v)));
    if (!hasValidValue) continue;
    series.push({
      name: String(sObj.name || `Series ${series.length + 1}`).trim().slice(0, 60),
      values,
      ...(typeof sObj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(sObj.color.trim())
        ? { color: sObj.color.trim() }
        : {}),
    });
  }

  if (series.length === 0) {
    return { parseError: 'Chart requires at least one numeric "series" entry.' };
  }

  return { spec: { type, title, subtitle, unit, labels, series, sourceNote } };
}

function parseImageSpec(rawJson: string): {
  spec?: InlineImageSpec;
  parseError?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonCommentsAndTrailingCommas(rawJson));
  } catch (err) {
    return {
      parseError: err instanceof Error ? err.message : 'Invalid image directive JSON',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { parseError: 'Image directive must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const prompt = String(obj.prompt || '').trim();
  if (!prompt) {
    return { parseError: 'Image directive requires a non-empty "prompt".' };
  }

  const rawRatio = String(obj.aspectRatio || 'auto').trim();
  const aspectRatio: ImageAspectRatio = VALID_IMAGE_ASPECT_RATIOS.includes(
    rawRatio as ImageAspectRatio
  )
    ? (rawRatio as ImageAspectRatio)
    : 'auto';

  const caption =
    typeof obj.caption === 'string' && obj.caption.trim()
      ? obj.caption.trim().slice(0, 240)
      : undefined;

  const useAttachedImage = Boolean(obj.useAttachedImage);

  return {
    spec: {
      prompt: prompt.slice(0, 2000),
      aspectRatio,
      caption,
      useAttachedImage,
    },
  };
}

function classifyVisualLang(lang: string): 'mermaid' | 'chart' | 'image' | null {
  const normalized = lang.trim().toLowerCase();
  if (normalized === 'mermaid') return 'mermaid';
  if (normalized === 'aurora-chart' || normalized === 'chart') return 'chart';
  if (normalized === 'aurora-image') return 'image';
  return null;
}

const OPEN_FENCE_RE = /^([`~]{3,})\s*([a-zA-Z0-9_-]+)?\s*$/;

/**
 * Splits a Markdown assistant reply into ordered segments of plain Markdown,
 * Mermaid diagrams, interactive Aurora Chart specs, and Aurora Image directives.
 * Regular code fences (ts, python, json, etc.) stay untouched inside Markdown segments.
 */
export function parseReplySegments(
  markdown: string,
  messageId = 'msg'
): ReplySegment[] {
  if (!markdown) return [];

  const lines = markdown.split(/\r?\n/);
  const segments: ReplySegment[] = [];
  let mdBuffer: string[] = [];
  let segmentIndex = 0;
  let imageIndex = 0;

  let activeVisual: {
    kind: 'mermaid' | 'chart' | 'image';
    fenceChar: string;
    fenceLen: number;
    lines: string[];
  } | null = null;

  let activeRegularFence: {
    fenceChar: string;
    fenceLen: number;
  } | null = null;

  const flushMarkdown = () => {
    if (mdBuffer.length === 0) return;
    const content = mdBuffer.join('\n');
    mdBuffer = [];
    if (content.trim().length > 0) {
      segments.push({
        type: 'markdown',
        id: `${messageId}-seg-${segmentIndex++}`,
        content,
      });
    }
  };

  const emitVisual = (
    visual: NonNullable<typeof activeVisual>,
    isComplete: boolean
  ) => {
    const body = visual.lines.join('\n');
    const id = `${messageId}-seg-${segmentIndex++}`;

    if (visual.kind === 'mermaid') {
      segments.push({
        type: 'mermaid',
        id,
        code: body.trim(),
        isComplete,
      });
      return;
    }

    if (visual.kind === 'chart') {
      if (!isComplete) {
        segments.push({
          type: 'chart',
          id,
          rawJson: body,
          isComplete: false,
        });
        return;
      }
      const { spec, parseError } = parseChartSpec(body);
      segments.push({
        type: 'chart',
        id,
        rawJson: body,
        spec,
        parseError,
        isComplete: true,
      });
      return;
    }

    const imageKey = `${messageId}-img-${imageIndex++}`;
    if (!isComplete) {
      segments.push({
        type: 'image',
        id,
        imageKey,
        rawJson: body,
        isComplete: false,
      });
      return;
    }
    const { spec, parseError } = parseImageSpec(body);
    segments.push({
      type: 'image',
      id,
      imageKey,
      rawJson: body,
      spec,
      parseError,
      isComplete: true,
    });
  };

  const isClosingFence = (trimmed: string, fenceChar: string, fenceLen: number) => {
    if (!trimmed) return false;
    let count = 0;
    while (count < trimmed.length && trimmed[count] === fenceChar) count++;
    return count >= fenceLen && trimmed.slice(count).trim() === '';
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (activeVisual) {
      if (isClosingFence(trimmed, activeVisual.fenceChar, activeVisual.fenceLen)) {
        emitVisual(activeVisual, true);
        activeVisual = null;
      } else {
        activeVisual.lines.push(line);
      }
      continue;
    }

    if (activeRegularFence) {
      mdBuffer.push(line);
      if (
        isClosingFence(
          trimmed,
          activeRegularFence.fenceChar,
          activeRegularFence.fenceLen
        )
      ) {
        activeRegularFence = null;
      }
      continue;
    }

    const openMatch = OPEN_FENCE_RE.exec(trimmed);
    if (openMatch) {
      const fence = openMatch[1];
      const lang = openMatch[2] || '';
      const visualKind = classifyVisualLang(lang);
      if (visualKind) {
        flushMarkdown();
        activeVisual = {
          kind: visualKind,
          fenceChar: fence[0],
          fenceLen: fence.length,
          lines: [],
        };
        continue;
      }
      activeRegularFence = {
        fenceChar: fence[0],
        fenceLen: fence.length,
      };
      mdBuffer.push(line);
      continue;
    }

    mdBuffer.push(line);
  }

  if (activeVisual) {
    emitVisual(activeVisual, false);
  } else {
    flushMarkdown();
  }

  return segments;
}

export function extractImageDirectives(
  markdown: string,
  messageId: string
): ImageDirective[] {
  const segments = parseReplySegments(markdown, messageId);
  const directives: ImageDirective[] = [];
  for (const seg of segments) {
    if (seg.type === 'image' && seg.isComplete && seg.spec) {
      directives.push({
        imageKey: seg.imageKey,
        spec: seg.spec,
      });
    }
  }
  return directives;
}
