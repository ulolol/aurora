import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  type ChartOptions,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  RadialLinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line, Pie, Radar, Scatter } from 'react-chartjs-2';
import {
  BarChart3,
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  AlertTriangle,
} from 'lucide-react';
import { InlineChartSpec, ReportTheme } from '../types/aurora';
import { THEME_PALETTES, slugifyFilename } from '../lib/generators/shared';
import type { LightboxItem } from './VisualLightboxModal';

ChartJS.register(
  CategoryScale,
  LinearScale,
  RadialLinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Filler,
  Tooltip,
  Legend
);

const AURORA_CHART_PALETTE = [
  '#4aa8ff',
  '#ff8c66',
  '#a855f7',
  '#34d399',
  '#fbbf24',
  '#f45b93',
  '#38bdf8',
  '#818cf8',
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const int = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(int)) return `rgba(74, 168, 255, ${alpha})`;
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface EmbeddedChartBlockProps {
  spec?: InlineChartSpec;
  rawJson: string;
  parseError?: string;
  isComplete: boolean;
  theme?: ReportTheme;
  onOpenLightbox?: (item: LightboxItem) => void;
}

function readTextScale(): number {
  if (typeof window === 'undefined') return 0.8;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--text-scale');
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0.8;
}

const EmbeddedChartBlock: React.FC<EmbeddedChartBlockProps> = ({
  spec,
  rawJson,
  parseError,
  isComplete,
  theme = 'aurora-cobalt',
  onOpenLightbox,
}) => {
  const [viewMode, setViewMode] = useState<'chart' | 'json'>('chart');
  const [copied, setCopied] = useState(false);
  const [textScale, setTextScale] = useState<number>(() => readTextScale());
  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  const paletteConfig = THEME_PALETTES[theme] || THEME_PALETTES['aurora-cobalt'];
  const isLight = !paletteConfig.isDark;
  const chartPalette = isLight ? paletteConfig.chartPalette : AURORA_CHART_PALETTE;
  const exportBg =
    theme === 'editorial-ivory'
      ? '#ffffff'
      : theme === 'obsidian-mono'
        ? '#121216'
        : '#0b1124';
  const labelColor = isLight ? 'rgba(15, 23, 42, 0.85)' : 'rgba(226, 236, 255, 0.86)';
  const tickColor = isLight ? 'rgba(71, 85, 105, 0.88)' : 'rgba(176, 196, 230, 0.78)';
  const gridColor = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 184, 255, 0.09)';
  const axisBorderColor = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 184, 255, 0.14)';

  useEffect(() => {
    const syncScale = () => setTextScale(readTextScale());
    syncScale();
    window.addEventListener('resize', syncScale);
    return () => window.removeEventListener('resize', syncScale);
  }, []);

  const exportChartPngDataUrl = (): string | null => {
    const canvas = chartWrapRef.current?.querySelector('canvas');
    if (!canvas) return null;
    try {
      const out = document.createElement('canvas');
      out.width = canvas.width;
      out.height = canvas.height;
      const ctx = out.getContext('2d');
      if (!ctx) return canvas.toDataURL('image/png', 1);
      ctx.fillStyle = exportBg;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(canvas, 0, 0);
      return out.toDataURL('image/png', 1);
    } catch {
      return null;
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(rawJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadPng = () => {
    const dataUrl = exportChartPngDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${slugifyFilename(spec?.title || 'aurora-chart')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExpand = () => {
    if (!onOpenLightbox) return;
    const dataUrl = exportChartPngDataUrl();
    if (!dataUrl) return;
    onOpenLightbox({
      kind: 'image',
      title: spec?.title || 'Interactive Chart',
      subtitle: spec?.subtitle || spec?.sourceNote,
      src: dataUrl,
      downloadName: `${slugifyFilename(spec?.title || 'aurora-chart')}.png`,
      mimeType: 'image/png',
    });
  };

  const unitSuffix = spec?.unit ? ` ${spec.unit}` : '';

  const baseTooltip = useMemo(
    () => ({
      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(6, 12, 28, 0.94)',
      borderColor: isLight ? 'rgba(29, 78, 216, 0.25)' : 'rgba(94, 194, 255, 0.35)',
      borderWidth: 1,
      titleColor: isLight ? '#0f172a' : '#f5f8ff',
      bodyColor: isLight ? '#334155' : '#d9e6ff',
      padding: 10,
      cornerRadius: 10,
      displayColors: true,
    }),
    [isLight]
  );

  const chartData = useMemo(() => {
    if (!spec) return null;

    if (spec.type === 'scatter') {
      const series = spec.points || [];
      return {
        datasets: series.map((s, idx) => {
          const color = s.color || chartPalette[idx % chartPalette.length];
          return {
            label: s.name,
            data: s.data.map((pt) => ({ x: pt.x, y: pt.y, ptLabel: pt.label })),
            backgroundColor: hexToRgba(color, 0.78),
            borderColor: color,
            borderWidth: 1.5,
            pointRadius: 5.5,
            pointHoverRadius: 7.5,
          };
        }),
      };
    }

    const labels = spec.labels || [];
    const series = spec.series || [];

    if (spec.type === 'donut' || spec.type === 'pie') {
      const primary = series[0];
      const bgColors = labels.map(
        (_, idx) => chartPalette[idx % chartPalette.length]
      );
      return {
        labels,
        datasets: [
          {
            label: primary?.name || spec.title,
            data: primary?.values || [],
            backgroundColor: bgColors.map((c) => hexToRgba(c, 0.85)),
            borderColor: exportBg,
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      };
    }

    if (spec.type === 'bar' || spec.type === 'horizontal-bar' || spec.type === 'grouped-bar') {
      return {
        labels,
        datasets: series.map((s, idx) => {
          const usePerBarColors = series.length === 1 && spec.type !== 'grouped-bar';
          const baseColor =
            s.color || chartPalette[idx % chartPalette.length];
          return {
            label: s.name,
            data: s.values,
            backgroundColor: usePerBarColors
              ? labels.map((_, lIdx) =>
                  hexToRgba(
                    chartPalette[lIdx % chartPalette.length],
                    0.82
                  )
                )
              : hexToRgba(baseColor, 0.82),
            borderColor: usePerBarColors
              ? labels.map(
                  (_, lIdx) => chartPalette[lIdx % chartPalette.length]
                )
              : baseColor,
            borderWidth: 1,
            borderRadius: 6,
            borderSkipped: false as const,
          };
        }),
      };
    }

    return {
      labels,
      datasets: series.map((s, idx) => {
        const color = s.color || chartPalette[idx % chartPalette.length];
        const isArea = spec.type === 'area';
        const isRadar = spec.type === 'radar';
        return {
          label: s.name,
          data: s.values,
          borderColor: color,
          backgroundColor:
            isArea || isRadar ? hexToRgba(color, isRadar ? 0.22 : 0.2) : color,
          fill: isArea || isRadar,
          tension: 0.34,
          borderWidth: 2.4,
          pointBackgroundColor: color,
          pointBorderColor: exportBg,
          pointBorderWidth: 1.5,
          pointRadius: 3.5,
          pointHoverRadius: 6,
        };
      }),
    };
  }, [spec, chartPalette, exportBg]);

  if (!isComplete) {
    return (
      <div className="aurora-media-card">
        <div className="aurora-media-header">
          <span className="aurora-media-badge">
            <BarChart3 size={13} />
            <span>Building interactive chart...</span>
          </span>
        </div>
        <div className="aurora-media-shimmer" style={{ height: 'calc(220px * var(--ui-scale))' }}>
          <span>Preparing dataset &amp; axes...</span>
        </div>
      </div>
    );
  }

  if (parseError || !spec || !chartData) {
    return (
      <div className="aurora-media-card">
        <div className="aurora-media-header">
          <span className="aurora-media-badge warning">
            <AlertTriangle size={13} />
            <span>Chart could not be rendered</span>
          </span>
          <div className="aurora-media-actions">
            <button type="button" className="aurora-media-btn" onClick={handleCopyJson}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>
        </div>
        <div className="aurora-media-error">{parseError || 'Invalid chart specification.'}</div>
        <pre className="aurora-media-source">
          <code>{rawJson}</code>
        </pre>
      </div>
    );
  }

  const isHorizontal = spec.type === 'horizontal-bar';
  const showLegend =
    spec.type === 'donut' ||
    spec.type === 'pie' ||
    spec.type === 'radar' ||
    spec.type === 'scatter' ||
    (spec.series?.length ?? 0) > 1;

  const cartesianOptions = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: isHorizontal ? ('y' as const) : ('x' as const),
    interaction: {
      mode: 'index' as const,
      intersect: false,
    },
    plugins: {
      legend: {
        display: showLegend,
        position: 'top' as const,
        labels: {
          color: labelColor,
          font: { family: "'Plus Jakarta Sans', sans-serif", size: 11.5 * textScale },
          usePointStyle: true,
          pointStyleWidth: 10,
          boxHeight: 8,
        },
      },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          label: (ctx: { dataset: { label?: string }; parsed: { x: number | null; y: number | null }; raw: unknown }) => {
            const val = isHorizontal ? ctx.parsed.x : ctx.parsed.y;
            if (spec.type === 'scatter') {
              const rawPt = ctx.raw as { x?: number; y?: number; ptLabel?: string };
              const prefix = rawPt.ptLabel ? `${rawPt.ptLabel}: ` : `${ctx.dataset.label || ''}: `;
              return `${prefix}(${rawPt.x}, ${rawPt.y}${unitSuffix})`;
            }
            return `${ctx.dataset.label || 'Value'}: ${val ?? 0}${unitSuffix}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: { color: gridColor },
        ticks: {
          color: tickColor,
          font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 * textScale },
        },
        border: { color: axisBorderColor },
      },
      y: {
        grid: { color: gridColor },
        ticks: {
          color: tickColor,
          font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 * textScale },
        },
        border: { color: axisBorderColor },
      },
    },
  };

  const circularOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'right' as const,
        labels: {
          color: labelColor,
          font: { family: "'Plus Jakarta Sans', sans-serif", size: 11.5 * textScale },
          usePointStyle: true,
          padding: 12,
        },
      },
      tooltip: {
        ...baseTooltip,
        callbacks: {
          label: (ctx: { label?: string; parsed: number; dataset: { data: number[] } }) => {
            const total = ctx.dataset.data.reduce((a, b) => a + (Number(b) || 0), 0) || 1;
            const pct = ((ctx.parsed / total) * 100).toFixed(1);
            return `${ctx.label || ''}: ${ctx.parsed}${unitSuffix} (${pct}%)`;
          },
        },
      },
    },
    ...(spec.type === 'donut' ? { cutout: '58%' } : {}),
  };

  const radarOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: showLegend,
        position: 'top' as const,
        labels: {
          color: labelColor,
          font: { family: "'Plus Jakarta Sans', sans-serif", size: 11.5 * textScale },
          usePointStyle: true,
        },
      },
      tooltip: baseTooltip,
    },
    scales: {
      r: {
        angleLines: { color: axisBorderColor },
        grid: { color: axisBorderColor },
        pointLabels: {
          color: labelColor,
          font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 * textScale },
        },
        ticks: {
          backdropColor: 'transparent',
          color: tickColor,
          font: { size: 10 * textScale },
        },
      },
    },
  };

  const renderChart = () => {
    switch (spec.type) {
      case 'bar':
      case 'horizontal-bar':
      case 'grouped-bar':
        return (
          <Bar
            data={chartData as never}
            options={cartesianOptions as unknown as ChartOptions<'bar'>}
          />
        );
      case 'line':
      case 'area':
        return (
          <Line
            data={chartData as never}
            options={cartesianOptions as unknown as ChartOptions<'line'>}
          />
        );
      case 'donut':
        return (
          <Doughnut
            data={chartData as never}
            options={circularOptions as unknown as ChartOptions<'doughnut'>}
          />
        );
      case 'pie':
        return (
          <Pie
            data={chartData as never}
            options={circularOptions as unknown as ChartOptions<'pie'>}
          />
        );
      case 'radar':
        return (
          <Radar
            data={chartData as never}
            options={radarOptions as unknown as ChartOptions<'radar'>}
          />
        );
      case 'scatter':
        return (
          <Scatter
            data={chartData as never}
            options={cartesianOptions as unknown as ChartOptions<'scatter'>}
          />
        );
      default:
        return (
          <Bar
            data={chartData as never}
            options={cartesianOptions as unknown as ChartOptions<'bar'>}
          />
        );
    }
  };

  return (
    <div className="aurora-media-card">
      <div className="aurora-media-header">
        <div className="aurora-media-title-group">
          <div className="aurora-media-badge">
            <BarChart3 size={13} />
            <span>{spec.type.replace('-', ' ').toUpperCase()}</span>
          </div>
          <div className="aurora-media-title">{spec.title}</div>
          {spec.subtitle && <div className="aurora-media-sub">{spec.subtitle}</div>}
        </div>
        <div className="aurora-media-actions">
          <button
            type="button"
            className={`aurora-media-btn ${viewMode === 'json' ? 'active' : ''}`}
            onClick={() => setViewMode((m) => (m === 'chart' ? 'json' : 'chart'))}
          >
            <Code2 size={12} />
            <span>{viewMode === 'chart' ? 'JSON' : 'Chart'}</span>
          </button>
          <button type="button" className="aurora-media-btn" onClick={handleCopyJson}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {viewMode === 'chart' && (
            <>
              <button
                type="button"
                className="aurora-media-btn"
                onClick={handleDownloadPng}
                title="Download chart as PNG"
              >
                <Download size={12} />
                <span>PNG</span>
              </button>
              {onOpenLightbox && (
                <button
                  type="button"
                  className="aurora-media-btn"
                  onClick={handleExpand}
                  title="Expand chart"
                  aria-label="Expand chart"
                >
                  <Maximize2 size={12} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {viewMode === 'chart' ? (
        <div
          ref={chartWrapRef}
          className="aurora-chart-canvas-wrap"
          style={{
            height:
              spec.type === 'donut' || spec.type === 'pie'
                ? 'calc(280px * var(--ui-scale))'
                : 'calc(300px * var(--ui-scale))',
          }}
        >
          {renderChart()}
        </div>
      ) : (
        <pre className="aurora-media-source">
          <code>{rawJson}</code>
        </pre>
      )}

      {spec.sourceNote && (
        <div className="aurora-media-footer">Source: {spec.sourceNote}</div>
      )}
    </div>
  );
};

export default EmbeddedChartBlock;
