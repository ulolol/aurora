import { describe, expect, it } from 'vitest';
import {
  buildCodePreviewDocument,
  buildSandboxedPreviewWrapperHtml,
  extractMathPlaceholders,
  highlightCode,
  isPreviewableCodeLang,
  renderMarkdown,
} from '../markdown';

describe('extractMathPlaceholders', () => {
  it('extracts display and inline math outside code, URLs, and currency', () => {
    const md = [
      'Inline $E = mc^2$ and parens \\(a + b\\).',
      'Display $$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$ and brackets \\[x^2 + y^2 = z^2\\].',
      'Multi-line:',
      '$$',
      'a = b + c',
      '$$',
    ].join('\n');

    const res = extractMathPlaceholders(md, 'testnonce');
    expect(res.placeholders).toHaveLength(5);
    expect(res.placeholders[0]).toMatchObject({ expr: 'E = mc^2', displayMode: false });
    expect(res.placeholders[1]).toMatchObject({ expr: 'a + b', displayMode: false });
    expect(res.placeholders[2]).toMatchObject({
      expr: '\\int_0^1 x^2\\,dx = \\frac{1}{3}',
      displayMode: true,
    });
    expect(res.placeholders[3]).toMatchObject({ expr: 'x^2 + y^2 = z^2', displayMode: true });
    expect(res.placeholders[4]).toMatchObject({ expr: 'a = b + c', displayMode: true });
  });

  it('does not extract math inside fenced code blocks or inline code spans', () => {
    const md = [
      'Inline code `$x + y$` and double ``$$a + b$$`` and `\\[z\\]`.',
      '```bash',
      'echo "$HOME" $$pid$$',
      '```',
      '~~~latex',
      '$$E = mc^2$$',
      '~~~',
      'Real math: $n + 1$.',
    ].join('\n');

    const res = extractMathPlaceholders(md, 'n1');
    expect(res.placeholders).toHaveLength(1);
    expect(res.placeholders[0].expr).toBe('n + 1');
    expect(res.text).toContain('`$x + y$`');
    expect(res.text).toContain('``$$a + b$$``');
    expect(res.text).toContain('echo "$HOME" $$pid$$');
    expect(res.text).toContain('$$E = mc^2$$');
  });

  it('protects URLs, currency amounts, and escaped dollar signs', () => {
    const md = [
      'Visit https://example.com/q?a=$foo$&b=$bar$ for details.',
      'Link [docs](https://example.com/$x$/$y$).',
      'Costs $5 and $10, or range $100-$200, or ($50) vs ($75).',
      'Monthly price is $19.99/mo. Escaped \\$x\\$ stays literal.',
      'The fee is $5 while growth is $r^2$.',
    ].join('\n');

    const res = extractMathPlaceholders(md, 'n2');
    expect(res.placeholders).toHaveLength(1);
    expect(res.placeholders[0]).toMatchObject({ expr: 'r^2', displayMode: false });
    expect(res.text).toContain('https://example.com/q?a=$foo$&b=$bar$');
    expect(res.text).toContain('https://example.com/$x$/$y$');
    expect(res.text).toContain('$5 and $10');
    expect(res.text).toContain('$100-$200');
  });
});

describe('renderMarkdown math and safety', () => {
  it('renders KaTeX output for valid math and never throws on invalid LaTeX', () => {
    const { html } = renderMarkdown('Energy $E = mc^2$ and broken $\\unknowncmd{$.', 'seg-math');
    expect(html).toContain('class="katex"');
    expect(html).toContain('mc');
    expect(html).toContain('katex-error');
  });

  it('blocks untrusted KaTeX href/javascript commands with trust: false', () => {
    const { html } = renderMarkdown('$\\href{javascript:alert(1)}{click}$', 'seg-trust');
    expect(html.toLowerCase()).not.toContain('href="javascript:');
  });

  it('neutralizes javascript: links and adds safe rel/target to http(s) links', () => {
    const { html } = renderMarkdown(
      '[bad](javascript:alert(1)) and [good](https://example.com/docs)',
      'seg-links'
    );
    expect(html.toLowerCase()).not.toContain('href="javascript:');
    expect(html).toContain('href="#"');
    expect(html).toContain('href="https://example.com/docs" target="_blank" rel="noopener noreferrer"');
  });
});

