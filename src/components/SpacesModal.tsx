import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  Code2,
  FileText,
  GraduationCap,
  Layers,
  PenTool,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AuroraSpace } from '../types/aurora';
import {
  MAX_SPACE_FILE_BYTES,
  MAX_SPACE_FILE_TEXT_CHARS,
  StoredSpaceFile,
  deleteSpaceFile,
  getSpaceFiles,
  isTextLikeSpaceFile,
  saveSpaceFile,
} from '../lib/mediaStore';
import { inferMimeType } from '../lib/files';
import { formatBytes } from '../lib/storage';
import {
  SPACE_COLOR_OPTIONS,
  SPACE_ICON_OPTIONS,
  SPACE_TEMPLATES,
  SpaceColorKey,
  SpaceIconKey,
  SpaceTemplate,
  createSpaceFromTemplate,
  resolveSpaceColorKey,
} from '../lib/spaces';

export const SpaceGlyph: React.FC<{ icon?: string; size?: number }> = ({
  icon,
  size = 14,
}) => {
  switch (icon) {
    case 'code':
      return <Code2 size={size} />;
    case 'graduation-cap':
      return <GraduationCap size={size} />;
    case 'briefcase':
      return <Briefcase size={size} />;
    case 'pen-tool':
      return <PenTool size={size} />;
    default:
      return <Sparkles size={size} />;
  }
};

interface SpacesModalProps {
  open: boolean;
  spaces: AuroraSpace[];
  activeSpaceId: string | null;
  onSelectActive: (spaceId: string | null) => void;
  onSaveSpace: (space: AuroraSpace) => void;
  onDeleteSpace: (spaceId: string) => void;
  onClose: () => void;
}

