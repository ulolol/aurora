import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Bookmark,
  Compass,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Presentation,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import {
  Attachment,
  ChatMode,
  CustomResearchStyle,
  DeepResearchEngine,
  ImageAspectRatio,
  ImageModelId,
  InteractivePresentStyle,
  ReportFormatChoice,
  ThinkingLevel,
} from '../types/aurora';
import { IMAGE_MODEL_OPTIONS } from '../lib/imageGen';
import { extractClipboardFiles, readFilesAsAttachments } from '../lib/files';
import { parseRememberCommand } from '../lib/spaces';
import { formatBytes } from '../lib/storage';
import { AuroraOrb } from './AuroraOrb';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  mode: ChatMode;
  onModeChange: (mode: ChatMode) => void;
  thinkingLevel: ThinkingLevel;
  onThinkingLevelChange: (level: ThinkingLevel) => void;
  academicDeepResearch: boolean;
  onToggleAcademicDeepResearch: () => void;
  deepResearchEngine: DeepResearchEngine;
  onDeepResearchEngineChange: (engine: DeepResearchEngine) => void;
  reportFormatChoice: ReportFormatChoice;
  onReportFormatChoiceChange: (choice: ReportFormatChoice) => void;
  interactivePresentStyle: InteractivePresentStyle;
  onInteractivePresentStyleChange: (style: InteractivePresentStyle) => void;
  interactivePresentQuizzes: boolean;
  onToggleInteractivePresentQuizzes: () => void;
  customResearchStyle: CustomResearchStyle;
  onCustomResearchStyleChange: (style: CustomResearchStyle) => void;
  imageModel: ImageModelId;
  onImageModelChange: (model: ImageModelId) => void;
  imageAspectRatio: ImageAspectRatio;
  onImageAspectRatioChange: (ratio: ImageAspectRatio) => void;
  canEditLastImage: boolean;
  editLastImage: boolean;
  onToggleEditLastImage: () => void;
  attachments: Attachment[];
  onAddAttachments: (files: Attachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  fileNotice?: string | null;
  onDismissFileNotice?: () => void;
  infoNotice?: string | null;
  onDismissInfoNotice?: () => void;
  isBusy: boolean;
  onSend: () => void;
  onStop: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  mode,
  onModeChange,
  thinkingLevel,
  onThinkingLevelChange,
  academicDeepResearch,
  onToggleAcademicDeepResearch,
  deepResearchEngine,
  onDeepResearchEngineChange,
  reportFormatChoice,
  onReportFormatChoiceChange,
  interactivePresentStyle,
  onInteractivePresentStyleChange,
  interactivePresentQuizzes,
  onToggleInteractivePresentQuizzes,
  customResearchStyle,
  onCustomResearchStyleChange,
  imageModel,
  onImageModelChange,
  imageAspectRatio,
  onImageAspectRatioChange,
  canEditLastImage,
  editLastImage,
  onToggleEditLastImage,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  fileNotice,
  onDismissFileNotice,
  infoNotice,
  onDismissInfoNotice,
  isBusy,
  onSend,
  onStop,
  fileInputRef,
  textareaRef,
}) => {
  const [listening, setListening] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const activeNotice = localNotice || fileNotice || null;

  const dismissNotice = () => {
    setLocalNotice(null);
    onDismissFileNotice?.();
  };

  const ingestFiles = async (files: FileList | File[]) => {
    const { attachments: loaded, rejected } = await readFilesAsAttachments(files);
    if (loaded.length > 0) {
      onAddAttachments(loaded);
    }
    if (rejected.length > 0) {
      setLocalNotice(rejected.map((r) => r.message).join(' '));
    } else {
      dismissNotice();
    }
  };

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as
          | (new () => SpeechRecognitionInstance)
          | undefined
      : undefined;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxPx = parseFloat(getComputedStyle(el).maxHeight) || 150;
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    try {
      await ingestFiles(fileList);
    } finally {
      e.target.value = '';
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = extractClipboardFiles(e.clipboardData);
    if (files.length === 0) return;
    if (isBusy) return;
    e.preventDefault();
    void ingestFiles(files);
  };

  const toggleVoice = () => {
    if (!SpeechRecognitionCtor) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRecognitionCtor();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) {
        onChange(value ? `${value} ${transcript}` : transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isBusy;
  const isRememberDraft = parseRememberCommand(value).isCommand;

  return (
    <div className="composer-outer">
      <div
        className={`composer-dock ${
          mode === 'deep-research'
            ? 'research-active'
            : mode === 'custom-research'
              ? 'custom-research-active'
              : mode === 'interactive-present'
                ? 'present-active'
                : mode === 'image'
                  ? 'image-active'
                  : ''
        }`}
      >
        {activeNotice && (
          <div className="composer-notice" role="alert">
            <AlertCircle size={13} className="composer-notice-icon" />
            <span className="composer-notice-text">{activeNotice}</span>
            <button
              type="button"
              className="composer-notice-close"
              onClick={dismissNotice}
              aria-label="Dismiss attachment warning"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {infoNotice && !activeNotice && (
          <div className="composer-notice composer-notice--info" role="status">
            <Bookmark size={13} className="composer-notice-icon" />
            <span className="composer-notice-text">{infoNotice}</span>
            {onDismissInfoNotice && (
              <button
                type="button"
                className="composer-notice-close"
                onClick={onDismissInfoNotice}
                aria-label="Dismiss notice"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}

        {isRememberDraft && (
          <div className="composer-command-hint">
            <Bookmark size={12} />
            <span>
              <strong>/remember</strong> — saves directly to local Memory (no API call)
            </span>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="composer-attachments">
            {attachments.map((att) => (
              <span key={att.id} className="attachment-chip">
                <Paperclip size={12} />
                <span>{att.name}</span>
                <span style={{ opacity: 0.65 }}>({formatBytes(att.size)})</span>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="composer-input-row">
          <AuroraOrb
            size="sm"
            state={
              isBusy
                ? mode === 'deep-research' ||
                  mode === 'custom-research' ||
                  mode === 'interactive-present'
                  ? 'researching'
                  : 'thinking'
                : 'idle'
            }
          />
          <textarea
            ref={textareaRef}
            className="composer-textarea"
            rows={1}
            placeholder={
              mode === 'deep-research'
                ? 'Describe a topic for Deep Research (charts, report & slides)...'
                : mode === 'custom-research'
                  ? 'Describe custom research & desired interactive report format (files supported)...'
                  : mode === 'interactive-present'
                    ? 'Describe a topic or attach files to build a custom interactive HTML presentation...'
                    : mode === 'academic'
                      ? 'Ask an academic or peer-reviewed research question...'
                      : mode === 'image'
                        ? canEditLastImage && editLastImage && attachments.length === 0
                          ? 'Describe how to edit the last image...'
                          : 'Describe an image to generate, or attach an image to edit...'
                        : 'Ask anything (or request charts, flowcharts & images)...'
            }
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
            disabled={isBusy}
          />
        </div>

        <div className="composer-toolbar">
          <div className="composer-tools-left">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={handleFilePick}
            />
            <button
              type="button"
              className="composer-circle-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Attach files (PDF, images, audio, code)"
              aria-label="Attach files"
              disabled={isBusy}
            >
              <Plus size={17} />
            </button>

            <div className="mode-pills" role="tablist" aria-label="Aurora mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'chat'}
                className={`mode-pill ${mode === 'chat' ? 'active' : ''}`}
                onClick={() => onModeChange('chat')}
                disabled={isBusy}
              >
                <MessageSquare size={12} />
                <span>Chat</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'academic'}
                className={`mode-pill ${mode === 'academic' ? 'active' : ''}`}
                onClick={() => onModeChange('academic')}
                disabled={isBusy}
              >
                <GraduationCap size={13} />
                <span>Academic</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'deep-research'}
                className={`mode-pill ${mode === 'deep-research' ? 'active research' : ''}`}
                onClick={() => onModeChange('deep-research')}
                disabled={isBusy}
              >
                <Sparkles size={12} />
                <span>Deep Research</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'custom-research'}
                className={`mode-pill ${mode === 'custom-research' ? 'active custom-research' : ''}`}
                onClick={() => onModeChange('custom-research')}
                disabled={isBusy}
                title="Freeflow Deep Research that adapts the HTML output format to your request"
              >
                <Compass size={12} />
                <span>CustomResearch</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'interactive-present'}
                className={`mode-pill ${mode === 'interactive-present' ? 'active present' : ''}`}
                onClick={() => onModeChange('interactive-present')}
                disabled={isBusy}
                title="Create custom interactive HTML presentations or courses (supports file inputs)"
              >
                <Presentation size={12} />
                <span>InteractivePresent</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'image'}
                className={`mode-pill ${mode === 'image' ? 'active image' : ''}`}
                onClick={() => onModeChange('image')}
                disabled={isBusy}
              >
                <ImageIcon size={12} />
                <span>Image</span>
              </button>
            </div>

            {mode === 'image' ? (
              <>
                <select
                  className="composer-select"
                  value={imageAspectRatio}
                  onChange={(e) =>
                    onImageAspectRatioChange(e.target.value as ImageAspectRatio)
                  }
                  title="Generated image aspect ratio"
                  disabled={isBusy}
                >
                  <option value="auto">Ratio: Auto</option>
                  <option value="1:1">Ratio: 1:1</option>
                  <option value="16:9">Ratio: 16:9</option>
                  <option value="4:3">Ratio: 4:3</option>
                  <option value="3:2">Ratio: 3:2</option>
                  <option value="9:16">Ratio: 9:16</option>
                  <option value="3:4">Ratio: 3:4</option>
                </select>

                <select
                  className="composer-select"
                  value={imageModel}
                  onChange={(e) => onImageModelChange(e.target.value as ImageModelId)}
                  title="Gemini image generation model"
                  disabled={isBusy}
                >
                  {IMAGE_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>

                {canEditLastImage && attachments.length === 0 && (
                  <button
                    type="button"
                    className={`mode-pill composer-toggle-pill ${editLastImage ? 'active image' : ''}`}
                    onClick={onToggleEditLastImage}
                    title="Use the last generated image as a reference for editing"
                    disabled={isBusy}
                  >
                    <Wand2 size={12} />
                    <span>Edit Last Image</span>
                  </button>
                )}
              </>
            ) : mode === 'interactive-present' ? (
              <>
                <select
                  className="composer-select"
                  value={interactivePresentStyle}
                  onChange={(e) =>
                    onInteractivePresentStyleChange(
                      e.target.value as InteractivePresentStyle
                    )
                  }
                  title="Choose interactive presentation paradigm"
                  disabled={isBusy}
                >
                  <option value="auto">Style: Auto (Dynamic)</option>
                  <option value="slides">Style: Slide Deck</option>
                  <option value="course">Style: Interactive Course</option>
                </select>

                <button
                  type="button"
                  className={`mode-pill composer-toggle-pill ${interactivePresentQuizzes ? 'active present' : ''}`}
                  onClick={onToggleInteractivePresentQuizzes}
                  title="Include interactive quizzes, flashcards, and self-checks"
                  disabled={isBusy}
                >
                  <HelpCircle size={12} />
                  <span>Quizzes</span>
                </button>
              </>
            ) : mode === 'custom-research' ? (
              <>
                <select
                  className="composer-select"
                  value={deepResearchEngine}
                  onChange={(e) =>
                    onDeepResearchEngineChange(e.target.value as DeepResearchEngine)
                  }
                  title="Choose research execution engine"
                  disabled={isBusy}
                >
                  <option value="hydrogen-fast">Engine: Fast Parallel (~45s)</option>
                  <option value="gemini-agent">Engine: AuroraAI Agent (up to 45m)</option>
                </select>

                <select
                  className="composer-select"
                  value={customResearchStyle}
                  onChange={(e) =>
                    onCustomResearchStyleChange(e.target.value as CustomResearchStyle)
                  }
                  title="Preferred adaptive HTML output style"
                  disabled={isBusy}
                >
                  <option value="auto">Output: Auto (Adapt to Prompt)</option>
                  <option value="interactive-app">Output: Interactive App / Q&amp;A</option>
                  <option value="editorial-dossier">Output: Editorial Dossier</option>
                  <option value="visual-briefing">Output: Visual Briefing</option>
                </select>

                <button
                  type="button"
                  className={`mode-pill composer-toggle-pill ${academicDeepResearch ? 'active' : ''}`}
                  onClick={onToggleAcademicDeepResearch}
                  title="Prioritize 16+ academic databases during CustomResearch"
                  disabled={isBusy}
                >
                  <GraduationCap size={12} />
                  <span>Scholar Focus</span>
                </button>
              </>
            ) : mode !== 'deep-research' ? (
              <select
                className="composer-select"
                value={thinkingLevel}
                onChange={(e) => onThinkingLevelChange(e.target.value as ThinkingLevel)}
                title="AuroraAI thinking level"
                disabled={isBusy}
              >
                <option value="minimal">Think: Minimal</option>
                <option value="low">Think: Low</option>
                <option value="medium">Think: Medium</option>
                <option value="high">Think: High</option>
                <option value="xhigh">Think: XHigh</option>
              </select>
            ) : (
              <>
                <select
                  className="composer-select"
                  value={deepResearchEngine}
                  onChange={(e) =>
                    onDeepResearchEngineChange(e.target.value as DeepResearchEngine)
                  }
                  title="Choose Deep Research execution engine"
                  disabled={isBusy}
                >
                  <option value="hydrogen-fast">Engine: Fast Parallel (~45s)</option>
                  <option value="gemini-agent">Engine: AuroraAI Agent (up to 45m)</option>
                </select>

                <select
                  className="composer-select"
                  value={reportFormatChoice}
                  onChange={(e) =>
                    onReportFormatChoiceChange(e.target.value as ReportFormatChoice)
                  }
                  title="Preferred Deep Research output format"
                  disabled={isBusy}
                >
                  <option value="ask">Output: Let Me Choose</option>
                  <option value="slides">Output: HTML Slide Deck</option>
                  <option value="report">Output: Interactive Report</option>
                  <option value="pdf">Output: PDF Report</option>
                </select>

                <button
                  type="button"
                  className={`mode-pill composer-toggle-pill ${academicDeepResearch ? 'active' : ''}`}
                  onClick={onToggleAcademicDeepResearch}
                  title="Prioritize 16+ academic databases during Deep Research"
                  disabled={isBusy}
                >
                  <GraduationCap size={12} />
                  <span>Scholar Focus</span>
                </button>
              </>
            )}
          </div>

          <div className="composer-tools-right">
            {SpeechRecognitionCtor && (
              <button
                type="button"
                className={`composer-circle-btn ${listening ? 'listening' : ''}`}
                onClick={toggleVoice}
                title={listening ? 'Stop voice input' : 'Voice input'}
                aria-label="Voice input"
                disabled={isBusy}
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}

            {isBusy ? (
              <button
                type="button"
                className="send-circle-btn stop"
                onClick={onStop}
                title="Stop generating"
                aria-label="Stop"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                className="send-circle-btn"
                onClick={onSend}
                disabled={!canSend}
                title="Send message"
                aria-label="Send message"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
