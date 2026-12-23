import React, { useRef, useState } from 'react';
import {
  Archive,
  Bookmark,
  Check,
  Download,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ApiSettings,
  AuroraSpace,
  Conversation,
  DeepResearchAgentId,
  DeepResearchEngine,
  ImageAspectRatio,
  ImageModelId,
  MemoryItem,
  ReportFormatChoice,
  ReportTheme,
  ThinkingLevel,
} from '../types/aurora';
import { IMAGE_MODEL_OPTIONS } from '../lib/imageGen';
import { ServerKeyFlags } from '../lib/auth';
import { downloadTextFile } from '../lib/generators/shared';
import {
  DEFAULT_SETTINGS,
  ImportBackupResult,
  KeyEditMode,
  clearSavedKeys,
  exportWorkspaceBackup,
  importWorkspaceBackup,
  parseKeysJson,
  resolveWriteOnlyKey,
} from '../lib/storage';

interface SettingsModalProps {
  open: boolean;
  settings: ApiSettings;
  conversations: Conversation[];
  spaces: AuroraSpace[];
  memories: MemoryItem[];
  serverKeys?: ServerKeyFlags;
  onSave: (next: ApiSettings) => void;
  onImportBackup: (result: ImportBackupResult) => void;
  onAddMemory: (text: string, source: MemoryItem['source']) => { added: boolean; duplicate?: boolean };
  onUpdateMemory: (id: string, nextText: string) => void;
  onToggleMemory: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  conversations,
  spaces,
  memories,
  serverKeys,
  onSave,
  onImportBackup,
  onAddMemory,
  onUpdateMemory,
  onToggleMemory,
  onDeleteMemory,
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
  const [memoryEnabled, setMemoryEnabled] = useState<boolean>(
    settings.memoryEnabled !== false
  );
  const [rememberKeys, setRememberKeys] = useState(settings.rememberKeys);

