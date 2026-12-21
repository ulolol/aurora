import { describe, expect, it } from 'vitest';
import { ResearchReportData } from '../../../types/aurora';
import { buildSlideDeckHtml } from '../slideDeckGenerator';
import { buildInteractiveReportHtml } from '../interactiveReportGenerator';
import { buildPdfReportHtml } from '../pdfReportGenerator';

const MOCK_REPORT: ResearchReportData = {
  id: 'rep-test-1',
  query: 'Solid state batteries 2026',
  title: 'Solid-State Battery Landscape <script>alert(1)</script>',
  subtitle: 'Energy density benchmarks, cost curves & commercialization outlook',
  generatedAt: '2026-12-15T12:00:00Z',
  engineLabel: 'AuroraAI Fast Parallel Research',
  executiveSummary: 'Solid-state electrolytes exceed 450 Wh/kg in pilot cells.',
  kpis: [
    { label: 'Peak Energy Density', value: '480 Wh/kg', delta: '+38% vs Li-ion' },
    { label: 'Target Cell Cost (2030)', value: '$72/kWh', note: 'Projected at scale' },
  ],
  sections: [
    {
      id: 'sec-1',
      heading: 'Electrolyte Chemistry & Safety',
      summary: 'Sulfide and oxide separators eliminate flammable liquid carbonates.',
      bullets: ['Higher thermal stability above 200C', 'Lower interfacial impedance'],
      callout: 'Key breakthrough in dry-electrode coating reduces capex by 18%.',
    },
  ],
  charts: [
    {
      id: 'c-bar',
      title: 'Gravimetric Energy Density',
      type: 'bar',
      unit: 'Wh/kg',
      labels: ['LFP', 'NMC 811', 'Semi-Solid', 'All-Solid'],
      series: [{ name: 'Cell Density', values: [185, 285, 360, 480] }],
    },
    {
      id: 'c-hbar',
      title: 'Pilot Line Yield',
      type: 'horizontal-bar',
      unit: '%',
      labels: ['Vendor A', 'Vendor B', 'Vendor C'],
      series: [{ name: 'Yield', values: [74, 82, 68] }],
    },
    {
      id: 'c-line',
      title: 'Projected Pack Cost',
      type: 'line',
      unit: '$/kWh',
      labels: ['2025', '2027', '2030'],
      series: [
        { name: 'Solid-State', values: [180, 115, 72] },
        { name: 'Conventional NMC', values: [105, 92, 84] },
      ],
    },
    {
      id: 'c-donut',
      title: 'R&D Spend Allocation',
      type: 'donut',
      unit: '%',
      labels: ['Electrolytes', 'Anodes', 'Manufacturing'],
      series: [{ name: 'Share', values: [45, 30, 25] }],
    },
  ],
  tables: [
    {
      title: 'Architecture Comparison',
      headers: ['Architecture', 'Density (Wh/kg)', 'Readiness'],
      rows: [
        ['Sulfide SSB', '480', 'Pilot'],
        ['Oxide SSB', '410', 'Sample'],
      ],
    },
  ],
  timeline: [
    { date: '2026', title: 'Pilot Validation', detail: 'B-sample automotive testing.' },
    { date: '2028', title: 'Limited Series EV', detail: 'Flagship premium vehicles.' },
  ],
  keyTakeaways: ['Commercial scale-up hinges on stack pressure management.'],
  sources: [
    {
      title: 'Nature Energy SSB Review',
      url: 'https://nature.com/articles/ssb-review',
      domain: 'nature.com',
      snippet: 'Peer-reviewed solid-state benchmark analysis.',
    },
  ],
  rawMarkdown: '# Solid-State Battery Landscape\n\nDetailed findings.',
};

describe('Aurora Report & Slide Generators', () => {
  it('compiles self-contained 16:9 HTML slide deck with SVG charts, reset logic, and XSS escaping', () => {
    const html = buildSlideDeckHtml(MOCK_REPORT, 'aurora-cobalt');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('stage-16x9');
    expect(html).toContain('<svg class="aurora-svg-chart"');
    expect(html).toContain('resetAndAnimateCharts');
    expect(html).toContain('prefers-reduced-motion');
    expect(html).toContain('@media print');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('compiles interactive HTML report with TOC, sortable tables, charts, and citations', () => {
    const html = buildInteractiveReportHtml(MOCK_REPORT, 'obsidian-mono');
    expect(html).toContain('toc-rail');
    expect(html).toContain('data-table-filter');
    expect(html).toContain('data-sort-col');
    expect(html).toContain('https://nature.com/articles/ssb-review');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('compiles print-ready PDF report HTML with @page styling and vector charts', () => {
    const html = buildPdfReportHtml(MOCK_REPORT, 'editorial-ivory');
    expect(html).toContain('@page');
    expect(html).toContain('Aurora Deep Research Report');
    expect(html).toContain('<svg class="aurora-svg-chart"');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
