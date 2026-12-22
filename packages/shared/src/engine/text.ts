import type { CodeSnippet } from '../types/message.js';

const FENCE_RE = /(`{3,})([^\n`]*)\n([\s\S]*?)\n?\1/g;

export function stripCodeBlocks(text: string): string {
  return text.replace(FENCE_RE, ' ').replace(/`{3,}[\s\S]*$/, ' ');
}

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Plain, single-line text with code blocks removed. */
export function plainText(text: string): string {
  return collapseWhitespace(stripCodeBlocks(text));
}

/** Shortens on a word boundary. */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 3);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}...`;
}

/** Keeps the start and the end of a long text and states how much was left out. */
export function clipMiddle(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const head = Math.floor(maxLength * 0.6);
  const tail = maxLength - head;
  const omitted = text.length - maxLength;
  let clipped = `${text.slice(0, head).trimEnd()}\n[... ${omitted} characters left out ...]\n${text.slice(-tail).trimStart()}`;
  // Cutting inside a code block would leave an unbalanced fence.
  if (((clipped.match(/^`{3,}/gm) ?? []).length & 1) === 1) clipped += '\n```';
  return clipped;
}

export function extractFencedCode(content: string): CodeSnippet[] {
  const snippets: CodeSnippet[] = [];
  for (const match of content.matchAll(FENCE_RE)) {
    const code = match[3].replace(/\s+$/, '');
    if (code.trim()) {
      snippets.push({ language: match[2].trim().split(/\s+/)[0]?.toLowerCase() || 'text', code });
    }
  }
  return snippets;
}

/** Wraps code in a fence longer than any fence inside it. */
export function fenceCode(language: string, code: string): string {
  const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${language}\n${code}\n${fence}`;
}

/** Splits prose into sentences / list items. Long items are shortened, never dropped. */
export function splitSentences(text: string): string[] {
  return stripCodeBlocks(text)
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) =>
      s
        .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*•]\s+(?:\[[ xX]\]\s*)?|\d{1,3}[.)]\s+)/, '')
        .replace(/\*\*|__/g, '')
        .trim(),
    )
    // Table rows and short headings ("Steps:") are not statements.
    .filter((s) => s.length >= 8 && !/^\|.*\|$/.test(s) && !(s.length < 25 && s.endsWith(':')))
    .map((s) => s.replace(/:$/, ''))
    .map((s) => truncateText(collapseWhitespace(s), 320));
}

const STOPWORDS = new Set(
  `a about above after again all also am an and any are as at back be because been before being below between both but by
  can could did do does doing done down each even every few for from further get getting give given go going good got had has have
  having he hello help her here hey hi him his how i if in into is it its just keep know let like long look make made many me more
  most much must my need needs new no not now of off ok okay on once one only or other our out over own please put question really
  same say see should show so some still such sure take tell than thank thanks that the their them then there these they thing
  things this those through to too try two under until up use used using very want was way we well were what when where which
  while who why will with within without work works working would write yes you your explain`.split(/\s+/),
);

/** Meaningful words of a text, in any script. Trivial plural endings are removed. */
export function contentWords(text: string): string[] {
  const words = stripCodeBlocks(text).toLowerCase().match(/[\p{L}\p{M}\p{N}_+#.]{2,}/gu) ?? [];
  const result: string[] = [];
  for (const raw of words) {
    const word = raw.replace(/^[.]+|[.]+$/g, '');
    if (word.length < 2 || STOPWORDS.has(word)) continue;
    result.push(/^[a-z]{5,}s$/.test(word) && !word.endsWith('ss') ? word.slice(0, -1) : word);
  }
  return result;
}

/** Share of `a`'s words that also appear in `b` (0..1). */
export function wordOverlap(a: Iterable<string>, b: ReadonlySet<string>): number {
  const unique = new Set(a);
  if (unique.size === 0) return 0;
  let hits = 0;
  for (const word of unique) if (b.has(word)) hits++;
  return hits / unique.size;
}

/** Rough token count, for size warnings only. Non-Latin scripts use more tokens. */
export function estimateTokens(text: string): number {
  const nonLatin = (text.match(/[^\u0000-\u024F]/g) ?? []).length;
  return Math.ceil((text.length - nonLatin) / 4 + nonLatin / 1.5);
}
