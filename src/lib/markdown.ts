import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import graphql from 'highlight.js/lib/languages/graphql';
import http from 'highlight.js/lib/languages/http';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import lua from 'highlight.js/lib/languages/lua';
import makefile from 'highlight.js/lib/languages/makefile';
import markdownLang from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import r from 'highlight.js/lib/languages/r';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import scss from 'highlight.js/lib/languages/scss';
import shell from 'highlight.js/lib/languages/shell';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import katex from 'katex';
import { Marked, Tokens } from 'marked';
import { escapeHtml, safeHttpUrl } from './generators/shared';

// Selective language registration to keep bundle size lean.
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('go', go);
hljs.registerLanguage('graphql', graphql);
hljs.registerLanguage('http', http);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('kotlin', kotlin);
hljs.registerLanguage('lua', lua);
hljs.registerLanguage('makefile', makefile);
hljs.registerLanguage('markdown', markdownLang);
hljs.registerLanguage('php', php);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('powershell', powershell);
hljs.registerLanguage('python', python);
hljs.registerLanguage('r', r);
hljs.registerLanguage('ruby', ruby);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('scss', scss);
hljs.registerLanguage('shell', shell);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('swift', swift);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);

hljs.registerAliases(['mjs', 'cjs'], { languageName: 'javascript' });
hljs.registerAliases(['mts', 'cts'], { languageName: 'typescript' });
hljs.registerAliases(['jsonc', 'json5'], { languageName: 'json' });
hljs.registerAliases(['htm', 'svg', 'xhtml'], { languageName: 'xml' });
hljs.registerAliases(['toml'], { languageName: 'ini' });
hljs.registerAliases(['docker'], { languageName: 'dockerfile' });
hljs.registerAliases(['console'], { languageName: 'shell' });

const PREVIEWABLE_LANGS = new Set(['html', 'htm', 'svg']);

const DISPLAY_LANG_LABELS: Record<string, string> = {
  js: 'JavaScript',
  jsx: 'JSX',
  javascript: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TSX',
  typescript: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  py: 'Python',
  python: 'Python',
  sh: 'Shell',
  bash: 'Bash',
  zsh: 'Shell',
  shell: 'Shell',
  console: 'Shell',
  json: 'JSON',
  jsonc: 'JSONC',
  json5: 'JSON5',
  html: 'HTML',
  htm: 'HTML',
  svg: 'SVG',
  xml: 'XML',
  css: 'CSS',
  scss: 'SCSS',
  sql: 'SQL',
  go: 'Go',
  golang: 'Go',
  rs: 'Rust',
  rust: 'Rust',
  java: 'Java',
  c: 'C',
  h: 'C',
  cpp: 'C++',
  cc: 'C++',
  cxx: 'C++',
  hpp: 'C++',
  cs: 'C#',
  csharp: 'C#',
  php: 'PHP',
  rb: 'Ruby',
  ruby: 'Ruby',
  swift: 'Swift',
  kt: 'Kotlin',
  kts: 'Kotlin',
  kotlin: 'Kotlin',
  yaml: 'YAML',
  yml: 'YAML',
  md: 'Markdown',
  markdown: 'Markdown',
  diff: 'Diff',
  patch: 'Diff',
  ini: 'INI',
  toml: 'TOML',
  dockerfile: 'Dockerfile',
  docker: 'Dockerfile',
  graphql: 'GraphQL',
  gql: 'GraphQL',
  http: 'HTTP',
  lua: 'Lua',
  r: 'R',
  ps1: 'PowerShell',
  pwsh: 'PowerShell',
  powershell: 'PowerShell',
  makefile: 'Makefile',
  make: 'Makefile',
  text: 'Text',
  txt: 'Text',
  plaintext: 'Text',
};

export interface CodeBlockEntry {
  code: string;
  language: string;
  displayLanguage: string;
  previewable: boolean;
}

export interface RenderedMarkdown {
  html: string;
  codeBlocks: CodeBlockEntry[];
}

export interface MathExtractionResult {
  text: string;
  placeholders: Array<{ token: string; expr: string; displayMode: boolean }>;
}

export function normalizeCodeLang(raw?: string): string {
  const first = String(raw ?? '')
    .trim()
    .split(/\s+/)[0]
    .toLowerCase();
  return first || 'plaintext';
}

export function getDisplayLanguage(lang: string): string {
  const normalized = normalizeCodeLang(lang);
  if (DISPLAY_LANG_LABELS[normalized]) {
    return DISPLAY_LANG_LABELS[normalized];
  }
  return normalized === 'plaintext' ? 'Code' : normalized.toUpperCase();
}

export function isPreviewableCodeLang(lang?: string): boolean {
  return PREVIEWABLE_LANGS.has(normalizeCodeLang(lang));
}