  const [newMemoryText, setNewMemoryText] = useState('');
  const [memoryNotice, setMemoryNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');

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
  const [backupNotice, setBackupNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const jsonFileRef = useRef<HTMLInputElement | null>(null);
  const backupFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleExportBackup = () => {
    try {
      const json = exportWorkspaceBackup(conversations, settings, {
        spaces,
        memories,
      });
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        `aurora-backup-${dateStamp}.json`,
        json,
        'application/json;charset=utf-8'
      );
      setBackupNotice({
        type: 'ok',
        text: `Exported ${conversations.length} conversation${
          conversations.length === 1 ? '' : 's'
        }, ${spaces.length} Space${spaces.length === 1 ? '' : 's'}, ${
          memories.length
        } memor${memories.length === 1 ? 'y' : 'ies'} & preferences (API keys excluded).`,
      });
    } catch (err) {
      setBackupNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to export backup.',
      });
    }
  };

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const result = importWorkspaceBackup(
          String(reader.result || ''),
          conversations,
          settings,
          { spaces, memories }
        );
        // Sync local modal preference fields so Save Settings won't overwrite imported prefs
        setThinkingLevel(result.settings.thinkingLevel);
        setDeepResearchEngine(result.settings.deepResearchEngine);
        setDeepResearchAgent(result.settings.deepResearchAgent);
        setDefaultReportFormat(result.settings.defaultReportFormat);
        setDefaultReportTheme(result.settings.defaultReportTheme);
        setImageModel(result.settings.imageModel);
        setDefaultImageAspectRatio(result.settings.defaultImageAspectRatio);
        setMemoryEnabled(result.settings.memoryEnabled !== false);

        onImportBackup(result);
        const prefsSuffix =
          result.appliedPreferences.length > 0
            ? `, ${result.appliedPreferences.length} preference${
                result.appliedPreferences.length === 1 ? '' : 's'
              } applied`
            : '';
        const spacesSuffix =
          result.spacesAddedCount + result.spacesUpdatedCount > 0
            ? `, ${result.spacesAddedCount} Space${
                result.spacesAddedCount === 1 ? '' : 's'
              } added/${result.spacesUpdatedCount} updated`
            : '';
        const memSuffix =
          result.memoriesAddedCount + result.memoriesUpdatedCount > 0
            ? `, ${result.memoriesAddedCount} memor${
                result.memoriesAddedCount === 1 ? 'y' : 'ies'
              } added/${result.memoriesUpdatedCount} updated`
            : '';
        setBackupNotice({
          type: 'ok',
          text: `Backup merged: ${result.addedCount} added, ${result.updatedCount} updated, ${result.unchangedCount} kept${spacesSuffix}${memSuffix}${prefsSuffix}. Saved API keys untouched.`,
        });
      } catch (err) {
        setBackupNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Invalid backup JSON file.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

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
      memoryEnabled,
    });
    setJsonNotice({
      type: 'ok',
      text: 'Removed all saved browser API keys immediately.',
    });
  };

  const handleAddMemorySubmit = () => {
    const trimmed = newMemoryText.trim();
    if (!trimmed) return;
    const res = onAddMemory(trimmed, 'manual');
    setNewMemoryText('');
    if (res.duplicate) {
      setMemoryNotice({ type: 'ok', text: 'That memory is already saved (refreshed).' });
    } else if (res.added) {
      setMemoryNotice({ type: 'ok', text: 'Saved to local Memory.' });
    }
  };

  const handleSaveMemoryEdit = (id: string) => {
    const trimmed = editingMemoryText.trim();
    if (!trimmed) return;
    onUpdateMemory(id, trimmed);
    setEditingMemoryId(null);
    setEditingMemoryText('');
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
      memoryEnabled,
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
          <div className="settings-banner">
            <ShieldCheck size={14} />
            <span>{opts.serverBannerText}</span>
          </div>
        )}

        {opts.importedVal ? (
          <div className="settings-key-row settings-key-row--staged">
            <span style={{ display: 'flex', alignItems: 'center', gap: 'calc(7px * var(--ui-scale))' }}>
              <Lock size={14} />
              <span>New key staged from JSON (hidden) — Save to apply</span>
            </span>
            <button
              type="button"
              className="btn-ghost settings-mini-btn"
              onClick={() => {
                opts.clearImported();
                opts.setMode(opts.hasExisting ? 'saved' : 'replacing');
              }}
            >
              Cancel
            </button>
          </div>
        ) : opts.mode === 'saved' && opts.hasExisting ? (
          <div className="settings-key-row settings-key-row--saved">
            <span style={{ display: 'flex', alignItems: 'center', gap: 'calc(7px * var(--ui-scale))' }}>
              <Lock size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
              <span>Key saved • Hidden for safety (cannot be viewed again)</span>
            </span>
            <div style={{ display: 'flex', gap: 'calc(6px * var(--ui-scale))', flexShrink: 0 }}>
              <button
                type="button"
                className="btn-ghost settings-mini-btn"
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
                className="btn-ghost settings-mini-btn"
                style={{ color: 'var(--accent-danger)' }}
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
          <div className="settings-key-row settings-key-row--cleared">
            <span>Key cleared — click Save Settings to apply, or enter a new key.</span>
            <div style={{ display: 'flex', gap: 'calc(6px * var(--ui-scale))', flexShrink: 0 }}>
              <button
                type="button"
                className="btn-ghost settings-mini-btn"
                onClick={() => opts.setMode('replacing')}
              >
                Enter New Key
              </button>
              {opts.hasExisting && (
                <button
                  type="button"
                  className="btn-ghost settings-mini-btn"
                  onClick={() => opts.setMode('saved')}
                >
                  Keep Saved
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 'calc(7px * var(--ui-scale))' }}>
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
            className="glass-icon-btn glass-icon-btn--md"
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
            <div className="settings-sub-hint">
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
            className={`settings-notice ${
              jsonNotice.type === 'ok' ? 'settings-notice--ok' : 'settings-notice--err'
            }`}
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
              className="settings-link"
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

        <div className="settings-grid-2">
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
              AuroraAI Deep Research Agent (autonomous crawl, up to 45 min)
            </option>
          </select>
        </div>

        <div className="settings-grid-2">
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
            Visual Theme (Workspace &amp; Artifacts)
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

        <div className="settings-grid-2">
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

        <div className="memory-card">
          <div className="memory-card-head">
            <div className="backup-card-info">
              <div className="backup-card-title">
                <Bookmark size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
                <span>Client-Side Memory</span>
                <span className="memory-count-badge">{memories.length}</span>
              </div>
              <div className="settings-sub-hint">
                Saved locally in your browser. Tip: use <code>/remember &lt;fact&gt;</code> in chat without burning an API call.
              </div>
            </div>
            <label className="memory-toggle-label">
              <input
                type="checkbox"
                checked={memoryEnabled}
                onChange={(e) => setMemoryEnabled(e.target.checked)}
              />
              <span>{memoryEnabled ? 'Enabled' : 'Paused'}</span>
            </label>
          </div>

          <div className="memory-add-row">
            <input
              type="text"
              className="field-input"
              maxLength={600}
              placeholder="Add a fact, preference, or constraint to remember..."
              value={newMemoryText}
              onChange={(e) => setNewMemoryText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddMemorySubmit();
                }
              }}
            />
            <button
              type="button"
              className="btn-ghost settings-mini-btn"
              onClick={handleAddMemorySubmit}
              disabled={!newMemoryText.trim()}
            >
              <Plus size={13} />
              <span>Add</span>
            </button>
          </div>

          {memoryNotice && (
            <div
              className={`settings-notice ${
                memoryNotice.type === 'ok' ? 'settings-notice--ok' : 'settings-notice--err'
              }`}
            >
              {memoryNotice.text}
            </div>
          )}

          {memories.length === 0 ? (
            <div className="memory-empty">
              No memories saved yet. Add one above, click Remember on any message, or type <code>/remember</code>.
            </div>
          ) : (
            <div className="memory-list">
              {memories.map((mem) => {
                const isEditing = editingMemoryId === mem.id;
                return (
                  <div
                    key={mem.id}
                    className={`memory-item-row ${mem.enabled ? '' : 'is-disabled'}`}
                  >
                    <input
                      type="checkbox"
                      className="memory-item-check"
                      checked={mem.enabled}
                      onChange={() => onToggleMemory(mem.id)}
                      aria-label={`Toggle memory: ${mem.text}`}
                    />
                    {isEditing ? (
                      <div className="memory-edit-wrap">
                        <input
                          type="text"
                          className="field-input memory-edit-input"
                          maxLength={600}
                          value={editingMemoryText}
                          onChange={(e) => setEditingMemoryText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveMemoryEdit(mem.id);
                            } else if (e.key === 'Escape') {
                              setEditingMemoryId(null);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="sidebar-item-action"
                          onClick={() => handleSaveMemoryEdit(mem.id)}
                          aria-label="Save memory"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          type="button"
                          className="sidebar-item-action"
                          onClick={() => setEditingMemoryId(null)}
                          aria-label="Cancel memory edit"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="memory-item-body">
                          <span className="memory-item-text">{mem.text}</span>
                          {mem.source && (
                            <span className="memory-item-source">
                              {mem.source === 'command'
                                ? '/remember'
                                : mem.source === 'message'
                                  ? 'Message'
                                  : 'Manual'}
                            </span>
                          )}
                        </div>
                        <div className="memory-item-actions">
                          <button
                            type="button"
                            className="sidebar-item-action"
                            aria-label="Edit memory"
                            title="Edit"
                            onClick={() => {
                              setEditingMemoryId(mem.id);
                              setEditingMemoryText(mem.text);
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="sidebar-item-action sidebar-item-action--delete"
                            aria-label="Delete memory"
                            title="Delete"
                            onClick={() => onDeleteMemory(mem.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="backup-card">
          <div className="backup-card-info">
            <div className="backup-card-title">
              <Archive size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
              <span>Workspace Backup</span>
            </div>
            <div className="settings-sub-hint">
              Export or merge chats &amp; preferences as JSON. API keys are never included or overwritten.
            </div>
          </div>
          <div className="backup-card-actions">
            <button
              type="button"
              className="btn-ghost settings-mini-btn"
              onClick={handleExportBackup}
            >
              <Download size={13} />
              <span>Export Backup</span>
            </button>
            <input
              ref={backupFileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportBackupFile}
            />
            <button
              type="button"
              className="btn-ghost settings-mini-btn"
              onClick={() => backupFileRef.current?.click()}
            >
              <Upload size={13} />
              <span>Import Backup</span>
            </button>
          </div>
        </div>

        {backupNotice && (
          <div
            className={`settings-notice ${
              backupNotice.type === 'ok' ? 'settings-notice--ok' : 'settings-notice--err'
            }`}
          >
            {backupNotice.text}
          </div>
        )}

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
