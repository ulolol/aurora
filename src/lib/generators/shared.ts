import { ReportChart, ReportTheme, ResearchReportData } from '../../types/aurora';

export interface ThemePalette {
  bg: string;
  bgSecondary: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSecondary: string;
  warm: string;
  chartPalette: string[];
  isDark: boolean;
}

export const THEME_PALETTES: Record<ReportTheme, ThemePalette> = {
  'aurora-cobalt': {
    bg: '#040a18',
    bgSecondary: '#072e7a',
    surface: 'rgba(11, 17, 36, 0.84)',
    surfaceElevated: 'rgba(18, 28, 56, 0.92)',
    border: 'rgba(148, 194, 255, 0.16)',
    text: '#f5f8ff',
    textMuted: '#9db5dc',
    accent: '#4aa8ff',
    accentSecondary: '#8f3bff',
    warm: '#ff8c66',
    chartPalette: ['#4aa8ff', '#ff8c66', '#a855f7', '#34d399', '#fbbf24', '#f45b93'],
    isDark: true,
  },
  'editorial-ivory': {
    bg: '#faf8f4',
    bgSecondary: '#eef2f8',
    surface: '#ffffff',
    surfaceElevated: '#f3f5fa',
    border: 'rgba(15, 23, 42, 0.12)',
    text: '#0f172a',
    textMuted: '#475569',
    accent: '#1d4ed8',
    accentSecondary: '#7c3aed',
    warm: '#e11d48',
    chartPalette: ['#1d4ed8', '#e11d48', '#0d9488', '#7c3aed', '#d97706', '#0284c7'],
    isDark: false,
  },
  'obsidian-mono': {
    bg: '#09090b',
    bgSecondary: '#18181b',
    surface: '#121216',
    surfaceElevated: '#1b1b22',
    border: 'rgba(255, 255, 255, 0.11)',
    text: '#fafafa',
    textMuted: '#a1a1aa',
    accent: '#38bdf8',
    accentSecondary: '#a78bfa',
    warm: '#fb7185',
    chartPalette: ['#38bdf8', '#fb7185', '#a78bfa', '#4ade80', '#facc15', '#f472b6'],
    isDark: true,
  },
};

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHttpUrl(input: unknown): string {
  const raw = String(input ?? '').trim();
  if (!raw) return '#';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '#';
  } catch {
    return '#';
  }
}

