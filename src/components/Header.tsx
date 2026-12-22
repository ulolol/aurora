import React from 'react';
import { Lock, Menu, Plus, Search, Settings, Sparkles } from 'lucide-react';
import { ApiSettings, AuroraSpace, ChatMode } from '../types/aurora';
import { ServerKeyFlags } from '../lib/auth';
import { isApplePlatform } from '../lib/commands';
import { resolveSpaceColorKey } from '../lib/spaces';
import { SpaceGlyph } from './SpacesModal';

interface HeaderProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  mode: ChatMode;
  onToggleDeepResearch: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onOpenSpaces: () => void;
  activeSpace: AuroraSpace | null;
  onLock?: () => void;
  serverKeys?: ServerKeyFlags;
  settings: ApiSettings;
}

export const Header: React.FC<HeaderProps> = ({
  sidebarOpen,
  onToggleSidebar,
  onNewChat,
  mode,
  onToggleDeepResearch,
  onOpenCommandPalette,
  onOpenSettings,
  onOpenSpaces,
  activeSpace,
  onLock,
  serverKeys,
  settings,
}) => {
  const isDeepResearch = mode === 'deep-research';
  const missingKey = !settings.geminiKey.trim() && !serverKeys?.gemini;
  const shortcutLabel = isApplePlatform() ? '⌘K' : 'Ctrl K';

  return (
    <header className="aurora-header">
      <div className="header-left">
        <button
          type="button"
          className="glass-icon-btn"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          title="Conversations"
        >
          <Menu size={18} />
        </button>
      </div>

      <div className="header-center-pill">
        <span>Aurora</span>
        <span className="header-model-chip">AuroraAI</span>
        <span className="header-model-chip" style={{ textTransform: 'capitalize' }}>
          {settings.thinkingLevel}
        </span>
        {activeSpace && (
          <button
            type="button"
            className={`header-space-chip space-color--${resolveSpaceColorKey(
              activeSpace.color
            )}`}
            onClick={onOpenSpaces}
            title={`Active Space: ${activeSpace.name} (click to manage)`}
          >
            <SpaceGlyph icon={activeSpace.icon} size={11} />
            <span className="header-space-chip-name">{activeSpace.name}</span>
          </button>
        )}
        <button
          type="button"
          className="header-new-btn"
          onClick={onNewChat}
          title="Start new conversation"
          aria-label="New conversation"
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="header-cmd-btn"
          onClick={onOpenCommandPalette}
          aria-label="Open command palette"
          title={`Command palette (${shortcutLabel})`}
        >
          <Search size={14} />
          <kbd className="header-kbd-hint">{shortcutLabel}</kbd>
        </button>

        <button
          type="button"
          className={`warm-cta-pill ${isDeepResearch ? '' : 'inactive'}`}
          onClick={onToggleDeepResearch}
          title={isDeepResearch ? 'Deep Research active (click to switch to Chat)' : 'Enable Deep Research mode'}
        >
          <Sparkles size={14} />
          <span>Deep Research</span>
        </button>

        {onLock && (
          <button
            type="button"
            className="glass-icon-btn"
            onClick={onLock}
            aria-label="Lock Aurora"
            title="Lock session (require PIN)"
          >
            <Lock size={16} />
          </button>
        )}

        <button
          type="button"
          className="glass-icon-btn"
          onClick={onOpenSettings}
          aria-label="Open settings"
          title={missingKey ? 'API Key required — Click to configure' : 'Settings & API Keys'}
        >
          <Settings size={18} />
          {missingKey && <span className="status-dot" aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
};
