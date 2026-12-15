import React, { useMemo, useState } from 'react';
import { FileBarChart2, MessageSquare, Plus, Search, Trash2, X } from 'lucide-react';
import { ApiSettings, Conversation } from '../types/aurora';
import { ServerKeyFlags } from '../lib/auth';
import { AuroraOrb } from './AuroraOrb';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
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
  settings,
  serverKeys,
}) => {
  const [filter, setFilter] = useState('');

  const grouped = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? conversations.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.messages.some((m) => m.content.toLowerCase().includes(q))
        )
      : conversations;

    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;
    const sevenDays = 7 * oneDay;

    const today: Conversation[] = [];
    const week: Conversation[] = [];
    const older: Conversation[] = [];

    for (const c of filtered) {
      const age = now - c.updatedAt;
      if (age < oneDay) today.push(c);
      else if (age < sevenDays) week.push(c);
      else older.push(c);
    }

    return [
      { label: 'Today', items: today },
      { label: 'Previous 7 Days', items: week },
      { label: 'Older', items: older },
    ].filter((g) => g.items.length > 0);
  }, [conversations, filter]);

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
            className="glass-icon-btn"
            style={{ width: 32, height: 32 }}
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
            <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
              {conversations.length === 0
                ? 'No conversations yet. Ask Aurora anything to begin.'
                : 'No matching conversations.'}
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.label}>
                <div className="sidebar-group-label">{group.label}</div>
                {group.items.map((conv) => {
                  const reportCount = conv.messages.filter((m) => Boolean(m.reportData)).length;
                  return (
                    <div
                      key={conv.id}
                      role="button"
                      tabIndex={0}
                      className={`sidebar-item ${conv.id === activeId ? 'active' : ''}`}
                      onClick={() => onSelect(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(conv.id);
                        }
                      }}
                    >
                      {reportCount > 0 ? (
                        <FileBarChart2 size={14} style={{ color: 'var(--accent-coral)', flexShrink: 0 }} />
                      ) : (
                        <MessageSquare size={14} style={{ flexShrink: 0 }} />
                      )}
                      <span className="sidebar-item-title">{conv.title}</span>
                      {reportCount > 0 && (
                        <span className="sidebar-item-badge">{reportCount}</span>
                      )}
                      <button
                        type="button"
                        className="sidebar-item-delete"
                        aria-label={`Delete ${conv.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(conv.id);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="sidebar-footer">
          <span>{settings.model}</span>
          <span>
            {settings.tavilyKey || serverKeys?.tavily ? 'Gemini + Tavily' : 'Gemini Grounded'}
          </span>
        </div>
      </aside>
    </>
  );
};