export const SpacesModal: React.FC<SpacesModalProps> = ({
  open,
  spaces,
  activeSpaceId,
  onSelectActive,
  onSaveSpace,
  onDeleteSpace,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string | 'new'>(() =>
    activeSpaceId && spaces.some((s) => s.id === activeSpaceId)
      ? activeSpaceId
      : spaces[0]?.id || 'new'
  );
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<SpaceIconKey>('sparkles');
  const [color, setColor] = useState<SpaceColorKey>('cyan');
  const [customInstructions, setCustomInstructions] = useState('');
  const [files, setFiles] = useState<StoredSpaceFile[]>([]);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedSpace =
    selectedId !== 'new' ? spaces.find((s) => s.id === selectedId) ?? null : null;

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    setConfirmDelete(false);
    if (selectedId === 'new') {
      setName('');
      setDescription('');
      setIcon('sparkles');
      setColor('cyan');
      setCustomInstructions('');
      setFiles([]);
      return;
    }
    const found = spaces.find((s) => s.id === selectedId);
    if (!found) {
      setSelectedId(spaces[0]?.id || 'new');
      return;
    }
    setName(found.name);
    setDescription(found.description || '');
    setIcon((found.icon as SpaceIconKey) || 'sparkles');
    setColor(resolveSpaceColorKey(found.color));
    setCustomInstructions(found.customInstructions || '');
  }, [open, selectedId, spaces]);

  useEffect(() => {
    if (!open || !selectedSpace) {
      setFiles([]);
      return;
    }
    let active = true;
    void getSpaceFiles(selectedSpace.id).then((list) => {
      if (active) setFiles(list);
    });
    return () => {
      active = false;
    };
  }, [open, selectedSpace?.id]);

  if (!open) return null;

  const handleCreateNew = () => {
    setSelectedId('new');
    setName('');
    setDescription('');
    setIcon('sparkles');
    setColor('cyan');
    setCustomInstructions('');
    setFiles([]);
    setNotice(null);
    setConfirmDelete(false);
  };

  const handleApplyTemplate = (tpl: SpaceTemplate) => {
    const created = createSpaceFromTemplate(tpl);
    onSaveSpace(created);
    onSelectActive(created.id);
    setSelectedId(created.id);
    setNotice({
      type: 'ok',
      text: `Created "${created.name}" Space and set it active.`,
    });
  };

  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNotice({ type: 'err', text: 'Please enter a Space name.' });
      return;
    }
    const now = Date.now();
    const isNew = !selectedSpace;
    const saved: AuroraSpace = {
      id: selectedSpace?.id || `space-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmedName,
      ...(description.trim() ? { description: description.trim() } : {}),
      icon,
      color,
      customInstructions: customInstructions.trim(),
      createdAt: selectedSpace?.createdAt ?? now,
      updatedAt: now,
    };
    onSaveSpace(saved);
    if (isNew) {
      setSelectedId(saved.id);
      onSelectActive(saved.id);
    }
    setNotice({
      type: 'ok',
      text: isNew ? `Created "${saved.name}" Space.` : `Saved "${saved.name}" changes.`,
    });
  };

  const handleDeleteConfirmed = () => {
    if (!selectedSpace) return;
    const deletedName = selectedSpace.name;
    onDeleteSpace(selectedSpace.id);
    setConfirmDelete(false);
    setSelectedId('new');
    setNotice({
      type: 'ok',
      text: `Deleted "${deletedName}" and cleared its knowledge files.`,
    });
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0 || !selectedSpace) return;
    setUploading(true);
    setNotice(null);

    const added: string[] = [];
    const errors: string[] = [];

    try {
      for (const file of Array.from(list)) {
        if (file.size > MAX_SPACE_FILE_BYTES) {
          errors.push(
            `"${file.name}" exceeds the ${formatBytes(MAX_SPACE_FILE_BYTES, 0)} limit.`
          );
          continue;
        }
        const mimeType = inferMimeType(file.name, file.type);
        const canExtractText = isTextLikeSpaceFile(file.name, mimeType);
        let textContent: string | undefined;

        if (canExtractText) {
          try {
            const raw = await file.text();
            textContent = raw.slice(0, MAX_SPACE_FILE_TEXT_CHARS);
          } catch {
            textContent = undefined;
          }
        }

        try {
          await saveSpaceFile({
            id: `sfile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            spaceId: selectedSpace.id,
            name: file.name,
            mimeType,
            size: file.size,
            textContent,
            blob: file,
          });
          added.push(file.name);
        } catch (err) {
          errors.push(
            err instanceof Error ? err.message : `Failed to save "${file.name}".`
          );
        }
      }

      const refreshed = await getSpaceFiles(selectedSpace.id);
      setFiles(refreshed);

      if (errors.length > 0) {
        setNotice({ type: 'err', text: errors.join(' ') });
      } else if (added.length > 0) {
        setNotice({
          type: 'ok',
          text: `Saved ${added.length} knowledge file${added.length === 1 ? '' : 's'} to "${selectedSpace.name}".`,
        });
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemoveFile = async (fileId: string) => {
    if (!selectedSpace) return;
    await deleteSpaceFile(fileId);
    const refreshed = await getSpaceFiles(selectedSpace.id);
    setFiles(refreshed);
  };

  const isSelectedActive = Boolean(selectedSpace && activeSpaceId === selectedSpace.id);

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Spaces and Personas"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card spaces-modal-card">
        <div className="modal-head">
          <div className="modal-title">
            <Layers size={20} style={{ color: 'var(--accent-cyan)' }} />
            <span>Spaces &amp; Personas</span>
          </div>
          <button
            type="button"
            className="glass-icon-btn glass-icon-btn--md"
            onClick={onClose}
            aria-label="Close Spaces"
          >
            <X size={16} />
          </button>
        </div>

        <div className="spaces-modal-body">
          <div className="spaces-list-pane">
            <button
              type="button"
              className="btn-primary spaces-new-btn"
              onClick={handleCreateNew}
            >
              <Plus size={14} />
              <span>New Space</span>
            </button>

            <button
              type="button"
              className={`space-list-item ${activeSpaceId === null ? 'is-active' : ''}`}
              onClick={() => onSelectActive(null)}
            >
              <span className="space-dot space-dot--default" />
              <div className="space-list-item-meta">
                <span className="space-list-item-name">Default Aurora</span>
                <span className="space-list-item-sub">No custom persona</span>
              </div>
              {activeSpaceId === null && (
                <span className="space-active-tag">Active</span>
              )}
            </button>

            {spaces.length > 0 && (
              <div className="spaces-section-label">Your Spaces</div>
            )}

            <div className="spaces-user-list">
              {spaces.map((space) => {
                const cKey = resolveSpaceColorKey(space.color);
                const isSelected = selectedId === space.id;
                const isActive = activeSpaceId === space.id;
                return (
                  <button
                    key={space.id}
                    type="button"
                    className={`space-list-item ${isSelected ? 'is-selected' : ''} ${
                      isActive ? 'is-active' : ''
                    }`}
                    onClick={() => {
                      setSelectedId(space.id);
                      setConfirmDelete(false);
                      setNotice(null);
                    }}
                  >
                    <span className={`space-icon-chip space-color--${cKey}`}>
                      <SpaceGlyph icon={space.icon} size={13} />
                    </span>
                    <div className="space-list-item-meta">
                      <span className="space-list-item-name">{space.name}</span>
                      {space.description && (
                        <span className="space-list-item-sub">{space.description}</span>
                      )}
                    </div>
                    {isActive && <span className="space-active-tag">Active</span>}
                  </button>
                );
              })}
            </div>

            <div className="spaces-section-label">Starter Templates</div>
            <div className="spaces-templates-grid">
              {SPACE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="space-template-card"
                  onClick={() => handleApplyTemplate(tpl)}
                  title={`Create Space from "${tpl.name}" template`}
                >
                  <span className={`space-icon-chip space-color--${tpl.color}`}>
                    <SpaceGlyph icon={tpl.icon} size={12} />
                  </span>
                  <span className="space-template-name">{tpl.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="spaces-editor-pane">
            <div className="spaces-editor-head">
              <div>
                <div className="spaces-editor-title">
                  {selectedSpace ? `Edit: ${selectedSpace.name}` : 'Create New Space'}
                </div>
                <div className="settings-sub-hint">
                  Personas apply custom instructions &amp; persistent knowledge files to chats in this Space.
                </div>
              </div>
              {selectedSpace && (
                <button
                  type="button"
                  className={`btn-ghost settings-mini-btn ${
                    isSelectedActive ? 'space-use-btn--active' : ''
                  }`}
                  onClick={() => onSelectActive(isSelectedActive ? null : selectedSpace.id)}
                >
                  {isSelectedActive ? <Check size={12} /> : <Sparkles size={12} />}
                  <span>{isSelectedActive ? 'Active' : 'Set Active'}</span>
                </button>
              )}
            </div>

            {notice && (
              <div
                className={`settings-notice ${
                  notice.type === 'ok' ? 'settings-notice--ok' : 'settings-notice--err'
                }`}
              >
                {notice.text}
              </div>
            )}

            <div className="settings-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="spaceNameInput">
                  Name
                </label>
                <input
                  id="spaceNameInput"
                  className="field-input"
                  type="text"
                  maxLength={80}
                  placeholder="e.g., TypeScript Architect"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="spaceDescInput">
                  Short Description (optional)
                </label>
                <input
                  id="spaceDescInput"
                  className="field-input"
                  type="text"
                  maxLength={200}
                  placeholder="What is this Space for?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <div className="settings-grid-2">
              <div className="field-group">
                <span className="field-label">Icon</span>
                <div className="space-picker-row">
                  {SPACE_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`space-picker-btn ${icon === opt.key ? 'is-picked' : ''}`}
                      onClick={() => setIcon(opt.key)}
                      title={opt.label}
                      aria-label={opt.label}
                    >
                      <SpaceGlyph icon={opt.key} size={14} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">Accent</span>
                <div className="space-picker-row">
                  {SPACE_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`space-color-swatch space-color--${opt.key} ${
                        color === opt.key ? 'is-picked' : ''
                      }`}
                      onClick={() => setColor(opt.key)}
                      title={opt.label}
                      aria-label={opt.label}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="spaceInstructionsInput">
                Custom Instructions
              </label>
              <textarea
                id="spaceInstructionsInput"
                className="field-textarea"
                rows={4}
                placeholder="Describe tone, role, constraints, formatting rules, or domain focus..."
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
              />
            </div>

            <div className="space-files-section">
              <div className="space-files-head">
                <div>
                  <div className="space-files-title">Knowledge Files (IndexedDB)</div>
                  <div className="settings-sub-hint">
                    Text, code, Markdown, JSON &amp; CSV excerpts are injected cleanly into context (up to 24k chars total).
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".txt,.md,.markdown,.json,.csv,.tsv,.xml,.yaml,.yml,.html,.css,.js,.mjs,.ts,.tsx,.jsx,.py,.go,.rs,.sql,.sh,.pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadFiles(e)}
                />
                <button
                  type="button"
                  className="btn-ghost settings-mini-btn"
                  disabled={!selectedSpace || uploading}
                  onClick={() => fileInputRef.current?.click()}
                  title={
                    selectedSpace
                      ? 'Attach persistent knowledge files'
                      : 'Save this Space first to attach files'
                  }
                >
                  <Upload size={13} />
                  <span>{uploading ? 'Saving...' : 'Add Files'}</span>
                </button>
              </div>

              {!selectedSpace ? (
                <div className="space-files-empty">
                  Save this Space first to attach persistent knowledge files.
                </div>
              ) : files.length === 0 ? (
                <div className="space-files-empty">
                  No knowledge files attached yet.
                </div>
              ) : (
                <div className="space-files-list">
                  {files.map((f) => (
                    <div key={f.id} className="space-file-row">
                      <FileText size={13} className="space-file-icon" />
                      <div className="space-file-meta">
                        <span className="space-file-name">{f.name}</span>
                        <span className="space-file-sub">
                          {formatBytes(f.size)}
                          {f.hasTextContent
                            ? ` • ${Math.min(
                                f.textCharCount || 0,
                                MAX_SPACE_FILE_TEXT_CHARS
                              ).toLocaleString()} chars indexed`
                            : ' • Stored (binary metadata only)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="sidebar-item-action sidebar-item-action--delete"
                        aria-label={`Remove ${f.name}`}
                        title="Remove file"
                        onClick={() => void handleRemoveFile(f.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="spaces-editor-footer">
              <div>
                {selectedSpace &&
                  (confirmDelete ? (
                    <div className="space-delete-confirm">
                      <span>Delete Space &amp; its files?</span>
                      <button
                        type="button"
                        className="btn-ghost settings-mini-btn"
                        style={{ color: 'var(--accent-danger)' }}
                        onClick={handleDeleteConfirmed}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        className="btn-ghost settings-mini-btn"
                        onClick={() => setConfirmDelete(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost settings-mini-btn"
                      style={{ color: 'var(--accent-danger)' }}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={13} />
                      <span>Delete Space</span>
                    </button>
                  ))}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-ghost" onClick={onClose}>
                  Close
                </button>
                <button type="button" className="btn-primary" onClick={handleSave}>
                  {selectedSpace ? 'Save Changes' : 'Create Space'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