export function highlightCode(
  code: string,
  lang?: string
): { html: string; language: string; displayLanguage: string } {
  const language = normalizeCodeLang(lang);
  const displayLanguage = getDisplayLanguage(language);

  if (language !== 'plaintext' && hljs.getLanguage(language)) {
    try {
      const result = hljs.highlight(code, { language, ignoreIllegals: true });
      return { html: result.value, language, displayLanguage };
    } catch {
      // Fall back to escaped text if highlighting fails unexpectedly.
    }
  }

  return {
    html: escapeHtml(code),
    language,
    displayLanguage,
  };
}

function canUseDomPurify(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof DOMPurify?.sanitize === 'function' &&
    DOMPurify.isSupported
  );
}

const MARKDOWN_ALLOWED_ATTR = [
  'target',
  'rel',
  'data-code-action',
  'data-segment-id',
  'data-code-index',
  'data-code-lang',
  'aria-label',
  'aria-hidden',
  'type',
];

function sanitizeMarkdownHtml(rawHtml: string): string {
  if (!canUseDomPurify()) {
    return rawHtml;
  }
  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: MARKDOWN_ALLOWED_ATTR,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'svg', 'style', 'form', 'input', 'textarea', 'select'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

function sanitizeKatexHtml(rawHtml: string): string {
  if (!canUseDomPurify()) {
    return rawHtml;
  }
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'foreignObject', 'style', 'form', 'input'],
    FORBID_ATTR: [
      'onload',
      'onerror',
      'onclick',
      'onmouseover',
      'onfocus',
      'onanimationstart',
      'href',
      'xlink:href',
    ],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

function isEscaped(src: string, idx: number): boolean {
  let backslashes = 0;
  let pos = idx - 1;
  while (pos >= 0 && src[pos] === '\\') {
    backslashes++;
    pos--;
  }
  return backslashes % 2 === 1;
}

function isWordOrDollarChar(ch: string | undefined): boolean {
  return Boolean(ch && /[a-zA-Z0-9$]/.test(ch));
}

function isDigitChar(ch: string | undefined): boolean {
  return Boolean(ch && /[0-9]/.test(ch));
}

function isWhitespace(ch: string | undefined): boolean {
  return Boolean(ch && /\s/.test(ch));
}

function makeNonce(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Two-stage placeholder extraction:
 * 1) Mask fenced code blocks, inline code spans, and URLs so math delimiters inside them stay literal.
 * 2) Extract display ($$...$$, \[...\]) and inline ($...$, \(...\)) math outside currency patterns.
 * 3) Restore masked code blocks, inline code, and URLs so marked renders them normally.
 */
