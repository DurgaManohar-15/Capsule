import type { PlatformAdapter } from './adapters/types';

export type TransferResult = 'inserted' | 'copied' | 'failed';

const squash = (text: string) => text.replace(/\s+/g, '');

/**
 * Inserts a prompt, then reads the composer back to confirm it is really there. If not, the
 * prompt goes to the clipboard. The message is never submitted.
 */
export async function transferPrompt(
  adapter: PlatformAdapter,
  prompt: string,
): Promise<TransferResult> {
  if (adapter.insertPrompt(prompt)) {
    if (!adapter.readComposerText) return 'inserted';
    const expected = squash(prompt).slice(0, 60);
    for (const wait of [0, 120, 400]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      if (squash(adapter.readComposerText()).includes(expected)) return 'inserted';
    }
  }
  try {
    await navigator.clipboard.writeText(prompt);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export const TRANSFER_MESSAGES: Record<TransferResult, string> = {
  inserted: 'Prompt added to the input box. Review it, then send it yourself.',
  copied: 'The input box did not accept the text, so the prompt was copied. Paste it with Ctrl+V.',
  failed: 'The prompt could not be inserted or copied. Copy it from the extension popup instead.',
};
