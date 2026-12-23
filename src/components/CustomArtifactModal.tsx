import React, { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Code2,
  Compass,
  Download,
  ExternalLink,
  Eye,
  Monitor,
  Presentation,
  Printer,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { CustomHtmlArtifact } from '../types/aurora';
import {
  downloadTextFile,
  openHtmlInNewTab,
  slugifyFilename,
} from '../lib/generators/shared';
import { highlightCode } from '../lib/markdown';

type ViewMode = 'preview' | 'source';
type ViewportPreset = 'desktop' | 'tablet' | 'mobile';

interface CustomArtifactModalProps {
  artifact: CustomHtmlArtifact | null;
  onClose: () => void;
}

export function openCustomArtifactPrintWindow(html: string): void {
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

export const CustomArtifactModal: React.FC<CustomArtifactModalProps> = ({
  artifact,
  onClose,
}) => {
  const [view, setView] = useState<ViewMode>('preview');
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');

  useEffect(() => {
    setView('preview');
    setViewport('desktop');
  }, [artifact?.id]);

  useEffect(() => {
    if (!artifact) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [artifact, onClose]);

  const highlightedSource = useMemo(() => {
    if (!artifact || view !== 'source') return '';
    const res = highlightCode(artifact.html, 'html');
    if (typeof window !== 'undefined' && DOMPurify.isSupported) {
      return DOMPurify.sanitize(res.html, {
        ALLOWED_TAGS: ['span'],
        ALLOWED_ATTR: ['class'],
      });
    }
    return res.html;
  }, [artifact, view]);

  if (!artifact) return null;

  const isPresentation = artifact.kind === 'interactive-present';
  const suffix = isPresentation ? 'presentation' : 'custom-research';

  const handleDownload = () => {
    downloadTextFile(
      `${slugifyFilename(artifact.title)}-${suffix}.html`,
      artifact.html
    );
  };

  return (
    <div
      className="modal-overlay studio-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={artifact.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="studio-modal">
        <div className="studio-toolbar">
          <div className="studio-toolbar-left">
            <span
              className={`custom-artifact-badge ${isPresentation ? 'is-present' : 'is-research'}`}
            >
              {isPresentation ? <Presentation size={12} /> : <Compass size={12} />}
              <span>{isPresentation ? 'InteractivePresent' : 'CustomResearch'}</span>
            </span>

            <div className="custom-artifact-toolbar-meta">
              <span className="custom-artifact-toolbar-title">{artifact.title}</span>
              <span className="custom-artifact-toolbar-sub">
                {artifact.formatLabel} • {artifact.themeName}
              </span>
            </div>

            <div className="mode-pills" role="tablist" aria-label="View mode">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'preview'}
                className={`mode-pill ${view === 'preview' ? 'active' : ''}`}
                onClick={() => setView('preview')}
              >
                <Eye size={12} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'source'}
                className={`mode-pill ${view === 'source' ? 'active' : ''}`}
                onClick={() => setView('source')}
              >
                <Code2 size={12} />
                <span>Source</span>
              </button>
            </div>

            {view === 'preview' && (
              <div className="code-preview-widths" role="group" aria-label="Viewport width">
                <button
                  type="button"
                  className={`aurora-media-btn ${viewport === 'desktop' ? 'active' : ''}`}
                  onClick={() => setViewport('desktop')}
                  title="Desktop width"
                  aria-label="Desktop width"
                >
                  <Monitor size={13} />
                </button>
                <button
                  type="button"
                  className={`aurora-media-btn ${viewport === 'tablet' ? 'active' : ''}`}
                  onClick={() => setViewport('tablet')}
                  title="Tablet width"
                  aria-label="Tablet width"
                >
                  <Tablet size={13} />
                </button>
                <button
                  type="button"
                  className={`aurora-media-btn ${viewport === 'mobile' ? 'active' : ''}`}
                  onClick={() => setViewport('mobile')}
                  title="Mobile width"
                  aria-label="Mobile width"
                >
                  <Smartphone size={13} />
                </button>
              </div>
            )}
          </div>

          <div className="studio-toolbar-right">
            <button type="button" className="btn-primary" onClick={handleDownload}>
              <Download size={14} />
              <span>Download .html</span>
            </button>

            <button
              type="button"
              className="btn-ghost"
              onClick={() => openCustomArtifactPrintWindow(artifact.html)}
              title="Open print dialog for PDF export"
            >
              <Printer size={14} />
              <span>Print PDF</span>
            </button>

            <button
              type="button"
              className="btn-ghost"
              onClick={() => openHtmlInNewTab(artifact.html)}
              title="Open standalone HTML in new tab"
            >
              <ExternalLink size={14} />
              <span>New Tab</span>
            </button>

            <button
              type="button"
              className="glass-icon-btn glass-icon-btn--md"
              onClick={onClose}
              aria-label="Close viewer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className={`code-preview-stage ${view === 'source' ? 'is-source' : ''} custom-artifact-stage`}>
          {view === 'preview' ? (
            <div className={`custom-artifact-viewport viewport-${viewport}`}>
              <iframe
                className="studio-iframe"
                sandbox="allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox"
                srcDoc={artifact.html}
                title={`${artifact.title} — ${artifact.formatLabel}`}
              />
            </div>
          ) : (
            <pre className="code-preview-source">
              <code
                className="hljs language-html"
                dangerouslySetInnerHTML={{ __html: highlightedSource }}
              />
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
