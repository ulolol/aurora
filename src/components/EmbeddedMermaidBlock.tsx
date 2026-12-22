import React, { useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  GitBranch,
  Maximize2,
} from 'lucide-react';
import { slugifyFilename } from '../lib/generators/shared';
import type { LightboxItem } from './VisualLightboxModal';

let mermaidInitialized = false;
let renderCounter = 0;

async function getInitializedMermaid() {
  const mod = await import('mermaid');
  const mermaid = mod.default;
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      imageLabels: false,
      theme: 'base',
      flowchart: {
        curve: 'basis',
      },
      sequence: {
        useMaxWidth: true,
      },
      themeVariables: {
        darkMode: true,
        background: '#0b1124',
        primaryColor: '#172952',
        primaryTextColor: '#f5f8ff',
        primaryBorderColor: '#4aa8ff',
        lineColor: '#7fb8ff',
        secondaryColor: '#1c1842',
        secondaryTextColor: '#f5f8ff',
        secondaryBorderColor: '#a855f7',
        tertiaryColor: '#0e1832',
        tertiaryTextColor: '#d9e6ff',
        textColor: '#f5f8ff',
        mainBkg: '#132044',
        nodeBorder: '#4aa8ff',
        clusterBkg: 'rgba(14, 24, 52, 0.72)',
        clusterBorder: 'rgba(145, 204, 255, 0.32)',
        edgeLabelBackground: '#0b1124',
        fontFamily: 'Plus Jakarta Sans, sans-serif',
      },
    });
    mermaidInitialized = true;
  }
  return mermaid;
}

function sanitizeMermaidSvg(rawSvg: string): string {
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus'],
  });
}

function parseSvgDimensions(svgMarkup: string): { width: number; height: number } {
  const vbMatch = /viewBox="[\d.\s-]+?([\d.]+)\s+([\d.]+)"/i.exec(svgMarkup);
  if (vbMatch) {
    const w = parseFloat(vbMatch[1]);
    const h = parseFloat(vbMatch[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { width: Math.ceil(w), height: Math.ceil(h) };
    }
  }
  const wMatch = /width="([\d.]+)(?:px)?"/i.exec(svgMarkup);
  const hMatch = /height="([\d.]+)(?:px)?"/i.exec(svgMarkup);
  const width = wMatch ? parseFloat(wMatch[1]) : 960;
  const height = hMatch ? parseFloat(hMatch[1]) : 540;
  return {
    width: Number.isFinite(width) && width > 0 ? Math.ceil(width) : 960,
    height: Number.isFinite(height) && height > 0 ? Math.ceil(height) : 540,
  };
}

export interface EmbeddedMermaidBlockProps {
  code: string;
  isComplete: boolean;
  onOpenLightbox?: (item: LightboxItem) => void;
}

const EmbeddedMermaidBlock: React.FC<EmbeddedMermaidBlockProps> = ({
  code,
  isComplete,
  onOpenLightbox,
}) => {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'diagram' | 'code'>('diagram');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isComplete || !code.trim()) {
      setSvgMarkup('');
      setError(null);
      return;
    }

    let cancelled = false;
    const renderId = `aurora-mermaid-${++renderCounter}`;

    void (async () => {
      try {
        const mermaid = await getInitializedMermaid();
        const { svg } = await mermaid.render(renderId, code);
        if (cancelled) return;
        setSvgMarkup(sanitizeMermaidSvg(svg));
        setError(null);
      } catch (err) {
        if (cancelled) return;
        // Mermaid sometimes leaves behind a stray error div in the body on parse failure
        const stray = document.getElementById(`d${renderId}`);
        stray?.remove();
        setError(
          err instanceof Error ? err.message : 'Unable to render Mermaid diagram.'
        );
        setSvgMarkup('');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, isComplete]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const diagramTitle =
    code.split('\n')[0]?.trim().split(/\s+/)[0]?.replace(/[^a-zA-Z0-9_-]/g, '') ||
    'diagram';

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugifyFilename(`aurora-${diagramTitle}`)}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPng = () => {
    if (!svgMarkup) return;
    const { width, height } = parseSvgDimensions(svgMarkup);
    const scale = 2;
    const pad = 28;
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = (width + pad * 2) * scale;
        canvas.height = (height + pad * 2) * scale;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0b1124';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, pad * scale, pad * scale, width * scale, height * scale);
          const pngUrl = canvas.toDataURL('image/png', 1);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `${slugifyFilename(`aurora-${diagramTitle}`)}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleExpand = () => {
    if (!onOpenLightbox || !svgMarkup) return;
    onOpenLightbox({
      kind: 'svg',
      title: `Mermaid ${diagramTitle.toUpperCase()} Diagram`,
      svgMarkup,
      downloadName: `${slugifyFilename(`aurora-${diagramTitle}`)}.svg`,
      mimeType: 'image/svg+xml',
    });
  };

  if (!isComplete) {
    return (
      <div className="aurora-media-card">
        <div className="aurora-media-header">
          <span className="aurora-media-badge">
            <GitBranch size={13} />
            <span>Drafting diagram...</span>
          </span>
        </div>
        <div className="aurora-media-shimmer" style={{ height: 'calc(180px * var(--ui-scale))' }}>
          <span>Composing Mermaid nodes &amp; edges...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="aurora-media-card">
      <div className="aurora-media-header">
        <span className={`aurora-media-badge ${error ? 'warning' : ''}`}>
          {error ? <AlertTriangle size={13} /> : <GitBranch size={13} />}
          <span>{error ? 'Diagram syntax issue' : `DIAGRAM • ${diagramTitle.toUpperCase()}`}</span>
        </span>

        <div className="aurora-media-actions">
          <button
            type="button"
            className={`aurora-media-btn ${viewMode === 'code' ? 'active' : ''}`}
            onClick={() => setViewMode((m) => (m === 'diagram' ? 'code' : 'diagram'))}
          >
            <Code2 size={12} />
            <span>{viewMode === 'diagram' ? 'Code' : 'Diagram'}</span>
          </button>
          <button type="button" className="aurora-media-btn" onClick={handleCopy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {svgMarkup && viewMode === 'diagram' && (
            <>
              <button
                type="button"
                className="aurora-media-btn"
                onClick={handleDownloadSvg}
                title="Download SVG"
              >
                <Download size={12} />
                <span>SVG</span>
              </button>
              <button
                type="button"
                className="aurora-media-btn"
                onClick={handleDownloadPng}
                title="Download PNG"
              >
                <Download size={12} />
                <span>PNG</span>
              </button>
              {onOpenLightbox && (
                <button
                  type="button"
                  className="aurora-media-btn"
                  onClick={handleExpand}
                  title="Expand diagram"
                  aria-label="Expand diagram"
                >
                  <Maximize2 size={12} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error ? (
        <>
          <div className="aurora-media-error">{error}</div>
          <pre className="aurora-media-source">
            <code>{code}</code>
          </pre>
        </>
      ) : viewMode === 'code' ? (
        <pre className="aurora-media-source">
          <code>{code}</code>
        </pre>
      ) : svgMarkup ? (
        <div
          className="aurora-mermaid-wrap"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        <div className="aurora-media-shimmer" style={{ height: 'calc(150px * var(--ui-scale))' }}>
          <span>Rendering diagram...</span>
        </div>
      )}
    </div>
  );
};

export default EmbeddedMermaidBlock;
