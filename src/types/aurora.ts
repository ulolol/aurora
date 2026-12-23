export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export type DeepResearchEngine = 'hydrogen-fast' | 'gemini-agent';

export type DeepResearchAgentId =
  | 'deep-research-preview-04-2026'
  | 'deep-research-max-preview-04-2026';

export type ReportFormat = 'slides' | 'report' | 'pdf';
export type ReportFormatChoice = 'ask' | ReportFormat;
export type ReportTheme = 'aurora-cobalt' | 'editorial-ivory' | 'obsidian-mono';

export type ChatMode =
  | 'chat'
  | 'academic'
  | 'deep-research'
  | 'custom-research'
  | 'interactive-present'
  | 'image';

export type InteractivePresentStyle = 'auto' | 'slides' | 'course';
export type CustomResearchStyle =
  | 'auto'
  | 'interactive-app'
  | 'editorial-dossier'
  | 'visual-briefing';

export interface CustomHtmlArtifact {
  id: string;
  kind: 'interactive-present' | 'custom-research';
  title: string;
  subtitle: string;
  formatLabel: string;
  themeName: string;
  html: string;
  generatedAt: string;
  engineLabel: string;
  sources: Citation[];
  auditScore?: number;
  attachedFileNames?: string[];
}

export type ImageModelId =
  | 'gemini-3.1-flash-image-preview'
  | 'gemini-3-pro-image-preview'
  | 'gemini-2.5-flash-image';

export type ImageAspectRatio =
  | 'auto'
  | '1:1'
  | '16:9'
  | '4:3'
  | '3:2'
  | '9:16'
  | '3:4';

export interface ApiSettings {
  geminiKey: string;
  tavilyKey: string;
  model: string;
  thinkingLevel: ThinkingLevel;
  deepResearchEngine: DeepResearchEngine;
  deepResearchAgent: DeepResearchAgentId;
  rememberKeys: boolean;
  defaultReportFormat: ReportFormatChoice;
  defaultReportTheme: ReportTheme;
  imageModel: ImageModelId;
  defaultImageAspectRatio: ImageAspectRatio;
  memoryEnabled?: boolean;
}

export interface SpaceFileMeta {
  id: string;
  spaceId: string;
  name: string;
  mimeType: string;
  size: number;
  hasTextContent?: boolean;
  textCharCount?: number;
  createdAt: number;
}

export interface AuroraSpace {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  customInstructions: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryItem {
  id: string;
  text: string;
  enabled: boolean;
  source?: 'manual' | 'command' | 'message';
  createdAt: number;
  updatedAt: number;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  base64?: string;
}

export interface Citation {
  title: string;
  url: string;
  domain?: string;
  snippet?: string;
}

export type ChartType = 'bar' | 'horizontal-bar' | 'line' | 'donut' | 'grouped-bar';

export type InlineChartType = ChartType | 'area' | 'pie' | 'radar' | 'scatter';

export interface ScatterPoint {
  x: number;
  y: number;
  label?: string;
}

export interface ScatterSeries {
  name: string;
  color?: string;
  data: ScatterPoint[];
}

export interface InlineChartSpec {
  type: InlineChartType;
  title: string;
  subtitle?: string;
  unit?: string;
  labels?: string[];
  series?: ChartSeries[];
  points?: ScatterSeries[];
  sourceNote?: string;
}

export interface InlineImageSpec {
  prompt: string;
  aspectRatio?: ImageAspectRatio;
  caption?: string;
  useAttachedImage?: boolean;
}

export interface GeneratedImageAsset {
  id: string;
  imageKey: string;
  prompt: string;
  caption?: string;
  aspectRatio?: ImageAspectRatio;
  mimeType?: string;
  modelUsed?: string;
  status: 'generating' | 'ready' | 'error';
  error?: string;
  createdAt: number;
  usedReferenceImage?: boolean;
}

export interface ChartSeries {
  name: string;
  values: number[];
  color?: string;
}

export interface ReportChart {
  id: string;
  title: string;
  subtitle?: string;
  type: ChartType;
  unit?: string;
  labels: string[];
  series: ChartSeries[];
  sourceNote?: string;
}

export interface ReportKpi {
  label: string;
  value: string;
  delta?: string;
  note?: string;
}

export interface ReportSection {
  id: string;
  heading: string;
  summary: string;
  bullets: string[];
  bodyMarkdown?: string;
  callout?: string;
}

export interface ReportTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface ReportTimelineItem {
  date: string;
  title: string;
  detail: string;
}

export interface ResearchReportData {
  id: string;
  query: string;
  title: string;
  subtitle: string;
  generatedAt: string;
  engineLabel: string;
  executiveSummary: string;
  kpis: ReportKpi[];
  sections: ReportSection[];
  charts: ReportChart[];
  tables: ReportTable[];
  timeline: ReportTimelineItem[];
  keyTakeaways: string[];
  sources: Citation[];
  rawMarkdown: string;
}

export interface ResearchStep {
  id: string;
  label: string;
  detail?: string;
  status: 'pending' | 'running' | 'done' | 'warning';
}

export interface ResearchProgress {
  engine: 'interactions' | 'hydrogen-pipeline';
  phase: 'planning' | 'searching' | 'synthesizing' | 'structuring' | 'done' | 'error';
  elapsedMs: number;
  statusText: string;
  steps: ResearchStep[];
  discoveredSources: Citation[];
}

export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  thought_signature?: string;
  inline_data?: {
    mime_type: string;
    data: string;
  };
  inlineData?: {
    mimeType: string;
    data: string;
  };
  functionCall?: {
    id?: string;
    name: string;
    args: Record<string, unknown>;
  };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface TokenUsage {
  promptTokens: number;
  candidatesTokens: number;
  thoughtsTokens?: number;
  totalTokens: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thoughts?: string;
  statusText?: string;
  createdAt: number;
  mode: ChatMode;
  attachments?: Attachment[];
  citations?: Citation[];
  researchProgress?: ResearchProgress;
  reportData?: ResearchReportData;
  customArtifact?: CustomHtmlArtifact;
  preferredFormat?: ReportFormatChoice;
  generatedImages?: GeneratedImageAsset[];
  usage?: TokenUsage;
  isStreaming?: boolean;
  error?: string;
  /** Raw Gemini API turns produced for this message chain to preserve thoughtSignature across turns */
  rawTurns?: GeminiContent[];
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: ChatMode;
  messages: ChatMessage[];
  pinned?: boolean;
  spaceId?: string;
  manualTitle?: boolean;
}
