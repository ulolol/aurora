import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  GraduationCap,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  Attachment,
  ChatMode,
  DeepResearchEngine,
  ReportFormatChoice,
  ThinkingLevel,
} from '../types/aurora';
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
  attachments: Attachment[];
  onAddAttachments: (files: Attachment[]) => void;
  onRemoveAttachment: (id: string) => void;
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
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  isBusy,
  onSend,
  onStop,
  fileInputRef,
  textareaRef,
}) => {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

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
    el.style.height = `${Math.min(el.scrollHeight, 170)}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const readPromises = Array.from(fileList).map(
      (file) =>
        new Promise<Attachment>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            resolve({
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              base64,
            });
          };
          reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
          reader.readAsDataURL(file);
        })
    );

    try {
      const loaded = await Promise.all(readPromises);
      onAddAttachments(loaded);
    } finally {
      e.target.value = '';
    }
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

  return (
    <div className="composer-outer">
      <div className={`composer-dock ${mode === 'deep-research' ? 'research-active' : ''}`}>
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
                ? mode === 'deep-research'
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
                : mode === 'academic'
                  ? 'Ask an academic or peer-reviewed research question...'
                  : 'Ask anything...'
            }
            value={value}
            onChange={(e) => onChange(e.target.value)}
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
            </div>

            {mode !== 'deep-research' ? (
              <select
                className="composer-select"
                value={thinkingLevel}
                onChange={(e) => onThinkingLevelChange(e.target.value as ThinkingLevel)}
                title="Gemini 4 Hydrogen thinking level"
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
                  <option value="gemini-agent">Engine: Gemini Agent (2–6m)</option>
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
                  className={`mode-pill ${academicDeepResearch ? 'active' : ''}`}
                  style={{
                    border: '1px solid var(--border-glass)',
                    background: academicDeepResearch
                      ? 'rgba(47, 125, 246, 0.34)'
                      : 'rgba(255, 255, 255, 0.06)',
                  }}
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