export function extractMathPlaceholders(
  markdown: string,
  nonce = makeNonce()
): MathExtractionResult {
  const masks: Array<{ token: string; value: string }> = [];
  const maskValue = (value: string): string => {
    const token = `AMASK${nonce}I${masks.length}END`;
    masks.push({ token, value });
    return token;
  };

  // Step 1a: Mask fenced code blocks line-by-line (handles unclosed fences gracefully).
  const lines = markdown.split('\n');
  const afterFences: string[] = [];
  let fenceState: { char: string; len: number; buffer: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (fenceState) {
      fenceState.buffer.push(line);
      let count = 0;
      while (count < trimmed.length && trimmed[count] === fenceState.char) {
        count++;
      }
      if (count >= fenceState.len && trimmed.slice(count).trim() === '') {
        afterFences.push(maskValue(fenceState.buffer.join('\n')));
        fenceState = null;
      }
      continue;
    }

    const openMatch = /^ {0,3}([`~]{3,})/.exec(line);
    if (openMatch) {
      const fence = openMatch[1];
      fenceState = { char: fence[0], len: fence.length, buffer: [line] };
      continue;
    }

    afterFences.push(line);
  }

  if (fenceState) {
    afterFences.push(maskValue(fenceState.buffer.join('\n')));
  }

  let working = afterFences.join('\n');

  // Step 1b: Mask inline code spans (matching exact backtick run lengths).
  let codeSpanOut = '';
  let i = 0;
  while (i < working.length) {
    if (working[i] === '`' && !isEscaped(working, i)) {
      let runLen = 0;
      while (i + runLen < working.length && working[i + runLen] === '`') {
        runLen++;
      }
      const closer = '`'.repeat(runLen);
      let searchPos = i + runLen;
      let closeIdx = -1;
      while (searchPos < working.length) {
        const candidate = working.indexOf(closer, searchPos);
        if (candidate === -1) break;
        const afterEnd = candidate + runLen;
        if (working[afterEnd] === '`') {
          let skip = afterEnd;
          while (skip < working.length && working[skip] === '`') skip++;
          searchPos = skip;
          continue;
        }
        closeIdx = candidate;
        break;
      }
      if (closeIdx !== -1) {
        codeSpanOut += maskValue(working.slice(i, closeIdx + runLen));
        i = closeIdx + runLen;
        continue;
      }
      codeSpanOut += working.slice(i, i + runLen);
      i += runLen;
      continue;
    }
    codeSpanOut += working[i];
    i++;
  }
  working = codeSpanOut;

  // Step 1c: Mask URLs inside markdown links and bare http(s) URLs so query '$' chars are untouched.
  working = working.replace(/https?:\/\/[^\s<>"')]+/g, (url) => maskValue(url));

  // Step 2: Extract display and inline math outside code & URLs.
  const placeholders: Array<{ token: string; expr: string; displayMode: boolean }> = [];
  const pushMath = (expr: string, displayMode: boolean): string => {
    const token = `AMATH${nonce}I${placeholders.length}END`;
    placeholders.push({ token, expr: expr.trim(), displayMode });
    return token;
  };

  let mathOut = '';
  i = 0;
  while (i < working.length) {
    // Display math: $$ ... $$
    if (working[i] === '$' && working[i + 1] === '$' && !isEscaped(working, i)) {
      const closeIdx = working.indexOf('$$', i + 2);
      if (closeIdx !== -1) {
        const body = working.slice(i + 2, closeIdx);
        if (body.trim().length > 0 && !isEscaped(working, closeIdx)) {
          mathOut += pushMath(body, true);
          i = closeIdx + 2;
          continue;
        }
      }
      mathOut += '$$';
      i += 2;
      continue;
    }

    // Display math: \[ ... \]
    if (working[i] === '\\' && working[i + 1] === '[' && !isEscaped(working, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < working.length) {
        const candidate = working.indexOf('\\]', search);
        if (candidate === -1) break;
        if (!isEscaped(working, candidate)) {
          closeIdx = candidate;
          break;
        }
        search = candidate + 2;
      }
      if (closeIdx !== -1) {
        const body = working.slice(i + 2, closeIdx);
        if (body.trim().length > 0) {
          mathOut += pushMath(body, true);
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math: \( ... \)
    if (working[i] === '\\' && working[i + 1] === '(' && !isEscaped(working, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < working.length) {
        const candidate = working.indexOf('\\)', search);
        if (candidate === -1) break;
        if (!isEscaped(working, candidate)) {
          closeIdx = candidate;
          break;
        }
        search = candidate + 2;
      }
      if (closeIdx !== -1) {
        const body = working.slice(i + 2, closeIdx);
        if (body.trim().length > 0 && !body.includes('\n\n')) {
          mathOut += pushMath(body, false);
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math: $ ... $ (strict rules to protect currency values)
    if (working[i] === '$' && !isEscaped(working, i)) {
      const prev = i > 0 ? working[i - 1] : undefined;
      const firstBodyChar = working[i + 1];

      if (
        !isWordOrDollarChar(prev) &&
        firstBodyChar !== undefined &&
        firstBodyChar !== '$' &&
        firstBodyChar !== '\n' &&
        !isWhitespace(firstBodyChar)
      ) {
        let j = i + 1;
        let closeIdx = -1;
        while (j < working.length && working[j] !== '\n') {
          if (working[j] === '$' && !isEscaped(working, j)) {
            const beforeClose = working[j - 1];
            const afterClose = working[j + 1];
            if (
              !isWhitespace(beforeClose) &&
              afterClose !== '$' &&
              !isDigitChar(afterClose)
            ) {
              closeIdx = j;
            }
            break;
          }
          j++;
        }

        if (closeIdx !== -1) {
          const body = working.slice(i + 1, closeIdx);
          if (body.trim().length > 0) {
            mathOut += pushMath(body, false);
            i = closeIdx + 1;
            continue;
          }
        }
      }
    }

    mathOut += working[i];
    i++;
  }

  // Step 3: Restore masked code blocks, inline code, and URLs in reverse order.
  let restored = mathOut;
  for (let idx = masks.length - 1; idx >= 0; idx--) {
    const { token, value } = masks[idx];
    restored = restored.replace(token, () => value);
  }

  return { text: restored, placeholders };
}

function renderKatexExpression(expr: string, displayMode: boolean): string {
  const raw = katex.renderToString(expr, {
    displayMode,
    throwOnError: false,
    trust: false,
    strict: 'ignore',
  });
  return sanitizeKatexHtml(raw);
}

/**
 * Renders Markdown with selective highlight.js syntax highlighting, KaTeX math
 * outside code/URLs/currency, DOMPurify sanitization, and event-delegated code
 * card controls (copy/preview) with zero inline handlers or raw code attributes.
 */
export function renderMarkdown(
  markdown: string,
  segmentId = 'md'
): RenderedMarkdown {
  if (!markdown) {
    return { html: '', codeBlocks: [] };
  }

  const codeBlocks: CodeBlockEntry[] = [];
  const extracted = extractMathPlaceholders(markdown);

  const instance = new Marked({
    gfm: true,
    breaks: true,
  });

  instance.use({
    renderer: {
      code(token: Tokens.Code): string {
        const rawCode = token.text ?? '';
        const { html, language, displayLanguage } = highlightCode(rawCode, token.lang);
        const previewable = isPreviewableCodeLang(language);
        const codeIndex = codeBlocks.length;

        codeBlocks.push({
          code: rawCode,
          language,
          displayLanguage,
          previewable,
        });

        const safeSegmentId = escapeHtml(segmentId);
        const safeLangAttr = escapeHtml(language);
        const safeDisplayLang = escapeHtml(displayLanguage);

        const previewBtn = previewable
          ? `<button type="button" class="code-block-btn code-block-btn--preview" data-code-action="preview" data-segment-id="${safeSegmentId}" data-code-index="${codeIndex}" aria-label="Preview ${safeDisplayLang} code"><span class="code-block-btn-icon" aria-hidden="true"></span><span class="code-block-btn-label">Preview</span></button>`
          : '';

        const copyBtn = `<button type="button" class="code-block-btn code-block-btn--copy" data-code-action="copy" data-segment-id="${safeSegmentId}" data-code-index="${codeIndex}" aria-label="Copy ${safeDisplayLang} code"><span class="code-block-btn-icon" aria-hidden="true"></span><span class="code-block-btn-label">Copy</span></button>`;

        return `<div class="code-block-card" data-code-lang="${safeLangAttr}"><div class="code-block-header"><span class="code-block-lang">${safeDisplayLang}</span><div class="code-block-actions">${previewBtn}${copyBtn}</div></div><pre class="code-block-pre"><code class="hljs language-${safeLangAttr}">${html}</code></pre></div>`;
      },
      link(token: Tokens.Link): string {
        const href = safeHttpUrl(token.href);
        const text = this.parser.parseInline(token.tokens);
        const titleAttr = token.title ? ` title="${escapeHtml(token.title)}"` : '';
        if (href === '#') {
          return `<a href="#"${titleAttr}>${text}</a>`;
        }
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${text}</a>`;
      },
    },
  });

  const parsedHtml = instance.parse(extracted.text) as string;
  let cleanHtml = sanitizeMarkdownHtml(parsedHtml);

  for (const item of extracted.placeholders) {
    const katexHtml = renderKatexExpression(item.expr, item.displayMode);
    cleanHtml = cleanHtml.replace(item.token, () => katexHtml);
  }

  return { html: cleanHtml, codeBlocks };
}

/**
 * Prepares HTML or SVG code for rendering inside a sandboxed preview iframe.
 * Raw SVG fragments are centered inside a minimal responsive HTML document.
 */
export function buildCodePreviewDocument(code: string, language: string): string {
  const normalized = normalizeCodeLang(language);
  const trimmed = code.trim();

  if (
    normalized === 'svg' &&
    !/^\s*<!doctype/i.test(trimmed) &&
    !/^\s*<html\b/i.test(trimmed)
  ) {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>SVG Preview</title>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: repeating-conic-gradient(#e2e8f0 0% 25%, #f8fafc 0% 50%) 50% / 20px 20px;
    overflow: auto;
  }
  svg {
    max-width: 96%;
    max-height: 96%;
    height: auto;
  }
</style>
</head>
<body>
${trimmed}
</body>
</html>`;
  }

  return code;
}

/**
 * Wraps untrusted HTML/SVG inside an outer HTML shell containing a sandboxed
 * iframe (sandbox="allow-scripts", no allow-same-origin) so opening a preview
 * in a new tab never executes untrusted scripts inside Aurora's origin.
 */
export function buildSandboxedPreviewWrapperHtml(
  code: string,
  language: string,
  title = 'Aurora Code Preview'
): string {
  const previewDoc = buildCodePreviewDocument(code, language);
  const safeTitle = escapeHtml(title);
  const safeSrcDoc = escapeHtml(previewDoc);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="referrer" content="no-referrer" />
<title>${safeTitle}</title>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #0f172a;
  }
  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    background: #ffffff;
  }
</style>
</head>
<body>
<iframe title="${safeTitle}" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${safeSrcDoc}"></iframe>
</body>
</html>`;
}

export function openCodePreviewInNewTab(
  code: string,
  language: string,
  title?: string
): void {
  const wrapper = buildSandboxedPreviewWrapperHtml(code, language, title);
  const blob = new Blob([wrapper], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
