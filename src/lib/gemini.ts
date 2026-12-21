import {
  Attachment,
  ChatMessage,
  ChatMode,
  Citation,
  GeminiContent,
  GeminiPart,
  ThinkingLevel,
} from '../types/aurora';
import { AuthExpiredError } from './auth';
import { extractDomain } from './storage';
import { ACADEMIC_DOMAINS, tavilySearch } from './tavily';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const VISUAL_EMBEDDING_INSTRUCTIONS = `

You can embed rich interactive visuals directly inside your Markdown replies using these fenced blocks:

1. **Flowcharts & Diagrams** — use \`\`\`mermaid whenever explaining processes, workflows, architectures, sequences, state machines, ER schemas, timelines, or mindmaps.
   - Always double-quote node labels that contain parentheses, brackets, quotes, slashes, or colons (e.g., \`A["Step 1: Parse (JSON)"] --> B["Validate"]\`).
2. **Interactive Data Charts** — use \`\`\`aurora-chart with valid JSON whenever comparing numbers, trends, benchmarks, or distributions (only use real/grounded figures; never invent data).
   - Schema: \`{"type":"bar|horizontal-bar|grouped-bar|line|area|donut|pie|radar|scatter","title":"...","subtitle":"...","unit":"...","labels":["A","B"],"series":[{"name":"Series 1","values":[10,20]}],"sourceNote":"..."}\`
   - For \`scatter\`, use \`"points":[{"name":"Group A","data":[{"x":1,"y":2,"label":"Item"}]}]\`.
3. **AI-Generated Images & Edits** — use \`\`\`aurora-image with valid JSON whenever the user asks to generate, draw, illustrate, design, visualize, or edit an image.
   - Schema: \`{"prompt":"detailed vivid image prompt","aspectRatio":"16:9|1:1|4:3|3:2|9:16|3:4","caption":"short caption","useAttachedImage":false}\`
   - Set \`"useAttachedImage": true\` when editing or transforming an image the user attached.
   - Never fabricate external image URLs or output raw base64 data.`;

export interface BuildGeminiPayloadOptions {
  contents: GeminiContent[];
  thinkingLevel: ThinkingLevel;
  includeThoughts?: boolean;
  mode?: ChatMode;
  hasTavilyKey?: boolean;
  systemInstruction?: string;
  responseMimeType?: string;
  disableTools?: boolean;
}

/**
 * Builds a Gemini Helium REST request body.
 * - Omits deprecated sampling params (`temperature`, `topP`, `topK`).
 * - Never mixes `googleSearch` and `functionDeclarations` in the same request.
 */
export function buildGeminiRequestBody(opts: BuildGeminiPayloadOptions): Record<string, unknown> {
  const {
    contents,
    thinkingLevel,
    includeThoughts = true,
    mode = 'chat',
    hasTavilyKey = false,
    systemInstruction,
    responseMimeType,
    disableTools = false,
  } = opts;

  const generationConfig: Record<string, unknown> = {
    thinkingConfig: {
      thinkingLevel,
      includeThoughts,
    },
  };

  if (responseMimeType) {
    generationConfig.responseMimeType = responseMimeType;
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig,
  };

  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  if (!disableTools) {
    if (mode === 'academic' && hasTavilyKey) {
      body.tools = [
        {
          functionDeclarations: [
            {
              name: 'academic_search',
              description:
                'Searches 16+ peer-reviewed academic repositories (ArXiv, PubMed, IEEE, ACM, Nature, Springer, etc.) via Tavily.',
              parameters: {
                type: 'OBJECT',
                properties: {
                  query: {
                    type: 'STRING',
                    description: 'Academic search query for papers, studies, and citations.',
                  },
                },
                required: ['query'],
              },
            },
            {
              name: 'tavily_search',
              description:
                'Performs a general web search via Tavily when academic repositories lack coverage.',
              parameters: {
                type: 'OBJECT',
                properties: {
                  query: {
                    type: 'STRING',
                    description: 'Web search query.',
                  },
                },
                required: ['query'],
              },
            },
          ],
        },
      ];
    } else {
      body.tools = [{ googleSearch: {} }];
    }
  }

  return body;
}

/**
 * Converts UI conversation messages into Gemini API `contents` array,
 * preserving raw model turns (`thoughtSignature`, `functionCall`, etc.) when present.
 */
