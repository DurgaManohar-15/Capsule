import type { ContextCapsule } from '@contextbridge/shared';
import { buildCapturedCapsule } from '../capture/create-capsule';
import { saveStoredCapsule } from '../storage/chrome-storage';
import type { PlatformAdapter } from './adapters/types';
import { startScanOverlay } from './scan-overlay';
import { captureFullConversationWithScroll, type CaptureOptions } from './scroll-capture';

export interface SavedCapture {
  capsule: ContextCapsule;
  /** True when the user's own Gemini key was used to write the continuation prompt. */
  usedAi: boolean;
}

let running = false;

/**
 * Captures, summarises and saves the open chat. It runs in the page, so closing the popup
 * does not lose the work.
 */
export async function captureAndSave(
  adapter: PlatformAdapter,
  options: CaptureOptions = {},
): Promise<SavedCapture> {
  if (running) throw new Error('A capture is already running on this page.');
  running = true;
  // Shown from here so it also appears when the capture is started from the popup.
  const overlay = startScanOverlay();
  let succeeded = false;
  try {
    const extraction = await captureFullConversationWithScroll(adapter, {
      ...options,
      onProgress: (count) => {
        overlay.setCount(count);
        options.onProgress?.(count);
      },
    });
    if (extraction.messages.length === 0) {
      throw new Error(
        'No messages were found. Open a conversation first. If one is open, the site may have changed its layout.',
      );
    }
    overlay.setStage('Building your capsule');
    const capsule = buildCapturedCapsule(extraction);
    // Saved before the optional AI step, so nothing is lost if that step fails or hangs.
    await saveStoredCapsule(capsule);

    const enhanced = await requestAiPrompt(capsule);
    if (enhanced) {
      capsule.continuationPrompt = enhanced;
      capsule.updatedAt = new Date().toISOString();
      await saveStoredCapsule(capsule);
    }
    succeeded = true;
    return { capsule, usedAi: enhanced !== null };
  } finally {
    overlay.finish(succeeded);
    running = false;
  }
}

/** Returns null unless the user has stored a Gemini key and the request succeeds. */
async function requestAiPrompt(capsule: ContextCapsule): Promise<string | null> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.id || !chrome.runtime.sendMessage) {
    return null;
  }
  try {
    const reply = (await chrome.runtime.sendMessage({
      type: 'ENHANCE_WITH_GEMINI',
      title: capsule.title,
      messages: capsule.messages,
    })) as { enhancedPrompt?: string | null } | undefined;
    return reply?.enhancedPrompt || null;
  } catch {
    return null;
  }
}

export function describeCapture({ capsule, usedAi }: SavedCapture): string {
  const count = `${capsule.messageCount} ${capsule.messageCount === 1 ? 'message' : 'messages'}`;
  const how = usedAi ? ', AI-written prompt' : '';
  const warning = capsule.capture?.status === 'complete' ? '' : ` ${capsule.capture?.warnings[0] ?? ''}`;
  return `Saved "${capsule.title}" (${count}${how}).${warning}`.trim();
}
