import { ReportTheme, ResearchReportData } from '../../types/aurora';
import {
  THEME_PALETTES,
  escapeHtml,
  formatShortDate,
  renderChartSvg,
  safeHttpUrl,
} from './shared';

/**
 * Generates a zero-dependency, single-file interactive 16:9 HTML Slide Deck
 * inspired by `zarazhangrui/frontend-slides` & `awesome-html-slide-skills`.
 * Includes staggered entrance animations, re-entry reset logic for charts,
 * keyboard/swipe navigation, grid overview (`G`), fullscreen (`F`), and `@media print`.
 */
export function buildSlideDeckHtml(
  data: ResearchReportData,
  theme: ReportTheme = 'aurora-cobalt'
): string {
  const palette = THEME_PALETTES[theme];
  const slides: string[] = [];

  // 1. Hero Title Slide
  slides.push(`
    <section class="slide slide-hero" data-title="Overview">
      <div class="hero-glow"></div>
      <div class="slide-inner hero-inner">
        <div class="kicker-pill" data-animate style="--stagger:0">
          <span class="orb-dot"></span>
          Aurora Deep Research Briefing
        </div>
        <h1 class="hero-title" data-animate style="--stagger:1">${escapeHtml(data.title)}</h1>
        <p class="hero-sub" data-animate style="--stagger:2">${escapeHtml(data.subtitle)}</p>
        <div class="meta-row" data-animate style="--stagger:3">
          <span class="meta-chip">${escapeHtml(formatShortDate(data.generatedAt))}</span>
          <span class="meta-chip">${escapeHtml(data.engineLabel)}</span>
          <span class="meta-chip">${data.sources.length} Verified Sources</span>
          ${data.charts.length > 0 ? `<span class="meta-chip">${data.charts.length} Interactive Charts</span>` : ''}
        </div>
      </div>
    </section>
  `);

  // 2. Executive Summary & KPI Bento Slide
  const kpiCards = (data.kpis || [])
    .slice(0, 4)
    .map(
      (k, idx) => `
      <div class="kpi-card" data-animate style="--stagger:${idx + 2}">
        <div class="kpi-value">${escapeHtml(k.value)}</div>
        <div class="kpi-label">${escapeHtml(k.label)}</div>
        ${k.delta || k.note ? `<div class="kpi-note">${escapeHtml(k.delta || k.note)}</div>` : ''}
      </div>`
    )
    .join('');

  slides.push(`
    <section class="slide" data-title="Executive Summary">
      <div class="slide-inner">
        <div class="slide-eyebrow" data-animate style="--stagger:0">Executive Summary</div>
        <h2 class="slide-heading" data-animate style="--stagger:1">Key Findings &amp; Core Metrics</h2>
        <div class="exec-layout">
          <div class="glass-panel exec-summary-box" data-animate style="--stagger:1">
            <p class="exec-text">${escapeHtml(data.executiveSummary)}</p>
            ${
              data.keyTakeaways.length > 0
                ? `<div class="takeaway-mini-list">
                    ${data.keyTakeaways
                      .slice(0, 3)
                      .map((t) => `<div class="takeaway-mini"><span>✦</span><span>${escapeHtml(t)}</span></div>`)
                      .join('')}
                  </div>`
                : ''
            }
          </div>
          ${kpiCards ? `<div class="kpi-grid">${kpiCards}</div>` : ''}
        </div>
      </div>
    </section>
  `);

  // 3. Data Visualization Slides (1-2 charts per slide)
  for (let i = 0; i < data.charts.length; i += 2) {
    const pair = data.charts.slice(i, i + 2);
    const colsClass = pair.length === 1 ? 'charts-single' : 'charts-double';
    slides.push(`
      <section class="slide" data-title="${escapeHtml(pair[0].title)}">
        <div class="slide-inner">
          <div class="slide-eyebrow" data-animate style="--stagger:0">Quantitative Analysis</div>
          <h2 class="slide-heading" data-animate style="--stagger:1">${escapeHtml(
            pair.length === 1 ? pair[0].title : `${pair[0].title} & ${pair[1].title}`
          )}</h2>
          <div class="charts-grid ${colsClass}">
            ${pair
              .map(
                (chart, cIdx) => `
              <div class="glass-panel chart-card" data-animate style="--stagger:${cIdx + 2}">
                <div class="chart-card-head">
                  <div class="chart-card-title">${escapeHtml(chart.title)}</div>
                  ${chart.subtitle ? `<div class="chart-card-sub">${escapeHtml(chart.subtitle)}</div>` : ''}
                </div>
                <div class="chart-svg-wrap">
                  ${renderChartSvg(chart, palette, { animated: true, uid: `slide-${i}-${cIdx}` })}
                </div>
                ${chart.sourceNote ? `<div class="chart-source">Source: ${escapeHtml(chart.sourceNote)}</div>` : ''}
              </div>`
              )
              .join('')}
          </div>
        </div>
      </section>
    `);
  }

  // 4. Deep-Dive Sections (2 sections per slide for crisp visual rhythm)
  for (let i = 0; i < data.sections.length; i += 2) {
    const pair = data.sections.slice(i, i + 2);
    slides.push(`
      <section class="slide" data-title="${escapeHtml(pair[0].heading)}">
        <div class="slide-inner">
          <div class="slide-eyebrow" data-animate style="--stagger:0">Deep Dive • Chapter ${i + 1}${pair[1] ? `–${i + 2}` : ''}</div>
          <h2 class="slide-heading" data-animate style="--stagger:1">${escapeHtml(pair[0].heading)}</h2>
          <div class="sections-grid ${pair.length === 1 ? 'single' : ''}">
            ${pair
              .map(
                (sec, sIdx) => `
              <div class="glass-panel section-card" data-animate style="--stagger:${sIdx + 2}">
                <div class="section-num">0${i + sIdx + 1}</div>
                <h3 class="section-title">${escapeHtml(sec.heading)}</h3>
                <p class="section-summary">${escapeHtml(sec.summary)}</p>
                <ul class="section-bullets">
                  ${(sec.bullets || [])
                    .slice(0, 4)
                    .map((b) => `<li>${escapeHtml(b)}</li>`)
                    .join('')}
                </ul>
                ${sec.callout ? `<div class="section-callout">${escapeHtml(sec.callout)}</div>` : ''}
              </div>`
              )
              .join('')}
          </div>
        </div>
      </section>
    `);
  }

  // 5. Comparative Tables
  for (const table of (data.tables || []).slice(0, 2)) {
    slides.push(`
      <section class="slide" data-title="${escapeHtml(table.title)}">
        <div class="slide-inner">
          <div class="slide-eyebrow" data-animate style="--stagger:0">Comparative Matrix</div>
          <h2 class="slide-heading" data-animate style="--stagger:1">${escapeHtml(table.title)}</h2>
          <div class="glass-panel table-panel" data-animate style="--stagger:2">
            <table class="deck-table">
              <thead>
                <tr>${table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
              </thead>
              <tbody>
                ${table.rows
                  .slice(0, 8)
                  .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `);
  }

  // 6. Timeline Slide
  if ((data.timeline || []).length > 0) {
    slides.push(`
      <section class="slide" data-title="Timeline">
        <div class="slide-inner">
          <div class="slide-eyebrow" data-animate style="--stagger:0">Chronology</div>
          <h2 class="slide-heading" data-animate style="--stagger:1">Key Milestones &amp; Trajectory</h2>
          <div class="timeline-grid">
            ${data.timeline
              .slice(0, 6)
              .map(
                (item, idx) => `
              <div class="glass-panel timeline-card" data-animate style="--stagger:${idx + 2}">
                <div class="timeline-date">${escapeHtml(item.date)}</div>
                <div class="timeline-title">${escapeHtml(item.title)}</div>
                <div class="timeline-detail">${escapeHtml(item.detail)}</div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </section>
    `);
  }

  // 7. Sources & Strategic Takeaways Slide
  slides.push(`
    <section class="slide" data-title="Sources &amp; Takeaways">
      <div class="slide-inner">
        <div class="slide-eyebrow" data-animate style="--stagger:0">Conclusion &amp; References</div>
        <h2 class="slide-heading" data-animate style="--stagger:1">Strategic Takeaways &amp; Verified Sources</h2>
        <div class="closing-grid">
          <div class="glass-panel" data-animate style="--stagger:2">
            <h3 class="section-title" style="margin-bottom:12px;">Key Takeaways</h3>
            <ul class="section-bullets">
              ${(data.keyTakeaways.length > 0 ? data.keyTakeaways : ['Research completed via AuroraAI.'])
                .slice(0, 5)
                .map((t) => `<li>${escapeHtml(t)}</li>`)
                .join('')}
            </ul>
          </div>
          <div class="glass-panel" data-animate style="--stagger:3">
            <h3 class="section-title" style="margin-bottom:12px;">Citations (${data.sources.length})</h3>
            <div class="sources-list">
              ${data.sources
                .slice(0, 10)
                .map(
                  (s, idx) => `
                <a class="source-row" href="${escapeHtml(safeHttpUrl(s.url))}" target="_blank" rel="noopener noreferrer">
                  <span class="source-idx">[${idx + 1}]</span>
                  <span class="source-title">${escapeHtml(s.title)}</span>
                  <span class="source-dom">${escapeHtml(s.domain || '')}</span>
                </a>`
                )
                .join('') || '<div class="chart-empty">Synthesized from model knowledge &amp; search.</div>'}
            </div>
          </div>
        </div>
      </div>
    </section>
  `);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(data.title)} — Aurora Slide Deck</title>
  <style>
    :root {
      --bg: ${palette.bg};
      --bg2: ${palette.bgSecondary};
      --surface: ${palette.surface};
      --surface-elev: ${palette.surfaceElevated};
      --border: ${palette.border};
      --text: ${palette.text};
      --muted: ${palette.textMuted};
      --accent: ${palette.accent};
      --accent2: ${palette.accentSecondary};
      --warm: ${palette.warm};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%; overflow: hidden;
      background: var(--bg); color: var(--text);
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .deck-viewport {
      position: relative; width: 100vw; height: 100vh;
      display: flex; align-items: center; justify-content: center;
      background: radial-gradient(120% 80% at 50% -12%, ${palette.isDark ? 'rgba(34,152,255,0.42)' : 'rgba(29,78,216,0.1)'} 0%, var(--bg) 68%);
    }
    .stage-16x9 {
      position: relative;
      width: min(100vw, calc(100vh * 16 / 9));
      height: min(100vh, calc(100vw * 9 / 16));
      overflow: hidden;
    }
    .slide {
      position: absolute; inset: 0;
      padding: 4.5% 5.5% 7%;
      display: flex; flex-direction: column;
      opacity: 0; pointer-events: none;
      transform: translateY(14px) scale(0.99);
      transition: opacity 0.45s cubic-bezier(0.22,1,0.36,1), transform 0.45s cubic-bezier(0.22,1,0.36,1);
    }
    .slide.active {
      opacity: 1; pointer-events: auto;
      transform: translateY(0) scale(1);
      z-index: 2;
    }
    .slide-inner {
      position: relative; z-index: 2;
      width: 100%; height: 100%;
      display: flex; flex-direction: column; gap: 18px;
    }
    [data-animate] {
      opacity: 0; transform: translateY(18px);
      transition: opacity 0.55s cubic-bezier(0.22,1,0.36,1), transform 0.55s cubic-bezier(0.22,1,0.36,1);
      transition-delay: calc(var(--stagger, 0) * 95ms);
    }
    .slide.active [data-animate] {
      opacity: 1; transform: translateY(0);
    }
    .hero-glow {
      position: absolute; top: -18%; left: 50%; transform: translateX(-50%);
      width: 85%; height: 65%; border-radius: 50%;
      background: radial-gradient(circle, rgba(56,189,248,0.34), rgba(143,59,255,0.16) 55%, transparent 72%);
      filter: blur(55px); pointer-events: none;
    }
    .hero-inner { justify-content: center; gap: 22px; max-width: 960px; }
    .kicker-pill {
      display: inline-flex; align-items: center; gap: 9px; width: fit-content;
      padding: 7px 15px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      font-size: 13px; font-weight: 700; color: var(--accent);
    }
    .orb-dot {
      width: 10px; height: 10px; border-radius: 50%;
      background: radial-gradient(circle at 30% 30%, #fff, var(--accent) 60%, var(--accent2));
      box-shadow: 0 0 10px var(--accent);
    }
    .hero-title {
      font-size: clamp(30px, 4.2vw, 56px);
      font-weight: 800; line-height: 1.08; letter-spacing: -0.035em;
    }
    .hero-sub {
      font-size: clamp(15px, 1.5vw, 20px); line-height: 1.5; color: var(--muted); max-width: 780px;
    }
    .meta-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
    .meta-chip {
      padding: 6px 13px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      font-size: 12.5px; color: var(--muted); font-weight: 600;
    }
    .slide-eyebrow {
      font-size: 12px; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.12em; color: var(--warm);
    }
    .slide-heading {
      font-size: clamp(22px, 2.5vw, 34px); font-weight: 700; letter-spacing: -0.025em;
      margin-top: -8px;
    }
    .glass-panel {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 20px; padding: 20px 22px;
      backdrop-filter: blur(18px);
      box-shadow: 0 16px 40px rgba(0,0,0,0.22);
    }
    .exec-layout {
      flex: 1; display: grid; grid-template-columns: 1.25fr 1fr; gap: 18px; min-height: 0;
    }
    .exec-summary-box { display: flex; flex-direction: column; justify-content: space-between; gap: 14px; }
    .exec-text { font-size: clamp(14px, 1.25vw, 17px); line-height: 1.62; color: var(--text); }
    .takeaway-mini-list { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--border); }
    .takeaway-mini { display: flex; gap: 9px; font-size: 13px; color: var(--muted); line-height: 1.45; }
    .takeaway-mini span:first-child { color: var(--warm); font-weight: 700; }
    .kpi-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 14px; }
    .kpi-card {
      background: var(--surface-elev); border: 1px solid var(--border); border-radius: 18px;
      padding: 18px; display: flex; flex-direction: column; justify-content: center; gap: 5px;
    }
    .kpi-value { font-size: clamp(22px, 2.2vw, 32px); font-weight: 800; color: var(--accent); letter-spacing: -0.03em; }
    .kpi-label { font-size: 13px; font-weight: 700; color: var(--text); }
    .kpi-note { font-size: 11.5px; color: var(--muted); }
    .charts-grid { flex: 1; display: grid; gap: 18px; min-height: 0; }
    .charts-grid.charts-single { grid-template-columns: 1fr; }
    .charts-grid.charts-double { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .chart-card { display: flex; flex-direction: column; justify-content: space-between; gap: 10px; min-height: 0; }
    .chart-card-title { font-size: 16px; font-weight: 700; }
    .chart-card-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .chart-svg-wrap { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; }
    .aurora-svg-chart { width: 100%; max-height: 100%; height: auto; }
    .aurora-svg-chart [data-tooltip] { cursor: pointer; transition: opacity 0.15s ease, filter 0.15s ease; }
    .aurora-svg-chart [data-tooltip]:hover { opacity: 0.88; filter: brightness(1.15); }
    .svg-vbar, .svg-hbar { transition: all 0.7s cubic-bezier(0.22, 1, 0.36, 1); }
    .chart-source { font-size: 11px; color: var(--muted); }
    .sections-grid { flex: 1; display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 18px; min-height: 0; }
    .sections-grid.single { grid-template-columns: 1fr; }
    .section-card { display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
    .section-num { font-size: 11px; font-weight: 800; color: var(--accent); letter-spacing: 0.1em; }
    .section-title { font-size: 17px; font-weight: 700; letter-spacing: -0.015em; }
    .section-summary { font-size: 13.5px; line-height: 1.55; color: var(--muted); }
    .section-bullets { margin-left: 18px; display: flex; flex-direction: column; gap: 7px; font-size: 13px; line-height: 1.48; }
    .section-callout {
      margin-top: auto; padding: 10px 13px; border-radius: 12px;
      background: rgba(74, 168, 255, 0.12); border-left: 3px solid var(--accent);
      font-size: 12.5px; color: var(--text);
    }
    .table-panel { flex: 1; overflow: auto; }
    .deck-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .deck-table th, .deck-table td { padding: 11px 13px; border-bottom: 1px solid var(--border); text-align: left; }
    .deck-table th { font-weight: 700; color: var(--accent); font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; }
    .timeline-grid { flex: 1; display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 14px; align-content: start; }
    .timeline-card { display: flex; flex-direction: column; gap: 6px; }
    .timeline-date { font-size: 12px; font-weight: 800; color: var(--warm); }
    .timeline-title { font-size: 15px; font-weight: 700; }
    .timeline-detail { font-size: 12.5px; color: var(--muted); line-height: 1.45; }
    .closing-grid { flex: 1; display: grid; grid-template-columns: 1fr 1.15fr; gap: 18px; min-height: 0; }
    .sources-list { display: flex; flex-direction: column; gap: 7px; max-height: 360px; overflow-y: auto; }
    .source-row {
      display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 10px;
      background: rgba(255,255,255,0.04); border: 1px solid var(--border);
      color: var(--text); text-decoration: none; font-size: 12.5px;
    }
    .source-row:hover { border-color: var(--accent); }
    .source-idx { color: var(--accent); font-weight: 700; }
    .source-title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .source-dom { color: var(--muted); font-size: 11px; }

    /* Floating Presentation HUD */
    .hud-bar {
      position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); z-index: 30;
      display: flex; align-items: center; justify-content: center; flex-wrap: wrap;
      max-width: calc(100vw - 16px); gap: 8px; padding: 7px 12px;
      border-radius: 999px; background: var(--surface-elev); border: 1px solid var(--border);
      backdrop-filter: blur(18px); box-shadow: 0 12px 34px rgba(0,0,0,0.42);
    }
    .hud-btn {
      border: 1px solid var(--border); background: transparent; color: var(--text);
      padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .hud-btn:hover { background: var(--accent); color: #fff; border-color: var(--accent); }
    .hud-count { font-size: 12px; font-weight: 700; color: var(--muted); min-width: 54px; text-align: center; }
    .progress-track {
      position: fixed; top: 0; left: 0; right: 0; height: 3px; background: rgba(255,255,255,0.08); z-index: 30;
    }
    .progress-fill {
      height: 100%; background: linear-gradient(90deg, var(--accent), var(--warm));
      transition: width 0.35s ease;
    }
    .chart-tooltip {
      position: fixed; z-index: 50; pointer-events: none; display: none;
      padding: 6px 10px; border-radius: 8px; background: #091022; color: #fff;
      border: 1px solid var(--accent); font-size: 12px; font-weight: 600;
      box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    }
    .grid-overview {
      position: fixed; inset: 0; z-index: 45; background: rgba(4, 10, 24, 0.94);
      backdrop-filter: blur(16px); padding: 36px; overflow-y: auto; display: none;
    }
    .grid-overview.open { display: block; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; margin-top: 18px; }
    .grid-card {
      padding: 16px; border-radius: 16px; background: var(--surface); border: 1px solid var(--border);
      cursor: pointer; text-align: left; color: var(--text);
    }
    .grid-card.current, .grid-card:hover { border-color: var(--accent); }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
    }
    @media print {
      html, body { overflow: visible; height: auto; }
      .hud-bar, .progress-track, .grid-overview, .chart-tooltip { display: none !important; }
      .deck-viewport { display: block; height: auto; background: none; }
      .stage-16x9 { width: 100%; height: auto; overflow: visible; }
      .slide {
        position: relative !important; opacity: 1 !important; pointer-events: auto !important;
        transform: none !important; page-break-after: always; min-height: 92vh;
      }
      [data-animate] { opacity: 1 !important; transform: none !important; }
    }
  </style>
</head>
<body>
  <div class="progress-track"><div class="progress-fill" id="progressFill"></div></div>
  <div class="deck-viewport">
    <div class="stage-16x9" id="stage">
      ${slides.join('\n')}
    </div>
  </div>
  <div class="hud-bar">
    <button class="hud-btn" id="prevBtn" title="Previous (Left Arrow)">← Prev</button>
    <span class="hud-count" id="slideCount">1 / ${slides.length}</span>
    <button class="hud-btn" id="nextBtn" title="Next (Right Arrow / Space)">Next →</button>
    <button class="hud-btn" id="gridBtn" title="Slide Overview (G)">Grid</button>
    <button class="hud-btn" id="fsBtn" title="Fullscreen (F)">Fullscreen</button>
    <button class="hud-btn" onclick="window.print()" title="Print / Save PDF">Print</button>
  </div>
  <div class="grid-overview" id="gridOverview">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <h2 style="font-size:20px;">Slide Overview</h2>
      <button class="hud-btn" id="closeGridBtn">Close (Esc)</button>
    </div>
    <div class="grid-cards" id="gridCards"></div>
  </div>
  <div class="chart-tooltip" id="chartTooltip"></div>

  <script>
    (function() {
      const slides = Array.from(document.querySelectorAll('.slide'));
      const countEl = document.getElementById('slideCount');
      const fillEl = document.getElementById('progressFill');
      const gridEl = document.getElementById('gridOverview');
      const gridCards = document.getElementById('gridCards');
      const tooltip = document.getElementById('chartTooltip');
      let current = 0;

      function resetAndAnimateCharts(slide) {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const vbars = slide.querySelectorAll('.svg-vbar');
        vbars.forEach(function(bar) {
          const ty = bar.getAttribute('data-target-y');
          const th = bar.getAttribute('data-target-height');
          const by = bar.getAttribute('data-base-y');
          if (reduced) { bar.setAttribute('y', ty); bar.setAttribute('height', th); return; }
          bar.setAttribute('y', by);
          bar.setAttribute('height', '0');
          requestAnimationFrame(function() {
            setTimeout(function() {
              bar.setAttribute('y', ty);
              bar.setAttribute('height', th);
            }, 90);
          });
        });
        const hbars = slide.querySelectorAll('.svg-hbar');
        hbars.forEach(function(bar) {
          const tw = bar.getAttribute('data-target-width');
          if (reduced) { bar.setAttribute('width', tw); return; }
          bar.setAttribute('width', '0');
          requestAnimationFrame(function() {
            setTimeout(function() { bar.setAttribute('width', tw); }, 90);
          });
        });
      }

      function goTo(idx) {
        current = Math.max(0, Math.min(slides.length - 1, idx));
        slides.forEach(function(s, i) {
          s.classList.toggle('active', i === current);
        });
        countEl.textContent = (current + 1) + ' / ' + slides.length;
        fillEl.style.width = (((current + 1) / slides.length) * 100) + '%';
        resetAndAnimateCharts(slides[current]);
        renderGrid();
      }

      function renderGrid() {
        gridCards.innerHTML = slides.map(function(s, idx) {
          const title = s.getAttribute('data-title') || ('Slide ' + (idx + 1));
          return '<button class="grid-card ' + (idx === current ? 'current' : '') + '" data-idx="' + idx + '">' +
            '<div style="font-size:11px;color:var(--accent);font-weight:700;margin-bottom:4px;">Slide ' + (idx + 1) + '</div>' +
            '<div style="font-size:14px;font-weight:600;">' + title + '</div>' +
            '</button>';
        }).join('');
        gridCards.querySelectorAll('.grid-card').forEach(function(btn) {
          btn.addEventListener('click', function() {
            goTo(Number(btn.getAttribute('data-idx')));
            gridEl.classList.remove('open');
          });
        });
      }

      document.getElementById('prevBtn').addEventListener('click', function() { goTo(current - 1); });
      document.getElementById('nextBtn').addEventListener('click', function() { goTo(current + 1); });
      document.getElementById('gridBtn').addEventListener('click', function() { gridEl.classList.toggle('open'); });
      document.getElementById('closeGridBtn').addEventListener('click', function() { gridEl.classList.remove('open'); });
      document.getElementById('fsBtn').addEventListener('click', function() {
        if (!document.fullscreenElement) { document.documentElement.requestFullscreen().catch(function(){}); }
        else { document.exitFullscreen().catch(function(){}); }
      });

      document.addEventListener('keydown', function(e) {
        if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goTo(current + 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1); }
        else if (e.key === 'Home') { goTo(0); }
        else if (e.key === 'End') { goTo(slides.length - 1); }
        else if (e.key === 'g' || e.key === 'G') { gridEl.classList.toggle('open'); }
        else if (e.key === 'f' || e.key === 'F') {
          if (!document.fullscreenElement) { document.documentElement.requestFullscreen().catch(function(){}); }
          else { document.exitFullscreen().catch(function(){}); }
        }
        else if (e.key === 'Escape') { gridEl.classList.remove('open'); }
      });

      let touchStartX = 0;
      document.addEventListener('touchstart', function(e) { touchStartX = e.changedTouches[0].screenX; }, { passive: true });
      document.addEventListener('touchend', function(e) {
        const dx = e.changedTouches[0].screenX - touchStartX;
        if (dx < -45) goTo(current + 1);
        else if (dx > 45) goTo(current - 1);
      }, { passive: true });

      document.querySelectorAll('[data-tooltip]').forEach(function(el) {
        el.addEventListener('mousemove', function(e) {
          tooltip.textContent = el.getAttribute('data-tooltip');
          tooltip.style.display = 'block';
          tooltip.style.left = (e.clientX + 12) + 'px';
          tooltip.style.top = (e.clientY - 28) + 'px';
        });
        el.addEventListener('mouseleave', function() { tooltip.style.display = 'none'; });
      });

      goTo(0);
    })();
  </script>
</body>
</html>`;
}
