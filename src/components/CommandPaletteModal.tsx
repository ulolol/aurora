import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Download,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  Lock,
  MessageSquare,
  Palette,
  PanelLeft,
  Pin,
  Plus,
  Presentation,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AuroraSpace,
  ChatMode,
  Conversation,
  ReportTheme,
} from '../types/aurora';
import { fuzzyMatchCommand, isApplePlatform } from '../lib/commands';
import { resolveSpaceColorKey } from '../lib/spaces';
import { SpaceGlyph } from './SpacesModal';

export interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  spaces: AuroraSpace[];
  activeSpaceId: string | null;
  mode: ChatMode;
  theme: ReportTheme;
  sidebarOpen: boolean;
  canLock: boolean;
  canExportCurrent: boolean;
  isBusy?: boolean;
  onNewChat: () => void;
  onToggleDeepResearch: () => void;
  onToggleSidebar: () => void;
  onOpenSpaces: () => void;
  onOpenSettings: () => void;
  onExportCurrentMarkdown: () => void;
  onLock?: () => void;
  onSelectMode: (mode: ChatMode) => void;
  onSelectTheme: (theme: ReportTheme) => void;
  onSelectSpace: (spaceId: string | null) => void;
  onSelectConversation: (conversationId: string) => void;
}

type PaletteGroup = 'Actions' | 'Modes' | 'Themes' | 'Spaces' | 'Conversations';

interface PaletteItem {
  id: string;
  group: PaletteGroup;
  label: string;
  subtitle?: string;
  keywords?: string[];
  shortcut?: string;
  active?: boolean;
  pinned?: boolean;
  disabled?: boolean;
  icon: React.ReactNode;
  onSelect: () => void;
}

const GROUP_ORDER: PaletteGroup[] = [
  'Actions',
  'Modes',
  'Themes',
  'Spaces',
  'Conversations',
];

const THEME_OPTIONS: Array<{ id: ReportTheme; label: string; subtitle: string; swatch: string }> = [
  {
    id: 'aurora-cobalt',
    label: 'Aurora Cobalt',
    subtitle: 'Atmospheric deep blue glass',
    swatch: '#1a68e0',
  },
  {
    id: 'editorial-ivory',
    label: 'Editorial Ivory',
    subtitle: 'Warm crisp light theme',
    swatch: '#faf8f4',
  },
  {
    id: 'obsidian-mono',
    label: 'Obsidian Mono',
    subtitle: 'Minimal carbon dark theme',
    swatch: '#18181b',
  },
];

