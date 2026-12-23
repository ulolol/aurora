import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, UploadCloud } from 'lucide-react';
import {
  ApiSettings,
  Attachment,
  AuroraSpace,
  ChatMessage,
  ChatMode,
  Conversation,
  CustomHtmlArtifact,
  CustomResearchStyle,
  DeepResearchEngine,
  GeneratedImageAsset,
  ImageAspectRatio,
  ImageModelId,
  InteractivePresentStyle,
  MemoryItem,
  ReportFormat,
  ReportFormatChoice,
  ResearchReportData,
  ThinkingLevel,
} from './types/aurora';
import {
  ImportBackupResult,
  applyDocumentTheme,
  clearSpaceReferencesFromConversations,
  formatBytes,
  formatConversationMarkdown,
  loadActiveSpaceId,
  loadConversations,
  loadMemories,
  loadSettings,
  loadSpaces,
  normalizeMemoryTextKey,
  saveActiveSpaceId,
  saveConversations,
  saveMemories,
  saveSettings,
  saveSpaces,
} from './lib/storage';
import { parseRememberCommand } from './lib/spaces';
import {
  buildAutoTitlePrompt,
  cleanGeneratedTitle,
  shouldApplyAutoTitle,
} from './lib/commands';
import { downloadTextFile, slugifyFilename } from './lib/generators/shared';
import {
  MAX_ATTACHMENT_BYTES,
  readFilesAsAttachments,
  truncateHistoryForUserEdit,
} from './lib/files';
import {
  buildConversationContents,
  generateGeminiContent,
  streamGeminiChat,
} from './lib/gemini';
import { runDeepResearch } from './lib/deepResearch';
import { runInteractivePresent } from './lib/interactivePresent';
import { runCustomResearch } from './lib/customResearch';
import { generateGeminiImage, ReferenceImageInput } from './lib/imageGen';
import { extractImageDirectives } from './lib/replySegments';
import {
  deleteAllSpaceFiles,
  deleteConversationImages,
  deleteGeneratedImage,
  getGeneratedImageBase64,
  getSpaceFiles,
  saveGeneratedImage,
} from './lib/mediaStore';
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
import { SpacesModal } from './components/SpacesModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { ArtifactStudioModal } from './components/ArtifactStudioModal';
import { CustomArtifactModal } from './components/CustomArtifactModal';
import { LightboxItem, VisualLightboxModal } from './components/VisualLightboxModal';
import { CodePreviewItem, CodePreviewModal } from './components/CodePreviewModal';
import { PinGate } from './components/PinGate';
import { AuroraOrb } from './components/AuroraOrb';

