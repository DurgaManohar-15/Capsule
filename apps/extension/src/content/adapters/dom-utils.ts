import type { CodeSnippet } from '@contextbridge/shared';
import { fenceCode } from '@contextbridge/shared';

const UI_NOISE_TEXTS = new Set(['copy code', 'copy', 'copied!', 'copied', 'edit', 'run', 'download']);

/** Never part of a message: controls, screen-reader labels, site-marked toolbars. */
const SKIPPED =
  'script, style, noscript, template, svg, textarea, input, select, button, .sr-only, [data-markdown-copy="exclude"], [data-testid="message-actions"], [aria-hidden="true"]';
const CODE_EDITORS = '.cm-editor, .cm-content, .monaco-editor';
const UNSUPPORTED = 'img, video, audio, canvas, iframe, object, embed';
const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'header', 'footer', 'main', 'figure', 'figcaption', 'details',
  'summary', 'dl', 'dt', 'dd', 'address', 'form', 'fieldset',
]);

export interface FormattedContent {
  content: string;
  codeSnippets: CodeSnippet[];
  /** Media that is only kept as a placeholder. */
  unsupportedCount: number;
}

/**
 * Converts a rendered message to Markdown: headings, nested lists, tables, quotes, links,
 * formulas and code blocks (whose text is kept exactly).
 */
export function extractFormattedContent(root: Element): FormattedContent {
  const codeSnippets: CodeSnippet[] = [];
  const codeBlocks: string[] = [];
  let unsupportedCount = 0;

  const codeBlock = (language: string, code: string): string => {
    const text = code.replace(/\u00a0/g, ' ').replace(/^\n+|\s+$/g, '');
    if (!text) return '';
    codeSnippets.push({ language, code: text });
    codeBlocks.push(fenceCode(language, text));
    // A placeholder protects the code from the whitespace clean-up below.
    return `\n\n\u0000${codeBlocks.length - 1}\u0000\n\n`;
  };

  const children = (el: Element): string => Array.from(el.childNodes).map(walk).join('');

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      return /[\n\t]| {2}/.test(text) && !keepsWhitespace(node.parentElement)
        ? text.replace(/\s+/g, ' ')
        : text;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (el.classList.contains('katex') || tag === 'math') {
      const tex = el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
      if (tex) return el.closest('.katex-display') ? `\n\n$$${tex}$$\n\n` : `$${tex}$`;
    }

    if (el.matches('[data-code-block]')) {
      const source = el.querySelector('[data-code-block-source], pre code, pre');
      if (source) return codeBlock(detectCodeLanguage(el, source), codeText(source));
    }
    if (tag === 'pre') {
      const editor = el.querySelector(CODE_EDITORS);
      const source = editor ?? el.querySelector('code') ?? el;
      return codeBlock(detectCodeLanguage(el, source), codeText(source));
    }
    if (el.matches(CODE_EDITORS)) {
      return codeBlock(detectCodeLanguage(editorFrame(el), el), codeText(el));
    }

    if (el.matches(UNSUPPORTED)) {
      if (el.getAttribute('aria-hidden') === 'true') return '';
      unsupportedCount++;
      const label = el.getAttribute('alt')?.trim() || el.getAttribute('title')?.trim();
      return `[${tag === 'img' ? 'image' : tag}${label ? `: ${label}` : ''}]`;
    }
    if (el !== root && el.matches(SKIPPED)) return '';

    switch (tag) {
      case 'br':
        return '\n';
      case 'hr':
        return '\n\n---\n\n';
      case 'code': {
        const inline = (el.textContent ?? '').trim();
        return inline ? `\`${inline}\`` : '';
      }
      case 'strong':
      case 'b':
        return wrapInline(children(el), '**');
      case 'a': {
        const text = children(el).trim();
        const href = el.getAttribute('href') ?? '';
        return /^https?:/i.test(href) && text && text !== href ? `[${text}](${href})` : text || href;
      }
      case 'blockquote':
        return `\n\n${children(el).trim().replace(/^/gm, '> ')}\n\n`;
      case 'ul':
      case 'ol':
        return list(el, tag === 'ol');
      case 'li':
        return `\n- ${children(el).trim()}\n`;
      case 'table':
        return table(el);
    }

    const heading = /^h([1-6])$/.exec(tag);
    if (heading) {
      const text = children(el).trim();
      return text ? `\n\n${'#'.repeat(Number(heading[1]))} ${text}\n\n` : '';
    }
    if (BLOCK_TAGS.has(tag)) {
      const text = children(el);
      return text.trim() ? `\n\n${text.trim()}\n\n` : '';
    }
    return children(el);
  }

  function list(el: Element, ordered: boolean): string {
    let number = Number(el.getAttribute('start')) || 1;
    const items = Array.from(el.children)
      .map((item) => {
        const text = children(item).replace(/\n{3,}/g, '\n\n').trim();
        if (!text) return '';
        const marker = ordered ? `${number++}. ` : '- ';
        return `${marker}${text.replace(/\n(?=[^\n\u0000])/g, `\n${' '.repeat(marker.length)}`)}`;
      })
      .filter(Boolean);
    return items.length > 0 ? `\n\n${items.join('\n')}\n\n` : '';
  }

  function table(el: Element): string {
    const rows = Array.from(el.querySelectorAll('tr')).map((row) =>
      Array.from(row.children).map((cell) =>
        children(cell).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim(),
      ),
    );
    if (rows.length === 0) return '';
    const width = Math.max(...rows.map((r) => r.length));
    const line = (cells: string[]) =>
      `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
    return `\n\n${[line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n')}\n\n`;
  }

  const content = walk(root)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    // eslint-disable-next-line no-control-regex
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => codeBlocks[Number(i)]);

  return { content, codeSnippets, unsupportedCount };
}

