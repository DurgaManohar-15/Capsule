import type { CodeSnippet } from '@contextbridge/shared';

const UI_NOISE_TEXTS = new Set(['copy code', 'copy', 'copied!', 'copied']);

/**
 * Extracts structured text and code snippets from a message container element
 * while preserving fenced code blocks and stripping UI button labels.
 */
export function extractFormattedContent(root: Element): {
  content: string;
  codeSnippets: CodeSnippet[];
} {
  const codeSnippets: CodeSnippet[] = [];

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? '';
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    // Skip hidden elements or copy/action buttons inside code blocks
    if (tag === 'button') {
      const btnText = (el.textContent ?? '').trim().toLowerCase();
      if (UI_NOISE_TEXTS.has(btnText) || btnText.length === 0) {
        return '';
      }
    }

    if (tag === 'pre') {
      const codeEl = el.querySelector('code');
      const codeText = (codeEl?.textContent ?? el.textContent ?? '').replace(/\n+$/, '');
      const language = detectCodeLanguage(el, codeEl);

      if (codeText.trim().length > 0) {
        codeSnippets.push({
          language,
          code: codeText,
        });
        return `\n\`\`\`${language}\n${codeText}\n\`\`\`\n`;
      }
      return '';
    }

    if (tag === 'code') {
      const inline = (el.textContent ?? '').trim();
      return inline ? `\`${inline}\`` : '';
    }

    if (tag === 'br') {
      return '\n';
    }

    const childrenText = Array.from(el.childNodes).map(walk).join('');

    if (tag === 'li') {
      const cleaned = childrenText.trim();
      return cleaned ? `- ${cleaned}\n` : '';
    }

    if (tag === 'p' || tag === 'div' || tag === 'ul' || tag === 'ol' || /^h[1-6]$/.test(tag)) {
      const trimmed = childrenText.trim();
      return trimmed ? `${trimmed}\n\n` : '';
    }

    return childrenText;
  }

  const raw = walk(root);
  const normalized = raw
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    content: normalized,
    codeSnippets,
  };
}

function detectCodeLanguage(preEl: Element, codeEl: Element | null): string {
  if (codeEl) {
    for (const cls of Array.from(codeEl.classList)) {
      if (cls.startsWith('language-')) {
        return cls.slice('language-'.length).toLowerCase();
      }
    }
  }

  // ChatGPT often renders a header bar inside <pre> with the language label
  const headerSpan = preEl.querySelector('div > span');
  const candidate = headerSpan?.textContent?.trim().toLowerCase();
  if (candidate && candidate.length > 0 && candidate.length <= 24 && !UI_NOISE_TEXTS.has(candidate)) {
    return candidate;
  }

  return 'text';
}

/**
 * Inserts text into a textarea or contenteditable composer without auto-submitting.
 */
export function insertTextIntoInput(inputEl: Element | null, prompt: string): boolean {
  if (!inputEl) return false;

  if (inputEl instanceof HTMLTextAreaElement) {
    inputEl.focus();
    inputEl.value = prompt;
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (
    inputEl instanceof HTMLElement &&
    (inputEl.isContentEditable || inputEl.getAttribute('contenteditable') === 'true')
  ) {
    inputEl.focus();
    inputEl.textContent = prompt;
    inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: prompt }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  return false;
}

/**
 * Finds the best container inside or adjacent to a composer input to place
 * the inline ContextBridge capsule icon (e.g., beside Think / Mic / Send).
 */
export function findComposerAnchorFromSelectors(
  inputSelector: string,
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

  const inputEl = document.querySelector(inputSelector);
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
        return {
          container: candidate,
          insertBefore: candidate.firstElementChild,
        };
      }
      candidate = candidate.parentElement;
    }

    return { container: composerRoot, insertBefore: null };
  }

  if (inputEl.parentElement) {
    return { container: inputEl.parentElement, insertBefore: null };
  }

  return null;
}


