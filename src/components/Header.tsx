import React from 'react';
import { Lock, Menu, Plus, Settings, Sparkles } from 'lucide-react';
import { ApiSettings, ChatMode } from '../types/aurora';
import { ServerKeyFlags } from '../lib/auth';

interface HeaderProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  mode: ChatMode;
  onToggleDeepResearch: () => void;
  onOpenSettings: () => void;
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
  onOpenSettings,
  onLock,
  serverKeys,
  settings,
}) => {
  const isDeepResearch = mode === 'deep-research';
  const missingKey = !settings.geminiKey.trim() && !serverKeys?.gemini;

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
        <span className="header-model-chip">{settings.model}</span>
        <span className="header-model-chip" style={{ textTransform: 'capitalize' }}>
          {settings.thinkingLevel}
        </span>
        <button
          type="button"
          onClick={onNewChat}
          title="Start new conversation"
          aria-label="New conversation"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 22,
            height: 22,
            borderRadius: '50%',
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.1)',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="header-right">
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
