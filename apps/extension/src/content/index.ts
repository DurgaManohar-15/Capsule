import { detectPlatformFromUrl } from '@contextbridge/shared';
import { recoverLegacyCapsules } from '../storage/chrome-storage';
import { findAdapter } from './adapters';
import { captureAndSave, describeCapture } from './capture-session';
import { DASHBOARD_ORIGIN, initDashboardBridge } from './dashboard-bridge';
import { transferPrompt, TRANSFER_MESSAGES } from './transfer';
import { InPageCapsuleWidget } from './widget';

const WIDGET_CHECK_INTERVAL_MS = 400;

function init(): void {
  if (window.location.origin === DASHBOARD_ORIGIN) {
    initDashboardBridge();
    return;
  }

  recoverLegacyCapsules().catch(() => {
    // The old copy stays where it is and is tried again on the next visit.
  });

  const adapter = findAdapter(window.location.href);
  if (!adapter || !document.body) return;

  const widget = new InPageCapsuleWidget(adapter);
  widget.mount();

  // Chat pages re-render constantly while a reply streams in, so checks are spaced out.
  let timer: number | null = null;
  new MutationObserver(() => {
    timer ??= window.setTimeout(() => {
      timer = null;
      widget.mount();
    }, WIDGET_CHECK_INTERVAL_MS);
  }).observe(document.body, { childList: true, subtree: true });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const adapter = findAdapter(window.location.href);
    const fail = (error: string) => sendResponse({ ok: false, error });

    switch (message?.type) {
      case 'PING_PLATFORM':
        sendResponse({
          platform: adapter?.platform ?? detectPlatformFromUrl(window.location.href),
          title: adapter ? adapter.getConversationTitle() : document.title,
          url: window.location.href,
          usageLimitDetected: adapter ? adapter.detectUsageLimit() : false,
          health: adapter?.checkHealth?.() ?? null,
        });
        return true;

      case 'CAPTURE_AND_SAVE':
        if (!adapter) {
          fail('This page is not a supported AI chat.');
          return true;
        }
        captureAndSave(adapter)
          .then((saved) =>
            sendResponse({
              ok: true,
              message: describeCapture(saved),
              complete: saved.capsule.capture?.status === 'complete',
            }),
          )
          .catch((err: unknown) =>
            fail(err instanceof Error ? err.message : 'The conversation could not be captured.'),
          );
        return true;

      case 'INSERT_PROMPT':
        if (!adapter) {
          fail('Open a supported AI chat to insert a prompt.');
          return true;
        }
        if (typeof message.prompt !== 'string' || !message.prompt.trim()) {
          fail('This capsule has an empty continuation prompt.');
          return true;
        }
        transferPrompt(adapter, message.prompt)
          .then((result) =>
            sendResponse({ ok: result !== 'failed', result, message: TRANSFER_MESSAGES[result] }),
          )
          .catch(() => fail(TRANSFER_MESSAGES.failed));
        return true;

      default:
        return false;
    }
  });
}