export function buildConversationContents(
  messages: ChatMessage[],
  latestUserText: string,
  latestAttachments: Attachment[] = []
): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const msg of messages) {
    if (msg.error) continue;
    if (msg.role === 'user') {
      const parts: GeminiPart[] = [];
      for (const att of msg.attachments || []) {
        if (att.base64) {
          parts.push({
            inline_data: {
              mime_type: att.mimeType || 'application/octet-stream',
              data: att.base64,
            },
          });
        }
      }
      if (msg.content.trim()) {
        parts.push({ text: msg.content });
      }
      if (parts.length > 0) {
        contents.push({ role: 'user', parts });
      }
    } else if (msg.role === 'assistant') {
      if (msg.rawTurns && msg.rawTurns.length > 0) {
        contents.push(
          ...msg.rawTurns.map((turn) => ({
            ...turn,
            role: turn.role === 'model' ? ('model' as const) : ('user' as const),
          }))
        );
      } else if (msg.content.trim()) {
        contents.push({ role: 'model', parts: [{ text: msg.content }] });
      }
    }
  }

  const userParts: GeminiPart[] = [];
  for (const att of latestAttachments) {
    if (att.base64) {
      userParts.push({
        inline_data: {
          mime_type: att.mimeType || 'application/octet-stream',
          data: att.base64,
        },
      });
    }
  }
  if (latestUserText.trim()) {
    userParts.push({ text: latestUserText });
  }
  contents.push({ role: 'user', parts: userParts });

  return contents;
}