const MODE_OPTIONS: Array<{
  id: ChatMode;
  label: string;
  subtitle: string;
  keywords: string[];
}> = [
  {
    id: 'chat',
    label: 'Chat Mode',
    subtitle: 'Fast grounded conversation with AuroraAI',
    keywords: ['conversation', 'assistant', 'default'],
  },
  {
    id: 'academic',
    label: 'Academic Mode',
    subtitle: 'Peer-reviewed search across ArXiv, PubMed & IEEE',
    keywords: ['papers', 'scholarly', 'tavily', 'research', 'citations'],
  },
  {
    id: 'deep-research',
    label: 'Deep Research Mode',
    subtitle: 'Multi-step research with interactive deck & PDF export',
    keywords: ['report', 'slides', 'pdf', 'deep'],
  },
  {
    id: 'custom-research',
    label: 'CustomResearch Mode',
    subtitle: 'Freeflow research adapting the HTML deliverable to your request',
    keywords: ['custom', 'dynamic', 'freeflow', 'dossier', 'q&a', 'workbench', 'report'],
  },
  {
    id: 'interactive-present',
    label: 'InteractivePresent Mode',
    subtitle: 'Create custom interactive HTML presentations & courses',
    keywords: ['present', 'presentation', 'slides', 'deck', 'course', 'quiz', 'html'],
  },
  {
    id: 'image',
    label: 'Image Mode',
    subtitle: 'Generate or edit images directly with Gemini',
    keywords: ['draw', 'picture', 'illustration', 'art', 'nano banana'],
  },
];

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  conversations,
  activeConversationId,
  spaces,
  activeSpaceId,
  mode,
  theme,
  sidebarOpen,
  canLock,
  canExportCurrent,
  isBusy = false,
  onNewChat,
  onToggleDeepResearch,
  onToggleSidebar,
  onOpenSpaces,
  onOpenSettings,
  onExportCurrentMarkdown,
  onLock,
  onSelectMode,
  onSelectTheme,
  onSelectSpace,
  onSelectConversation,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mod = useMemo(() => (isApplePlatform() ? '⌘' : 'Ctrl+'), []);

  const spaceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of spaces) map.set(s.id, s.name);
    return map;
  }, [spaces]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'action-new-chat',
        group: 'Actions',
        label: 'New Chat',
        subtitle: isBusy ? 'Wait for the current response to finish' : 'Start a fresh conversation',
        keywords: ['create', 'fresh', 'reset', 'conversation'],
        shortcut: `${mod}⇧O`,
        disabled: isBusy,
        icon: <Plus size={14} />,
        onSelect: () => {
          if (!isBusy) onNewChat();
        },
      },
      {
        id: 'action-toggle-deep-research',
        group: 'Actions',
        label: mode === 'deep-research' ? 'Disable Deep Research' : 'Enable Deep Research',
        subtitle: mode === 'deep-research' ? 'Switch back to Chat mode' : 'Turn on multi-step research',
        keywords: ['deep', 'research', 'toggle'],
        icon: <Sparkles size={14} />,
        onSelect: onToggleDeepResearch,
      },
      {
        id: 'action-toggle-sidebar',
        group: 'Actions',
        label: sidebarOpen ? 'Hide Sidebar' : 'Show Sidebar',
        subtitle: 'Toggle conversation history panel',
        keywords: ['drawer', 'panel', 'history', 'chats'],
        shortcut: `${mod}B`,
        icon: <PanelLeft size={14} />,
        onSelect: onToggleSidebar,
      },
      {
        id: 'action-manage-spaces',
        group: 'Actions',
        label: 'Manage Spaces',
        subtitle: 'Custom personas & knowledge files',
        keywords: ['persona', 'instructions', 'files', 'workspace'],
        icon: <Layers size={14} />,
        onSelect: onOpenSpaces,
      },
      {
        id: 'action-open-settings',
        group: 'Actions',
        label: 'Open Settings',
        subtitle: 'API keys, models, Memory & backups',
        keywords: ['preferences', 'keys', 'memory', 'backup', 'export', 'import'],
        shortcut: `${mod},`,
        icon: <Settings size={14} />,
        onSelect: onOpenSettings,
      },
    ];

    if (canExportCurrent) {
      actions.push({
        id: 'action-export-current',
        group: 'Actions',
        label: 'Export Current Chat (.md)',
        subtitle: 'Download active conversation as Markdown',
        keywords: ['download', 'markdown', 'save'],
        icon: <Download size={14} />,
        onSelect: onExportCurrentMarkdown,
      });
    }

    if (canLock && onLock) {
      actions.push({
        id: 'action-lock',
        group: 'Actions',
        label: 'Lock Session',
        subtitle: 'Require PIN to unlock Aurora',
        keywords: ['pin', 'logout', 'security', 'sign out'],
        icon: <Lock size={14} />,
        onSelect: onLock,
      });
    }

    const modeItems: PaletteItem[] = MODE_OPTIONS.map((opt) => ({
      id: `mode-${opt.id}`,
      group: 'Modes',
      label: opt.label,
      subtitle: opt.subtitle,
      keywords: opt.keywords,
      active: mode === opt.id,
      icon:
        opt.id === 'academic' ? (
          <GraduationCap size={14} />
        ) : opt.id === 'deep-research' ? (
          <Sparkles size={14} />
        ) : opt.id === 'custom-research' ? (
          <Compass size={14} />
        ) : opt.id === 'interactive-present' ? (
          <Presentation size={14} />
        ) : opt.id === 'image' ? (
          <ImageIcon size={14} />
        ) : (
          <MessageSquare size={14} />
        ),
      onSelect: () => onSelectMode(opt.id),
    }));

    const themeItems: PaletteItem[] = THEME_OPTIONS.map((t) => ({
      id: `theme-${t.id}`,
      group: 'Themes',
      label: `Theme: ${t.label}`,
      subtitle: t.subtitle,
      keywords: ['theme', 'appearance', 'color', t.id],
      active: theme === t.id,
      icon: (
        <span
          className="palette-theme-swatch"
          style={{ backgroundColor: t.swatch }}
          aria-hidden="true"
        />
      ),
      onSelect: () => onSelectTheme(t.id),
    }));

    const spaceItems: PaletteItem[] = [
      {
        id: 'space-all',
        group: 'Spaces',
        label: 'All Chats (No Space)',
        subtitle: 'Clear active Space persona',
        keywords: ['space', 'default', 'general', 'clear'],
        active: activeSpaceId === null,
        icon: <Palette size={14} />,
        onSelect: () => onSelectSpace(null),
      },
      ...spaces.map((s) => ({
        id: `space-${s.id}`,
        group: 'Spaces' as const,
        label: s.name,
        subtitle: s.description || 'Switch active Space persona',
        keywords: ['space', 'persona', s.description || ''],
        active: activeSpaceId === s.id,
        icon: (
          <span
            className={`palette-space-glyph space-color--${resolveSpaceColorKey(s.color)}`}
          >
            <SpaceGlyph icon={s.icon} size={13} />
          </span>
        ),
        onSelect: () => onSelectSpace(s.id),
      })),
    ];

    const sortedConvs = [...conversations].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

    const convItems: PaletteItem[] = sortedConvs.map((c) => {
      const spaceName = c.spaceId ? spaceNameMap.get(c.spaceId) : undefined;
      return {
        id: `conv-${c.id}`,
        group: 'Conversations',
        label: c.title || 'Untitled Chat',
        subtitle: spaceName
          ? `${spaceName} · ${c.messages.length} msg${c.messages.length === 1 ? '' : 's'}`
          : `${c.messages.length} msg${c.messages.length === 1 ? '' : 's'}`,
        keywords: [c.mode, spaceName || '', c.pinned ? 'pinned' : ''],
        active: c.id === activeConversationId,
        pinned: Boolean(c.pinned),
        disabled: isBusy,
        icon: c.pinned ? <Pin size={13} /> : <MessageSquare size={13} />,
        onSelect: () => {
          if (!isBusy) onSelectConversation(c.id);
        },
      };
    });

    return [...actions, ...modeItems, ...themeItems, ...spaceItems, ...convItems];
  }, [
    activeConversationId,
    activeSpaceId,
    canExportCurrent,
    canLock,
    conversations,
    isBusy,
    mod,
    mode,
    onExportCurrentMarkdown,
    onLock,
    onNewChat,
    onOpenSettings,
    onOpenSpaces,
    onSelectConversation,
    onSelectMode,
    onSelectSpace,
    onSelectTheme,
    onToggleDeepResearch,
    onToggleSidebar,
    sidebarOpen,
    spaceNameMap,
    spaces,
    theme,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim();
    if (!q) {
      // Cap conversation list when query is empty to keep palette snappy
      let convCount = 0;
      return allItems.filter((item) => {
        if (item.group !== 'Conversations') return true;
        convCount += 1;
        return convCount <= 12;
      });
    }

    const scored = allItems
      .map((item) => ({
        item,
        score: fuzzyMatchCommand(q, {
          label: item.label,
          subtitle: item.subtitle,
          keywords: item.keywords,
        }),
      }))
      .filter((entry) => entry.score > 0);

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return GROUP_ORDER.indexOf(a.item.group) - GROUP_ORDER.indexOf(b.item.group);
    });

    return scored.map((entry) => entry.item);
  }, [allItems, query]);

  const groupedSections = useMemo(() => {
    const map = new Map<PaletteGroup, Array<{ item: PaletteItem; flatIndex: number }>>();
    filteredItems.forEach((item, flatIndex) => {
      const list = map.get(item.group) ?? [];
      list.push({ item, flatIndex });
      map.set(item.group, list);
    });
    return GROUP_ORDER.filter((g) => map.has(g)).map((group) => ({
      group,
      entries: map.get(group)!,
    }));
  }, [filteredItems]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    if (activeIndex >= filteredItems.length) {
      setActiveIndex(Math.max(0, filteredItems.length - 1));
      return;
    }
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, filteredItems.length, open]);

  if (!open) return null;

  const executeItem = (item: PaletteItem | undefined) => {
    if (!item || item.disabled) return;
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(filteredItems[activeIndex]);
    }
  };

  itemRefs.current = [];

  return (
    <div
      className="modal-overlay palette-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        className="palette-card"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
      >
        <div className="palette-search-row">
          <Search size={16} className="palette-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="palette-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, Spaces, themes, modes, or actions..."
            aria-label="Search commands"
            autoComplete="off"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              className="palette-clear-btn"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
          <kbd className="palette-kbd">Esc</kbd>
        </div>

        <div className="palette-results" role="listbox" aria-label="Command results">
          {groupedSections.length === 0 ? (
            <div className="palette-empty">
              No matching commands or chats for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            groupedSections.map((section) => (
              <div key={section.group} className="palette-group">
                <div className="palette-group-label">{section.group}</div>
                {section.entries.map(({ item, flatIndex }) => {
                  const isActive = flatIndex === activeIndex;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[flatIndex] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      disabled={item.disabled}
                      className={`palette-item${isActive ? ' is-highlighted' : ''}${
                        item.disabled ? ' is-disabled' : ''
                      }`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => executeItem(item)}
                    >
                      <span className="palette-item-icon">{item.icon}</span>
                      <span className="palette-item-text">
                        <span className="palette-item-label">{item.label}</span>
                        {item.subtitle && (
                          <span className="palette-item-sub">{item.subtitle}</span>
                        )}
                      </span>
                      <span className="palette-item-meta">
                        {item.active && (
                          <span className="palette-active-badge" title="Current">
                            <Check size={12} />
                          </span>
                        )}
                        {item.shortcut && <kbd className="palette-kbd">{item.shortcut}</kbd>}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="palette-footer">
          <span className="palette-footer-hint">
            <kbd className="palette-kbd">↑↓</kbd> Navigate
          </span>
          <span className="palette-footer-hint">
            <kbd className="palette-kbd">↵</kbd> Select
          </span>
          <span className="palette-footer-hint">
            <kbd className="palette-kbd">{mod}K</kbd> Toggle
          </span>
        </div>
      </div>
    </div>
  );
};
