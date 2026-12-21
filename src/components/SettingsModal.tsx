import React, { useRef, useState } from 'react';
import { KeyRound, Lock, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import {
  ApiSettings,
  DeepResearchAgentId,
  DeepResearchEngine,
  ImageAspectRatio,
  ImageModelId,
  ReportFormatChoice,
  ReportTheme,
  ThinkingLevel,
} from '../types/aurora';
import { IMAGE_MODEL_OPTIONS } from '../lib/imageGen';
import { ServerKeyFlags } from '../lib/auth';
import {
  DEFAULT_SETTINGS,
  KeyEditMode,
  clearSavedKeys,
  parseKeysJson,
  resolveWriteOnlyKey,
} from '../lib/storage';

interface SettingsModalProps {
  open: boolean;
  settings: ApiSettings;
  serverKeys?: ServerKeyFlags;
  onSave: (next: ApiSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  serverKeys,
  onSave,
  onClose,
}) => {
  const hasExistingGemini = Boolean(settings.geminiKey.trim());
  const hasExistingTavily = Boolean(settings.tavilyKey.trim());

  // Non-secret preferences only; existing keys are never copied into editable/viewable inputs.
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(settings.thinkingLevel);
  const [deepResearchEngine, setDeepResearchEngine] = useState<DeepResearchEngine>(
    settings.deepResearchEngine || 'hydrogen-fast'
  );
  const [deepResearchAgent, setDeepResearchAgent] = useState<DeepResearchAgentId>(
    settings.deepResearchAgent
  );
  const [defaultReportFormat, setDefaultReportFormat] = useState<ReportFormatChoice>(
    settings.defaultReportFormat
  );
  const [defaultReportTheme, setDefaultReportTheme] = useState<ReportTheme>(
    settings.defaultReportTheme
  );
  const [imageModel, setImageModel] = useState<ImageModelId>(
    settings.imageModel || DEFAULT_SETTINGS.imageModel
  );
  const [defaultImageAspectRatio, setDefaultImageAspectRatio] = useState<ImageAspectRatio>(
    settings.defaultImageAspectRatio || DEFAULT_SETTINGS.defaultImageAspectRatio
  );
  const [rememberKeys, setRememberKeys] = useState(settings.rememberKeys);

  // Write-only state for Gemini key
  const [geminiMode, setGeminiMode] = useState<KeyEditMode>(
    hasExistingGemini ? 'saved' : 'replacing'
  );
  const [newGeminiKey, setNewGeminiKey] = useState('');
  const [importedGeminiKey, setImportedGeminiKey] = useState('');

  // Write-only state for Tavily key
  const [tavilyMode, setTavilyMode] = useState<KeyEditMode>(
    hasExistingTavily ? 'saved' : 'replacing'
  );
  const [newTavilyKey, setNewTavilyKey] = useState('');
  const [importedTavilyKey, setImportedTavilyKey] = useState('');

  const [jsonNotice, setJsonNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const jsonFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseKeysJson(String(reader.result || ''));
        setImportedGeminiKey(parsed.geminiKey);
        setNewGeminiKey('');
        setGeminiMode('replacing');

        if (parsed.tavilyKey) {
          setImportedTavilyKey(parsed.tavilyKey);
          setNewTavilyKey('');
          setTavilyMode('replacing');
        }

        setJsonNotice({
          type: 'ok',
          text: parsed.tavilyKey
            ? 'Staged Gemini & Tavily keys from JSON (hidden). Click Save Settings to apply.'
            : 'Staged Gemini key from JSON (hidden). Click Save Settings to apply.',
        });
      } catch (err) {
        setJsonNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Invalid JSON file',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearAllKeys = () => {
    clearSavedKeys();
    setGeminiMode('cleared');
    setTavilyMode('cleared');
    setNewGeminiKey('');
    setNewTavilyKey('');
    setImportedGeminiKey('');
    setImportedTavilyKey('');
    setRememberKeys(false);
    onSave({
      ...settings,
      geminiKey: '',
      tavilyKey: '',
      rememberKeys: false,
      model: DEFAULT_SETTINGS.model,
      thinkingLevel,
      deepResearchEngine,
      deepResearchAgent,
      defaultReportFormat,
      defaultReportTheme,
      imageModel,
      defaultImageAspectRatio,
    });
    setJsonNotice({
      type: 'ok',
      text: 'Removed all saved browser API keys immediately.',
    });
  };

  const handleSave = () => {
    const finalGeminiKey = resolveWriteOnlyKey({
      existingKey: settings.geminiKey,
      mode: geminiMode,
      replacementKey: importedGeminiKey || newGeminiKey,
    });
    const finalTavilyKey = resolveWriteOnlyKey({
      existingKey: settings.tavilyKey,
      mode: tavilyMode,
      replacementKey: importedTavilyKey || newTavilyKey,
    });

    onSave({
      geminiKey: finalGeminiKey,
      tavilyKey: finalTavilyKey,
      model: DEFAULT_SETTINGS.model,
      thinkingLevel,
      deepResearchEngine,
      deepResearchAgent,
      defaultReportFormat,
      defaultReportTheme,
      imageModel,
      defaultImageAspectRatio,
      rememberKeys,
    });
    onClose();
  };

  const renderWriteOnlyKeyField = (opts: {
    id: string;
    label: string;
    placeholder: string;
    hasExisting: boolean;
    serverActive?: boolean;
    serverBannerText: string;
    mode: KeyEditMode;
    setMode: (m: KeyEditMode) => void;
    newVal: string;
    setNewVal: (v: string) => void;
    importedVal: string;
    clearImported: () => void;
    rightLink?: React.ReactNode;
  }) => {
    return (
      <div className="field-group">
        <label className="field-label" htmlFor={opts.id}>
          <span>{opts.label}</span>
          {opts.rightLink}
        </label>

        {opts.serverActive && opts.mode !== 'saved' && !opts.importedVal && !opts.newVal.trim() && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12,
              padding: '7px 11px',
              borderRadius: 10,
              background: 'rgba(52, 211, 153, 0.12)',
              border: '1px solid rgba(52, 211, 153, 0.28)',
              color: 'var(--accent-emerald)',
            }}
          >
            <ShieldCheck size={14} />
            <span>{opts.serverBannerText}</span>
          </div>
        )}

        {opts.importedVal ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 13px',
              borderRadius: 13,
              background: 'rgba(52, 211, 153, 0.1)',
              border: '1px solid rgba(52, 211, 153, 0.3)',
              fontSize: 12.5,
              color: 'var(--accent-emerald)',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Lock size={14} />
              <span>New key staged from JSON (hidden) — Save to apply</span>
            </span>
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={() => {
                opts.clearImported();
                opts.setMode(opts.hasExisting ? 'saved' : 'replacing');
              }}
            >
              Cancel
            </button>
          </div>
        ) : opts.mode === 'saved' && opts.hasExisting ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 13px',
              borderRadius: 13,
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(145, 204, 255, 0.24)',
              fontSize: 12.5,
              color: 'var(--text-secondary)',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Lock size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
              <span>Key saved • Hidden for safety (cannot be viewed again)</span>
            </span>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => {
                  opts.setNewVal('');
                  opts.setMode('replacing');
                }}
              >
                <RotateCcw size={12} />
                <span>Replace</span>
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '5px 10px', fontSize: 12, color: 'var(--accent-danger)' }}
                onClick={() => {
                  opts.setNewVal('');
                  opts.setMode('cleared');
                }}
              >
                <Trash2 size={12} />
                <span>Remove</span>
              </button>
            </div>
          </div>
        ) : opts.mode === 'cleared' ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 13px',
              borderRadius: 13,
              background: 'rgba(251, 113, 133, 0.09)',
              border: '1px solid rgba(251, 113, 133, 0.28)',
              fontSize: 12.5,
              color: '#fda4af',
            }}
          >
            <span>Key cleared — click Save Settings to apply, or enter a new key.</span>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => opts.setMode('replacing')}
              >
                Enter New Key
              </button>
              {opts.hasExisting && (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={() => opts.setMode('saved')}
                >
                  Keep Saved
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id={opts.id}
              className="field-input"
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              placeholder={opts.hasExisting ? 'Enter replacement key (write-only)...' : opts.placeholder}
              value={opts.newVal}
              onChange={(e) => opts.setNewVal(e.target.value)}
            />
            {opts.hasExisting && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  opts.setNewVal('');
                  opts.setMode('saved');
                }}
              >
                Cancel
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Aurora Settings">
      <div className="modal-card">
        <div className="modal-head">
          <div className="modal-title">
            <KeyRound size={20} style={{ color: 'var(--accent-cyan)' }} />
            <span>Aurora Configuration</span>
          </div>
          <button
            type="button"
            className="glass-icon-btn"
            style={{ width: 34, height: 34 }}
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={16} />
          </button>
        </div>

        <div className="json-dropzone">
          <div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              Import Legacy Keys JSON
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Supports Aurora&apos;s <code>{`{"gemini": "...", "tavily": "..."}`}</code> file.
            </div>
          </div>
          <input
            ref={jsonFileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleJsonUpload}
          />
          <button
            type="button"
            className="btn-ghost"
            onClick={() => jsonFileRef.current?.click()}
          >
            <Upload size={14} />
            <span>Choose JSON</span>
          </button>
        </div>

        {jsonNotice && (
          <div
            style={{
              fontSize: 12.5,
              padding: '8px 12px',
              borderRadius: 10,
              background:
                jsonNotice.type === 'ok'
                  ? 'rgba(52, 211, 153, 0.12)'
                  : 'rgba(251, 113, 133, 0.14)',
              color: jsonNotice.type === 'ok' ? 'var(--accent-emerald)' : 'var(--accent-danger)',
            }}
          >
            {jsonNotice.text}
          </div>
        )}

        {renderWriteOnlyKeyField({
          id: 'geminiKeyInput',
          label: `Gemini API Key ${serverKeys?.gemini ? '(Optional Override — Server Key Active)' : '(Required)'}`,
          placeholder: serverKeys?.gemini ? 'Optional personal override...' : 'AIza...',
          hasExisting: hasExistingGemini,
          serverActive: serverKeys?.gemini,
          serverBannerText:
            'Managed securely by Vercel server (PIN-protected). Leave blank to use it.',
          mode: geminiMode,
          setMode: setGeminiMode,
          newVal: newGeminiKey,
          setNewVal: setNewGeminiKey,
          importedVal: importedGeminiKey,
          clearImported: () => setImportedGeminiKey(''),
          rightLink: (
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent-coral)', fontSize: 11.5, textDecoration: 'none' }}
            >
              Get key
            </a>
          ),
        })}

        {renderWriteOnlyKeyField({
          id: 'tavilyKeyInput',
          label: `Tavily API Key ${serverKeys?.tavily ? '(Optional Override — Server Key Active)' : '(Optional — Unlocks 16-Domain Academic Search)'}`,
          placeholder: 'tvly-... (optional; Gemini native Google Search works without it)',
          hasExisting: hasExistingTavily,
          serverActive: serverKeys?.tavily,
          serverBannerText: 'Server-side Tavily Academic key active behind your PIN.',
          mode: tavilyMode,
          setMode: setTavilyMode,
          newVal: newTavilyKey,
          setNewVal: setNewTavilyKey,
          importedVal: importedTavilyKey,
          clearImported: () => setImportedTavilyKey(''),
        })}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="field-group">
            <span className="field-label">AI Engine</span>
            <div
              className="field-input"
              style={{ display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' }}
            >
              AuroraAI
            </div>
            <span className="field-hint">Managed automatically by Aurora</span>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="thinkSelect">
              Default Thinking Level
            </label>
            <select
              id="thinkSelect"
              className="field-select"
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as ThinkingLevel)}
            >
              <option value="minimal">Minimal</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High (Default)</option>
              <option value="xhigh">XHigh</option>
            </select>
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="drEngineSelect">
            Default Deep Research Engine
          </label>
          <select
            id="drEngineSelect"
            className="field-select"
            value={deepResearchEngine}
            onChange={(e) => setDeepResearchEngine(e.target.value as DeepResearchEngine)}
          >
            <option value="hydrogen-fast">
              Fast Parallel (AuroraAI — ~45s, live sources)
            </option>
            <option value="gemini-agent">
              AuroraAI Deep Research Agent (2–6 min autonomous crawl)
            </option>
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="drAgentSelect">
              Deep Research Agent Profile
            </label>
            <select
              id="drAgentSelect"
              className="field-select"
              value={deepResearchAgent}
              onChange={(e) =>
                setDeepResearchAgent(e.target.value as DeepResearchAgentId)
              }
            >
              <option value="deep-research-preview-04-2026">Deep Research Standard</option>
              <option value="deep-research-max-preview-04-2026">Deep Research Max</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="drFormatSelect">
              Default Report Format
            </label>
            <select
              id="drFormatSelect"
              className="field-select"
              value={defaultReportFormat}
              onChange={(e) =>
                setDefaultReportFormat(e.target.value as ReportFormatChoice)
              }
            >
              <option value="ask">Let Me Choose Each Time</option>
              <option value="slides">Interactive HTML Slide Deck</option>
              <option value="report">Interactive HTML Report</option>
              <option value="pdf">PDF Report</option>
            </select>
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="themeSelect">
            Default Artifact Visual Theme
          </label>
          <select
            id="themeSelect"
            className="field-select"
            value={defaultReportTheme}
            onChange={(e) => setDefaultReportTheme(e.target.value as ReportTheme)}
          >
            <option value="aurora-cobalt">Aurora Cobalt (Dark Midnight Blue)</option>
            <option value="editorial-ivory">Editorial Ivory (Clean Light)</option>
            <option value="obsidian-mono">Obsidian Mono (Minimal Dark)</option>
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="imageModelSelect">
              Default Image Model
            </label>
            <select
              id="imageModelSelect"
              className="field-select"
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value as ImageModelId)}
            >
              {IMAGE_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="imageRatioSelect">
              Default Aspect Ratio
            </label>
            <select
              id="imageRatioSelect"
              className="field-select"
              value={defaultImageAspectRatio}
              onChange={(e) =>
                setDefaultImageAspectRatio(e.target.value as ImageAspectRatio)
              }
            >
              <option value="auto">Auto</option>
              <option value="1:1">1:1 (Square)</option>
              <option value="16:9">16:9 (Widescreen)</option>
              <option value="4:3">4:3 (Standard)</option>
              <option value="3:2">3:2 (Photo)</option>
              <option value="9:16">9:16 (Portrait)</option>
              <option value="3:4">3:4 (Vertical)</option>
            </select>
          </div>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rememberKeys}
            onChange={(e) => setRememberKeys(e.target.checked)}
          />
          <span>Remember API keys in browser localStorage (client-side only)</span>
        </label>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            paddingTop: 6,
          }}
        >
          <button type="button" className="btn-ghost" onClick={handleClearAllKeys}>
            <Trash2 size={14} />
            <span>Clear Keys</span>
          </button>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={handleSave}>
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