interface RawGeminiChunk {
  candidates?: Array<{
    content?: {
      role?: string;
      parts?: GeminiPart[];
    };
    groundingMetadata?: {
      webSearchQueries?: string[];
      groundingChunks?: Array<{
        web?: {
          uri?: string;
          title?: string;
        };
      }>;
    };
    finishReason?: string;
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

export function extractCitationsFromCandidate(
  candidate: NonNullable<RawGeminiChunk['candidates']>[number] | undefined
): Citation[] {
  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const seen = new Set<string>();
  const citations: Citation[] = [];

  for (const ch of chunks) {
    const uri = ch.web?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    citations.push({
      title: ch.web?.title || extractDomain(uri),
      url: uri,
      domain: extractDomain(uri),
    });
  }
  return citations;
}

export function mergeCitations(existing: Citation[], incoming: Citation[]): Citation[] {
  const map = new Map<string, Citation>();
  for (const c of existing) map.set(c.url, c);
  for (const c of incoming) {
    if (!map.has(c.url)) {
      map.set(c.url, c);
    } else if (c.snippet && !map.get(c.url)?.snippet) {
      map.set(c.url, { ...map.get(c.url)!, snippet: c.snippet });
    }
  }
  return Array.from(map.values());
}

/**
 * Merges incoming streaming parts into an accumulated parts list while preserving
 * `thoughtSignature` and `functionCall` fields on the raw turn object.
 */
function accumulateParts(target: GeminiPart[], incoming: GeminiPart[]): void {
  for (const part of incoming) {
    if (part.functionCall) {
      target.push(part);
      continue;
    }

    const last = target[target.length - 1];
    const sig = part.thoughtSignature || part.thought_signature;
    const lastSig = last ? last.thoughtSignature || last.thought_signature : undefined;

    if (
      last &&
      !last.functionCall &&
      Boolean(last.thought) === Boolean(part.thought) &&
      typeof part.text === 'string' &&
      !sig &&
      !lastSig
    ) {
      last.text = (last.text || '') + part.text;
    } else {
      target.push({ ...part });
    }
  }
}

export interface StreamChatOptions {
  apiKey: string;
  tavilyKey?: string;
  useServerProxy?: boolean;
  useServerTavilyProxy?: boolean;
  model: string;
  thinkingLevel: ThinkingLevel;
  mode: ChatMode;
  contents: GeminiContent[];
  signal?: AbortSignal;
  onTextChunk: (delta: string) => void;
  onThoughtChunk: (delta: string) => void;
  onStatusChange: (status: string) => void;
  onCitations: (citations: Citation[]) => void;
}

export interface StreamChatResult {
  text: string;
  thoughts: string;
  citations: Citation[];
  rawTurns: GeminiContent[];
}

export async function streamGeminiChat(opts: StreamChatOptions): Promise<StreamChatResult> {
  const {
    apiKey,
    tavilyKey = '',
    useServerProxy = false,
    useServerTavilyProxy = false,
    model,
    thinkingLevel,
    mode,
    contents,
    signal,
    onTextChunk,
    onThoughtChunk,
    onStatusChange,
    onCitations,
  } = opts;

  const hasTavilyKey = Boolean(tavilyKey.trim()) || useServerTavilyProxy;
  const systemInstruction =
    mode === 'academic'
      ? hasTavilyKey
        ? `You are Aurora, a scientific and academic research assistant. Prefer calling \`academic_search\` for scholarly literature, peer-reviewed papers, and citations across ArXiv, PubMed, IEEE, ACM, Nature, Springer, and related academic sources. Cite sources clearly with markdown links.${VISUAL_EMBEDDING_INSTRUCTIONS}`
        : `You are Aurora, a scientific and academic research assistant. Use Google Search grounding to prioritize peer-reviewed studies and authoritative repositories (${ACADEMIC_DOMAINS.slice(0, 8).join(', ')}, etc.). Cite sources cleanly with links.${VISUAL_EMBEDDING_INSTRUCTIONS}`
      : `You are AuroraAI, an insightful, modern AI assistant. Use Google Search grounding when current facts or verification are needed, format responses cleanly with Markdown, and include source links when citing web data.${VISUAL_EMBEDDING_INSTRUCTIONS}`;

  const workingHistory: GeminiContent[] = [...contents];
  const producedTurns: GeminiContent[] = [];
  let fullText = '';
  let fullThoughts = '';
  let allCitations: Citation[] = [];

  const maxToolIterations = 5;

  for (let step = 0; step < maxToolIterations; step++) {
    const body = buildGeminiRequestBody({
      contents: workingHistory,
      thinkingLevel,
      includeThoughts: true,
      mode,
      hasTavilyKey,
      systemInstruction,
    });

    const response = useServerProxy
      ? await fetch('/api/proxy', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'gemini-stream',
            model,
            payload: body,
          }),
          signal,
        })
      : await fetch(
          `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(body),
            signal,
          }
        );

    if (useServerProxy && response.status === 401) {
      throw new AuthExpiredError();
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Gemini API Error (${response.status}): ${errText}`);
    }

    if (!response.body) {
      throw new Error('Streaming response body unavailable in this browser.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let lineBuffer = '';
    const turnParts: GeminiPart[] = [];
    const pendingFunctionCalls: Array<{
      id?: string;
      name: string;
      args: Record<string, unknown>;
    }> = [];

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') return;

      let parsed: RawGeminiChunk;
      try {
        parsed = JSON.parse(jsonStr) as RawGeminiChunk;
      } catch {
        return;
      }

      if (parsed.error?.message) {
        throw new Error(parsed.error.message);
      }

      const candidate = parsed.candidates?.[0];
      if (!candidate) return;

      if (candidate.groundingMetadata?.webSearchQueries?.length) {
        onStatusChange(
          `Searching: "${candidate.groundingMetadata.webSearchQueries[0]}"`
        );
      }

      const newCitations = extractCitationsFromCandidate(candidate);
      if (newCitations.length > 0) {
        allCitations = mergeCitations(allCitations, newCitations);
        onCitations(allCitations);
      }

      const parts = candidate.content?.parts || [];
      if (parts.length > 0) {
        accumulateParts(turnParts, parts);
      }

      for (const part of parts) {
        if (part.functionCall) {
          pendingFunctionCalls.push(part.functionCall);
        } else if (part.thought && typeof part.text === 'string') {
          fullThoughts += part.text;
          onThoughtChunk(part.text);
        } else if (typeof part.text === 'string' && part.text.length > 0) {
          fullText += part.text;
          onTextChunk(part.text);
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuffer += decoder.decode(value, { stream: true });
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop() ?? '';
      for (const l of lines) {
        processLine(l);
      }
    }
    if (lineBuffer.trim()) {
      processLine(lineBuffer);
    }

    if (turnParts.length > 0) {
      const modelTurn: GeminiContent = { role: 'model', parts: turnParts };
      workingHistory.push(modelTurn);
      producedTurns.push(modelTurn);
    }

    if (pendingFunctionCalls.length === 0) {
      break;
    }

    // Execute requested function calls (Academic / Tavily Search)
    const functionResponseParts: GeminiPart[] = [];

    for (const call of pendingFunctionCalls) {
      const query = String(call.args?.query || '').trim();
      const isAcademic = call.name === 'academic_search';
      onStatusChange(
        isAcademic
          ? `Searching 16+ academic databases for "${query}"...`
          : `Searching web via Tavily for "${query}"...`
      );

      try {
        const searchRes = await tavilySearch(tavilyKey, query, {
          academic: isAcademic,
          maxResults: 6,
          signal,
          useServerProxy: useServerTavilyProxy && !tavilyKey.trim(),
        });
        if (searchRes.citations.length > 0) {
          allCitations = mergeCitations(allCitations, searchRes.citations);
          onCitations(allCitations);
        }
        functionResponseParts.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            response: {
              answer: searchRes.answer || '',
              results: searchRes.results,
            },
          },
        });
      } catch (err) {
        functionResponseParts.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            response: {
              error: err instanceof Error ? err.message : 'Search failed',
            },
          },
        });
      }
    }

    const fnTurn: GeminiContent = { role: 'user', parts: functionResponseParts };
    workingHistory.push(fnTurn);
    producedTurns.push(fnTurn);
    onStatusChange('Synthesizing findings with AuroraAI...');
  }

  return {
    text: fullText,
    thoughts: fullThoughts,
    citations: allCitations,
    rawTurns: producedTurns,
  };
}

