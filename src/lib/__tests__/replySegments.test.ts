import { describe, expect, it } from 'vitest';
import { extractImageDirectives, parseReplySegments } from '../replySegments';

describe('parseReplySegments', () => {
  it('interleaves markdown, mermaid, chart, and aurora-image segments while keeping normal code fences in markdown', () => {
    const md = [
      'Intro text.',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '```mermaid',
      'flowchart LR',
      '  A["Start"] --> B["End"]',
      '```',
      '',
      '```aurora-chart',
      '{"type":"groupedBar","title":"EV Sales","labels":["2024","2025"],"series":[{"name":"China","values":[10,14]}]}',
      '```',
      '',
      '```aurora-image',
      '{"prompt":"Solar eclipse corona","aspectRatio":"16:9","caption":"Eclipse"}',
      '```',
      '',
      'Outro text.',
    ].join('\n');

    const segments = parseReplySegments(md, 'msg-1');
    expect(segments.map((s) => s.type)).toEqual([
      'markdown',
      'mermaid',
      'chart',
      'image',
      'markdown',
    ]);

    expect(segments[0].type === 'markdown' && segments[0].content).toContain('```ts');
    expect(segments[1].type === 'mermaid' && segments[1].isComplete).toBe(true);
    expect(segments[2].type === 'chart' && segments[2].spec?.type).toBe('grouped-bar');
    expect(segments[3].type === 'image' && segments[3].imageKey).toBe('msg-1-img-0');
    expect(segments[3].type === 'image' && segments[3].spec?.aspectRatio).toBe('16:9');
  });

  it('marks unclosed visual fences as incomplete during streaming', () => {
    const md = 'Heading\n```aurora-chart\n{"type":"bar","title":"Half';
    const segments = parseReplySegments(md, 'stream-1');
    expect(segments).toHaveLength(2);
    expect(segments[1].type).toBe('chart');
    if (segments[1].type === 'chart') {
      expect(segments[1].isComplete).toBe(false);
      expect(segments[1].parseError).toBeUndefined();
    }

    const imgMd = '```aurora-image\n{"prompt":"WIP';
    const imgSegments = parseReplySegments(imgMd, 'stream-2');
    expect(imgSegments[0].type).toBe('image');
    if (imgSegments[0].type === 'image') {
      expect(imgSegments[0].isComplete).toBe(false);
    }
  });

  it('handles malformed chart JSON, alias coercion, scatter points, and safe bounds', () => {
    const bad = parseReplySegments('```chart\n{not json}\n```', 'm1');
    expect(bad[0].type === 'chart' && Boolean(bad[0].parseError)).toBe(true);

    const donutAlias = parseReplySegments(
      '```chart\n{"type":"doughnut","title":"Mix","labels":["A","B"],"series":[{"name":"Share","values":[60,40]}]}\n```',
      'm2'
    );
    expect(donutAlias[0].type === 'chart' && donutAlias[0].spec?.type).toBe('donut');

    const scatter = parseReplySegments(
      '```aurora-chart\n{"type":"scatter","title":"Pts","points":[{"name":"G1","data":[{"x":1,"y":2,"label":"P1"},{"x":"bad","y":3}]}]}\n```',
      'm3'
    );
    expect(scatter[0].type === 'chart' && scatter[0].spec?.points?.[0].data).toEqual([
      { x: 1, y: 2, label: 'P1' },
    ]);

    const hugeLabels = Array.from({ length: 80 }, (_, i) => `L${i}`);
    const hugeVals = Array.from({ length: 80 }, (_, i) => i);
    const bounded = parseReplySegments(
      `\`\`\`aurora-chart\n${JSON.stringify({
        type: 'bar',
        title: 'Big',
        labels: hugeLabels,
        series: [{ name: 'S1', values: hugeVals }],
      })}\n\`\`\``,
      'm4'
    );
    expect(bounded[0].type === 'chart' && bounded[0].spec?.labels?.length).toBe(50);
  });

  it('extractImageDirectives returns only complete valid directives', () => {
    const md = [
      '```aurora-image',
      '{"prompt":"First","aspectRatio":"1:1","useAttachedImage":true}',
      '```',
      '```aurora-image',
      '{"prompt":""}',
      '```',
      '```aurora-image',
      '{"prompt":"Second","caption":"Caption 2"}',
      '```',
    ].join('\n');

    const directives = extractImageDirectives(md, 'msg-9');
    expect(directives).toHaveLength(2);
    expect(directives[0]).toEqual({
      imageKey: 'msg-9-img-0',
      spec: {
        prompt: 'First',
        aspectRatio: '1:1',
        caption: undefined,
        useAttachedImage: true,
      },
    });
    expect(directives[1].imageKey).toBe('msg-9-img-2');
    expect(directives[1].spec.caption).toBe('Caption 2');
  });
});
