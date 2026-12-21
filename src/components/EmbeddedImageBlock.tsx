import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Image as ImageIcon,
  Maximize2,
  RefreshCw,
  Sparkles,
  FileText,
} from 'lucide-react';
import { GeneratedImageAsset, InlineImageSpec } from '../types/aurora';
import { getGeneratedImageUrl } from '../lib/mediaStore';
import { IMAGE_MODEL_OPTIONS } from '../lib/imageGen';
import { slugifyFilename } from '../lib/generators/shared';
import type { LightboxItem } from './VisualLightboxModal';

interface EmbeddedImageBlockProps {
  asset?: GeneratedImageAsset;
  spec?: InlineImageSpec;
  isStreamingBlock?: boolean;
  parseError?: string;
  rawJson?: string;
  onRegenerate?: () => void;
  onOpenLightbox?: (item: LightboxItem) => void;
}

function ratioToCss(aspectRatio?: string): string {
  switch (aspectRatio) {
    case '16:9':
      return '16 / 9';
    case '4:3':
      return '4 / 3';
    case '3:2':
      return '3 / 2';
    case '9:16':
      return '9 / 16';
    case '3:4':
      return '3 / 4';
    case '1:1':
      return '1 / 1';
    default:
      return '16 / 10';
  }
}

function mimeToExt(mimeType?: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

export const EmbeddedImageBlock: React.FC<EmbeddedImageBlockProps> = ({
  asset,
  spec,
  isStreamingBlock = false,
  parseError,
  rawJson,
  onRegenerate,
  onOpenLightbox,
}) => {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);

  const effectivePrompt = asset?.prompt || spec?.prompt || '';
  const effectiveCaption = asset?.caption || spec?.caption || '';
  const effectiveRatio = asset?.aspectRatio || spec?.aspectRatio || 'auto';
  const modelLabel = asset?.modelUsed
    ? IMAGE_MODEL_OPTIONS.find((o) => o.id === asset.modelUsed)?.shortLabel ||
      asset.modelUsed
    : undefined;

  useEffect(() => {
    if (!asset || asset.status !== 'ready') {
      setImgUrl(null);
      return;
    }
    let active = true;
    setLoadingUrl(true);
    void getGeneratedImageUrl(asset.id).then((url) => {
      if (!active) return;
      setImgUrl(url);
      setLoadingUrl(false);
    });
    return () => {
      active = false;
    };
  }, [asset?.id, asset?.status, asset?.createdAt]);

  if (parseError) {
    return (
      <div className="aurora-media-card">
        <div className="aurora-media-header">
          <span className="aurora-media-badge warning">
            <AlertTriangle size={13} />
            <span>Image directive invalid</span>
          </span>
        </div>
        <div className="aurora-media-error">{parseError}</div>
        {rawJson && (
          <pre className="aurora-media-source">
            <code>{rawJson}</code>
          </pre>
        )}
      </div>
    );
  }

  const isGenerating =
    isStreamingBlock ||
    !asset ||
    asset.status === 'generating' ||
    (asset.status === 'ready' && loadingUrl && !imgUrl);

  const filename = `${slugifyFilename(effectiveCaption || effectivePrompt.slice(0, 48) || 'aurora-image')}.${mimeToExt(asset?.mimeType)}`;

  const handleDownload = () => {
    if (!imgUrl) return;
    const a = document.createElement('a');
    a.href = imgUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExpand = () => {
    if (!onOpenLightbox || !imgUrl) return;
    onOpenLightbox({
      kind: 'image',
      title: effectiveCaption || 'Generated Image',
      subtitle: effectivePrompt,
      src: imgUrl,
      downloadName: filename,
      mimeType: asset?.mimeType || 'image/png',
    });
  };

  const showError = asset?.status === 'error' || (asset?.status === 'ready' && !loadingUrl && !imgUrl);

  return (
    <div className="aurora-media-card image-card">
      <div className="aurora-media-header">
        <div className="aurora-media-title-group">
          <span className={`aurora-media-badge image ${showError ? 'warning' : ''}`}>
            {showError ? <AlertTriangle size={13} /> : isGenerating ? <Sparkles size={13} /> : <ImageIcon size={13} />}
            <span>
              {showError
                ? 'Image unavailable'
                : isGenerating
                  ? 'Generating image...'
                  : asset?.usedReferenceImage
                    ? 'Edited Image'
                    : 'Generated Image'}
            </span>
          </span>
          {modelLabel && !isGenerating && (
            <span className="aurora-media-model-tag">{modelLabel}</span>
          )}
        </div>

        <div className="aurora-media-actions">
          {effectivePrompt && (
            <button
              type="button"
              className={`aurora-media-btn ${showPrompt ? 'active' : ''}`}
              onClick={() => setShowPrompt((v) => !v)}
              title="Show image prompt"
            >
              <FileText size={12} />
              <span>Prompt</span>
            </button>
          )}
          {onRegenerate && !isGenerating && (
            <button
              type="button"
              className="aurora-media-btn"
              onClick={onRegenerate}
              title="Regenerate image"
            >
              <RefreshCw size={12} />
              <span>{showError ? 'Retry' : 'Regenerate'}</span>
            </button>
          )}
          {imgUrl && !showError && (
            <>
              <button
                type="button"
                className="aurora-media-btn"
                onClick={handleDownload}
                title="Download image"
              >
                <Download size={12} />
                <span>Download</span>
              </button>
              {onOpenLightbox && (
                <button
                  type="button"
                  className="aurora-media-btn"
                  onClick={handleExpand}
                  title="Expand image"
                  aria-label="Expand image"
                >
                  <Maximize2 size={12} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {isGenerating && !showError ? (
        <div
          className="aurora-media-shimmer image-shimmer"
          style={{ aspectRatio: ratioToCss(effectiveRatio) }}
        >
          <Sparkles size={20} style={{ color: 'var(--accent-cyan)' }} />
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>
            {isStreamingBlock ? 'Preparing image prompt...' : 'Generating image with Aurora...'}
          </div>
          {effectivePrompt && (
            <div className="aurora-image-shimmer-prompt">{effectivePrompt}</div>
          )}
        </div>
      ) : showError ? (
        <div className="aurora-media-error">
          {asset?.error || 'Image data is no longer stored in this browser.'}
        </div>
      ) : (
        imgUrl && (
          <div className="aurora-image-wrap">
            <img
              src={imgUrl}
              alt={effectiveCaption || effectivePrompt || 'Generated image'}
              className="aurora-generated-img"
              onClick={handleExpand}
            />
          </div>
        )
      )}

      {effectiveCaption && !showError && !isGenerating && (
        <div className="aurora-media-footer">{effectiveCaption}</div>
      )}

      {showPrompt && effectivePrompt && (
        <div className="aurora-image-prompt-box">
          <span className="aurora-image-prompt-label">Prompt:</span> {effectivePrompt}
        </div>
      )}
    </div>
  );
};
