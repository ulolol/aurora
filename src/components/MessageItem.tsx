import React, { Suspense, useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import {
  AlertCircle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Paperclip,
  Presentation,
  RefreshCw,
  Sparkles,
  Square,
} from 'lucide-react';
import { ChatMessage, ReportFormat, ReportTheme, ResearchReportData } from '../types/aurora';
import { formatBytes } from '../lib/storage';
import { downloadTextFile, safeHttpUrl, slugifyFilename } from '../lib/generators/shared';
import { buildSlideDeckHtml } from '../lib/generators/slideDeckGenerator';
import { buildInteractiveReportHtml } from '../lib/generators/interactiveReportGenerator';
import { downloadPdfReport } from '../lib/generators/pdfReportGenerator';
import { parseReplySegments } from '../lib/replySegments';
import { EmbeddedImageBlock } from './EmbeddedImageBlock';
import type { LightboxItem } from './VisualLightboxModal';
import { AuroraOrb } from './AuroraOrb';
import {
  WAITING_GLYPH_INTERVAL_MS,
  WAITING_SPINNER_GLYPHS,
  WAITING_WORD_INTERVAL_MS,
  formatWaitingPhrase,
  pickRandomWaitingWord,
} from '../lib/waitingWords';

const EmbeddedChartBlock = React.lazy(() => import('./EmbeddedChartBlock'));
const EmbeddedMermaidBlock = React.lazy(() => import('./EmbeddedMermaidBlock'));

marked.setOptions({
  breaks: true,
  gfm: true,
});

interface MessageItemProps {
  message: ChatMessage;
  defaultTheme: ReportTheme;
  onOpenArtifact: (report: ResearchReportData, format: ReportFormat) => void;
  onRegenerate?: () => void;
  onRegenerateImage?: (imageKey: string) => void;
  onOpenLightbox?: (item: LightboxItem) => void;
  onCancelResearch?: () => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  defaultTheme,
  onOpenArtifact,
  onRegenerate,
  onRegenerateImage,
  onOpenLightbox,
  onCancelResearch,
}) => {
  const [thoughtsOpen, setThoughtsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [liveElapsedSec, setLiveElapsedSec] = useState(1);
  const [waitingWord, setWaitingWord] = useState<string>(() => pickRandomWaitingWord());
  const [glyphIdx, setGlyphIdx] = useState<number>(0);

  const progress = message.researchProgress;
  const showProgressCard =
    Boolean(progress) && progress?.phase !== 'done' && !message.reportData && !message.error;
  const segments = useMemo(() => {
    if (!message.content || message.role !== 'assistant') return [];
    return parseReplySegments(message.content, message.id);
  }, [message.content, message.id, message.role]);

  const standaloneImages = useMemo(() => {
    const all = message.generatedImages || [];
    if (all.length === 0) return [];
    const inlineKeys = new Set(
      segments.filter((s) => s.type === 'image').map((s) => s.imageKey)
    );
    return all.filter((img) => !inlineKeys.has(img.imageKey));
  }, [message.generatedImages, segments]);

  const hasVisibleBody = Boolean(
    message.content || (message.generatedImages && message.generatedImages.length > 0)
  );

  const isWaitingForText = Boolean(
    message.isStreaming &&
      !hasVisibleBody &&
      !message.error &&
      !message.reportData &&
      !showProgressCard
  );

  useEffect(() => {
    if (!showProgressCard) return;
    const baseMs = progress?.elapsedMs || 0;
    const mountedAt = Date.now();
    setLiveElapsedSec(Math.max(1, Math.round(baseMs / 1000)));
    const timer = setInterval(() => {
      const totalMs = baseMs + (Date.now() - mountedAt);
      setLiveElapsedSec(Math.max(1, Math.round(totalMs / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [showProgressCard, progress?.elapsedMs]);

  useEffect(() => {
    if (!isWaitingForText) return;
    const wordTimer = setInterval(
      () => setWaitingWord((prev) => pickRandomWaitingWord(prev)),
      WAITING_WORD_INTERVAL_MS
    );
    const glyphTimer = setInterval(
      () => setGlyphIdx((prev) => (prev + 1) % WAITING_SPINNER_GLYPHS.length),
      WAITING_GLYPH_INTERVAL_MS
    );
    return () => {
      clearInterval(wordTimer);
      clearInterval(glyphTimer);
    };
  }, [isWaitingForText]);

  const renderMarkdownBlock = (md: string, key: string) => {
    const raw = marked.parse(md) as string;
    const clean = DOMPurify.sanitize(raw, {
      ADD_ATTR: ['target', 'rel'],
      ALLOW_UNKNOWN_PROTOCOLS: false,
    });
    return (
      <div
        key={key}
        className="markdown-body"
        dangerouslySetInnerHTML={{ __html: clean }}
      />
    );
  };

  const timeLabel = useMemo(() => {
    try {
      return new Date(message.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [message.createdAt]);

  if (message.role === 'user') {
    const imageAttachments = (message.attachments || []).filter(
      (att) => att.mimeType.startsWith('image/') && att.base64
    );
    const otherAttachments = (message.attachments || []).filter(
      (att) => !(att.mimeType.startsWith('image/') && att.base64)
    );
    return (
      <div className="message-row user">
        <div className="user-bubble-wrap">
          {imageAttachments.length > 0 && (
            <div className="user-image-thumbs">
              {imageAttachments.map((att) => (
                <img
                  key={att.id}
                  src={`data:${att.mimeType};base64,${att.base64}`}
                  alt={att.name}
                  title={att.name}
                  className="user-image-thumb"
                  onClick={() =>
                    onOpenLightbox?.({
                      kind: 'image',
                      title: att.name,
                      src: `data:${att.mimeType};base64,${att.base64}`,
                      downloadName: att.name,
                      mimeType: att.mimeType,
                    })
                  }
                />
              ))}
            </div>
          )}
          {otherAttachments.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
              {otherAttachments.map((att) => (
                <span key={att.id} className="attachment-chip">
                  <Paperclip size={12} />
                  <span>{att.name}</span>
                  <span style={{ opacity: 0.65 }}>({formatBytes(att.size)})</span>
                </span>
              ))}
            </div>
          )}
          <div className="user-bubble">{message.content}</div>
          <div className="msg-meta">
            {message.mode === 'deep-research' && (
              <span style={{ color: 'var(--accent-coral)', fontWeight: 600 }}>Deep Research</span>
            )}
            {message.mode === 'academic' && (
              <span style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>Academic</span>
            )}
            {message.mode === 'image' && (
              <span style={{ color: '#c4b5fd', fontWeight: 600 }}>Image</span>
            )}
            <span>{timeLabel}</span>
          </div>
        </div>
      </div>
    );
  }

  const orbState = message.researchProgress && message.researchProgress.phase !== 'done'
    ? 'researching'
    : message.isStreaming
      ? 'thinking'
      : 'idle';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || message.reportData?.rawMarkdown || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadSlides = () => {
    if (!message.reportData) return;
    const html = buildSlideDeckHtml(message.reportData, defaultTheme);
    downloadTextFile(`${slugifyFilename(message.reportData.title)}-deck.html`, html);
  };

  const handleDownloadReport = () => {
    if (!message.reportData) return;
    const html = buildInteractiveReportHtml(message.reportData, defaultTheme);
    downloadTextFile(`${slugifyFilename(message.reportData.title)}-report.html`, html);
  };

  const handleDownloadPdf = async () => {
    if (!message.reportData || pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadPdfReport(message.reportData, defaultTheme);
    } finally {
      setPdfBusy(false);
    }
  };

  const sourceCountLabel =
    progress && progress.engine === 'interactions' && progress.discoveredSources.length === 0
      ? 'Browsing web...'
      : `${progress?.discoveredSources.length ?? 0} sources`;

  return (
    <div className="message-row assistant">
      <AuroraOrb size="sm" state={orbState} />

      <div className="assistant-body-wrap">
        {showProgressCard && progress && (
          <div className="research-progress-card">
            <div className="research-card-head">
              <div className="research-card-title-row">
                <span className="research-badge-icon">
                  <Sparkles size={18} />
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>Aurora Deep Research</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {progress.engine === 'interactions'
                      ? 'AuroraAI Research Agent'
                      : 'AuroraAI Parallel Research'}{' '}
                    • {liveElapsedSec}s elapsed
                  </div>
                </div>
              </div>
              {onCancelResearch && (
                <button type="button" className="btn-ghost" onClick={onCancelResearch}>
                  <Square size={12} />
                  <span>Cancel</span>
                </button>
              )}
            </div>

            <div className="waveform-pill">
              <div className="waveform-bars" aria-hidden="true">
                {Array.from({ length: 14 }).map((_, i) => (
                  <span
                    key={i}
                    className="waveform-bar"
                    style={{ height: 6 + ((i * 7) % 14) }}
                  />
                ))}
              </div>
              <span style={{ fontSize: 13, fontWeight: 500, color: '#fff', flex: 1 }}>
                {progress.statusText}
              </span>
              <span style={{ fontSize: 12, color: 'var(--accent-cyan)', fontWeight: 700 }}>
                {sourceCountLabel}
              </span>
            </div>

            {progress.discoveredSources.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {progress.discoveredSources.slice(0, 5).map((src, idx) => (
                  <span
                    key={`${src.url}-${idx}`}
                    className="citation-chip"
                    style={{ padding: '3px 9px', fontSize: 11 }}
                  >
                    <Globe size={10} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
                    <span className="citation-chip-title">{src.domain || src.title}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="research-steps-list">
              {progress.steps.map((s) => (
                <div key={s.id} className={`research-step-item ${s.status === 'running' ? 'active' : ''}`}>
                  <span style={{ marginTop: 1 }}>
                    {s.status === 'done'
                      ? '✓'
                      : s.status === 'warning'
                        ? '⚠'
                        : s.status === 'running'
                          ? '●'
                          : '○'}
                  </span>
                  <div>
                    <div>{s.label}</div>
                    {s.detail && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.detail}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {(!showProgressCard || hasVisibleBody || message.thoughts || message.error) && (
          <div className="assistant-card">
            {message.statusText && message.isStreaming && !message.reportData && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  color: 'var(--accent-cyan)',
                  marginBottom: 10,
                  fontWeight: 600,
                }}
              >
                <Sparkles size={13} />
                <span>{message.statusText}</span>
              </div>
            )}

            {message.thoughts && message.thoughts.trim().length > 0 && (
              <div className="thinking-box">
                <button
                  type="button"
                  className="thinking-toggle"
                  onClick={() => setThoughtsOpen((v) => !v)}
                >
                  <span className="thinking-toggle-left">
                    <Brain size={14} />
                    <span>Aurora Reasoning ({message.thoughts.length} chars)</span>
                  </span>
                  {thoughtsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {thoughtsOpen && <div className="thinking-content">{message.thoughts}</div>}
              </div>
            )}

            {message.error ? (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, color: 'var(--accent-danger)' }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>{message.error}</div>
              </div>
            ) : hasVisibleBody ? (
              <div className="reply-segments-stack">
                {segments.map((seg) => {
                  if (seg.type === 'markdown') {
                    return renderMarkdownBlock(seg.content, seg.id);
                  }
                  if (seg.type === 'chart') {
                    return (
                      <Suspense
                        key={seg.id}
                        fallback={
                          <div className="aurora-media-card">
                            <div className="aurora-media-shimmer" style={{ height: 220 }}>
                              <span>Loading interactive chart engine...</span>
                            </div>
                          </div>
                        }
                      >
                        <EmbeddedChartBlock
                          spec={seg.spec}
                          rawJson={seg.rawJson}
                          parseError={seg.parseError}
                          isComplete={seg.isComplete}
                          onOpenLightbox={onOpenLightbox}
                        />
                      </Suspense>
                    );
                  }
                  if (seg.type === 'mermaid') {
                    return (
                      <Suspense
                        key={seg.id}
                        fallback={
                          <div className="aurora-media-card">
                            <div className="aurora-media-shimmer" style={{ height: 180 }}>
                              <span>Loading diagram engine...</span>
                            </div>
                          </div>
                        }
                      >
                        <EmbeddedMermaidBlock
                          code={seg.code}
                          isComplete={seg.isComplete}
                          onOpenLightbox={onOpenLightbox}
                        />
                      </Suspense>
                    );
                  }
                  const matchedAsset = message.generatedImages?.find(
                    (img) => img.imageKey === seg.imageKey
                  );
                  return (
                    <EmbeddedImageBlock
                      key={seg.id}
                      asset={matchedAsset}
                      spec={seg.spec}
                      isStreamingBlock={!seg.isComplete}
                      parseError={seg.parseError}
                      rawJson={seg.rawJson}
                      onRegenerate={
                        onRegenerateImage
                          ? () => onRegenerateImage(seg.imageKey)
                          : undefined
                      }
                      onOpenLightbox={onOpenLightbox}
                    />
                  );
                })}
                {standaloneImages.map((img) => (
                  <EmbeddedImageBlock
                    key={img.id}
                    asset={img}
                    onRegenerate={
                      onRegenerateImage
                        ? () => onRegenerateImage(img.imageKey)
                        : undefined
                    }
                    onOpenLightbox={onOpenLightbox}
                  />
                ))}
              </div>
            ) : (
              message.isStreaming && (
                <div className="waiting-status-line" aria-live="polite">
                  <span className="waiting-glyph" aria-hidden="true">
                    {WAITING_SPINNER_GLYPHS[glyphIdx]}
                  </span>
                  <span key={waitingWord} className="waiting-word-text">
                    {formatWaitingPhrase(waitingWord)}
                  </span>
                  <span className="waiting-brand-tag">AuroraAI</span>
                </div>
              )
            )}

            {message.reportData && (
              <div className="artifact-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: 'var(--accent-coral)' }}>
                      Deep Research Artifact Ready
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2 }}>
                      {message.reportData.title}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {message.reportData.engineLabel} • {message.reportData.sources.length} sources • {message.reportData.charts.length} charts
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() =>
                      onOpenArtifact(
                        message.reportData!,
                        message.preferredFormat && message.preferredFormat !== 'ask'
                          ? message.preferredFormat
                          : 'slides'
                      )
                    }
                  >
                    <ExternalLink size={14} />
                    <span>Open Studio</span>
                  </button>
                </div>

                {message.reportData.kpis.length > 0 && (
                  <div className="artifact-kpis">
                    {message.reportData.kpis.slice(0, 3).map((k, idx) => (
                      <div key={idx} className="artifact-kpi-box">
                        <div className="artifact-kpi-val">{k.value}</div>
                        <div className="artifact-kpi-label">{k.label}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Choose how to present or export this research:
                </div>

                <div className="artifact-format-grid">
                  <button
                    type="button"
                    className="artifact-format-btn featured"
                    onClick={() => onOpenArtifact(message.reportData!, 'slides')}
                  >
                    <span className="artifact-format-title">
                      <Presentation size={15} style={{ color: 'var(--accent-coral)' }} />
                      Interactive HTML Deck
                    </span>
                    <span className="artifact-format-sub">
                      16:9 animated slides &amp; SVG charts
                    </span>
                  </button>

                  <button
                    type="button"
                    className="artifact-format-btn"
                    onClick={() => onOpenArtifact(message.reportData!, 'report')}
                  >
                    <span className="artifact-format-title">
                      <FileSpreadsheet size={15} style={{ color: 'var(--accent-cyan)' }} />
                      Interactive Report
                    </span>
                    <span className="artifact-format-sub">
                      Scrollable dashboard &amp; sortable tables
                    </span>
                  </button>

                  <button
                    type="button"
                    className="artifact-format-btn"
                    onClick={() => onOpenArtifact(message.reportData!, 'pdf')}
                  >
                    <span className="artifact-format-title">
                      <FileText size={15} style={{ color: '#a78bfa' }} />
                      PDF Report
                    </span>
                    <span className="artifact-format-sub">
                      Editorial layout &amp; print-ready export
                    </span>
                  </button>
                </div>

                <div className="artifact-quick-row">
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Direct downloads:
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn-ghost" onClick={handleDownloadSlides}>
                      <Download size={13} />
                      <span>Deck .html</span>
                    </button>
                    <button type="button" className="btn-ghost" onClick={handleDownloadReport}>
                      <Download size={13} />
                      <span>Report .html</span>
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={handleDownloadPdf}
                      disabled={pdfBusy}
                    >
                      <Download size={13} />
                      <span>{pdfBusy ? 'Rendering PDF...' : 'Download .pdf'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {message.citations && message.citations.length > 0 && (
              <div className="citations-strip">
                {message.citations.slice(0, 8).map((c, idx) => (
                  <a
                    key={`${c.url}-${idx}`}
                    href={safeHttpUrl(c.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="citation-chip"
                    title={c.title}
                  >
                    <Globe size={11} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
                    <span className="citation-chip-title">{c.title}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {!message.isStreaming && (
          <div className="msg-actions">
            <span>{timeLabel}</span>
            <button type="button" className="msg-action-btn" onClick={handleCopy}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {onRegenerate && (
              <button type="button" className="msg-action-btn" onClick={onRegenerate}>
                <RefreshCw size={12} />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
