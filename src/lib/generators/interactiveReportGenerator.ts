import { ReportTheme, ResearchReportData } from '../../types/aurora';
import {
  THEME_PALETTES,
  escapeHtml,
  formatShortDate,
  renderChartSvg,
  safeHttpUrl,
} from './shared';

/**
 * Generates a self-contained Interactive HTML Scrollable Intelligence Dashboard
 * with sticky TOC scroll-spy, interactive SVG chart tooltips, searchable/sortable
 * tables, collapsible detailed findings, and light/dark theme toggle.
 */
export function buildInteractiveReportHtml(
  data: ResearchReportData,
  theme: ReportTheme = 'aurora-cobalt'
): string {
  const palette = THEME_PALETTES[theme];
  const wordCount = data.rawMarkdown.split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(1, Math.round(wordCount / 220));

  const tocItems: Array<{ id: string; label: string }> = [
    { id: 'sec-summary', label: 'Executive Summary' },
    ...(data.charts.length > 0 ? [{ id: 'sec-charts', label: 'Charts & Analytics' }] : []),
    ...data.sections.map((s) => ({ id: s.id, label: s.heading })),
    ...(data.tables.length > 0 ? [{ id: 'sec-tables', label: 'Data Tables' }] : []),
    ...(data.timeline.length > 0 ? [{ id: 'sec-timeline', label: 'Timeline' }] : []),
    { id: 'sec-sources', label: `Sources (${data.sources.length})` },
  ];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(data.title)} — Aurora Interactive Report</title>
  <style>
    :root {
      --bg: ${palette.bg};
      --surface: ${palette.surface};
      --surface-elev: ${palette.surfaceElevated};
      --border: ${palette.border};
      --text: ${palette.text};
      --muted: ${palette.textMuted};
      --accent: ${palette.accent};
      --warm: ${palette.warm};
    }
    body.light-override {
      --bg: #faf8f4;
      --surface: #ffffff;
      --surface-elev: #f1f5f9;
      --border: rgba(15, 23, 42, 0.12);
      --text: #0f172a;
      --muted: #475569;
      --accent: #1d4ed8;
      --warm: #e11d48;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; }
    body {
      background: var(--bg); color: var(--text);
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      line-height: 1.65;
    }
    .layout {
      max-width: 1260px; margin: 0 auto; padding: 28px 24px 80px;
      display: grid; grid-template-columns: 245px minmax(0, 1fr); gap: 28px;
    }
    .toc-rail {
      position: sticky; top: 24px; align-self: start;
      padding: 18px; border-radius: 20px;
      background: var(--surface); border: 1px solid var(--border);
    }
    .toc-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--muted); font-weight: 700; margin-bottom: 10px; }
    .toc-link {
      display: block; padding: 7px 10px; border-radius: 10px; font-size: 13px;
      color: var(--muted); text-decoration: none; margin-bottom: 2px;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .toc-link:hover, .toc-link.active { background: rgba(74, 168, 255, 0.14); color: var(--text); font-weight: 600; }
    .toc-actions { display: flex; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border); }
    .tool-btn {
      flex: 1; padding: 7px 10px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--surface-elev); color: var(--text); font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .tool-btn:hover { border-color: var(--accent); }
    .main-col { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
    .hero-banner {
      padding: 30px; border-radius: 24px;
      background: linear-gradient(145deg, rgba(20, 62, 145, 0.36), var(--surface));
      border: 1px solid var(--border);
    }
    .badge-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
    .pill {
      padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 600;
      background: var(--surface-elev); border: 1px solid var(--border); color: var(--muted);
    }
    .pill.accent { color: var(--accent); }
    h1 { font-size: clamp(26px, 3vw, 40px); font-weight: 800; letter-spacing: -0.03em; line-height: 1.15; margin-bottom: 10px; }
    .subtitle { font-size: 16px; color: var(--muted); }
    .kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; }
    .kpi-box {
      padding: 18px; border-radius: 18px; background: var(--surface); border: 1px solid var(--border);
    }
    .kpi-val { font-size: 24px; font-weight: 800; color: var(--accent); letter-spacing: -0.02em; }
    .kpi-lbl { font-size: 13px; font-weight: 600; margin-top: 3px; }
    .kpi-note { font-size: 11.5px; color: var(--muted); }
    .card {
      padding: 24px; border-radius: 22px; background: var(--surface); border: 1px solid var(--border);
    }
    h2 { font-size: 21px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 12px; }
    .charts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 18px; }
    .chart-box { padding: 18px; border-radius: 18px; background: var(--surface-elev); border: 1px solid var(--border); }
    .aurora-svg-chart { width: 100%; height: auto; }
    .aurora-svg-chart [data-tooltip] { cursor: pointer; }
    .section-head { display: flex; align-items: center; justify-content: space-between; cursor: pointer; }
    .section-bullets { margin: 12px 0 0 20px; display: flex; flex-direction: column; gap: 7px; }
    .callout {
      margin-top: 14px; padding: 12px 15px; border-radius: 12px;
      background: rgba(74, 168, 255, 0.11); border-left: 3px solid var(--accent); font-size: 14px;
    }
    .table-tools { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 12px; flex-wrap: wrap; }
    .search-box {
      padding: 7px 12px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--surface-elev); color: var(--text); font-size: 13px; min-width: 220px;
    }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: left; }
    th { cursor: pointer; color: var(--accent); font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; user-select: none; }
    .timeline-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
    .timeline-item { padding: 16px; border-radius: 16px; background: var(--surface-elev); border: 1px solid var(--border); }
    .timeline-date { font-size: 12px; font-weight: 800; color: var(--warm); margin-bottom: 4px; }
    .source-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; }
    .source-card {
      display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 14px;
      background: var(--surface-elev); border: 1px solid var(--border); color: var(--text); text-decoration: none;
    }
    .source-card:hover { border-color: var(--accent); }
    .chart-tooltip {
      position: fixed; z-index: 50; pointer-events: none; display: none;
      padding: 6px 10px; border-radius: 8px; background: #091022; color: #fff;
      border: 1px solid var(--accent); font-size: 12px; font-weight: 600;
    }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
      .toc-rail { position: static; }
      .charts-grid { grid-template-columns: 1fr; }
    }
    @media print {
      .toc-rail, .tool-btn, .search-box, .chart-tooltip { display: none !important; }
      .layout { display: block; padding: 0; }
      body { background: #fff; color: #0f172a; }
    }
  </style>
</head>
<body>
  <div class="layout">
    <aside class="toc-rail">
      <div class="toc-title">Contents</div>
      ${tocItems.map((item) => `<a class="toc-link" href="#${escapeHtml(item.id)}">${escapeHtml(item.label)}</a>`).join('')}
      <div class="toc-actions">
        <button class="tool-btn" id="themeBtn">Theme</button>
        <button class="tool-btn" onclick="window.print()">Print</button>
      </div>
    </aside>

    <main class="main-col">
      <header class="hero-banner">
        <div class="badge-row">
          <span class="pill accent">Aurora Deep Research</span>
          <span class="pill">${escapeHtml(formatShortDate(data.generatedAt))}</span>
          <span class="pill">${readMins} min read</span>
          <span class="pill">${escapeHtml(data.engineLabel)}</span>
        </div>
        <h1>${escapeHtml(data.title)}</h1>
        <p class="subtitle">${escapeHtml(data.subtitle)}</p>
      </header>

      ${
        data.kpis.length > 0
          ? `<section class="kpi-strip">
              ${data.kpis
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

      <section class="card" id="sec-summary">
        <h2>Executive Summary</h2>
        <p>${escapeHtml(data.executiveSummary)}</p>
        ${
          data.keyTakeaways.length > 0
            ? `<div class="callout"><strong>Key Takeaways:</strong><ul class="section-bullets">${data.keyTakeaways
                .map((t) => `<li>${escapeHtml(t)}</li>`)
                .join('')}</ul></div>`
            : ''
        }
      </section>

      ${
        data.charts.length > 0
          ? `<section class="card" id="sec-charts">
              <h2>Interactive Charts &amp; Analytics</h2>
              <div class="charts-grid">
                ${data.charts
                  .map(
                    (c, idx) => `<div class="chart-box">
                      <div style="font-weight:700;font-size:15px;">${escapeHtml(c.title)}</div>
                      ${c.subtitle ? `<div style="font-size:12px;color:var(--muted);margin-bottom:8px;">${escapeHtml(c.subtitle)}</div>` : ''}
                      ${renderChartSvg(c, palette, { animated: false, uid: `rep-${idx}` })}
                      ${c.sourceNote ? `<div style="font-size:11px;color:var(--muted);margin-top:6px;">Source: ${escapeHtml(c.sourceNote)}</div>` : ''}
                    </div>`
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      ${data.sections
        .map(
          (sec) => `<section class="card" id="${escapeHtml(sec.id)}">
            <div class="section-head" onclick="this.nextElementSibling.style.display = this.nextElementSibling.style.display === 'none' ? 'block' : 'none'">
              <h2 style="margin:0;">${escapeHtml(sec.heading)}</h2>
              <span style="font-size:12px;color:var(--muted);">Toggle</span>
            </div>
            <div style="margin-top:12px;">
              <p>${escapeHtml(sec.summary)}</p>
              ${
                sec.bullets.length > 0
                  ? `<ul class="section-bullets">${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
                  : ''
              }
              ${sec.callout ? `<div class="callout">${escapeHtml(sec.callout)}</div>` : ''}
            </div>
          </section>`
        )
        .join('')}

      ${
        data.tables.length > 0
          ? `<section class="card" id="sec-tables">
              <h2>Comparative Data Tables</h2>
              ${data.tables
                .map(
                  (t, tIdx) => `<div style="margin-top:${tIdx > 0 ? '24px' : '8px'};">
                    <div class="table-tools">
                      <strong>${escapeHtml(t.title)}</strong>
                      <input class="search-box" type="search" placeholder="Filter rows..." data-table-filter="tbl-${tIdx}" />
                    </div>
                    <div class="table-wrap">
                      <table id="tbl-${tIdx}">
                        <thead><tr>${t.headers.map((h, cIdx) => `<th data-sort-col="${cIdx}">${escapeHtml(h)} ↕</th>`).join('')}</tr></thead>
                        <tbody>${t.rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
                      </table>
                    </div>
                  </div>`
                )
                .join('')}
            </section>`
          : ''
      }

      ${
        data.timeline.length > 0
          ? `<section class="card" id="sec-timeline">
              <h2>Key Milestones &amp; Timeline</h2>
              <div class="timeline-list">
                ${data.timeline
                  .map(
                    (item) => `<div class="timeline-item">
                      <div class="timeline-date">${escapeHtml(item.date)}</div>
                      <div style="font-weight:700;margin-bottom:4px;">${escapeHtml(item.title)}</div>
                      <div style="font-size:13px;color:var(--muted);">${escapeHtml(item.detail)}</div>
                    </div>`
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      <section class="card" id="sec-sources">
        <h2>Verified Sources (${data.sources.length})</h2>
        <div class="source-grid">
          ${data.sources
            .map(
              (s, idx) => `<a class="source-card" href="${escapeHtml(safeHttpUrl(s.url))}" target="_blank" rel="noopener noreferrer">
                <div style="font-size:11.5px;color:var(--accent);font-weight:700;">[${idx + 1}] ${escapeHtml(s.domain || '')}</div>
                <div style="font-size:13.5px;font-weight:600;">${escapeHtml(s.title)}</div>
                ${s.snippet ? `<div style="font-size:12px;color:var(--muted);">${escapeHtml(s.snippet.slice(0, 120))}</div>` : ''}
              </a>`
            )
            .join('') || '<p style="color:var(--muted);">No external links listed.</p>'}
        </div>
      </section>
    </main>
  </div>
  <div class="chart-tooltip" id="chartTooltip"></div>

  <script>
    (function() {
      const tooltip = document.getElementById('chartTooltip');
      document.querySelectorAll('[data-tooltip]').forEach(function(el) {
        el.addEventListener('mousemove', function(e) {
          tooltip.textContent = el.getAttribute('data-tooltip');
          tooltip.style.display = 'block';
          tooltip.style.left = (e.clientX + 12) + 'px';
          tooltip.style.top = (e.clientY - 28) + 'px';
        });
        el.addEventListener('mouseleave', function() { tooltip.style.display = 'none'; });
      });

      document.getElementById('themeBtn').addEventListener('click', function() {
        document.body.classList.toggle('light-override');
      });

      document.querySelectorAll('[data-table-filter]').forEach(function(input) {
        input.addEventListener('input', function() {
          const tbl = document.getElementById(input.getAttribute('data-table-filter'));
          const q = input.value.toLowerCase();
          tbl.querySelectorAll('tbody tr').forEach(function(tr) {
            tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
          });
        });
      });

      document.querySelectorAll('th[data-sort-col]').forEach(function(th) {
        let asc = true;
        th.addEventListener('click', function() {
          const col = Number(th.getAttribute('data-sort-col'));
          const tbody = th.closest('table').querySelector('tbody');
          const rows = Array.from(tbody.querySelectorAll('tr'));
          rows.sort(function(a, b) {
            const ta = a.children[col]?.textContent?.trim() || '';
            const tb = b.children[col]?.textContent?.trim() || '';
            const na = parseFloat(ta.replace(/[^0-9.-]/g, ''));
            const nb = parseFloat(tb.replace(/[^0-9.-]/g, ''));
            if (!isNaN(na) && !isNaN(nb)) return asc ? na - nb : nb - na;
            return asc ? ta.localeCompare(tb) : tb.localeCompare(ta);
          });
          asc = !asc;
          rows.forEach(function(r) { tbody.appendChild(r); });
        });
      });

      const links = Array.from(document.querySelectorAll('.toc-link'));
      const observer = new IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          if (entry.isIntersecting) {
            links.forEach(function(l) {
              l.classList.toggle('active', l.getAttribute('href') === '#' + entry.target.id);
            });
          }
        });
      }, { rootMargin: '-20% 0px -65% 0px' });
      document.querySelectorAll('main section[id]').forEach(function(sec) { observer.observe(sec); });
    })();
  </script>
</body>
</html>`;
}