export function safeJsonForScript(obj: unknown): string {
  return (JSON.stringify(obj) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatCompactNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3 && abs >= 10000) return `${(n / 1e3).toFixed(1)}K`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * Generates crisp, self-contained inline SVG charts (no external JS libs).
 * Includes data attributes for slide re-entry animations and interactive tooltips.
 */
export function renderChartSvg(
  chart: ReportChart,
  palette: ThemePalette,
  opts: { animated?: boolean; uid?: string } = {}
): string {
  const { animated = true, uid = chart.id || 'c' } = opts;
  const labels = chart.labels || [];
  const series = chart.series || [];
  if (labels.length === 0 || series.length === 0) {
    return '<div class="chart-empty">No chart data available</div>';
  }

  const colors = series.map((s, idx) => s.color || palette.chartPalette[idx % palette.chartPalette.length]);
  const unitSuffix = chart.unit ? ` ${chart.unit}` : '';

  if (chart.type === 'donut') {
    const values = series[0].values.map((v) => Math.max(0, Number(v) || 0));
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const cx = 135;
    const cy = 125;
    const r = 82;
    const circ = 2 * Math.PI * r;
    let offsetAcc = 0;

    const slices = values
      .map((val, idx) => {
        const frac = val / total;
        const dash = frac * circ;
        const col = palette.chartPalette[idx % palette.chartPalette.length];
        const pct = ((val / total) * 100).toFixed(1);
        const dashOffset = -offsetAcc;
        offsetAcc += dash;
        return `<circle class="svg-donut-seg" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="28"
          stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
          stroke-dashoffset="${dashOffset.toFixed(2)}"
          data-target-dash="${dash.toFixed(2)}"
          data-circ="${circ.toFixed(2)}"
          data-tooltip="${escapeHtml(`${labels[idx]}: ${formatCompactNum(val)}${unitSuffix} (${pct}%)`)}"
          transform="rotate(-90 ${cx} ${cy})" />`;
      })
      .join('');

    const legend = labels
      .map((lbl, idx) => {
        const val = values[idx];
        const pct = ((val / total) * 100).toFixed(1);
        const col = palette.chartPalette[idx % palette.chartPalette.length];
        return `<g transform="translate(275, ${28 + idx * 32})">
          <rect width="12" height="12" rx="3" fill="${col}" y="2"/>
          <text x="20" y="12" fill="${palette.text}" font-size="12" font-weight="600">${escapeHtml(lbl.slice(0, 24))}</text>
          <text x="20" y="26" fill="${palette.textMuted}" font-size="11">${escapeHtml(`${formatCompactNum(val)}${unitSuffix} (${pct}%)`)}</text>
        </g>`;
      })
      .join('');

    return `<svg class="aurora-svg-chart" viewBox="0 0 520 255" role="img" aria-label="${escapeHtml(chart.title)}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${palette.border}" stroke-width="28"/>
      ${slices}
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="${palette.text}" font-size="20" font-weight="700">${escapeHtml(formatCompactNum(total))}</text>
      <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="${palette.textMuted}" font-size="11">${escapeHtml(chart.unit || 'Total')}</text>
      ${legend}
    </svg>`;
  }

  if (chart.type === 'horizontal-bar') {
    const vals = series[0].values.map((v) => Number(v) || 0);
    const maxVal = Math.max(...vals, 1);
    const rowH = Math.max(30, Math.min(44, Math.floor(210 / labels.length)));
    const svgH = Math.max(200, labels.length * rowH + 40);
    const labelW = 150;
    const barMaxW = 310;

    const rows = labels
      .map((lbl, idx) => {
        const v = vals[idx];
        const w = Math.max(4, (Math.max(0, v) / maxVal) * barMaxW);
        const y = 18 + idx * rowH;
        const col = palette.chartPalette[idx % palette.chartPalette.length];
        const shortLbl = lbl.length > 21 ? `${lbl.slice(0, 19)}…` : lbl;
        return `<g>
          <text x="${labelW - 10}" y="${y + 18}" text-anchor="end" fill="${palette.textMuted}" font-size="11.5" font-weight="500">${escapeHtml(shortLbl)}</text>
          <rect x="${labelW}" y="${y + 5}" width="${barMaxW}" height="18" rx="9" fill="${palette.border}" opacity="0.4"/>
          <rect class="${animated ? 'svg-hbar' : ''}" x="${labelW}" y="${y + 5}" width="${w.toFixed(1)}" height="18" rx="9" fill="${col}"
            data-target-width="${w.toFixed(1)}"
            data-tooltip="${escapeHtml(`${lbl}: ${formatCompactNum(v)}${unitSuffix}`)}" />
          <text x="${labelW + w + 8}" y="${y + 18}" fill="${palette.text}" font-size="11.5" font-weight="700">${escapeHtml(`${formatCompactNum(v)}${unitSuffix}`)}</text>
        </g>`;
      })
      .join('');

    return `<svg class="aurora-svg-chart" viewBox="0 0 540 ${svgH}" role="img" aria-label="${escapeHtml(chart.title)}">
      ${rows}
    </svg>`;
  }

  if (chart.type === 'line') {
    const padL = 54;
    const padR = 24;
    const padT = 24;
    const padB = 46;
    const W = 540;
    const H = 260;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const allVals = series.flatMap((s) => s.values.map((v) => Number(v) || 0));
    const minVal = Math.min(0, ...allVals);
    const maxVal = Math.max(...allVals, 1);
    const span = maxVal - minVal || 1;

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const y = padT + plotH * (1 - t);
        const val = minVal + span * t;
        return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${palette.border}" stroke-dasharray="3 4"/>
          <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${palette.textMuted}" font-size="10.5">${escapeHtml(formatCompactNum(val))}</text>`;
      })
      .join('');

    const xLabels = labels
      .map((lbl, idx) => {
        const x = labels.length === 1 ? padL + plotW / 2 : padL + (idx / (labels.length - 1)) * plotW;
        const shortLbl = lbl.length > 12 ? `${lbl.slice(0, 10)}…` : lbl;
        return `<text x="${x.toFixed(1)}" y="${H - 16}" text-anchor="middle" fill="${palette.textMuted}" font-size="10.5">${escapeHtml(shortLbl)}</text>`;
      })
      .join('');

    const paths = series
      .map((s, sIdx) => {
        const col = colors[sIdx];
        const pts = labels.map((_, idx) => {
          const val = Number(s.values[idx]) || 0;
          const x = labels.length === 1 ? padL + plotW / 2 : padL + (idx / (labels.length - 1)) * plotW;
          const y = padT + plotH * (1 - (val - minVal) / span);
          return { x, y, val, label: labels[idx] };
        });

        const pathD = pts
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ');
        const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

        const dots = pts
          .map(
            (p) =>
              `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${col}" stroke="${palette.bg}" stroke-width="2"
                data-tooltip="${escapeHtml(`${s.name} • ${p.label}: ${formatCompactNum(p.val)}${unitSuffix}`)}" />`
          )
          .join('');

        return `<defs>
            <linearGradient id="area-${escapeHtml(uid)}-${sIdx}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${col}" stop-opacity="0.32"/>
              <stop offset="100%" stop-color="${col}" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          ${sIdx === 0 ? `<path d="${areaD}" fill="url(#area-${escapeHtml(uid)}-${sIdx})"/>` : ''}
          <path class="svg-line-path" d="${pathD}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
          ${dots}`;
      })
      .join('');

    const legend =
      series.length > 1
        ? series
            .map(
              (s, idx) =>
                `<g transform="translate(${padL + idx * 130}, 8)">
                  <circle cx="5" cy="5" r="4.5" fill="${colors[idx]}"/>
                  <text x="14" y="9" fill="${palette.textMuted}" font-size="11">${escapeHtml(s.name.slice(0, 18))}</text>
                </g>`
            )
            .join('')
        : '';

    return `<svg class="aurora-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(chart.title)}">
      ${legend}
      ${gridLines}
      ${xLabels}
      ${paths}
    </svg>`;
  }

  // Vertical bar / grouped-bar
  const padL = 54;
  const padR = 20;
  const padT = series.length > 1 ? 30 : 20;
  const padB = 48;
  const W = 540;
  const H = 260;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const allVals = series.flatMap((s) => s.values.map((v) => Math.max(0, Number(v) || 0)));
  const maxVal = Math.max(...allVals, 1);

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const y = padT + plotH * (1 - t);
      const val = maxVal * t;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${palette.border}" stroke-dasharray="3 4"/>
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${palette.textMuted}" font-size="10.5">${escapeHtml(formatCompactNum(val))}</text>`;
    })
    .join('');

  const groupW = plotW / labels.length;
  const innerPad = Math.min(18, groupW * 0.22);
  const usableGroupW = Math.max(12, groupW - innerPad);
  const singleBarW = Math.max(8, Math.min(44, usableGroupW / series.length - 3));

  const bars = labels
    .map((lbl, lIdx) => {
      const groupCenter = padL + groupW * (lIdx + 0.5);
      const totalBarsW = series.length * singleBarW + (series.length - 1) * 4;
      const startX = groupCenter - totalBarsW / 2;
      const shortLbl = lbl.length > 13 ? `${lbl.slice(0, 11)}…` : lbl;

      const groupBars = series
        .map((s, sIdx) => {
          const v = Math.max(0, Number(s.values[lIdx]) || 0);
          const barH = Math.max(3, (v / maxVal) * plotH);
          const x = startX + sIdx * (singleBarW + 4);
          const y = padT + plotH - barH;
          const col = series.length === 1 ? palette.chartPalette[lIdx % palette.chartPalette.length] : colors[sIdx];
          return `<rect class="${animated ? 'svg-vbar' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${singleBarW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="${col}"
            data-target-y="${y.toFixed(1)}"
            data-target-height="${barH.toFixed(1)}"
            data-base-y="${(padT + plotH).toFixed(1)}"
            data-tooltip="${escapeHtml(`${s.name ? `${s.name} • ` : ''}${lbl}: ${formatCompactNum(v)}${unitSuffix}`)}" />`;
        })
        .join('');

      return `${groupBars}
        <text x="${groupCenter.toFixed(1)}" y="${H - 18}" text-anchor="middle" fill="${palette.textMuted}" font-size="10.5">${escapeHtml(shortLbl)}</text>`;
    })
    .join('');

  const legend =
    series.length > 1
      ? series
          .map(
            (s, idx) =>
              `<g transform="translate(${padL + idx * 125}, 6)">
                <rect width="10" height="10" rx="3" fill="${colors[idx]}" y="1"/>
                <text x="15" y="10" fill="${palette.textMuted}" font-size="11">${escapeHtml(s.name.slice(0, 16))}</text>
              </g>`
          )
          .join('')
      : '';

  return `<svg class="aurora-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(chart.title)}">
    ${legend}
    ${gridLines}
    ${bars}
  </svg>`;
}

export function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'aurora-research'
  );
}

export function downloadTextFile(filename: string, content: string, mime = 'text/html;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openHtmlInNewTab(html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function buildReportMetaDescription(data: ResearchReportData): string {
  return `${data.title} — Generated ${formatShortDate(data.generatedAt)} via ${data.engineLabel}`;
}
