import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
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
  Pencil,
  Presentation,
  Printer,
  RefreshCw,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  ChatMessage,
  CustomHtmlArtifact,
  ReportFormat,
  ReportTheme,
  ResearchReportData,
} from '../types/aurora';
import { formatBytes } from '../lib/storage';
import { formatTokenCount, formatTokenTooltip } from '../lib/commands';
import { summarizeMemorySnippet } from '../lib/spaces';
import {
  downloadTextFile,
  openHtmlInNewTab,
  safeHttpUrl,
  slugifyFilename,
} from '../lib/generators/shared';
import { buildSlideDeckHtml } from '../lib/generators/slideDeckGenerator';
import { buildInteractiveReportHtml } from '../lib/generators/interactiveReportGenerator';
import { downloadPdfReport } from '../lib/generators/pdfReportGenerator';
import { openCustomArtifactPrintWindow } from './CustomArtifactModal';
import { parseReplySegments } from '../lib/replySegments';
import { CodeBlockEntry, renderMarkdown } from '../lib/markdown';
import { EmbeddedImageBlock } from './EmbeddedImageBlock';
import type { LightboxItem } from './VisualLightboxModal';
import type { CodePreviewItem } from './CodePreviewModal';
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

interface MessageItemProps {
  message: ChatMessage;
  defaultTheme: ReportTheme;
  isBusy?: boolean;
  onOpenArtifact: (report: ResearchReportData, format: ReportFormat) => void;
  onOpenCustomArtifact?: (artifact: CustomHtmlArtifact) => void;
  onRegenerate?: () => void;
  onEditUserMessage?: (nextContent: string) => void;
  onRemember?: (text: string) => void;
  onRegenerateImage?: (imageKey: string) => void;
  onOpenLightbox?: (item: LightboxItem) => void;
  onOpenCodePreview?: (item: CodePreviewItem) => void;
  onCancelResearch?: () => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  defaultTheme,
  isBusy = false,
  onOpenArtifact,
  onOpenCustomArtifact,
  onRegenerate,
  onEditUserMessage,
  onRemember,
  onRegenerateImage,
  onOpenLightbox,
  onOpenCodePreview,
  onCancelResearch,
}) => {
  const [thoughtsOpen, setThoughtsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [liveElapsedSec, setLiveElapsedSec] = useState(1);
  const [waitingWord, setWaitingWord] = useState<string>(() => pickRandomWaitingWord());
  const [glyphIdx, setGlyphIdx] = useState<number>(0);
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState(message.content);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);

  const handleRememberClick = () => {
    if (!onRemember) return;
    let selected = '';
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (
        sel &&
        !sel.isCollapsed &&
        rowRef.current &&
        sel.anchorNode &&
        rowRef.current.contains(sel.anchorNode)
      ) {
        selected = sel.toString().trim();
      }
    }
    const candidate = summarizeMemorySnippet(
      selected || message.content || message.reportData?.title || ''
    );
    if (!candidate) return;
    onRemember(candidate);
    setRemembered(true);
    window.setTimeout(() => setRemembered(false), 1800);
  };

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

  const renderedMarkdownMap = useMemo(() => {
    const map = new Map<string, { html: string; codeBlocks: CodeBlockEntry[] }>();
    for (const seg of segments) {
      if (seg.type === 'markdown') {
        map.set(seg.id, renderMarkdown(seg.content, seg.id));
      }
    }
    return map;
  }, [segments]);

  const handleMarkdownClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('[data-code-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-code-action');
    const segmentId = btn.getAttribute('data-segment-id');
    const rawIdx = btn.getAttribute('data-code-index');
    if (!segmentId || rawIdx === null) return;
    const codeIndex = Number(rawIdx);
    if (!Number.isInteger(codeIndex) || codeIndex < 0) return;
    const entry = renderedMarkdownMap.get(segmentId)?.codeBlocks[codeIndex];
    if (!entry) return;

    if (action === 'preview' && entry.previewable) {
      onOpenCodePreview?.({
        code: entry.code,
        language: entry.language,
        title: `${entry.displayLanguage} Preview`,
      });
      return;
    }

    if (action === 'copy') {
      try {
        await navigator.clipboard.writeText(entry.code);
        btn.classList.add('is-copied');
        const label = btn.querySelector('.code-block-btn-label');
        if (label) label.textContent = 'Copied';
        const prevTimer = Number(btn.dataset.copyTimer || '0');
        if (prevTimer) window.clearTimeout(prevTimer);
        const timerId = window.setTimeout(() => {
          btn.classList.remove('is-copied');
          if (label) label.textContent = 'Copy';
          delete btn.dataset.copyTimer;
        }, 1600);
        btn.dataset.copyTimer = String(timerId);
      } catch {
        // Ignore clipboard failures
      }
    }
  };

  const renderMarkdownBlock = (key: string) => {
    const rendered = renderedMarkdownMap.get(key);
    if (!rendered) return null;
    return (
      <div
        key={key}
        className="markdown-body"
        onClick={(e) => void handleMarkdownClick(e)}
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    );
  };

  useEffect(() => {
    if (!isEditing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxPx = parseFloat(getComputedStyle(el).maxHeight) || 320;
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
  }, [isEditing, draftText]);

  useEffect(() => {
    if (!isEditing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }, [isEditing]);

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
    const allAttachments = message.attachments || [];
    const imageAttachments = allAttachments.filter(
      (att) => att.mimeType.startsWith('image/') && att.base64
    );
    const otherAttachments = allAttachments.filter(
      (att) => !(att.mimeType.startsWith('image/') && att.base64)
    );
    const hasMissingAttachmentData = allAttachments.some((att) => !att.base64);
    const canSubmitEdit = !isBusy && draftText.trim().length > 0;

    const handleUserCopy = async () => {
      try {
        await navigator.clipboard.writeText(message.content);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      } catch {
        // Ignore clipboard failures
      }
    };

    const startEditing = () => {
      if (isBusy || !onEditUserMessage) return;
      setDraftText(message.content);
      setIsEditing(true);
    };

    const cancelEditing = () => {
      setIsEditing(false);
      setDraftText(message.content);
    };

    const submitEditing = () => {
      if (!canSubmitEdit || !onEditUserMessage) return;
      const next = draftText.trim();
      setIsEditing(false);
      onEditUserMessage(next);
    };

    return (
      <div ref={rowRef} className={`message-row user${isEditing ? ' editing' : ''}`}>
        <div className={`user-bubble-wrap${isEditing ? ' is-editing' : ''}`}>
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
          {isEditing ? (
            <div className="user-edit-box">
              <textarea
                ref={editTextareaRef}
                className="user-edit-textarea"
                rows={2}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    cancelEditing();
                  } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    submitEditing();
                  }
                }}
                disabled={isBusy}
                aria-label="Edit message"
              />
              {hasMissingAttachmentData && (
                <div className="user-edit-hint">
                  Original file data isn&apos;t kept after reload; text will be resent with file names only.
                </div>
              )}
              <div className="user-edit-actions">
                <span className="user-edit-shortcut">Esc to cancel • ⌘/Ctrl+Enter to send</span>
                <div className="user-edit-btns">
                  <button
                    type="button"
                    className="btn-ghost user-edit-btn"
                    onClick={cancelEditing}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary user-edit-btn"
                    onClick={submitEditing}
                    disabled={!canSubmitEdit}
                  >
                    Save &amp; Resend
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="user-bubble">{message.content}</div>
          )}
          <div className="msg-meta user-msg-meta">
            {!isEditing && (
              <div className="user-msg-actions">
                <button
                  type="button"
                  className="msg-action-btn user-action-btn"
                  onClick={() => void handleUserCopy()}
                  aria-label="Copy message"
                  title="Copy message"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                {onEditUserMessage && (
                  <button
                    type="button"
                    className="msg-action-btn user-action-btn"
                    onClick={startEditing}
                    disabled={isBusy}
                    aria-label="Edit message"
                    title="Edit & resend"
                  >
                    <Pencil size={12} />
                    <span>Edit</span>
                  </button>
                )}
                {onRemember && message.content.trim().length > 0 && (
                  <button
                    type="button"
                    className="msg-action-btn user-action-btn"
                    onClick={handleRememberClick}
                    aria-label="Remember message"
                    title="Save snippet or selection to Memory"
                  >
                    {remembered ? <Check size={12} /> : <BookmarkPlus size={12} />}
                    <span>{remembered ? 'Saved' : 'Remember'}</span>
                  </button>
                )}
              </div>
            )}
            {message.mode === 'deep-research' && (
              <span style={{ color: 'var(--accent-coral)', fontWeight: 600 }}>Deep Research</span>
            )}
            {message.mode === 'custom-research' && (
              <span style={{ color: 'var(--accent-emerald)', fontWeight: 600 }}>CustomResearch</span>
            )}
            {message.mode === 'interactive-present' && (
              <span style={{ color: 'var(--accent-amber)', fontWeight: 600 }}>InteractivePresent</span>
            )}
            {message.mode === 'academic' && (
              <span style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>Academic</span>
            )}
            {message.mode === 'image' && (
              <span style={{ color: 'var(--accent-violet-soft)', fontWeight: 600 }}>Image</span>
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

  const phaseBadgeLabel =
    progress?.phase === 'planning'
      ? 'Planning'
      : progress?.phase === 'synthesizing'
        ? 'Synthesizing'
        : progress?.phase === 'structuring'
          ? 'Structuring'
          : 'Investigating';

  const sourceCountLabel =
    progress && progress.discoveredSources.length === 0
      ? phaseBadgeLabel
      : `${progress?.discoveredSources.length ?? 0} sources`;

  const formattedElapsed =
    liveElapsedSec < 60
      ? `${liveElapsedSec}s elapsed`
      : `${Math.floor(liveElapsedSec / 60)}m ${liveElapsedSec % 60}s elapsed`;

  return (
    <div ref={rowRef} className="message-row assistant">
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
                  <div className="research-card-title">
                    {message.mode === 'interactive-present'
                      ? 'Aurora InteractivePresent'
                      : message.mode === 'custom-research'
                        ? 'Aurora CustomResearch'
                        : 'Aurora Deep Research'}
                  </div>
                  <div className="research-card-sub">
                    {progress.engine === 'interactions'
                      ? 'AuroraAI Research Agent'
                      : 'AuroraAI Parallel Research'}{' '}
                    • {formattedElapsed}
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
              <span className="research-status-text">
                {progress.statusText}
              </span>
              <span className="research-source-count">
                {sourceCountLabel}
              </span>
            </div>

            {progress.discoveredSources.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {progress.discoveredSources.slice(0, 5).map((src, idx) => (
                  <span
                    key={`${src.url}-${idx}`}
                    className="citation-chip citation-chip--mini"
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
                      <div className="research-step-detail">{s.detail}</div>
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
              <div className="streaming-status-row">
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
                <div className="error-box-text">{message.error}</div>
              </div>
            ) : hasVisibleBody ? (
              <div className="reply-segments-stack">
                {segments.map((seg) => {
                  if (seg.type === 'markdown') {
                    return renderMarkdownBlock(seg.id);
                  }
                  if (seg.type === 'chart') {
                    return (
                      <Suspense
                        key={seg.id}
                        fallback={
                          <div className="aurora-media-card">
                            <div className="aurora-media-shimmer" style={{ height: 'calc(220px * var(--ui-scale))' }}>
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
                          theme={defaultTheme}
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
                            <div className="aurora-media-shimmer" style={{ height: 'calc(180px * var(--ui-scale))' }}>
                              <span>Loading diagram engine...</span>
                            </div>
                          </div>
                        }
                      >
                        <EmbeddedMermaidBlock
                          code={seg.code}
                          isComplete={seg.isComplete}
                          theme={defaultTheme}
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
                    <div className="artifact-eyebrow">
                      Deep Research Artifact Ready
                    </div>
                    <div className="artifact-title">
                      {message.reportData.title}
                    </div>
                    <div className="artifact-meta">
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

                <div className="artifact-prompt">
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
                      <FileText size={15} style={{ color: 'var(--accent-violet-soft)' }} />
                      PDF Report
                    </span>
                    <span className="artifact-format-sub">
                      Editorial layout &amp; print-ready export
                    </span>
                  </button>
                </div>

                <div className="artifact-quick-row">
                  <span className="artifact-dl-label">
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

            {message.customArtifact && (
              <div className="artifact-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div className="artifact-eyebrow">
                      {message.customArtifact.kind === 'interactive-present'
                        ? 'Interactive Presentation Ready'
                        : 'Custom Research Artifact Ready'}
                    </div>
                    <div className="artifact-title">
                      {message.customArtifact.title}
                    </div>
                    <div className="artifact-meta">
                      {message.customArtifact.formatLabel} • {message.customArtifact.themeName}
                      {message.customArtifact.sources.length > 0
                        ? ` • ${message.customArtifact.sources.length} sources`
                        : ''}
                      {message.customArtifact.attachedFileNames &&
                      message.customArtifact.attachedFileNames.length > 0
                        ? ` • ${message.customArtifact.attachedFileNames.length} file${message.customArtifact.attachedFileNames.length === 1 ? '' : 's'}`
                        : ''}
                      {typeof message.customArtifact.auditScore === 'number'
                        ? ` • Quality ${message.customArtifact.auditScore}/100`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onOpenCustomArtifact?.(message.customArtifact!)}
                  >
                    <ExternalLink size={14} />
                    <span>Open Viewer</span>
                  </button>
                </div>

                <div className="artifact-quick-row">
                  <span className="artifact-dl-label">Actions:</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        const ca = message.customArtifact!;
                        const suffix =
                          ca.kind === 'interactive-present'
                            ? 'presentation'
                            : 'custom-research';
                        downloadTextFile(
                          `${slugifyFilename(ca.title)}-${suffix}.html`,
                          ca.html
                        );
                      }}
                    >
                      <Download size={13} />
                      <span>Download .html</span>
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() =>
                        openCustomArtifactPrintWindow(message.customArtifact!.html)
                      }
                    >
                      <Printer size={13} />
                      <span>Print PDF</span>
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => openHtmlInNewTab(message.customArtifact!.html)}
                    >
                      <ExternalLink size={13} />
                      <span>New Tab</span>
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
            {message.usage && (
              <span
                className="token-pill"
                title={formatTokenTooltip(message.usage)}
                aria-label={`Token usage: ${formatTokenTooltip(message.usage)}`}
              >
                {formatTokenCount(message.usage.totalTokens)}
              </span>
            )}
            <button type="button" className="msg-action-btn" onClick={handleCopy}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {onRemember &&
              (message.content.trim().length > 0 ||
                message.reportData?.title ||
                message.customArtifact?.title) && (
              <button
                type="button"
                className="msg-action-btn"
                onClick={handleRememberClick}
                title="Save selection or concise snippet to Memory"
              >
                {remembered ? <Check size={12} /> : <BookmarkPlus size={12} />}
                <span>{remembered ? 'Saved' : 'Remember'}</span>
              </button>
            )}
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
