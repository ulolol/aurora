import { ReportTheme, ResearchReportData } from '../../types/aurora';
import {
  THEME_PALETTES,
  escapeHtml,
  formatShortDate,
  renderChartSvg,
  safeHttpUrl,
  slugifyFilename,
} from './shared';

/**
 * Generates a print-optimized editorial HTML document designed for crisp
 * PDF export (both via `html2pdf.js` direct download and browser Print-to-PDF).
 */
export function buildPdfReportHtml(
  data: ResearchReportData,
  _theme: ReportTheme = 'editorial-ivory'
): string {
  // Always use the high-contrast print palette for crisp PDF legibility on paper
  const printPalette = THEME_PALETTES['editorial-ivory'];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(data.title)} — PDF Report</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 16mm 18mm 16mm;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #ffffff;
      color: #0f172a;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 11pt;
      line-height: 1.58;
    }
    .pdf-doc {
      max-width: 790px;
      margin: 0 auto;
      padding: 28px 24px 48px;
    }
    .cover-header {
      border-bottom: 3px solid #1d4ed8;
      padding-bottom: 18px;
      margin-bottom: 22px;
    }
    .brand-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #1d4ed8;
      margin-bottom: 10px;
    }
    h1 {
      font-size: 23pt;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.15;
      color: #0b132b;
      margin-bottom: 8px;
    }
    .subtitle {
      font-size: 11.5pt;
      color: #475569;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin: 18px 0 22px;
      break-inside: avoid;
    }
    .kpi-box {
      padding: 12px 14px;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      background: #f8fafc;
    }
    .kpi-val {
      font-size: 16pt;
      font-weight: 800;
      color: #1d4ed8;
    }
    .kpi-lbl {
      font-size: 9pt;
      font-weight: 700;
      color: #0f172a;
    }
    .kpi-note {
      font-size: 8.5pt;
      color: #64748b;
    }
    .summary-box {
      padding: 15px 18px;
      border-radius: 10px;
      background: #eff6ff;
      border-left: 4px solid #1d4ed8;
      margin-bottom: 22px;
      break-inside: avoid;
    }
    h2 {
      font-size: 14.5pt;
      font-weight: 700;
      color: #0f172a;
      margin: 22px 0 10px;
      padding-bottom: 5px;
      border-bottom: 1px solid #e2e8f0;
      break-after: avoid;
    }
    .chart-block {
      margin: 16px 0 22px;
      padding: 14px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      background: #ffffff;
      break-inside: avoid;
    }
    .chart-title {
      font-size: 11.5pt;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .chart-sub {
      font-size: 9pt;
      color: #64748b;
      margin-bottom: 8px;
    }
    .aurora-svg-chart {
      width: 100%;
      max-height: 250px;
      height: auto;
    }
    .section-block {
      margin-bottom: 18px;
      break-inside: avoid;
    }
    ul {
      margin: 8px 0 10px 20px;
    }
    li {
      margin-bottom: 4px;
    }
    .callout {
      margin-top: 8px;
      padding: 9px 12px;
      background: #fff1f2;
      border-left: 3px solid #e11d48;
      font-size: 9.8pt;
      border-radius: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0 20px;
      font-size: 9.5pt;
      break-inside: avoid;
    }
    th, td {
      padding: 7px 9px;
      border: 1px solid #cbd5e1;
      text-align: left;
    }
    th {
      background: #f1f5f9;
      font-weight: 700;
      color: #1e3a8a;
    }
    .sources-list {
      font-size: 9pt;
      color: #334155;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .sources-list a {
      color: #1d4ed8;
      text-decoration: none;
      word-break: break-all;
    }
    .print-toolbar {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 16px;
    }
    .print-btn {
      padding: 7px 14px;
      border-radius: 8px;
      border: 1px solid #1d4ed8;
      background: #1d4ed8;
      color: #fff;
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
    }
    @media print {
      .print-toolbar { display: none !important; }
      .pdf-doc { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="pdf-doc">
    <div class="print-toolbar">
      <button class="print-btn" onclick="window.print()">Print / Save Vector PDF</button>
    </div>

    <header class="cover-header">
      <div class="brand-bar">
        <span>Aurora Deep Research Report</span>
        <span>${escapeHtml(formatShortDate(data.generatedAt))} • ${escapeHtml(data.engineLabel)}</span>
      </div>
      <h1>${escapeHtml(data.title)}</h1>
      <p class="subtitle">${escapeHtml(data.subtitle)}</p>
    </header>

    ${
      data.kpis.length > 0
        ? `<section class="kpi-grid">
            ${data.kpis
              .slice(0, 6)
              .map(
                (k) => `<div class="kpi-box">
                  <div class="kpi-val">${escapeHtml(k.value)}</div>
                  <div class="kpi-lbl">${escapeHtml(k.label)}</div>
                  ${k.delta || k.note ? `<div class="kpi-note">${escapeHtml(k.delta || k.note)}</div>` : ''}
                </div>`
              )
              .join('')}
          </section>`
        : ''
    }

    <section class="summary-box">
      <strong style="display:block;margin-bottom:4px;color:#1e3a8a;">Executive Summary</strong>
      <p>${escapeHtml(data.executiveSummary)}</p>
    </section>

    ${
      data.charts.length > 0
        ? `<h2>Data Visualizations</h2>
           ${data.charts
             .map(
               (c, idx) => `<div class="chart-block">
                 <div class="chart-title">${escapeHtml(c.title)}</div>
                 ${c.subtitle ? `<div class="chart-sub">${escapeHtml(c.subtitle)}</div>` : ''}
                 ${renderChartSvg(c, printPalette, { animated: false, uid: `pdf-${idx}` })}
               </div>`
             )
             .join('')}`
        : ''
    }

    ${data.sections
      .map(
        (sec, idx) => `<section class="section-block">
          <h2>${idx + 1}. ${escapeHtml(sec.heading)}</h2>
          <p>${escapeHtml(sec.summary)}</p>
          ${sec.bullets.length > 0 ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
          ${sec.callout ? `<div class="callout">${escapeHtml(sec.callout)}</div>` : ''}
        </section>`
      )
      .join('')}

    ${(data.tables || [])
      .map(
        (t) => `<section class="section-block">
          <h2>${escapeHtml(t.title)}</h2>
          <table>
            <thead><tr>${t.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
            <tbody>${t.rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </section>`
      )
      .join('')}

    ${
      data.timeline.length > 0
        ? `<section class="section-block">
            <h2>Timeline &amp; Milestones</h2>
            <ul>
              ${data.timeline
                .map((item) => `<li><strong>${escapeHtml(item.date)} — ${escapeHtml(item.title)}:</strong> ${escapeHtml(item.detail)}</li>`)
                .join('')}
            </ul>
          </section>`
        : ''
    }

    <section class="section-block">
      <h2>References &amp; Citations (${data.sources.length})</h2>
      <div class="sources-list">
        ${data.sources
          .map(
            (s, idx) => `<div><strong>[${idx + 1}]</strong> ${escapeHtml(s.title)} — <a href="${escapeHtml(safeHttpUrl(s.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.url)}</a></div>`
          )
          .join('') || '<div>Synthesized from grounded search results.</div>'}
      </div>
    </section>
  </div>
</body>
</html>`;
}

/**
 * Triggers a direct `.pdf` file download via `html2pdf.js`.
 */
export async function downloadPdfReport(
  data: ResearchReportData,
  theme: ReportTheme = 'editorial-ivory'
): Promise<void> {
  const html = buildPdfReportHtml(data, theme);
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(html, 'text/html');
  const styleText = Array.from(parsedDoc.querySelectorAll('style'))
    .map((s) => s.textContent || '')
    .join('\n');
  const docBody = parsedDoc.querySelector('.pdf-doc');
  const toolbar = docBody?.querySelector('.print-toolbar');
  toolbar?.remove();

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-99999px';
  container.style.top = '0';
  container.style.width = '790px';
  container.style.background = '#ffffff';
  const styleEl = document.createElement('style');
  styleEl.textContent = styleText;
  container.appendChild(styleEl);
  if (docBody) {
    container.appendChild(docBody);
  }
  document.body.appendChild(container);

  try {
    const mod = await import('html2pdf.js');
    const html2pdf = mod.default || (mod as unknown as () => unknown);
    const filename = `${slugifyFilename(data.title)}.pdf`;

    await (html2pdf as () => {
      set: (o: unknown) => {
        from: (el: HTMLElement) => { save: () => Promise<void> };
      };
    })()
      .set({
        margin: [10, 10, 10, 10],
        filename,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
      })
      .from(container)
      .save();
  } finally {
    document.body.removeChild(container);
  }
}

export function openPrintPdfWindow(data: ResearchReportData, theme: ReportTheme = 'editorial-ivory'): void {
  const html = buildPdfReportHtml(data, theme);
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 350);
}