export function App() {
  const [authState, setAuthState] = useState<AuthState>({
    status: 'checking',
    serverKeys: { gemini: false, tavily: false },
  });
  const [settings, setSettings] = useState<ApiSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [spaces, setSpaces] = useState<AuroraSpace[]>(() => loadSpaces());
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(() => {
    const savedSpaces = loadSpaces();
    const savedId = loadActiveSpaceId();
    return savedId && savedSpaces.some((s) => s.id === savedId) ? savedId : null;
  });
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadConversations();
    return saved[0]?.id ?? null;
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 960 : false
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [spacesOpen, setSpacesOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const [mode, setMode] = useState<ChatMode>('chat');
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(settings.thinkingLevel);
  const [deepResearchEngine, setDeepResearchEngine] = useState<DeepResearchEngine>(
    settings.deepResearchEngine || 'hydrogen-fast'
  );
  const [academicDeepResearch, setAcademicDeepResearch] = useState(false);
  const [reportFormatChoice, setReportFormatChoice] = useState<ReportFormatChoice>(
    settings.defaultReportFormat
  );
  const [interactivePresentStyle, setInteractivePresentStyle] =
    useState<InteractivePresentStyle>('auto');
  const [interactivePresentQuizzes, setInteractivePresentQuizzes] =
    useState<boolean>(false);
  const [customResearchStyle, setCustomResearchStyle] =
    useState<CustomResearchStyle>('auto');
  const [imageModel, setImageModel] = useState<ImageModelId>(
    settings.imageModel || 'gemini-3.1-flash-image-preview'
  );
  const [imageAspectRatio, setImageAspectRatio] = useState<ImageAspectRatio>(
    settings.defaultImageAspectRatio || 'auto'
  );
  const [editLastImage, setEditLastImage] = useState<boolean>(true);

  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const [studioReport, setStudioReport] = useState<ResearchReportData | null>(null);
  const [studioFormat, setStudioFormat] = useState<ReportFormat>('slides');
  const [activeCustomArtifact, setActiveCustomArtifact] =
    useState<CustomHtmlArtifact | null>(null);
  const [lightboxItem, setLightboxItem] = useState<LightboxItem | null>(null);
  const [codePreviewItem, setCodePreviewItem] = useState<CodePreviewItem | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const autoTitleControllersRef = useRef<Set<AbortController>>(new Set());
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragCounterRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const lastActiveIdRef = useRef<string | null>(activeId);

  const SCROLL_BOTTOM_THRESHOLD_PX = 80;

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const effectiveSpace = useMemo(() => {
    const targetSpaceId = activeConversation?.spaceId || activeSpaceId;
    if (!targetSpaceId) return null;
    return spaces.find((s) => s.id === targetSpaceId) ?? null;
  }, [activeConversation?.spaceId, activeSpaceId, spaces]);

  const findLatestReadyImage = (
    messages: ChatMessage[]
  ): GeneratedImageAsset | null => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const imgs = messages[i].generatedImages || [];
      for (let j = imgs.length - 1; j >= 0; j--) {
        if (imgs[j].status === 'ready') return imgs[j];
      }
    }
    return null;
  };

  const canEditLastImage = useMemo(
    () => Boolean(activeConversation && findLatestReadyImage(activeConversation.messages)),
    [activeConversation]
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
    applyDocumentTheme(settings.defaultReportTheme);
  }, [settings.defaultReportTheme]);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveSpaces(spaces);
  }, [spaces]);

  useEffect(() => {
    saveMemories(memories);
  }, [memories]);

  useEffect(() => {
    saveActiveSpaceId(activeSpaceId);
  }, [activeSpaceId]);

  useEffect(() => {
    const controllers = autoTitleControllersRef.current;
    return () => {
      for (const ctrl of controllers) {
        ctrl.abort();
      }
      controllers.clear();
    };
  }, []);

  useEffect(() => {
    if (authState.status !== 'unlocked') return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const isMod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Cmd/Ctrl+K toggles Command Palette even while typing in inputs
      if (isMod && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      // Cmd/Ctrl+Shift+O starts a new chat
      if (isMod && e.shiftKey && !e.altKey && key === 'o') {
        e.preventDefault();
        if (!isBusy) {
          setCommandPaletteOpen(false);
          setActiveId(null);
          setInputText('');
          setAttachments([]);
          if (window.innerWidth <= 820) setSidebarOpen(false);
        }
        return;
      }

      // Cmd/Ctrl+B toggles the sidebar
      if (isMod && !e.shiftKey && !e.altKey && key === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }

      // Cmd/Ctrl+, toggles Settings
      if (isMod && !e.shiftKey && !e.altKey && e.key === ',') {
        e.preventDefault();
        setCommandPaletteOpen(false);
        setSettingsOpen((v) => !v);
        return;
      }

      // '/' focuses composer when not typing in a form control and no modal is open
      if (!isMod && !e.altKey && !e.shiftKey && e.key === '/') {
        const anyModalOpen =
          commandPaletteOpen ||
          settingsOpen ||
          spacesOpen ||
          Boolean(studioReport) ||
          Boolean(activeCustomArtifact) ||
          Boolean(lightboxItem) ||
          Boolean(codePreviewItem);
        if (anyModalOpen) return;

        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase() ?? '';
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(target?.isContentEditable);
        if (isEditable) return;

        e.preventDefault();
        textareaRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    authState.status,
    codePreviewItem,
    commandPaletteOpen,
    isBusy,
    lightboxItem,
    settingsOpen,
    spacesOpen,
    studioReport,
    activeCustomArtifact,
  ]);

  useEffect(() => {
    if (isBusy) {
      dragCounterRef.current = 0;
      setIsDraggingFiles(false);
    }
  }, [isBusy]);

  const lastMessage = activeConversation?.messages[activeConversation.messages.length - 1];
  const scrollSignal = `${activeConversation?.messages.length ?? 0}:${lastMessage?.content.length ?? 0}:${lastMessage?.thoughts?.length ?? 0}:${lastMessage?.generatedImages?.length ?? 0}:${lastMessage?.researchProgress?.steps.filter((s) => s.status === 'done').length ?? 0}:${Boolean(lastMessage?.reportData)}`;

  useEffect(() => {
    const convChanged = lastActiveIdRef.current !== activeId;
    lastActiveIdRef.current = activeId;

    const el = stageRef.current;
    if (convChanged) {
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
      if (el && activeConversation && activeConversation.messages.length > 0) {
        requestAnimationFrame(() => {
          el.scrollTo({ top: el.scrollHeight, behavior: 'auto' });
        });
      }
      return;
    }

    if (!el || !activeConversation || activeConversation.messages.length === 0) {
      setShowScrollBottom(false);
      return;
    }

    if (isNearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: isBusy ? 'auto' : 'smooth' });
    }
  }, [activeId, scrollSignal, isBusy, activeConversation]);

  const handleStageScroll = () => {
    const el = stageRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom <= SCROLL_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = near;
    const hasMessages = Boolean(activeConversation && activeConversation.messages.length > 0);
    setShowScrollBottom(!near && hasMessages);
  };

  const scrollToBottom = () => {
    const el = stageRef.current;
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const hasDraggedFiles = (e: React.DragEvent<HTMLElement>): boolean =>
    Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const handleMainDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    if (isBusy) return;
    dragCounterRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleMainDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = isBusy ? 'none' : 'copy';
    }
  };

  const handleMainDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleMainDrop = async (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    if (isBusy) return;
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;

    const { attachments: loaded, rejected } = await readFilesAsAttachments(files);
    if (loaded.length > 0) {
      setAttachments((prev) => [...prev, ...loaded]);
    }
    if (rejected.length > 0) {
      setFileNotice(rejected.map((r) => r.message).join(' '));
    } else {
      setFileNotice(null);
    }
  };

  const handleSaveSettings = (next: ApiSettings) => {
    setSettings(next);
    setThinkingLevel(next.thinkingLevel);
    setDeepResearchEngine(next.deepResearchEngine);
    setReportFormatChoice(next.defaultReportFormat);
    setImageModel(next.imageModel);
    setImageAspectRatio(next.defaultImageAspectRatio);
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
    void deleteConversationImages(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const handleTogglePinConversation = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
  };

  const handleRenameConversation = (id: string, nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: trimmed, manualTitle: true } : c
      )
    );
  };

  const handleExportConversationMarkdown = (conv: Conversation) => {
    const md = formatConversationMarkdown(conv);
    downloadTextFile(
      `${slugifyFilename(conv.title)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleImportBackup = (result: ImportBackupResult) => {
    setConversations(result.conversations);
    if (result.spaces) {
      setSpaces(result.spaces);
      if (activeSpaceId && !result.spaces.some((s) => s.id === activeSpaceId)) {
        setActiveSpaceId(null);
      }
    }
    if (result.memories) {
      setMemories(result.memories);
    }
    handleSaveSettings(result.settings);
  };

  const handleSelectActiveSpace = (spaceId: string | null) => {
    const validId = spaceId && spaces.some((s) => s.id === spaceId) ? spaceId : null;
    setActiveSpaceId(validId);
    // Keep current open conversation in sync only if it exists and is empty or user switches via header/sidebar
    if (activeConversation) {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeConversation.id) return c;
          if (validId) return { ...c, spaceId: validId };
          const { spaceId: _removed, ...rest } = c;
          return rest;
        })
      );
    }
  };

  const handleSaveSpace = (space: AuroraSpace) => {
    setSpaces((prev) => {
      const idx = prev.findIndex((s) => s.id === space.id);
      if (idx === -1) return [space, ...prev];
      const next = [...prev];
      next[idx] = space;
      return next;
    });
  };

  const handleDeleteSpace = (spaceId: string) => {
    void deleteAllSpaceFiles(spaceId);
    setSpaces((prev) => prev.filter((s) => s.id !== spaceId));
    setConversations((prev) => clearSpaceReferencesFromConversations(prev, spaceId));
    if (activeSpaceId === spaceId) {
      setActiveSpaceId(null);
    }
  };

  const handleAddMemory = (
    rawText: string,
    source: MemoryItem['source'] = 'manual'
  ): { added: boolean; duplicate?: boolean } => {
    const clean = rawText.trim().replace(/\s+/g, ' ').slice(0, 600);
    if (!clean) return { added: false };
    const key = normalizeMemoryTextKey(clean);
    const now = Date.now();
    let isDuplicate = false;

    setMemories((prev) => {
      const existing = prev.find((m) => normalizeMemoryTextKey(m.text) === key);
      if (existing) {
        isDuplicate = true;
        return prev.map((m) =>
          m.id === existing.id
            ? { ...m, enabled: true, updatedAt: now, source: source ?? m.source }
            : m
        );
      }
      const nextItem: MemoryItem = {
        id: `mem-${now}-${Math.random().toString(36).slice(2, 7)}`,
        text: clean,
        enabled: true,
        source,
        createdAt: now,
        updatedAt: now,
      };
      return [nextItem, ...prev];
    });

    return { added: !isDuplicate, duplicate: isDuplicate };
  };

  const handleUpdateMemory = (id: string, nextText: string) => {
    const clean = nextText.trim().replace(/\s+/g, ' ').slice(0, 600);
    if (!clean) return;
    setMemories((prev) =>
      prev.map((m) => (m.id === id ? { ...m, text: clean, updatedAt: Date.now() } : m))
    );
  };

  const handleToggleMemory = (id: string) => {
    setMemories((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, enabled: !m.enabled, updatedAt: Date.now() } : m
      )
    );
  };

  const handleDeleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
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
    setActiveCustomArtifact(null);
    setAuthState({
      status: 'locked',
      serverKeys: { gemini: false, tavily: false },
    });
  };

  const generateAndPersistInlineImages = async (opts: {
    convId: string;
    msgId: string;
    markdown: string;
    userAttachments: Attachment[];
    signal: AbortSignal;
  }) => {
    const { convId, msgId, markdown, userAttachments, signal } = opts;
    const directives = extractImageDirectives(markdown, msgId);
    if (directives.length === 0) return;

    const imageAttachments: ReferenceImageInput[] = userAttachments
      .filter((att) => att.mimeType.startsWith('image/') && att.base64)
      .map((att) => ({
        mimeType: att.mimeType,
        base64: att.base64!,
      }));

    const initialAssets: GeneratedImageAsset[] = directives.map((d, idx) => ({
      id: `${msgId}-img-${idx}-${Date.now()}`,
      imageKey: d.imageKey,
      prompt: d.spec.prompt,
      caption: d.spec.caption,
      aspectRatio: d.spec.aspectRatio || imageAspectRatio,
      status: 'generating',
      createdAt: Date.now() + idx,
      usedReferenceImage: Boolean(d.spec.useAttachedImage && imageAttachments.length > 0),
    }));

    updateAssistantMessage(convId, msgId, (m) => ({
      ...m,
      statusText:
        directives.length === 1
          ? 'Generating embedded image...'
          : `Generating ${directives.length} embedded images...`,
      generatedImages: initialAssets,
    }));

    const runOne = async (idx: number) => {
      const directive = directives[idx];
      const asset = initialAssets[idx];
      const useRefs = Boolean(
        directive.spec.useAttachedImage && imageAttachments.length > 0
      );

      try {
        const res = await generateGeminiImage({
          apiKey: settings.geminiKey,
          useServerProxy: useServerGeminiProxy,
          model: imageModel,
          prompt: directive.spec.prompt,
          aspectRatio: directive.spec.aspectRatio || imageAspectRatio,
          referenceImages: useRefs ? imageAttachments : [],
          signal,
        });

        await saveGeneratedImage({
          id: asset.id,
          conversationId: convId,
          mimeType: res.mimeType,
          base64: res.base64,
        });

        updateAssistantMessage(convId, msgId, (m) => ({
          ...m,
          generatedImages: (m.generatedImages || []).map((img) =>
            img.imageKey === asset.imageKey
              ? {
                  ...img,
                  mimeType: res.mimeType,
                  modelUsed: res.modelUsed,
                  status: 'ready',
                  error: undefined,
                  usedReferenceImage: useRefs,
                  createdAt: Date.now(),
                }
              : img
          ),
        }));
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          throw err;
        }
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        updateAssistantMessage(convId, msgId, (m) => ({
          ...m,
          generatedImages: (m.generatedImages || []).map((img) =>
            img.imageKey === asset.imageKey
              ? {
                  ...img,
                  status: 'error',
                  error: isAbort
                    ? 'Image generation cancelled.'
                    : err instanceof Error
                      ? err.message
                      : 'Image generation failed.',
                }
              : img
          ),
        }));
      }
    };

    const concurrency = Math.min(2, directives.length);
    let cursor = 0;
    const workers = Array.from({ length: concurrency }, async () => {
      while (cursor < directives.length && !signal.aborted) {
        const nextIdx = cursor++;
        await runOne(nextIdx);
      }
    });
    await Promise.all(workers);
  };

  const handleRegenerateImage = async (
    convId: string,
    msgId: string,
    imageKey: string
  ) => {
    if (isBusy || !hasGeminiAccess) {
      if (!hasGeminiAccess) setSettingsOpen(true);
      return;
    }

    const conv = conversations.find((c) => c.id === convId);
    const msgIdx = conv?.messages.findIndex((m) => m.id === msgId) ?? -1;
    if (!conv || msgIdx === -1) return;

    const msg = conv.messages[msgIdx];
    const existingAsset = msg.generatedImages?.find((img) => img.imageKey === imageKey);
    const directives = extractImageDirectives(msg.content, msg.id);
    const matchingDirective = directives.find((d) => d.imageKey === imageKey);

    const prompt = existingAsset?.prompt || matchingDirective?.spec.prompt || '';
    if (!prompt) return;

    const aspectRatio =
      existingAsset?.aspectRatio ||
      matchingDirective?.spec.aspectRatio ||
      imageAspectRatio;
    const caption = existingAsset?.caption || matchingDirective?.spec.caption;

    const prevUserMsg =
      msgIdx > 0 && conv.messages[msgIdx - 1].role === 'user'
        ? conv.messages[msgIdx - 1]
        : null;
    const userImageRefs: ReferenceImageInput[] = (prevUserMsg?.attachments || [])
      .filter((att) => att.mimeType.startsWith('image/') && att.base64)
      .map((att) => ({
        mimeType: att.mimeType,
        base64: att.base64!,
      }));

    let referenceImages: ReferenceImageInput[] = [];
    if (existingAsset?.usedReferenceImage || matchingDirective?.spec.useAttachedImage) {
      if (userImageRefs.length > 0) {
        referenceImages = userImageRefs;
      } else if (msgIdx > 0) {
        const priorReady = findLatestReadyImage(conv.messages.slice(0, msgIdx));
        if (priorReady) {
          const priorData = await getGeneratedImageBase64(priorReady.id);
          if (priorData) referenceImages = [priorData];
        }
      }
    }

    if (existingAsset) {
      await deleteGeneratedImage(existingAsset.id);
    }

    const newAssetId = `${msgId}-${imageKey}-${Date.now()}`;
    const pendingAsset: GeneratedImageAsset = {
      id: newAssetId,
      imageKey,
      prompt,
      caption,
      aspectRatio,
      status: 'generating',
      createdAt: Date.now(),
      usedReferenceImage: referenceImages.length > 0,
    };

    updateAssistantMessage(convId, msgId, (m) => {
      const list = m.generatedImages || [];
      const found = list.some((i) => i.imageKey === imageKey);
      return {
        ...m,
        generatedImages: found
          ? list.map((i) => (i.imageKey === imageKey ? pendingAsset : i))
          : [...list, pendingAsset],
      };
    });

    const controller = new AbortController();
    abortRef.current = controller;
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    setIsBusy(true);

    try {
      const res = await generateGeminiImage({
        apiKey: settings.geminiKey,
        useServerProxy: useServerGeminiProxy,
        model: imageModel,
        prompt,
        aspectRatio,
        referenceImages,
        signal: controller.signal,
      });

      await saveGeneratedImage({
        id: newAssetId,
        conversationId: convId,
        mimeType: res.mimeType,
        base64: res.base64,
      });

      updateAssistantMessage(convId, msgId, (m) => ({
        ...m,
        generatedImages: (m.generatedImages || []).map((img) =>
          img.imageKey === imageKey
            ? {
                ...img,
                id: newAssetId,
                mimeType: res.mimeType,
                modelUsed: res.modelUsed,
                status: 'ready',
                error: undefined,
                usedReferenceImage: referenceImages.length > 0,
                createdAt: Date.now(),
              }
            : img
        ),
      }));
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        setAuthState({
          status: 'locked',
          serverKeys: { gemini: false, tavily: false },
        });
      }
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      updateAssistantMessage(convId, msgId, (m) => ({
        ...m,
        generatedImages: (m.generatedImages || []).map((img) =>
          img.imageKey === imageKey
            ? {
                ...img,
                status: 'error',
                error: isAbort
                  ? 'Image regeneration cancelled.'
                  : err instanceof Error
                    ? err.message
                    : 'Failed to regenerate image.',
              }
            : img
        ),
      }));
    } finally {
      abortRef.current = null;
      setIsBusy(false);
    }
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
          : mode === 'custom-research'
            ? 'Initializing CustomResearch...'
            : mode === 'interactive-present'
              ? 'Initializing InteractivePresent...'
              : mode === 'image'
                ? 'Generating image with Aurora...'
                : 'Connecting to AuroraAI...',
      createdAt: now + 1,
      mode,
      preferredFormat: reportFormatChoice,
      isStreaming: true,
    };

    const targetConvSpaceId = targetConvId
      ? conversations.find((c) => c.id === targetConvId)?.spaceId
      : activeSpaceId || undefined;
    const resolvedSpace = targetConvSpaceId
      ? spaces.find((s) => s.id === targetConvSpaceId) ?? null
      : null;

    const isNewChat = !targetConvId;
    let initialTitle = '';

    if (!targetConvId) {
      initialTitle =
        promptText.trim().slice(0, 52) ||
        (promptAttachments[0]?.name ? `File: ${promptAttachments[0].name}` : 'New Chat');
      const newConv: Conversation = {
        id: convId,
        title: initialTitle,
        createdAt: now,
        updatedAt: now,
        mode,
        messages: [userMsg, botMsg],
        ...(resolvedSpace ? { spaceId: resolvedSpace.id } : {}),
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
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    setIsBusy(true);

    const fireAutoTitle = (assistantText: string) => {
      if (!isNewChat || !initialTitle || controller.signal.aborted) return;
      if (!assistantText.trim()) return;

      const titleCtrl = new AbortController();
      autoTitleControllersRef.current.add(titleCtrl);

      void generateGeminiContent({
        apiKey: settings.geminiKey,
        useServerProxy: useServerGeminiProxy,
        model: settings.model,
        thinkingLevel: 'minimal',
        prompt: buildAutoTitlePrompt(promptText, assistantText),
        useGoogleSearch: false,
        disableTools: true,
        signal: titleCtrl.signal,
      })
        .then((res) => {
          const candidate = cleanGeneratedTitle(res.text);
          if (!candidate || titleCtrl.signal.aborted) return;
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== convId) return c;
              if (
                !shouldApplyAutoTitle({
                  conversation: c,
                  initialTitle,
                  candidateTitle: candidate,
                })
              ) {
                return c;
              }
              return { ...c, title: candidate };
            })
          );
        })
        .catch(() => {
          // Silently ignore auto-title errors and never trigger auth lock
        })
        .finally(() => {
          autoTitleControllersRef.current.delete(titleCtrl);
        });
    };

    try {
      if (mode === 'image') {
        const directImageRefs: ReferenceImageInput[] = promptAttachments
          .filter((att) => att.mimeType.startsWith('image/') && att.base64)
          .map((att) => ({
            mimeType: att.mimeType,
            base64: att.base64!,
          }));

        let referenceImages = directImageRefs;
        if (referenceImages.length === 0 && editLastImage) {
          const priorReady = findLatestReadyImage(baseHistory);
          if (priorReady) {
            const priorData = await getGeneratedImageBase64(priorReady.id);
            if (priorData) {
              referenceImages = [priorData];
            }
          }
        }

        const imageKey = `${botMsgId}-img-0`;
        const assetId = `${botMsgId}-img-0-${Date.now()}`;
        const usedReferenceImage = referenceImages.length > 0;

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          statusText: usedReferenceImage
            ? 'Editing image with Aurora...'
            : 'Generating image with Aurora...',
          generatedImages: [
            {
              id: assetId,
              imageKey,
              prompt: promptText,
              aspectRatio: imageAspectRatio,
              status: 'generating',
              createdAt: Date.now(),
              usedReferenceImage,
            },
          ],
        }));

        const res = await generateGeminiImage({
          apiKey: settings.geminiKey,
          useServerProxy: useServerGeminiProxy,
          model: imageModel,
          prompt: promptText,
          aspectRatio: imageAspectRatio,
          referenceImages,
          signal: controller.signal,
        });

        await saveGeneratedImage({
          id: assetId,
          conversationId: convId,
          mimeType: res.mimeType,
          base64: res.base64,
        });

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          isStreaming: false,
          statusText: undefined,
          content: res.text || '',
          generatedImages: [
            {
              id: assetId,
              imageKey,
              prompt: promptText,
              aspectRatio: imageAspectRatio,
              mimeType: res.mimeType,
              modelUsed: res.modelUsed,
              status: 'ready',
              createdAt: Date.now(),
              usedReferenceImage,
            },
          ],
        }));
      } else if (mode === 'deep-research') {
        const activeSpaceFiles = resolvedSpace
          ? await getSpaceFiles(resolvedSpace.id)
          : [];
        const activeMemories =
          settings.memoryEnabled !== false ? memories : undefined;

        const reportData = await runDeepResearch({
          query: promptText,
          academicFocus: academicDeepResearch,
          attachments: promptAttachments,
          settings,
          engine: deepResearchEngine,
          customSystemPrompt: resolvedSpace?.customInstructions,
          memories: activeMemories,
          spaceFiles: activeSpaceFiles,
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
          statusText: undefined,
          content: reportData.rawMarkdown,
          citations: reportData.sources,
          reportData,
        }));

        await generateAndPersistInlineImages({
          convId,
          msgId: botMsgId,
          markdown: reportData.rawMarkdown,
          userAttachments: promptAttachments,
          signal: controller.signal,
        });

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          isStreaming: false,
          statusText: undefined,
        }));

        fireAutoTitle(reportData.title || reportData.rawMarkdown);

        if (reportFormatChoice !== 'ask') {
          setStudioReport(reportData);
          setStudioFormat(reportFormatChoice);
        }
      } else if (mode === 'interactive-present') {
        const activeSpaceFiles = resolvedSpace
          ? await getSpaceFiles(resolvedSpace.id)
          : [];
        const activeMemories =
          settings.memoryEnabled !== false ? memories : undefined;

        const result = await runInteractivePresent({
          query: promptText,
          attachments: promptAttachments,
          settings,
          presentationStyle: interactivePresentStyle,
          includeQuizzes: interactivePresentQuizzes,
          customSystemPrompt: resolvedSpace?.customInstructions,
          memories: activeMemories,
          spaceFiles: activeSpaceFiles,
          useServerProxy: useServerGeminiProxy,
          signal: controller.signal,
          onProgress: (progress) => {
            updateAssistantMessage(convId, botMsgId, (m) => ({
              ...m,
              researchProgress: progress,
              citations: progress.discoveredSources,
            }));
          },
        });

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          isStreaming: false,
          statusText: undefined,
          content: result.summaryMarkdown,
          citations: result.citations,
          customArtifact: result.artifact,
        }));

        fireAutoTitle(result.artifact.title || result.summaryMarkdown);
        setActiveCustomArtifact(result.artifact);
      } else if (mode === 'custom-research') {
        const activeSpaceFiles = resolvedSpace
          ? await getSpaceFiles(resolvedSpace.id)
          : [];
        const activeMemories =
          settings.memoryEnabled !== false ? memories : undefined;

        const result = await runCustomResearch({
          query: promptText,
          academicFocus: academicDeepResearch,
          attachments: promptAttachments,
          settings,
          engine: deepResearchEngine,
          outputStyle: customResearchStyle,
          customSystemPrompt: resolvedSpace?.customInstructions,
          memories: activeMemories,
          spaceFiles: activeSpaceFiles,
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
          content: result.markdown,
          citations: result.citations,
          customArtifact: result.artifact,
        }));

        fireAutoTitle(result.artifact.title || result.markdown);
        setActiveCustomArtifact(result.artifact);
      } else {
        const contents = buildConversationContents(
          baseHistory,
          promptText,
          promptAttachments
        );

        const activeSpaceFiles = resolvedSpace
          ? await getSpaceFiles(resolvedSpace.id)
          : [];
        const activeMemories =
          settings.memoryEnabled !== false ? memories : undefined;

        const result = await streamGeminiChat({
          apiKey: settings.geminiKey,
          tavilyKey: settings.tavilyKey,
          useServerProxy: useServerGeminiProxy,
          useServerTavilyProxy,
          model: settings.model,
          thinkingLevel,
          mode,
          contents,
          customSystemPrompt: resolvedSpace?.customInstructions,
          memories: activeMemories,
          spaceFiles: activeSpaceFiles,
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

        const finalText = result.text || 'Response completed.';

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          statusText: undefined,
          content: finalText,
          thoughts: result.thoughts || m.thoughts,
          citations: result.citations,
          rawTurns: result.rawTurns,
          usage: result.usage,
        }));

        await generateAndPersistInlineImages({
          convId,
          msgId: botMsgId,
          markdown: finalText,
          userAttachments: promptAttachments,
          signal: controller.signal,
        });

        updateAssistantMessage(convId, botMsgId, (m) => ({
          ...m,
          isStreaming: false,
          statusText: undefined,
        }));

        fireAutoTitle(finalText);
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
        generatedImages: m.generatedImages?.map((img) =>
          img.status === 'generating'
            ? {
                ...img,
                status: 'error',
                error: isAbort
                  ? 'Generation stopped by user.'
                  : err instanceof Error
                    ? err.message
                    : 'Image generation failed.',
              }
            : img
        ),
        error:
          m.generatedImages && m.generatedImages.length > 0 && !m.content
            ? undefined
            : isAbort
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

    // Intercept local `/remember <fact>` command without burning an API call
    if (attachments.length === 0) {
      const rememberCmd = parseRememberCommand(trimmed);
      if (rememberCmd.isCommand) {
        if (rememberCmd.error) {
          setInfoNotice(rememberCmd.error);
          return;
        }
        const res = handleAddMemory(rememberCmd.fact, 'command');
        setInputText('');
        const shortFact =
          rememberCmd.fact.length > 90
            ? `${rememberCmd.fact.slice(0, 89)}…`
            : rememberCmd.fact;
        setInfoNotice(
          res.duplicate
            ? `Already in Memory (re-enabled): "${shortFact}"`
            : `Saved to Memory: "${shortFact}"`
        );
        return;
      }
    }

    setInfoNotice(null);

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

  const handleEditUserMessage = (userMsgIndex: number, nextContent: string) => {
    if (!activeConversation || isBusy) return;
    const truncated = truncateHistoryForUserEdit(activeConversation.messages, userMsgIndex);
    if (!truncated) return;
    const trimmed = nextContent.trim();
    if (!trimmed) return;

    void executePrompt(
      trimmed,
      truncated.originalUserMessage.attachments || [],
      activeConversation.id,
      truncated.baseHistory
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const activityState = isBusy
    ? mode === 'deep-research' ||
      mode === 'custom-research' ||
      mode === 'interactive-present'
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
            <span className="pin-checking-label">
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
          const picked = conversations.find((c) => c.id === id);
          if (picked?.spaceId && spaces.some((s) => s.id === picked.spaceId)) {
            setActiveSpaceId(picked.spaceId);
          }
          if (window.innerWidth <= 820) setSidebarOpen(false);
        }}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        onTogglePin={handleTogglePinConversation}
        onRename={handleRenameConversation}
        onExportMarkdown={handleExportConversationMarkdown}
        spaces={spaces}
        activeSpaceId={effectiveSpace?.id ?? null}
        onSelectActiveSpace={handleSelectActiveSpace}
        onOpenSpaces={() => setSpacesOpen(true)}
        settings={settings}
        serverKeys={authState.serverKeys}
      />

      <main
        className="aurora-main"
        onDragEnter={handleMainDragEnter}
        onDragOver={handleMainDragOver}
        onDragLeave={handleMainDragLeave}
        onDrop={(e) => void handleMainDrop(e)}
      >
        {isDraggingFiles && !isBusy && (
          <div className="drop-overlay" aria-hidden="true">
            <div className="drop-overlay-card">
              <div className="drop-overlay-icon">
                <UploadCloud size={28} />
              </div>
              <div className="drop-overlay-title">Drop files to attach</div>
              <div className="drop-overlay-sub">
                Images, PDFs, audio, code &amp; docs up to {formatBytes(MAX_ATTACHMENT_BYTES, 0)} each
              </div>
            </div>
          </div>
        )}

        <Header
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onNewChat={handleNewChat}
          mode={mode}
          onToggleDeepResearch={() =>
            setMode((prev) => (prev === 'deep-research' ? 'chat' : 'deep-research'))
          }
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenSpaces={() => setSpacesOpen(true)}
          activeSpace={effectiveSpace}
          onLock={!authState.devBypass ? handleLock : undefined}
          serverKeys={authState.serverKeys}
          settings={settings}
        />

        <div className="aurora-stage" ref={stageRef} onScroll={handleStageScroll}>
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
                    isBusy={isBusy}
                    onOpenArtifact={(report, fmt) => {
                      setStudioReport(report);
                      setStudioFormat(fmt);
                    }}
                    onOpenCustomArtifact={(artifact) =>
                      setActiveCustomArtifact(artifact)
                    }
                    onRegenerate={
                      msg.role === 'assistant' && !msg.isStreaming
                        ? () => handleRegenerate(idx)
                        : undefined
                    }
                    onEditUserMessage={
                      msg.role === 'user' && !isBusy
                        ? (nextContent) => handleEditUserMessage(idx, nextContent)
                        : undefined
                    }
                    onRemember={(snippet) => {
                      const res = handleAddMemory(snippet, 'message');
                      const preview =
                        snippet.length > 80 ? `${snippet.slice(0, 79)}…` : snippet;
                      setInfoNotice(
                        res.duplicate
                          ? `Already in Memory: "${preview}"`
                          : `Saved to Memory: "${preview}"`
                      );
                    }}
                    onRegenerateImage={
                      msg.role === 'assistant' && !isBusy
                        ? (imageKey) =>
                            void handleRegenerateImage(
                              activeConversation.id,
                              msg.id,
                              imageKey
                            )
                        : undefined
                    }
                    onOpenLightbox={(item) => setLightboxItem(item)}
                    onOpenCodePreview={(item) => setCodePreviewItem(item)}
                    onCancelResearch={msg.isStreaming ? handleStop : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {showScrollBottom && activeConversation && activeConversation.messages.length > 0 && (
          <div className="scroll-bottom-anchor">
            <button
              type="button"
              className="scroll-bottom-btn"
              onClick={scrollToBottom}
              aria-label="Jump to bottom"
            >
              <ArrowDown size={13} />
              <span>Jump to bottom</span>
            </button>
          </div>
        )}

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
          interactivePresentStyle={interactivePresentStyle}
          onInteractivePresentStyleChange={setInteractivePresentStyle}
          interactivePresentQuizzes={interactivePresentQuizzes}
          onToggleInteractivePresentQuizzes={() =>
            setInteractivePresentQuizzes((v) => !v)
          }
          customResearchStyle={customResearchStyle}
          onCustomResearchStyleChange={setCustomResearchStyle}
          imageModel={imageModel}
          onImageModelChange={setImageModel}
          imageAspectRatio={imageAspectRatio}
          onImageAspectRatioChange={setImageAspectRatio}
          canEditLastImage={canEditLastImage}
          editLastImage={editLastImage}
          onToggleEditLastImage={() => setEditLastImage((v) => !v)}
          attachments={attachments}
          onAddAttachments={(files) => setAttachments((prev) => [...prev, ...files])}
          onRemoveAttachment={(id) =>
            setAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          fileNotice={fileNotice}
          onDismissFileNotice={() => setFileNotice(null)}
          infoNotice={infoNotice}
          onDismissInfoNotice={() => setInfoNotice(null)}
          isBusy={isBusy}
          onSend={handleSend}
          onStop={handleStop}
          fileInputRef={fileInputRef}
          textareaRef={textareaRef}
        />
      </main>

      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        conversations={conversations}
        activeConversationId={activeId}
        spaces={spaces}
        activeSpaceId={effectiveSpace?.id ?? null}
        mode={mode}
        theme={settings.defaultReportTheme}
        sidebarOpen={sidebarOpen}
        canLock={!authState.devBypass}
        canExportCurrent={Boolean(activeConversation)}
        isBusy={isBusy}
        onNewChat={handleNewChat}
        onToggleDeepResearch={() =>
          setMode((prev) => (prev === 'deep-research' ? 'chat' : 'deep-research'))
        }
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onOpenSpaces={() => setSpacesOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onExportCurrentMarkdown={() => {
          if (activeConversation) handleExportConversationMarkdown(activeConversation);
        }}
        onLock={!authState.devBypass ? () => void handleLock() : undefined}
        onSelectMode={(nextMode) => setMode(nextMode)}
        onSelectTheme={(nextTheme) =>
          handleSaveSettings({ ...settings, defaultReportTheme: nextTheme })
        }
        onSelectSpace={(spaceId) => handleSelectActiveSpace(spaceId)}
        onSelectConversation={(id) => {
          if (isBusy) return;
          setActiveId(id);
          const picked = conversations.find((c) => c.id === id);
          if (picked?.spaceId && spaces.some((s) => s.id === picked.spaceId)) {
            setActiveSpaceId(picked.spaceId);
          }
          if (window.innerWidth <= 820) setSidebarOpen(false);
        }}
      />

      <SettingsModal
        key={settingsOpen ? 'open' : 'closed'}
        open={settingsOpen}
        settings={settings}
        conversations={conversations}
        spaces={spaces}
        memories={memories}
        serverKeys={authState.serverKeys}
        onSave={handleSaveSettings}
        onImportBackup={handleImportBackup}
        onAddMemory={handleAddMemory}
        onUpdateMemory={handleUpdateMemory}
        onToggleMemory={handleToggleMemory}
        onDeleteMemory={handleDeleteMemory}
        onClose={() => setSettingsOpen(false)}
      />

      <SpacesModal
        key={spacesOpen ? 'open' : 'closed'}
        open={spacesOpen}
        spaces={spaces}
        activeSpaceId={activeSpaceId}
        onSelectActive={handleSelectActiveSpace}
        onSaveSpace={handleSaveSpace}
        onDeleteSpace={handleDeleteSpace}
        onClose={() => setSpacesOpen(false)}
      />

      <ArtifactStudioModal
        report={studioReport}
        initialFormat={studioFormat}
        initialTheme={settings.defaultReportTheme}
        onClose={() => setStudioReport(null)}
      />

      <CustomArtifactModal
        artifact={activeCustomArtifact}
        onClose={() => setActiveCustomArtifact(null)}
      />

      <VisualLightboxModal
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
      />

      <CodePreviewModal
        item={codePreviewItem}
        onClose={() => setCodePreviewItem(null)}
      />
    </div>
  );
}

export default App;
