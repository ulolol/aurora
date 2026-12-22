import React, { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Monitor,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { downloadTextFile, slugifyFilename } from '../lib/generators/shared';
import {
  buildCodePreviewDocument,
  getDisplayLanguage,
  highlightCode,
  normalizeCodeLang,
  openCodePreviewInNewTab,
} from '../lib/markdown';

export interface CodePreviewItem {
  code: string;
  language: string;
  title?: string;
}

type PreviewView = 'preview' | 'source';
type ViewportPreset = 'desktop' | 'tablet' | 'mobile';

interface CodePreviewModalProps {
  item: CodePreviewItem | null;
  onClose: () => void;
}

export const CodePreviewModal: React.FC<CodePreviewModalProps> = ({
  item,
  onClose,
}) => {
  const [view, setView] = useState<PreviewView>('preview');
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setView('preview');
    setViewport('desktop');
    setCopied(false);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  const normalizedLang = useMemo(
    () => (item ? normalizeCodeLang(item.language) : 'html'),
    [item]
  );

  const displayLang = useMemo(
    () => getDisplayLanguage(normalizedLang),
    [normalizedLang]
  );

  const previewDoc = useMemo(
    () => (item ? buildCodePreviewDocument(item.code, normalizedLang) : ''),
    [item, normalizedLang]
  );

  const highlightedSourceHtml = useMemo(() => {
    if (!item || view !== 'source') return '';
    const highlighted = highlightCode(item.code, normalizedLang);
    if (typeof window !== 'undefined' && DOMPurify.isSupported) {
      return DOMPurify.sanitize(highlighted.html, {
        ALLOWED_TAGS: ['span'],
        ALLOWED_ATTR: ['class'],
      });
    }
    return highlighted.html;
  }, [item, normalizedLang, view]);

  if (!item) return null;

  const modalTitle = item.title || `${displayLang} Live Preview`;
  const fileExt = normalizedLang === 'svg' ? 'svg' : 'html';
  const fileMime =
    normalizedLang === 'svg'
      ? 'image/svg+xml;charset=utf-8'
      : 'text/html;charset=utf-8';

  const handleDownload = () => {
    downloadTextFile(
      `${slugifyFilename(modalTitle)}.${fileExt}`,
      item.code,
      fileMime
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleOpenNewTab = () => {
    openCodePreviewInNewTab(item.code, normalizedLang, modalTitle);
  };

  return (
    <div
      className="code-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="code-preview-card">
        <div className="code-preview-header">
          <div className="code-preview-title-group">
            <span className="code-preview-badge">{displayLang}</span>
            <div className="code-preview-title">{modalTitle}</div>
            <span className="code-preview-sandbox-tag">Sandboxed</span>
          </div>

          <div className="code-preview-controls">
            <div className="mode-pills" role="tablist" aria-label="View mode">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'preview'}
                className={`mode-pill ${view === 'preview' ? 'active' : ''}`}
                onClick={() => setView('preview')}
              >
                <Eye size={13} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'source'}
                className={`mode-pill ${view === 'source' ? 'active' : ''}`}
                onClick={() => setView('source')}
              >
                <Code2 size={13} />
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
                  aria-pressed={viewport === 'desktop'}
                >
                  <Monitor size={14} />
                </button>
                <button
                  type="button"
                  className={`aurora-media-btn ${viewport === 'tablet' ? 'active' : ''}`}
                  onClick={() => setViewport('tablet')}
                  title="Tablet width (768px)"
                  aria-label="Tablet width"
                  aria-pressed={viewport === 'tablet'}
                >
                  <Tablet size={14} />
                </button>
                <button
                  type="button"
                  className={`aurora-media-btn ${viewport === 'mobile' ? 'active' : ''}`}
                  onClick={() => setViewport('mobile')}
                  title="Mobile width (390px)"
                  aria-label="Mobile width"
                  aria-pressed={viewport === 'mobile'}
                >
                  <Smartphone size={14} />
                </button>
              </div>
            )}

            <button
              type="button"
              className="aurora-media-btn"
              onClick={handleCopy}
              title="Copy source"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              className="aurora-media-btn"
              onClick={handleDownload}
              title={`Download .${fileExt}`}
            >
              <Download size={13} />
              <span>.{fileExt}</span>
            </button>

            <button
              type="button"
              className="aurora-media-btn"
              onClick={handleOpenNewTab}
              title="Open sandboxed preview in new tab"
            >
              <ExternalLink size={13} />
              <span>New Tab</span>
            </button>

            <button
              type="button"
              className="glass-icon-btn glass-icon-btn--md"
              onClick={onClose}
              aria-label="Close code preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className={`code-preview-stage ${view === 'source' ? 'is-source' : ''}`}>
          {view === 'preview' ? (
            <div className={`code-preview-frame-wrap viewport-${viewport}`}>
              <iframe
                className="code-preview-iframe"
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                srcDoc={previewDoc}
                title={modalTitle}
              />
            </div>
          ) : (
            <pre className="code-preview-source">
              <code
                className={`hljs language-${normalizedLang}`}
                dangerouslySetInnerHTML={{ __html: highlightedSourceHtml }}
              />
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