function wrapInline(text: string, mark: string): string {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes('\n')) return text;
  return text.replace(trimmed, () => `${mark}${trimmed}${mark}`);
}

function keepsWhitespace(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest('[class*="whitespace-pre"], pre')) return true;
  return window.getComputedStyle(el).whiteSpace.startsWith('pre');
}

/** Code text, also for editors that render one element per line. */
function codeText(source: Element): string {
  const lines = source.querySelectorAll('.cm-line, .view-line');
  if (lines.length > 0) return Array.from(lines, (l) => l.textContent ?? '').join('\n');
  const text = source.textContent ?? '';
  const blocks = Array.from(source.children).filter((c) => /^(?:div|p)$/i.test(c.tagName));
  const allBlocks = blocks.length > 1 && blocks.length === source.children.length;
  return allBlocks && !text.includes('\n')
    ? blocks.map((b) => b.textContent ?? '').join('\n')
    : text;
}

/** The nearest wrapper that also holds the editor's language header. */
function editorFrame(editor: Element): Element {
  let frame: Element = editor;
  for (let i = 0; i < 4 && frame.parentElement; i++) {
    frame = frame.parentElement;
    if (frame.querySelector('[data-markdown-copy="exclude"]')) return frame;
  }
  return editor;
}

function detectCodeLanguage(frame: Element, source: Element): string {
  for (const el of [source, frame, source.querySelector('[class*="language-"]')]) {
    const match = /(?:^|\s)(?:language|lang)-([\w+#.-]+)/.exec(el?.getAttribute('class') ?? '');
    if (match) return match[1].toLowerCase();
    const attribute = el?.getAttribute('data-language') ?? el?.getAttribute('data-lang');
    if (attribute) return attribute.trim().toLowerCase();
  }
  // Header bars show the language as a short label next to the Copy button.
  const labels = frame.querySelectorAll(
    '[data-markdown-copy="exclude"] span, [data-markdown-copy="exclude"], div > span, .code-block-decoration span',
  );
  for (const label of Array.from(labels)) {
    if (source !== frame && source.contains(label)) continue;
    const copy = label.cloneNode(true) as Element;
    copy.querySelectorAll('button, svg').forEach((control) => control.remove());
    const text = copy.textContent?.trim().toLowerCase() ?? '';
    if (/^[a-z][\w+#. -]{0,23}$/.test(text) && !UI_NOISE_TEXTS.has(text)) {
      return text.replace(/\s+/g, '-');
    }
  }
  return 'text';
}

/** Drops matches that sit inside another match, so nothing is captured twice. */
export function outermost(nodes: Iterable<Element>): Element[] {
  const all = Array.from(nodes);
  const set = new Set(all);
  return all.filter((node) => {
    for (let p = node.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
    return true;
  });
}

function isVisible(el: Element): boolean {
  return el.getClientRects().length > 0;
}

/** First visible match, trying selectors in order of preference. */
export function findComposer(selectors: readonly string[]): Element | null {
  let hiddenMatch: Element | null = null;
  for (const selector of selectors) {
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (isVisible(el)) return el;
      hiddenMatch ??= el;
    }
  }
  return hiddenMatch;
}

export function readComposer(el: Element | null): string {
  if (!el) return '';
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value;
  return (el as HTMLElement).innerText ?? el.textContent ?? '';
}

/**
 * Puts text into a composer without submitting it. Text the user has already typed is kept
 * and the prompt is added below it.
 */
export function insertTextIntoInput(inputEl: Element | null, prompt: string): boolean {
  if (!inputEl) return false;

  if (inputEl instanceof HTMLTextAreaElement) {
    const existing = inputEl.value.trimEnd();
    inputEl.focus();
    // React tracks `value` on the element itself; only the prototype setter is noticed.
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setter?.call(inputEl, existing ? `${existing}\n\n${prompt}` : prompt);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (
    inputEl instanceof HTMLElement &&
    (inputEl.isContentEditable || inputEl.getAttribute('contenteditable') === 'true')
  ) {
    const hasDraft = readComposer(inputEl).trim().length > 0;
    const text = hasDraft ? `\n\n${prompt}` : prompt;
    inputEl.focus();
    placeCaretAtEnd(inputEl);

    // Rich editors keep their own document model, so changing the DOM directly is undone or
    // ignored. They all accept a paste. ProseMirror (ChatGPT, Claude) also accepts typed
    // text, which is tried first because those sites can turn a long paste into an attachment.
    const type = () =>
      typeof document.execCommand === 'function' &&
      document.execCommand('insertText', false, text);
    const paste = () => pasteInto(inputEl, text);
    const inserted = inputEl.classList.contains('ProseMirror')
      ? type() || paste()
      : paste() || type();
    if (inserted) return true;

    inputEl.textContent = hasDraft ? `${inputEl.textContent}${text}` : text;
    inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  return false;
}

function placeCaretAtEnd(el: HTMLElement): void {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Returns true when the editor took the paste, which it signals with preventDefault(). */
function pasteInto(el: HTMLElement, text: string): boolean {
  if (typeof DataTransfer === 'undefined' || typeof ClipboardEvent === 'undefined') return false;
  const data = new DataTransfer();
  data.setData('text/plain', text);
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
  return !el.dispatchEvent(event);
}

/**
 * Finds the best container inside or adjacent to a composer input to place
 * the inline ContextBridge capsule icon (e.g., beside Think / Mic / Send).
 */
export function findComposerAnchorFromSelectors(
  inputSelectors: readonly string[],
  actionContainerSelectors: readonly string[] = [],
): { container: Element; insertBefore?: Element | null } | null {
  for (const selector of actionContainerSelectors) {
    const matched = document.querySelector(selector);
    if (matched) {
      if (matched.tagName === 'BUTTON' && matched.parentElement) {
        return { container: matched.parentElement, insertBefore: matched };
      }
      return { container: matched, insertBefore: matched.firstElementChild };
    }
  }

  const inputEl = findComposer(inputSelectors);
  if (!inputEl) return null;

  const composerRoot =
    inputEl.closest('form') ??
    inputEl.closest('[data-type="unified-composer"]') ??
    inputEl.parentElement?.parentElement;

  if (composerRoot) {
    // Walk up from the trailing button to find a horizontal container with >= 2 buttons
    // (even when each button is wrapped in its own <span> or <div>).
    const buttons = Array.from(composerRoot.querySelectorAll('button'));
    const trailingBtn = buttons[buttons.length - 1];
    let candidate: Element | null = trailingBtn?.parentElement ?? null;
    while (candidate && candidate !== composerRoot) {
      if (candidate.querySelectorAll('button').length >= 2) {
        return { container: candidate, insertBefore: candidate.firstElementChild };
      }
      candidate = candidate.parentElement;
    }
    return { container: composerRoot, insertBefore: null };
  }

  return inputEl.parentElement ? { container: inputEl.parentElement, insertBefore: null } : null;
}
