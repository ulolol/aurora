import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiSettings,
  Attachment,
  ChatMessage,
  ChatMode,
  Conversation,
  DeepResearchEngine,
  ReportFormat,
  ReportFormatChoice,
  ResearchReportData,
  ThinkingLevel,
} from './types/aurora';
import {
  loadConversations,
  loadSettings,
  saveConversations,
  saveSettings,
} from './lib/storage';
import { buildConversationContents, streamGeminiChat } from './lib/gemini';
import { runDeepResearch } from './lib/deepResearch';
import {
  AuthExpiredError,
  AuthState,
  fetchAuthStatus,
  lockSession,
} from './lib/auth';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { WelcomeHero } from './components/WelcomeHero';
import { MessageItem } from './components/MessageItem';
import { Composer } from './components/Composer';
import { SettingsModal } from './components/SettingsModal';
import { ArtifactStudioModal } from './components/ArtifactStudioModal';
import { PinGate } from './components/PinGate';
import { AuroraOrb } from './components/AuroraOrb';

export function App() {
  const [authState, setAuthState] = useState<AuthState>({
    status: 'checking',
    serverKeys: { gemini: false, tavily: false },
  });
  const [settings, setSettings] = useState<ApiSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadConversations();
    return saved[0]?.id ?? null;
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 960 : false
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [mode, setMode] = useState<ChatMode>('chat');
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(settings.thinkingLevel);
  const [deepResearchEngine, setDeepResearchEngine] = useState<DeepResearchEngine>(
    settings.deepResearchEngine || 'hydrogen-fast'
  );
  const [academicDeepResearch, setAcademicDeepResearch] = useState(false);
  const [reportFormatChoice, setReportFormatChoice] = useState<ReportFormatChoice>(
    settings.defaultReportFormat
  );

  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  const [studioReport, setStudioReport] = useState<ResearchReportData | null>(null);
  const [studioFormat, setStudioFormat] = useState<ReportFormat>('slides');

  const abortRef = useRef<AbortController | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  useEffect(() => {
    let active = true;
    void fetchAuthStatus().then((next) => {
      if (active) setAuthState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [activeConversation?.messages.length, isBusy]);

  const handleSaveSettings = (next: ApiSettings) => {
    setSettings(next);
    setThinkingLevel(next.thinkingLevel);
    setDeepResearchEngine(next.deepResearchEngine);
    setReportFormatChoice(next.defaultReportFormat);
    saveSettings(next);
  };

  const handleNewChat = () => {
    if (isBusy) return;
    setActiveId(null);
    setInputText('');
    setAttachments([]);
    if (window.innerWidth <= 820) setSidebarOpen(false);
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const updateAssistantMessage = (
    convId: string,
    msgId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id !== convId
          ? c
          : {
              ...c,
              updatedAt: Date.now(),
              messages: c.messages.map((m) => (m.id === msgId ? updater(m) : m)),
            }
      )
    );
  };

  const useServerGeminiProxy =
    !settings.geminiKey.trim() && authState.serverKeys.gemini;
  const useServerTavilyProxy =
    !settings.tavilyKey.trim() && authState.serverKeys.tavily;
  const hasGeminiAccess =
    Boolean(settings.geminiKey.trim()) || authState.serverKeys.gemini;

  const handleRefreshAuth = () => {
    setAuthState((prev) => ({ ...prev, status: 'checking' }));
    void fetchAuthStatus().then(setAuthState);
  };

  const handleLock = async () => {
    if (isBusy) abortRef.current?.abort();
    await lockSession();
    setSettingsOpen(false);
    setStudioReport(null);
    setAuthState({
      status: 'locked',
      serverKeys: { gemini: false, tavily: false },
    });
  };

  const executePrompt = async (
    promptText: string,
    promptAttachments: Attachment[],
    targetConvId: string | null,
    baseHistory: ChatMessage[]
  ) => {
    if (!hasGeminiAccess) {
      setSettingsOpen(true);
      return;
    }

    const now = Date.now();
    const convId = targetConvId || `conv-${now}`;
    const userMsgId = `msg-u-${now}`;
    const botMsgId = `msg-a-${now + 1}`;

    const userMsg: ChatMessage = {
      id: userMsgId,
      role: 'user',
      content: promptText,
      createdAt: now,
      mode,
      attachments: promptAttachments,
    };

    const botMsg: ChatMessage = {
      id: botMsgId,
      role: 'assistant',
      content: '',
      thoughts: '',
      statusText:
        mode === 'deep-research'
          ? 'Initializing Deep Research...'
          : 'Connecting to AuroraAI...',
      createdAt: now + 1,
      mode,
      preferredFormat: reportFormatChoice,
      isStreaming: true,
    };

    if (!targetConvId) {
      const title =
        promptText.trim().slice(0, 52) ||
        (promptAttachments[0]?.name ? `File: ${promptAttachments[0].name}` : 'New Chat');
      const newConv: Conversation = {
        id: convId,
        title,
        createdAt: now,
        updatedAt: now,
        mode,
        messages: [userMsg, botMsg],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(convId);
    } else {
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== convId
            ? c
            : {
                ...c,
                updatedAt: now,
                mode,
                messages: [...baseHistory, userMsg, botMsg],
              }
        )
      );
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsBusy(true);

    try {
      if (mode === 'deep-research') {
        const reportData = await runDeepResearch({
          query: promptText,
          academicFocus: academicDeepResearch,
          attachments: promptAttachments,
          settings,
          engine: deepResearchEngine,
          useServerProxy: useServerGeminiProxy,
          useServerTavilyProxy,
          signal: controller.signal,
          onProgress: (progress) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              researchProgress: progress,
              citations: progress.discoveredSources,
            }));
          },
          onDraftChunk: (markdownSoFar) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              content: markdownSoFar,
            }));
          },
        });

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          isStreaming: false,
          statusText: undefined,
          content: reportData.rawMarkdown,
          citations: reportData.sources,
          reportData,
        }));

        if (reportFormatChoice !== 'ask') {
          setStudioReport(reportData);
          setStudioFormat(reportFormatChoice);
        }
      } else {
        const contents = buildConversationContents(
          baseHistory,
          promptText,
          promptAttachments
        );

        const result = await streamGeminiChat({
          apiKey: settings.geminiKey,
          tavilyKey: settings.tavilyKey,
          useServerProxy: useServerGeminiProxy,
          useServerTavilyProxy,
          model: settings.model,
          thinkingLevel,
          mode,
          contents,
          signal: controller.signal,
          onTextChunk: (delta) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              content: m.content + delta,
              statusText:
                m.statusText === 'Connecting to AuroraAI...' ? undefined : m.statusText,
            }));
          },
          onThoughtChunk: (delta) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              thoughts: (m.thoughts || '') + delta,
            }));
          },
          onStatusChange: (statusText) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              statusText,
            }));
          },
          onCitations: (citations) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              citations,
            }));
          },
        });

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          isStreaming: false,
          statusText: undefined,
          content: result.text || m.content || 'Response completed.',
          thoughts: result.thoughts || m.thoughts,
          citations: result.citations,
          rawTurns: result.rawTurns,
        }));
      }
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        setAuthState({
          status: 'locked',
          serverKeys: { gemini: false, tavily: false },
        });
      }
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      updateAssistantMessage(convId, botMsgId, (m) => ({
        ...m,
        isStreaming: false,
        statusText: undefined,
        error: isAbort
          ? 'Generation stopped by user.'
          : err instanceof Error
            ? err.message
            : 'Unexpected error while calling Aurora API.',
      }));
    } finally {
      abortRef.current = null;
      setIsBusy(false);
    }
  };

  const handleSend = () => {
    const trimmed = inputText.trim();
    if (!trimmed && attachments.length === 0) return;
    if (isBusy) return;

    if (!hasGeminiAccess) {
      setSettingsOpen(true);
      return;
    }

    const currentAttachments = [...attachments];
    setInputText('');
    setAttachments([]);

    void executePrompt(
      trimmed || `Analyze attached file: ${currentAttachments[0]?.name || 'file'}`,
      currentAttachments,
      activeConversation?.id ?? null,
      activeConversation?.messages ?? []
    );
  };

  const handleRegenerate = (assistantMsgIndex: number) => {
    if (!activeConversation || isBusy) return;
    const historyBefore = activeConversation.messages.slice(0, assistantMsgIndex);
    const lastUserIdx = [...historyBefore]
      .reverse()
      .findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;

    const userIndex = historyBefore.length - 1 - lastUserIdx;
    const userMsg = historyBefore[userIndex];
    const baseBeforeUser = historyBefore.slice(0, userIndex);

    void executePrompt(
      userMsg.content,
      userMsg.attachments || [],
      activeConversation.id,
      baseBeforeUser
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const activityState = isBusy
    ? mode === 'deep-research'
      ? 'researching'
      : 'streaming'
    : 'idle';

  if (authState.status === 'checking') {
    return (
      <div className="aurora-shell" data-activity="idle">
        <div className="aurora-ambient-aura" aria-hidden="true" />
        <div className="pin-gate-viewport">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <AuroraOrb size="lg" state="thinking" />
            <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>
              Checking Aurora access...
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (authState.status !== 'unlocked') {
    return (
      <PinGate
        authState={authState}
        onUnlocked={(next) => setAuthState(next)}
        onRetryStatus={handleRefreshAuth}
      />
    );
  }

  return (
    <div className="aurora-shell" data-activity={activityState}>
      <div className="aurora-ambient-aura" aria-hidden="true" />

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        activeId={activeId}
        onSelect={(id) => {
          if (isBusy) return;
          setActiveId(id);
          if (window.innerWidth <= 820) setSidebarOpen(false);
        }}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        settings={settings}
        serverKeys={authState.serverKeys}
      />

      <main className="aurora-main">
        <Header
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onNewChat={handleNewChat}
          mode={mode}
          onToggleDeepResearch={() =>
            setMode((prev) => (prev === 'deep-research' ? 'chat' : 'deep-research'))
          }
          onOpenSettings={() => setSettingsOpen(true)}
          onLock={!authState.devBypass ? handleLock : undefined}
          serverKeys={authState.serverKeys}
          settings={settings}
        />

        <div className="aurora-stage" ref={stageRef}>
          <div className="stage-inner">
            {!activeConversation || activeConversation.messages.length === 0 ? (
              <WelcomeHero
                onSelectPreset={({ mode: presetMode, prompt, triggerAttach }) => {
                  setMode(presetMode);
                  setInputText(prompt);
                  setTimeout(() => {
                    textareaRef.current?.focus();
                    if (triggerAttach) fileInputRef.current?.click();
                  }, 40);
                }}
              />
            ) : (
              <div className="messages-list">
                {activeConversation.messages.map((msg, idx) => (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    defaultTheme={settings.defaultReportTheme}
                    onOpenArtifact={(report, fmt) => {
                      setStudioReport(report);
                      setStudioFormat(fmt);
                    }}
                    onRegenerate={
                      msg.role === 'assistant' && !msg.isStreaming
                        ? () => handleRegenerate(idx)
                        : undefined
                    }
                    onCancelResearch={msg.isStreaming ? handleStop : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <Composer
          value={inputText}
          onChange={setInputText}
          mode={mode}
          onModeChange={setMode}
          thinkingLevel={thinkingLevel}
          onThinkingLevelChange={setThinkingLevel}
          academicDeepResearch={academicDeepResearch}
          onToggleAcademicDeepResearch={() => setAcademicDeepResearch((v) => !v)}
          deepResearchEngine={deepResearchEngine}
          onDeepResearchEngineChange={setDeepResearchEngine}
          reportFormatChoice={reportFormatChoice}
          onReportFormatChoiceChange={setReportFormatChoice}
          attachments={attachments}
          onAddAttachments={(files) => setAttachments((prev) => [...prev, ...files])}
          onRemoveAttachment={(id) =>
            setAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          isBusy={isBusy}
          onSend={handleSend}
          onStop={handleStop}
          fileInputRef={fileInputRef}
          textareaRef={textareaRef}
        />
      </main>

      <SettingsModal
        key={settingsOpen ? 'open' : 'closed'}
        open={settingsOpen}
        settings={settings}
        serverKeys={authState.serverKeys}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <ArtifactStudioModal
        report={studioReport}
        initialFormat={studioFormat}
        initialTheme={settings.defaultReportTheme}
        onClose={() => setStudioReport(null)}
      />
    </div>
  );
}

export default App;
