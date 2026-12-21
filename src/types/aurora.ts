export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export type DeepResearchEngine = 'hydrogen-fast' | 'gemini-agent';

export type DeepResearchAgentId =
  | 'deep-research-preview-04-2026'
  | 'deep-research-max-preview-04-2026';

export type ReportFormat = 'slides' | 'report' | 'pdf';
export type ReportFormatChoice = 'ask' | ReportFormat;
export type ReportTheme = 'aurora-cobalt' | 'editorial-ivory' | 'obsidian-mono';

export type ChatMode = 'chat' | 'academic' | 'deep-research';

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
  preferredFormat?: ReportFormatChoice;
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
}
