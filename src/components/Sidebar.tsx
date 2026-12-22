import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileBarChart2,
  Layers,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ApiSettings, AuroraSpace, Conversation } from '../types/aurora';
import { ServerKeyFlags } from '../lib/auth';
import { groupConversationsForSidebar } from '../lib/storage';
import { resolveSpaceColorKey } from '../lib/spaces';
import { AuroraOrb } from './AuroraOrb';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, nextTitle: string) => void;
  onExportMarkdown: (conv: Conversation) => void;
  spaces: AuroraSpace[];
  activeSpaceId: string | null;
  onSelectActiveSpace: (spaceId: string | null) => void;
  onOpenSpaces: () => void;
  settings: ApiSettings;
  serverKeys?: ServerKeyFlags;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onClose,
  conversations,
  activeId,
  onSelect,
  onNewChat,
  onDelete,
  onTogglePin,
  onRename,
  onExportMarkdown,
  spaces,
  activeSpaceId,
  onSelectActiveSpace,
  onOpenSpaces,
  settings,
  serverKeys,
}) => {
  const [filter, setFilter] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRenameRef = useRef(false);
  const committedRenameRef = useRef(false);

  const grouped = useMemo(
    () => groupConversationsForSidebar(conversations, filter),
    [conversations, filter]
  );

  const spaceById = useMemo(() => {
    const map = new Map<string, AuroraSpace>();
    for (const s of spaces) map.set(s.id, s);
    return map;
  }, [spaces]);

  useEffect(() => {
    if (!editingId) return;
    const input = renameInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [editingId]);

  const startRename = (conv: Conversation) => {
    cancelRenameRef.current = false;
    committedRenameRef.current = false;
    setDraftTitle(conv.title);
    setEditingId(conv.id);
  };

  const commitRename = (conv: Conversation) => {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false;
      setEditingId(null);
      return;
    }
    if (committedRenameRef.current) return;
    committedRenameRef.current = true;
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== conv.title) {
      onRename(conv.id, trimmed);
    }
    setEditingId(null);
  };

  const cancelRename = () => {
    cancelRenameRef.current = true;
    setEditingId(null);
  };

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside className={`aurora-sidebar ${open ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <AuroraOrb size="sm" />
            <span>Aurora</span>
            <span className="sidebar-brand-tag">v2</span>
          </div>
          <button
            type="button"
            className="glass-icon-btn glass-icon-btn--sm"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X size={15} />
          </button>
        </div>

        <button type="button" className="sidebar-new-btn" onClick={onNewChat}>
          <Plus size={16} />
          <span>New Conversation</span>
        </button>

        <div className="sidebar-space-bar">
          <label className="sidebar-space-select-wrap" title="Active Space for new chats">
            <Layers size={13} className="sidebar-space-icon" />
            <select
              className="sidebar-space-select"
              aria-label="Active Space"
              value={activeSpaceId || ''}
              onChange={(e) => onSelectActiveSpace(e.target.value || null)}
            >
              <option value="">Default Aurora</option>
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="sidebar-space-manage-btn"
            onClick={onOpenSpaces}
            title="Manage Spaces & Personas"
            aria-label="Manage Spaces"
          >
            Spaces
          </button>
        </div>

        <div className="sidebar-search-wrap">
          <div className="sidebar-search">
            <Search size={14} />
            <input
              type="search"
              placeholder="Search chats & reports..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
        </div>

        <div className="sidebar-list">
          {grouped.length === 0 ? (
            <div className="sidebar-empty">
              {conversations.length === 0
                ? 'No conversations yet. Ask Aurora anything to begin.'
                : 'No matching conversations.'}
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.label}>
                <div
                  className={`sidebar-group-label${
                    group.label === 'Pinned' ? ' sidebar-group-label--pinned' : ''
                  }`}
                >
                  {group.label === 'Pinned' && <Pin size={11} />}
                  <span>{group.label}</span>
                </div>
                {group.items.map((conv) => {
                  const reportCount = conv.messages.filter((m) => Boolean(m.reportData)).length;
                  const convSpace = conv.spaceId ? spaceById.get(conv.spaceId) : undefined;
                  const isEditing = editingId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      role="button"
                      tabIndex={0}
                      className={`sidebar-item ${conv.id === activeId ? 'active' : ''}${
                        conv.pinned ? ' pinned' : ''
                      }${isEditing ? ' editing' : ''}`}
                      onClick={() => {
                        if (!isEditing) onSelect(conv.id);
                      }}
                      onKeyDown={(e) => {
                        if (isEditing) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(conv.id);
                        }
                      }}
                    >
                      {reportCount > 0 ? (
                        <FileBarChart2
                          size={14}
                          style={{ color: 'var(--accent-coral)', flexShrink: 0 }}
                        />
                      ) : (
                        <MessageSquare size={14} style={{ flexShrink: 0 }} />
                      )}

                      {isEditing ? (
                        <input
                          ref={renameInputRef}
                          type="text"
                          className="sidebar-item-rename-input"
                          value={draftTitle}
                          aria-label={`Rename ${conv.title}`}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => commitRename(conv)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitRename(conv);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelRename();
                            }
                          }}
                        />
                      ) : (
                        <>
                          <span className="sidebar-item-title">{conv.title}</span>
                          {convSpace && (
                            <span
                              className={`sidebar-space-badge space-color--${resolveSpaceColorKey(
                                convSpace.color
                              )}`}
                              title={`Space: ${convSpace.name}`}
                            >
                              {convSpace.name}
                            </span>
                          )}
                          {reportCount > 0 && (
                            <span className="sidebar-item-badge">{reportCount}</span>
                          )}
                          <div className="sidebar-item-actions">
                            <button
                              type="button"
                              className={`sidebar-item-action sidebar-item-action--pin${
                                conv.pinned ? ' is-pinned' : ''
                              }`}
                              aria-label={`${conv.pinned ? 'Unpin' : 'Pin'} ${conv.title}`}
                              title={conv.pinned ? 'Unpin' : 'Pin'}
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePin(conv.id);
                              }}
                            >
                              {conv.pinned ? <PinOff size={12} /> : <Pin size={12} />}
                            </button>
                            <button
                              type="button"
                              className="sidebar-item-action"
                              aria-label={`Rename ${conv.title}`}
                              title="Rename"
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(conv);
                              }}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="sidebar-item-action"
                              aria-label={`Export ${conv.title} as Markdown`}
                              title="Export .md"
                              onClick={(e) => {
                                e.stopPropagation();
                                onExportMarkdown(conv);
                              }}
                            >
                              <Download size={12} />
                            </button>
                            <button
                              type="button"
                              className="sidebar-item-action sidebar-item-action--delete"
                              aria-label={`Delete ${conv.title}`}
                              title="Delete"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDelete(conv.id);
                              }}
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
            ))
          )}
        </div>

        <div className="sidebar-footer">
          <span>AuroraAI</span>
          <span>
            {settings.tavilyKey || serverKeys?.tavily ? 'Web + Academic' : 'Web Grounded'}
          </span>
        </div>
      </aside>
    </>
  );
};
