import React, { useEffect, useState } from 'react';
import { Download, Minus, Plus, RotateCcw, X } from 'lucide-react';

export interface LightboxItem {
  kind: 'image' | 'svg';
  title: string;
  subtitle?: string;
  src?: string;
  svgMarkup?: string;
  downloadName: string;
  mimeType?: string;
}

interface VisualLightboxModalProps {
  item: LightboxItem | null;
  onClose: () => void;
}

export const VisualLightboxModal: React.FC<VisualLightboxModalProps> = ({
  item,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    if (item.kind === 'svg' && item.svgMarkup) {
      const blob = new Blob([item.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = item.downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    if (item.src) {
      a.href = item.src;
      a.download = item.downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  return (
    <div
      className="visual-lightbox-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="visual-lightbox-card">
        <div className="visual-lightbox-header">
          <div className="visual-lightbox-title-wrap">
            <div className="visual-lightbox-title">{item.title}</div>
            {item.subtitle && (
              <div className="visual-lightbox-sub">{item.subtitle}</div>
            )}
          </div>
          <div className="visual-lightbox-controls">
            <button
              type="button"
              className="aurora-media-btn"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus size={14} />
            </button>
            <span className="visual-lightbox-zoom">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="aurora-media-btn"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="aurora-media-btn"
              onClick={() => setZoom(1)}
              title="Reset zoom"
              aria-label="Reset zoom"
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              className="aurora-media-btn"
              onClick={handleDownload}
              title="Download"
            >
              <Download size={14} />
              <span>Download</span>
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              style={{ width: 34, height: 34 }}
              onClick={onClose}
              aria-label="Close preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="visual-lightbox-stage">
          <div
            className="visual-lightbox-canvas"
            style={{ transform: `scale(${zoom})` }}
          >
            {item.kind === 'svg' && item.svgMarkup ? (
              <div
                className="visual-lightbox-svg"
                dangerouslySetInnerHTML={{ __html: item.svgMarkup }}
              />
            ) : (
              item.src && (
                <img
                  src={item.src}
                  alt={item.title}
                  className="visual-lightbox-img"
                />
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