describe('highlightCode and code block card registry', () => {
  it('highlights registered languages and safely escapes unknown ones', () => {
    const ts = highlightCode('const x: number = 42;', 'ts');
    expect(ts.html).toContain('hljs-keyword');
    expect(ts.displayLanguage).toBe('TypeScript');

    const py = highlightCode('def foo(x):\n    return x', 'python');
    expect(py.html).toContain('hljs-keyword');
    expect(py.displayLanguage).toBe('Python');

    const htmlLang = highlightCode('<div class="a">hi</div>', 'html');
    expect(htmlLang.html).toContain('hljs-name');
    expect(htmlLang.displayLanguage).toBe('HTML');

    const unknown = highlightCode('<script>alert(1)</script>', 'brainfuck');
    expect(unknown.html).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('emits delegated code card controls without inline onclick or raw code attributes', () => {
    const secretHtml = '<div onclick="alert(1)">Hello "World"</div>';
    const md = [
      '```ts',
      'const greet = "hi";',
      '```',
      '',
      '```html',
      secretHtml,
      '```',
      '',
      '```svg',
      '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
      '```',
    ].join('\n');

    const { html, codeBlocks } = renderMarkdown(md, 'msg-1-seg-0');

    expect(codeBlocks).toHaveLength(3);
    expect(codeBlocks[0]).toMatchObject({ language: 'ts', previewable: false });
    expect(codeBlocks[1]).toMatchObject({
      language: 'html',
      previewable: true,
      code: secretHtml,
    });
    expect(codeBlocks[2]).toMatchObject({ language: 'svg', previewable: true });

    expect(html).toContain('class="code-block-card"');
    expect(html).toContain('data-segment-id="msg-1-seg-0"');
    expect(html).toContain('data-code-action="copy" data-segment-id="msg-1-seg-0" data-code-index="0"');
    expect(html).toContain('data-code-action="preview" data-segment-id="msg-1-seg-0" data-code-index="1"');
    expect(html).toContain('data-code-action="preview" data-segment-id="msg-1-seg-0" data-code-index="2"');
    expect(html).not.toContain('data-code-action="preview" data-segment-id="msg-1-seg-0" data-code-index="0"');

    // Never emit inline onclick or embed raw code in attributes
    expect(html.toLowerCase()).not.toContain(' onclick=');
    expect(html).not.toContain('Hello "World"');
    // Raw <div onclick="..."> must be rendered as escaped code text, not live markup
    expect(html).not.toContain('<div onclick="alert(1)">');
  });

  it('recognizes only html, htm, and svg as previewable', () => {
    expect(isPreviewableCodeLang('html')).toBe(true);
    expect(isPreviewableCodeLang('HTM')).toBe(true);
    expect(isPreviewableCodeLang('svg')).toBe(true);
    expect(isPreviewableCodeLang('xml')).toBe(false);
    expect(isPreviewableCodeLang('javascript')).toBe(false);
    expect(isPreviewableCodeLang('css')).toBe(false);
  });
});

describe('sandboxed live preview helpers', () => {
  it('wraps bare SVG fragments in a responsive HTML document', () => {
    const svg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>';
    const doc = buildCodePreviewDocument(svg, 'svg');
    expect(doc).toContain('<!doctype html>');
    expect(doc).toContain(svg);

    const fullHtml = '<!doctype html><html><body><h1>Hi</h1></body></html>';
    expect(buildCodePreviewDocument(fullHtml, 'html')).toBe(fullHtml);
  });

  it('wraps untrusted HTML in a sandboxed iframe shell without allow-same-origin', () => {
    const malicious = '"><script>localStorage.clear();alert("pwn")</script>';
    const wrapper = buildSandboxedPreviewWrapperHtml(malicious, 'html', 'Test "Preview"');

    expect(wrapper).toContain('sandbox="allow-scripts"');
    expect(wrapper).not.toContain('allow-same-origin');
    expect(wrapper).not.toContain('allow-top-navigation');
    expect(wrapper).toContain('referrerpolicy="no-referrer"');
    // srcdoc must be HTML-escaped so quotes and script tags cannot escape the iframe attribute
    expect(wrapper).not.toContain('<script>localStorage.clear()');
    expect(wrapper).toContain('&lt;script&gt;localStorage.clear()');
    expect(wrapper).toContain('Test &quot;Preview&quot;');
  });
});