/**
 * Single non-streaming Gemini Helium generation helper used by Deep Research stages.
 */
export async function generateGeminiContent(opts: {
  apiKey: string;
  useServerProxy?: boolean;
  model: string;
  thinkingLevel: ThinkingLevel;
  prompt: string;
  systemInstruction?: string;
  useGoogleSearch?: boolean;
  responseMimeType?: string;
  signal?: AbortSignal;
}): Promise<{ text: string; citations: Citation[] }> {
  const {
    apiKey,
    useServerProxy = false,
    model,
    thinkingLevel,
    prompt,
    systemInstruction,
    useGoogleSearch = false,
    responseMimeType,
    signal,
  } = opts;

  const body = buildGeminiRequestBody({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    thinkingLevel,
    includeThoughts: false,
    mode: 'chat',
    systemInstruction,
    responseMimeType,
    disableTools: !useGoogleSearch,
  });

  const response = useServerProxy
    ? await fetch('/api/proxy', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'gemini-generate',
          model,
          payload: body,
        }),
        signal,
      })
    : await fetch(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal,
        }
      );

  if (useServerProxy && response.status === 401) {
    throw new AuthExpiredError();
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Gemini API Error (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as RawGeminiChunk;
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const text = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n');

  const citations = extractCitationsFromCandidate(candidate);
  return { text, citations };
}

/**
 * Tool-free streaming text synthesis helper used by Deep Research Stage 3
 * to stream long reports live and avoid serverless function idle timeouts.
 */
export async function streamGeminiText(opts: {
  apiKey: string;
  useServerProxy?: boolean;
  model: string;
  thinkingLevel: ThinkingLevel;
  prompt: string;
  systemInstruction?: string;
  signal?: AbortSignal;
  onTextChunk?: (delta: string) => void;
}): Promise<string> {
  const {
    apiKey,
    useServerProxy = false,
    model,
    thinkingLevel,
    prompt,
    systemInstruction,
    signal,
    onTextChunk,
  } = opts;

  const body = buildGeminiRequestBody({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    thinkingLevel,
    includeThoughts: false,
    mode: 'chat',
    systemInstruction,
    disableTools: true,
  });

  const response = useServerProxy
    ? await fetch('/api/proxy', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'gemini-stream',
          model,
          payload: body,
        }),
        signal,
      })
    : await fetch(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal,
        }
      );

  if (useServerProxy && response.status === 401) {
    throw new AuthExpiredError();
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Gemini API Error (${response.status}): ${errText}`);
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable in this browser.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let lineBuffer = '';
  let fullText = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const jsonStr = line.slice(5).trim();
    if (!jsonStr || jsonStr === '[DONE]') return;

    let parsed: RawGeminiChunk;
    try {
      parsed = JSON.parse(jsonStr) as RawGeminiChunk;
    } catch {
      return;
    }

    if (parsed.error?.message) {
      throw new Error(parsed.error.message);
    }

    const parts = parsed.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (!part.thought && typeof part.text === 'string' && part.text.length > 0) {
        fullText += part.text;
        onTextChunk?.(part.text);
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    lineBuffer += decoder.decode(value, { stream: true });
    const lines = lineBuffer.split(/\r?\n/);
    lineBuffer = lines.pop() ?? '';
    for (const l of lines) {
      processLine(l);
    }
  }
  if (lineBuffer.trim()) {
    processLine(lineBuffer);
  }

  return fullText;
}
