import { describe, expect, it } from 'vitest';
import { safeHttpUrl, safeJsonForScript } from '../generators/shared';
import { isAllowedImageMimeType } from '../mediaStore';
import { buildSlideDeckHtml } from '../generators/slideDeckGenerator';
import { buildInteractiveReportHtml } from '../generators/interactiveReportGenerator';
import { buildPdfReportHtml } from '../generators/pdfReportGenerator';
import { ResearchReportData } from '../../types/aurora';

function makeSampleReport(maliciousUrl: string): ResearchReportData {
  return {
    id: 'rep-sec-1',
    query: 'Security test',
    title: 'Security Report',
    subtitle: 'Verification',
    generatedAt: '2026-12-19T00:00:00.000Z',
    engineLabel: 'Aurora Test',
    executiveSummary: 'Summary content.',
    kpis: [{ label: 'Score', value: '100%' }],
    sections: [
      {
        id: 'sec-1',
        heading: 'Section One',
        summary: 'Summary',
        bullets: ['Item 1'],
      },
    ],
    charts: [],
    tables: [],
    timeline: [],
    keyTakeaways: ['Takeaway 1'],
    sources: [
      {
        title: 'Malicious Link',
        url: maliciousUrl,
        domain: 'example.com',
      },
      {
        title: 'Safe Link',
        url: 'https://example.com/report?a=1',
        domain: 'example.com',
      },
    ],
    rawMarkdown: 'Summary content.',
  };
}

describe('Frontend and artifact security helpers', () => {
  it('allows only http and https URLs in safeHttpUrl', () => {
    expect(safeHttpUrl('https://example.com/path?x=1')).toBe('https://example.com/path?x=1');
    expect(safeHttpUrl('  http://example.com/test  ')).toBe('http://example.com/test');

    expect(safeHttpUrl('javascript:alert(1)')).toBe('#');
    expect(safeHttpUrl('  JaVaScRiPt:alert(document.cookie)')).toBe('#');
    expect(safeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
    expect(safeHttpUrl('vbscript:msgbox(1)')).toBe('#');
    expect(safeHttpUrl('not a url')).toBe('#');
    expect(safeHttpUrl('')).toBe('#');
    expect(safeHttpUrl(null)).toBe('#');
  });

  it('escapes HTML and line separator characters in safeJsonForScript', () => {
    const encoded = safeJsonForScript({
      html: '</script><script>alert(1)</script>',
      sep: 'a\u2028b\u2029c',
    });
    expect(encoded).not.toContain('<');
    expect(encoded).not.toContain('</script');
    expect(encoded).toContain('\\u003c');
    expect(encoded).toContain('\\u2028');
    expect(encoded).toContain('\\u2029');
    expect(safeJsonForScript(undefined)).toBe('null');
  });

  it('sanitizes javascript: citation URLs in all report generators', () => {
    const report = makeSampleReport('javascript:alert(document.domain)');

    const slidesHtml = buildSlideDeckHtml(report, 'aurora-cobalt');
    const reportHtml = buildInteractiveReportHtml(report, 'aurora-cobalt');
    const pdfHtml = buildPdfReportHtml(report, 'editorial-ivory');

    for (const html of [slidesHtml, reportHtml, pdfHtml]) {
      expect(html.toLowerCase()).not.toContain('href="javascript:');
      expect(html).toContain('href="#"');
      expect(html).toContain('href="https://example.com/report?a=1"');
    }
  });

  it('rejects active SVG/HTML MIME types in image allowlist', () => {
    expect(isAllowedImageMimeType('image/png')).toBe(true);
    expect(isAllowedImageMimeType('image/svg+xml')).toBe(false);
    expect(isAllowedImageMimeType('text/html')).toBe(false);
  });
});
